/*
 * Контрольная точка хранит позицию, черновики по шагам и точные ID попыток.
 * Черновик остаётся до подтверждения. Отклонённый или отсутствующий ответ
 * становится незавершённым: текущий шаг остаётся на месте, а пропущенные
 * ответы возвращаются перед итогом в порядке основной очереди и повторов.
 * Повторы сверяются с сохранёнными оценками, а уже открытая часть очереди
 * сохраняет порядок. Сбой поиска ID можно повторить вручную или с новым
 * снимком журнала, без повторной отправки попытки.
 *
 * Известные ограничения
 * Как в PracticeRun, вкладки работают независимо, а сбой или переполнение
 * хранилища может привести к повторной отправке после открытия.
 * Как в DeepCourse, отклонённые view/read не отправляются повторно автоматически,
 * а две вкладки могут одновременно отметить главу прочитанной.
 */
import {DEEP_VERSION} from './deep-grading.ts';
import {chapterProgress} from './deep-progress.ts';
import type {DeepChapter, StudyEvidence} from './deep-types.ts';
import {orderedOptions} from './exercise-order.ts';
import {newLearningEvent} from './learning-event.ts';
import {equivalentLessons, lessonEditions, stageFiveEditions, stageFourEditions} from './lesson-editions.ts';
import {audioDraftKeys} from './audio-draft-keys.ts';
import {learnerDraftKeys, learnerEditions} from './learner-draft-keys.ts';
import {theoryDraftKeys} from './theory-draft-keys.ts';
import {isVisibleLessonStep, lessonRepair, type LessonStep} from './lesson-steps.ts';
import {firstPracticeRevisions} from './practice-progress.ts';
import {needsStudyRepair} from './study-session-core.ts';
import type {LearningEvent} from './types.ts';

type PracticeStep = Extract<LessonStep, {kind: 'practice'}>;
type ReportContext = {answer: string; attemptId?: string};
export type LessonDraft = {
  answer: string;
  selected: number[];
  hint: boolean;
  languageHelp: boolean;
  retryAssisted?: boolean;
  textOnly?: true;
  skipped?: true;
  report?: string;
  reportContext?: ReportContext;
  reportEvent?: LearningEvent;
};
export type LessonSession = {
  // The regular queue position also keeps reached repairs in place during a revisit.
  index: number;
  revisitId?: string;
  /** Verified physical prefix before replacements, retained across further releases. */
  priorSeries?: {previous: string; oldSteps: number};
  /** Appended replacements outside the completed series of a previous edition. */
  skippedIds?: string[];
  /** Unanswered audio steps parked until the learner asks to retry them. */
  deferredIds?: string[];
  drafts: Record<string, LessonDraft>;
  receipts: Record<string, string>;
  /** For attempts sent as assisted, distinguish current help from earlier exposure. Display only. */
  runHelp?: Record<string, boolean>;
  repairIds: string[];
};

const guestDrafts = new Map<string, string>();
const eventId = /^[a-zA-Z0-9_.:-]{1,100}$/;
export const emptyLessonDraft: LessonDraft = {answer: '', selected: [], hint: false, languageHelp: false};
const lessonReportLimit = 4000;
export const emptyLessonSession: LessonSession = {index: 0, drafts: {}, receipts: {}, repairIds: []};
export const missingLessonAnswer = 'Этот ответ не сохранился на сервере — ответьте ещё раз';

export function lessonReportText(answer: string, report: string) {
  return `Мой ответ: ${answer}\nВопрос к проверке: ${report}`;
}

export function lessonReportBudget(answer: string) {
  return Math.max(0, lessonReportLimit - lessonReportText(answer, '').length);
}

export function editLessonReport(draft: LessonDraft, text: string, context: ReportContext): LessonDraft {
  if (text === draft.report) return draft;
  // An edit replaces the local prepared question. Any copy already queued can still reach the journal.
  return {
    ...draft, report: text, reportEvent: undefined,
    reportContext: text.trim() ? (!draft.reportEvent && draft.reportContext) || context : undefined,
  };
}

export function prepareLessonReport(draft: LessonDraft, chapterId: string, step: PracticeStep, context: ReportContext) {
  if (draft.reportEvent) return draft;
  const reportContext = draft.reportContext ?? context;
  if (!draft.report?.trim() || draft.report.length > lessonReportBudget(reportContext.answer)) return;
  const reportEvent = newLearningEvent('study', {
    chapterId, chapterVersion: DEEP_VERSION, action: 'review', targetId: step.exercise.id,
    answer: lessonReportText(reportContext.answer, draft.report),
  });
  return {...draft, reportContext, reportEvent};
}

// Distinct token positions that spell all of `rest`, trying each candidate so a token that is a prefix
// of another (`la` / `la mare`) cannot hide the full spelling. Word banks are short, so this stays cheap.
function spellWithTokens(tokens: readonly string[], rest: string, used: ReadonlySet<number>): number[] | null {
  if (!rest) return [];
  const tried = new Set<string>();
  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    if (used.has(index) || !token || (rest !== token && !rest.startsWith(token + ' '))) continue;
    if (tried.has(token)) continue;
    tried.add(token);
    const tail = spellWithTokens(tokens, rest.slice(token.length).trimStart(), new Set([...used, index]));
    if (tail) return [index, ...tail];
  }
  return null;
}

export function lessonTokens(step: PracticeStep) {
  const view = step.presentation;
  const tokens = view?.as === 'tiles' ? [...view.tokens, ...(view.extra ?? [])] : step.exercise.tokens;
  return tokens && orderedOptions(tokens, step.id);
}

/**
 * Choice or word-bank positions that spell the whole `answer`, so a stored answer can be shown in the same
 * layout. `null` when the options cannot spell it (content changed); callers then show the answer as text.
 * Steps without options have no positions: `[]`.
 */
export function lessonAnswerSelection(step: PracticeStep, answer: string): number[] | null {
  if (step.choices) {
    const choice = step.choices.indexOf(answer);
    return choice === -1 ? null : [choice];
  }
  const tokens = lessonTokens(step);
  if (tokens) {
    const selected = spellWithTokens(tokens, answer, new Set());
    // Only a selection that rebuilds the stored text exactly (spacing included) is a valid draft.
    return selected && selected.map(index => tokens[index]).join(' ') === answer ? selected : null;
  }
  return [];
}

// The learner already saw feedback (and the expected answer) for the rejected attempt,
// so the next answer to this step is never an independent one.
export function rejectedLessonDraft(step: PracticeStep, receipt: StudyEvidence): LessonDraft {
  const answer = receipt.answer ?? '';
  const selected = lessonAnswerSelection(step, answer);
  if (!selected && step.presentation) return {...emptyLessonDraft, answer, retryAssisted: true, textOnly: true};
  if (!selected) return {...emptyLessonDraft, retryAssisted: true};
  return {...emptyLessonDraft, answer, selected, retryAssisted: true};
}

function storageKey(scope: string | null, chapterId: string, hash: string, length: number) {
  return `romana-lesson-v2:${JSON.stringify([scope, chapterId, hash, length])}`;
}

export function lessonStorageKey(accountScope: string | null, chapterId: string, bundle: object) {
  // Only the top-level display overlay can change independently of the checkpoint.
  const identity: {presentation?: unknown} = {...bundle};
  delete identity.presentation;
  const content = JSON.stringify(identity);
  let hash = 2166136261;
  for (let i = 0; i < content.length; i++) hash = Math.imul(hash ^ content.charCodeAt(i), 16777619);
  const fingerprint = (hash >>> 0).toString(16);
  for (const identities of [learnerDraftKeys, audioDraftKeys, theoryDraftKeys, equivalentLessons]) {
    const same = identities.get(chapterId);
    if (same && same[0] === fingerprint && same[1] === content.length) {
      return storageKey(accountScope, chapterId, same[2], same[3]);
    }
  }
  return storageKey(accountScope, chapterId, fingerprint, content.length);
}

type CheckpointKey = string | {current: string; previous: string; oldSteps: number; ancestor?: CheckpointKey};

export function lessonCheckpointKey(scope: string | null, chapterId: string, bundle: object): CheckpointKey {
  const current = lessonStorageKey(scope, chapterId, bundle);
  const added = learnerEditions.get(chapterId);
  const pair = added && current === storageKey(scope, chapterId, added[2], added[3])
    ? added : lessonEditions.get(chapterId);
  if (!pair) return current;
  const [oldHash, oldLength, hash, length, oldSteps] = pair;
  if (current !== storageKey(scope, chapterId, hash, length)) return current;
  const previous = storageKey(scope, chapterId, oldHash, oldLength);
  const key: CheckpointKey = {current, previous, oldSteps};
  let link = key;
  for (const editions of [stageFiveEditions, stageFourEditions]) {
    const prior = editions.get(chapterId);
    if (!prior || storageKey(scope, chapterId, prior[2], prior[3]) !== link.previous) continue;
    link.ancestor = {current: link.previous, previous: storageKey(scope, chapterId, prior[0], prior[1]), oldSteps: prior[4]};
    link = link.ancestor;
  }
  return key;
}

export function lessonExposureKey(accountScope: string | null, chapterId: string) {
  // Exercise IDs survive content updates, even when the checkpoint's bundle hash changes.
  return `romana-lesson-exposure-v1:${JSON.stringify([accountScope, chapterId])}`;
}

export function readLessonExposure(scope: string | null, key: string, steps: readonly LessonStep[]): Set<string> {
  const ids = new Set(steps.flatMap(step => step.kind === 'practice' ? [step.exercise.id] : []));
  try {
    const raw = scope ? window.sessionStorage.getItem(key) : guestDrafts.get(key);
    if (raw && raw.length <= 32_000) {
      const saved: unknown = JSON.parse(raw);
      if (Array.isArray(saved)) {
        return new Set(saved.filter((id): id is string => typeof id === 'string' && ids.has(id)));
      }
    }
  } catch {
    // Invalid marker or unavailable browser storage.
  }
  return new Set();
}

export function saveLessonExposure(scope: string | null, key: string, ids: ReadonlySet<string>) {
  try {
    const value = JSON.stringify([...ids]);
    if (scope) window.sessionStorage.setItem(key, value);
    else guestDrafts.set(key, value);
  } catch {
    // The current run still has its in-memory exposure markers.
  }
}

export function matchesLessonReceipt(evidence: StudyEvidence | undefined, chapterId: string, step: PracticeStep): evidence is StudyEvidence {
  return evidence?.action === 'attempt' && evidence.chapterVersion === DEEP_VERSION && evidence.chapterId === chapterId
    && evidence.exerciseId === step.exercise.id && evidence.mode === 'practice'
    && evidence.status !== undefined && evidence.status !== 'submitted';
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validReportContext(context: unknown): context is ReportContext {
  return record(context) && typeof context.answer === 'string' && context.answer.length <= lessonReportLimit
    && (context.attemptId === undefined || (typeof context.attemptId === 'string' && eventId.test(context.attemptId)));
}

function validReportEvent(event: unknown, chapterId: string, step: PracticeStep, answer: string): event is LearningEvent {
  if (!record(event) || typeof event.at !== 'string' || event.at.length !== 24) return false;
  const timestamp = Date.parse(event.at);
  return Object.keys(event).length === 4 && event.type === 'study'
    && typeof event.id === 'string' && eventId.test(event.id)
    && timestamp <= Date.now() + 60_000 && new Date(timestamp).toISOString() === event.at
    && record(event.payload) && Object.keys(event.payload).length === 5
    && event.payload.action === 'review' && event.payload.chapterId === chapterId
    && event.payload.chapterVersion === DEEP_VERSION && event.payload.targetId === step.exercise.id
    && answer.length <= lessonReportLimit && event.payload.answer === answer;
}

function validDraft(draft: unknown, step: LessonStep | undefined): draft is LessonDraft {
  if (!record(draft) || Object.keys(draft).some(key =>
    !['answer', 'selected', 'hint', 'languageHelp', 'retryAssisted', 'textOnly', 'skipped'].includes(key))
    || (draft.skipped !== undefined && (draft.skipped !== true || draft.retryAssisted !== true))
    || typeof draft.answer !== 'string' || draft.answer.length > 4000
    || !Array.isArray(draft.selected) || new Set(draft.selected).size !== draft.selected.length
    || typeof draft.hint !== 'boolean' || typeof draft.languageHelp !== 'boolean'
    || (draft.retryAssisted !== undefined && typeof draft.retryAssisted !== 'boolean')) return false;
  if (step?.kind !== 'practice') return !draft.answer && !draft.selected.length && !draft.hint && !draft.languageHelp && !draft.retryAssisted;
  if (draft.textOnly !== undefined) return draft.textOnly === true && !draft.selected.length
    && !step.exercise.choices && !step.exercise.tokens;
  const options = step.choices ?? lessonTokens(step) ?? [];
  if (!options.length) return !draft.selected.length;
  return (!step.choices || draft.selected.length <= 1)
    && draft.selected.every(index => Number.isInteger(index) && index >= 0 && index < options.length)
    && draft.answer === draft.selected.map(index => options[index]).join(' ');
}

// A saved practice draft is recovered per step, so one bad draft (for example from an older build)
// never discards the other drafts, receipts and position. A valid draft is kept; an explicit
// `retryAssisted: false` is only ever written for a retry after shown feedback, so it is read as assisted.
// A draft whose selection does not spell its answer is rebuilt from the answer, or reset; either way the
// next attempt is assisted, because what the learner saw before is unknown.
function recoveredDraft(draft: unknown, step: PracticeStep, chapterId: string): LessonDraft {
  if (!record(draft)) return {...emptyLessonDraft, retryAssisted: true};
  const {report, reportContext, reportEvent, ...attempt} = draft;
  // Legacy receipt IDs lack the original timestamp and quote. Recover the text as unsent.
  // Sending it again may duplicate a legacy question that already reached the journal.
  delete attempt.reportReceipt;
  delete attempt.reportSaved;
  const question: Pick<LessonDraft, 'report' | 'reportContext' | 'reportEvent'> = {};
  if (typeof report === 'string' && report.length <= lessonReportLimit) {
    question.report = report;
    if (report.trim() && validReportContext(reportContext)) {
      question.reportContext = {answer: reportContext.answer, attemptId: reportContext.attemptId};
      if (validReportEvent(reportEvent, chapterId, step, lessonReportText(reportContext.answer, report))) {
        question.reportEvent = reportEvent;
      }
    }
  }
  // Overlay indices are not stable across deliveries. The answer text is authoritative.
  if (!step.exercise.choices && !step.exercise.tokens && typeof attempt.answer === 'string'
      && attempt.answer.length <= 4000 && Array.isArray(attempt.selected)
      && step.presentation) {
    const positions = attempt.answer ? lessonAnswerSelection(step, attempt.answer) : [];
    if (!positions || attempt.textOnly === true) {
      attempt.textOnly = true;
      attempt.selected = [];
    } else if (!validDraft(attempt, step)) {
      attempt.selected = positions;
    }
  }
  if (validDraft(attempt, step)) {
    return {...attempt, ...question, ...(attempt.retryAssisted === false ? {retryAssisted: true} : {})};
  }
  const flags = {hint: attempt.hint === true, languageHelp: attempt.languageHelp === true};
  const answer = typeof attempt.answer === 'string' && attempt.answer.length <= 4000 ? attempt.answer : '';
  const selected = answer ? lessonAnswerSelection(step, answer) : null;
  return selected ? {...emptyLessonDraft, ...flags, ...question, answer, selected, retryAssisted: true}
    : {...emptyLessonDraft, ...flags, ...question, retryAssisted: true};
}

export function lessonRepairs(steps: readonly LessonStep[], ids: readonly string[]): PracticeStep[] {
  const practice = new Map(steps.filter(step => step.kind === 'practice').map(step => [step.exercise.id, step]));
  return ids.map(id => ({...practice.get(id)!, id: `${id}:repair`, repair: true}));
}

export function lessonStepIncluded(step: LessonStep, session: LessonSession) {
  return isVisibleLessonStep(step) && !session.skippedIds?.includes(step.id);
}

export function lessonCursor(steps: readonly LessonStep[], session: LessonSession, start: number, direction: 1 | -1 = 1) {
  let index = start;
  while (steps[index] && !lessonStepIncluded(steps[index], session)) index += direction;
  return index;
}

function resumeVisibleStep(steps: readonly LessonStep[], saved: LessonSession) {
  const index = lessonCursor(steps, saved, saved.index);
  let revisitId = saved.revisitId;
  if (revisitId && !steps.some(step => step.id === revisitId && lessonStepIncluded(step, saved))) {
    revisitId = firstUnansweredLessonStep(steps.slice(0, index), saved.receipts, saved);
  }
  return index === saved.index && revisitId === saved.revisitId ? saved : {...saved, index, revisitId};
}

function replacement(step: LessonStep) {
  return step.kind === 'practice' && step.exercise.sinceSchedulePolicy === 5 && (step.exercise.practiceRevision ?? 1) > 1;
}

function verifiedSeries(key: CheckpointKey, steps: readonly LessonStep[], previous: string, oldSteps: number) {
  for (let link: CheckpointKey | undefined = key; link && typeof link !== 'string'; link = link.ancestor) {
    if (link.previous === previous && link.oldSteps === oldSteps && oldSteps > 0
      && steps.slice(oldSteps).some(replacement)) return {previous, oldSteps};
  }
}

export function readLessonSession(scope: string | null, key: CheckpointKey, steps: readonly LessonStep[], chapterId: string) {
  const saved = readPhysicalSession(scope, key, steps, chapterId);
  return saved && resumeVisibleStep([...steps, ...lessonRepairs(steps, saved.repairIds)], saved);
}

function readPhysicalSession(scope: string | null, key: CheckpointKey, steps: readonly LessonStep[], chapterId: string): LessonSession | undefined {
  try {
    const current = typeof key === 'string' ? key : key.current;
    const raw = scope ? window.sessionStorage.getItem(current) : guestDrafts.get(current);
    if (raw == null && typeof key !== 'string' && key.oldSteps <= steps.length) {
      // Validate against the original queue, including its repair steps. Only
      // the repairs and summary move when new practice is appended.
      const original = steps.slice(0, key.oldSteps);
      const saved = readPhysicalSession(scope, key.ancestor ?? key.previous, original, chapterId);
      if (!saved) return;
      const previous = [...original, ...lessonRepairs(original, saved.repairIds)];
      const current = [...steps, ...lessonRepairs(steps, saved.repairIds)];
      const id = previous[saved.index]?.id;
      const index = id ? current.findIndex(step => step.id === id) : current.length;
      if (index < 0) return;
      // The summary may have gaps, and the last feedback may already be complete.
      // Only reconciliation can decide which additions the learner still needs.
      const priorSeries = saved.priorSeries ?? verifiedSeries(key, steps, key.previous, key.oldSteps);
      return {...saved, index, ...(priorSeries && {priorSeries})};
    }
    // Per step: the attempt, quote and question plus the prepared payload, with JSON escaping.
    if (!raw || raw.length > 100_000 + steps.length * 2 * 74_000) return;
    const saved = JSON.parse(raw) as LessonSession & {draft?: unknown};
    if (!record(saved) || !Array.isArray(saved.repairIds)
      || new Set(saved.repairIds).size !== saved.repairIds.length || !record(saved.receipts)) return;
    const exerciseIds = new Set(steps.flatMap(step => step.kind === 'practice' ? [step.exercise.id] : []));
    if (saved.repairIds.some(id => !exerciseIds.has(id))) return;
    const queue = [...steps, ...lessonRepairs(steps, saved.repairIds)];
    const practice = new Map(queue.flatMap(step => step.kind === 'practice' ? [[step.id, step] as const] : []));
    const receipts = Object.entries(saved.receipts);
    if (!Number.isInteger(saved.index) || saved.index < 0 || saved.index > queue.length
      || receipts.some(([id, receipt]) => !practice.has(id) || typeof receipt !== 'string' || !eventId.test(receipt))
      || new Set(receipts.map(([, receipt]) => receipt)).size !== receipts.length) return;
    if (Object.hasOwn(saved, 'draft')) {
      const {draft, index, receipts, repairIds} = saved;
      const step = queue[index];
      if (Object.keys(saved).length !== 4
        || queue.slice(0, index).some(step => step.kind === 'practice' && !Object.hasOwn(receipts, step.id))) return;
      return {index, drafts: step?.kind === 'practice' ? {[step.id]: recoveredDraft(draft, step, chapterId)} : {}, receipts, repairIds};
    }
    if (Object.keys(saved).some(key => !['index', 'revisitId', 'drafts', 'receipts', 'runHelp', 'repairIds', 'skippedIds', 'deferredIds', 'priorSeries'].includes(key))
      || (saved.deferredIds !== undefined && (!Array.isArray(saved.deferredIds)
        || new Set(saved.deferredIds).size !== saved.deferredIds.length
        || saved.deferredIds.some(id => !practice.get(id)?.exercise.audio || Object.hasOwn(saved.receipts, id))))
      || (saved.skippedIds !== undefined && (!Array.isArray(saved.skippedIds) || saved.skippedIds.length > steps.length
        || saved.skippedIds.some(id => !steps.some(step => step.kind === 'practice' && step.id === id
          && step.exercise.sinceSchedulePolicy === 5 && (step.exercise.practiceRevision ?? 1) > 1))))
      || !record(saved.drafts) || Object.keys(saved.drafts).some(id => !practice.has(id))
      || (saved.revisitId !== undefined && !queue.slice(0, saved.index)
        .some(step => step.kind === 'practice' && step.id === saved.revisitId))) return;
    if (record(saved.runHelp)) {
      const help = saved.runHelp;
      saved.runHelp = Object.fromEntries(receipts.flatMap(([, id]) =>
        typeof help[id] === 'boolean' ? [[id, help[id]]] : []));
    } else delete saved.runHelp;
    const drafts = Object.fromEntries(Object.entries(saved.drafts)
      .map(([id, draft]) => [id, recoveredDraft(draft, practice.get(id)!, chapterId)]));
    // Older checkpoints contained only skippedIds. Recover their verified
    // edition when possible, never trust the stored list as proof of completion.
    const priorSeries = saved.priorSeries
      ? verifiedSeries(key, steps, saved.priorSeries.previous, saved.priorSeries.oldSteps)
      : saved.skippedIds?.length && typeof key !== 'string'
        ? verifiedSeries(key, steps, key.previous, key.oldSteps) : undefined;
    if (!priorSeries) {
      delete saved.priorSeries;
      delete saved.skippedIds;
    } else saved.priorSeries = priorSeries;
    return {...saved, drafts};
  } catch {
    // Invalid checkpoint or unavailable browser storage.
  }
}

export function firstUnansweredLessonStep(steps: readonly LessonStep[], receipts: LessonSession['receipts'], session = emptyLessonSession) {
  return steps.find(step => step.kind === 'practice' && lessonStepIncluded(step, session)
    && !session.deferredIds?.includes(step.id) && !Object.hasOwn(receipts, step.id))?.id;
}

export function shouldKeepLessonCheckpoint(steps: readonly LessonStep[], session: LessonSession, {
  attempts, savedReports, unconfirmedAttempts,
}: {
  attempts: ReadonlyMap<string, StudyEvidence>;
  savedReports: ReadonlySet<string>;
  unconfirmedAttempts: ReadonlySet<string>;
}) {
  const hasUnconfirmedAnswer = steps.some(step => step.kind === 'practice' &&
    (session.receipts[step.id] ? !attempts.has(step.id) || unconfirmedAttempts.has(step.id) : lessonStepIncluded(step, session)));
  return hasUnconfirmedAnswer || Object.entries(session.drafts).some(([id, draft]) =>
    draft.report?.trim() && !savedReports.has(id));
}

export function reconcileLessonSession(base: readonly LessonStep[], saved: LessonSession, journal: {
  chapterId: string;
  history: ReadonlyMap<string, StudyEvidence>;
  conflicts: ReadonlyMap<string, {evidence: StudyEvidence; reason: string}>;
  remote?: ReadonlyMap<string, StudyEvidence>;
  queuedEventIds?: ReadonlySet<string>;
  hasPending: boolean;
  pendingEventIds?: ReadonlySet<string>;
}) {
  const {chapterId, history, conflicts, remote, queuedEventIds, hasPending, pendingEventIds} = journal;
  const previousRepairs = lessonRepairs(base, saved.repairIds);
  const attempts = new Map<string, StudyEvidence>();
  const unconfirmedAttempts = new Set<string>();
  const savedReports = new Set<string>();
  const rejected = new Map<string, string>();
  let {drafts, receipts} = saved;
  for (const step of [...base, ...previousRepairs]) {
    if (step.kind !== 'practice') continue;
    const prepared = drafts[step.id]?.reportEvent;
    if (prepared) {
      const report = history.get(prepared.id) ?? remote?.get(prepared.id);
      // The snapshot and the receipt adapter may still include the optimistic queue.
      const reportPending = queuedEventIds?.has(prepared.id) || (pendingEventIds?.has(prepared.id) ?? hasPending);
      if (!reportPending && report?.action === 'review' && report.chapterVersion === DEEP_VERSION
        && report.chapterId === chapterId && report.targetId === step.exercise.id
        && report.at === prepared.at && report.answer === prepared.payload.answer) {
        savedReports.add(step.id);
      }
    }
    const id = receipts[step.id];
    if (!id) continue;

    const conflict = conflicts.get(id);
    const fromLookup = remote?.get(id);
    const queued = fromLookup ? queuedEventIds?.has(id) : (pendingEventIds?.has(id) ?? hasPending);
    const receipt = fromLookup ?? history.get(id);
    if (!conflict && matchesLessonReceipt(receipt, chapterId, step)) {
      attempts.set(step.id, receipt);
      if (queued) unconfirmedAttempts.add(step.id);
      if (!queued && isVisibleLessonStep(step) && Object.hasOwn(drafts, step.id) && !drafts[step.id].report?.trim() && !drafts[step.id].textOnly) {
        if (drafts === saved.drafts) drafts = {...drafts};
        delete drafts[step.id];
      }
    } else if (conflict || (!hasPending && (history.has(id) || remote))) {
      if (receipts === saved.receipts) receipts = {...receipts};
      delete receipts[step.id];
      rejected.set(step.id, conflict
        ? conflict.reason || 'Ответ отклонён сервером. Проверьте ответ и отправьте его снова.'
        : missingLessonAnswer);
      if (drafts === saved.drafts) drafts = {...drafts};
      if (conflict && !Object.hasOwn(drafts, step.id)) {
        drafts[step.id] = rejectedLessonDraft(step, conflict.evidence);
      } else {
        // Optimistic feedback for the lost attempt was already shown, so the retry is assisted.
        drafts[step.id] = {...(drafts[step.id] ?? emptyLessonDraft), retryAssisted: true};
      }
    }
  }

  const reachedThrough = saved.revisitId ? saved.index - 1 : saved.index;
  const frozen = previousRepairs.filter((step, position) =>
    base.length + position <= reachedThrough || Object.hasOwn(saved.receipts, step.id)
      || !isVisibleLessonStep(step) || saved.deferredIds?.includes(step.id) || Object.hasOwn(saved.drafts, step.id)
      || needsStudyRepair({status: attempts.get(step.exercise.id)?.status}));
  const repairIds = new Set(frozen.map(step => step.exercise.id));
  for (const step of base) {
    if (step.kind === 'practice' && lessonRepair(step, attempts.get(step.id)?.status)) {
      repairIds.add(step.exercise.id);
    }
  }
  const ids = [...repairIds];
  const steps = [...base, ...lessonRepairs(base, ids)];
  let reconciled = saved;
  if (saved.priorSeries) {
    const {oldSteps} = saved.priorSeries;
    const original = base.slice(0, oldSteps).filter(step => step.kind === 'practice');
    const revision = Math.max(1, ...original.map(step => step.exercise.practiceRevision ?? 1));
    const evidence = new Map(history);
    for (const [id, event] of remote ?? []) evidence.set(id, event);
    for (const id of conflicts.keys()) evidence.delete(id);
    for (const id of pendingEventIds ?? []) if (!remote?.has(id)) evidence.delete(id);
    for (const id of queuedEventIds ?? []) evidence.delete(id);
    const revisions = firstPracticeRevisions(chapterId, evidence.values(), DEEP_VERSION);
    const keepBoundary = original.length > 0 && original.every(step => {
      if ((revisions.get(step.id) ?? Infinity) <= revision) return true;
      // Defer this exact receipt until lookup/sync finishes. It still blocks
      // departure, and unrelated queued answers cannot close the old series.
      return receipts[step.id] && (!attempts.has(step.id) || unconfirmedAttempts.has(step.id));
    });
    const skipped = keepBoundary ? base.slice(oldSteps)
      .filter(step => replacement(step) && !receipts[step.id] && !drafts[step.id])
      .map(step => step.id) : [];
    if (skipped.length !== (saved.skippedIds?.length ?? 0) || skipped.some((id, i) => saved.skippedIds?.[i] !== id)) {
      reconciled = {...saved};
      if (skipped.length) reconciled.skippedIds = skipped;
      else delete reconciled.skippedIds;
    }
  }
  const cursor = resumeVisibleStep(steps, receipts === saved.receipts ? reconciled : {...reconciled, receipts});
  const atSummary = cursor.index >= base.length + previousRepairs.length || cursor.index >= steps.length;
  const revisitId = cursor.revisitId ?? (atSummary
    ? firstUnansweredLessonStep(steps.slice(0, cursor.index), receipts, cursor) : undefined);
  const unchanged = cursor === saved && drafts === saved.drafts && receipts === saved.receipts && revisitId === saved.revisitId
    && ids.length === saved.repairIds.length && ids.every((id, position) => id === saved.repairIds[position]);
  const session = unchanged ? saved : {...cursor, drafts, receipts, repairIds: ids, revisitId};
  return {session, steps, attempts, unconfirmedAttempts, rejected, savedReports};
}

export function saveLessonSession(scope: string | null, key: CheckpointKey, session?: LessonSession) {
  try {
    const current = typeof key === 'string' ? key : key.current;
    if (!session) {
      if (scope) window.sessionStorage.removeItem(current);
      else guestDrafts.delete(current);
    } else {
      const value = JSON.stringify(session);
      if (scope) window.sessionStorage.setItem(current, value);
      else guestDrafts.set(current, value);
    }
    // Keep the previous copy on quota errors. A completed or restarted lesson
    // must not reopen an earlier draft on the next visit.
    let prior = key;
    while (typeof prior !== 'string') {
      if (scope) window.sessionStorage.removeItem(prior.previous);
      else guestDrafts.delete(prior.previous);
      prior = prior.ancestor ?? prior.previous;
    }
  } catch {
    // As in PracticeRun, storage failure does not interrupt the current run.
  }
}

function archiveKey(scope: string | null, chapterId: string) {
  return `romana-lesson-archive-v1:${JSON.stringify([scope, chapterId])}`;
}

/** Unsent work on withdrawn questions is separate from the next lesson's cursor. */
export function readArchivedLessonDrafts(scope: string | null, chapterId: string, base: readonly LessonStep[]) {
  const drafts: LessonSession['drafts'] = {};
  try {
    const key = archiveKey(scope, chapterId);
    const raw = scope ? window.sessionStorage.getItem(key) : guestDrafts.get(key);
    if (!raw || raw.length > 100_000 + base.length * 2 * 74_000) return drafts;
    const saved: unknown = JSON.parse(raw);
    if (!record(saved)) return drafts;
    for (const step of base) {
      if (step.kind !== 'practice' || step.repair || isVisibleLessonStep(step)) continue;
      for (const id of [step.id, step.id + ':repair']) {
        if (Object.hasOwn(saved, id)) drafts[id] = recoveredDraft(saved[id], {...step, id}, chapterId);
      }
    }
  } catch {
    // The active checkpoint is independent of the archive.
  }
  return drafts;
}

/** Call on confirmed departure only. An explicit restart still clears the checkpoint. */
export function finishLessonSession(scope: string | null, key: CheckpointKey, chapterId: string,
  steps: readonly LessonStep[], session: LessonSession) {
  const hidden = steps.filter(step => step.kind === 'practice' && !isVisibleLessonStep(step) && session.drafts[step.id]);
  if (hidden.length) {
    const archive = readArchivedLessonDrafts(scope, chapterId, steps);
    for (const step of hidden) archive[step.id] = session.drafts[step.id];
    try {
      const target = archiveKey(scope, chapterId);
      const value = JSON.stringify(archive);
      if (scope) window.sessionStorage.setItem(target, value);
      else guestDrafts.set(target, value);
    } catch {
      // Keep the checkpoint if the archive cannot be written.
      return;
    }
  }
  saveLessonSession(scope, key);
}

export function lessonResults(steps: readonly LessonStep[], attempts: ReadonlyMap<string, StudyEvidence>,
  unconfirmedAttempts: ReadonlySet<string>, context?: {chapter: DeepChapter; history: readonly StudyEvidence[]; runHelp?: LessonSession['runHelp']}) {
  // Восстановленных квитанций может ещё не быть в снимке. Прогресс главы
  // объединяет контакты по ID и учитывает их в порядке времени события.
  const effective = context?.chapter.profile === 'phrase'
    ? new Map(chapterProgress(context.chapter, [...context.history, ...attempts.values()]).attempts
      .map(attempt => [attempt.id, attempt]))
    : undefined;
  let firstRight = 0;
  let total = 0;
  let pending = 0;
  for (const step of steps) {
    if (step.kind !== 'practice' || step.repair || !isVisibleLessonStep(step) || unconfirmedAttempts.has(step.id)) continue;
    const receipt = attempts.get(step.id);
    if (receipt?.status === 'pending') {
      pending++;
    } else if (receipt && (receipt.status === 'correct' || needsStudyRepair(receipt))) {
      total++;
      const flags = (receipt.rules ?? 0) >= 7 ? effective?.get(receipt.id) ?? receipt : receipt;
      // Respect the journal for legacy receipts and assistance reported only by the server.
      const assisted = context?.runHelp?.[receipt.id] ?? flags.assisted;
      if (receipt.status === 'correct' && assisted === false) firstRight++;
    }
  }
  return {firstRight, total, pending};
}
