import {DEEP_VERSION} from './deep-grading.ts';
import type {StudyEvidence} from './deep-types.ts';
import {orderedOptions} from './exercise-order.ts';
import {lessonRepair, type LessonStep} from './lesson-steps.ts';
import {needsStudyRepair} from './study-session-core.ts';

const maxIdleMs = 7 * 86_400_000;
type PracticeStep = Extract<LessonStep, {kind: 'practice'}>;
export type LessonDraft = {stepId: string; answer: string; selected: number[]; hint: boolean; languageHelp: boolean};
export type LessonSession = {
  updatedAt: number;
  index: number;
  choiceSeed: number;
  view?: StudyEvidence;
  read?: StudyEvidence;
  draft: LessonDraft;
  attempts: Record<string, StudyEvidence>;
  confirmedIds: string[];
  rejectedIds?: string[];
};

type Checkpoint = LessonSession & {repairIds: string[]};
type CheckpointReceipt = StudyEvidence & {courseVersion?: unknown; rules?: unknown};
const checkpoints = new Map<string, {saved: Checkpoint; persisted: boolean}>();
export const emptyLessonDraft: LessonDraft = {stepId: '', answer: '', selected: [], hint: false, languageHelp: false};

export function rejectedLessonDraft(step: PracticeStep, receipt: StudyEvidence): LessonDraft {
  const answer = receipt.answer ?? '';
  const selected: number[] = [];
  if (step.choices) {
    const choice = step.choices.indexOf(answer);
    if (choice !== -1) selected.push(choice);
  } else if (step.exercise.tokens) {
    const tokens = orderedOptions(step.exercise.tokens, step.id);
    let rest = answer;
    while (rest) {
      const index = tokens.findIndex((token, position) =>
        !selected.includes(position) && (rest === token || rest.startsWith(token + ' ')));
      if (index === -1) break;
      selected.push(index);
      rest = rest.slice(tokens[index].length).trimStart();
    }
  }
  return {...emptyLessonDraft, stepId: step.id, answer, selected};
}

export function lessonStorageKey(accountScope: string | null, chapterId: string, bundle: object) {
  const content = JSON.stringify(bundle);
  let hash = 2166136261;
  for (let i = 0; i < content.length; i++) hash = Math.imul(hash ^ content.charCodeAt(i), 16777619);
  return `romana-lesson-v1:${JSON.stringify([accountScope, chapterId, (hash >>> 0).toString(16), content.length])}`;
}

export function matchesLessonReceipt(evidence: StudyEvidence, chapterId: string, step: PracticeStep) {
  return evidence.action === 'attempt' && evidence.chapterVersion === DEEP_VERSION && evidence.chapterId === chapterId
    && evidence.exerciseId === step.exercise.id && evidence.mode === 'practice';
}

const baseFields = ['id', 'at', 'chapterId', 'chapterVersion', 'action', 'assisted', 'skill', 'courseVersion'];
const attemptFields = new Set([...baseFields, 'answer', 'exerciseId', 'objectiveId', 'familyId', 'mode', 'status', 'canonical',
  'practiceRevision', 'studyIntent', 'reassessment', 'novel', 'rules']);
const openingFields = new Set([...baseFields, 'viewIntent']);
const skills = new Set(['grammar', 'reading', 'listening', 'writing', 'speaking']);
const grades = new Set(['correct', 'spelling', 'incorrect', 'pending']);

function validReceipt(receipt: CheckpointReceipt, chapterId: string, fields: ReadonlySet<string>) {
  return receipt && typeof receipt === 'object' && Object.keys(receipt).every(key => fields.has(key))
    && typeof receipt.id === 'string' && /^[a-zA-Z0-9_.:-]{1,100}$/.test(receipt.id)
    && typeof receipt.at === 'string' && Number.isFinite(Date.parse(receipt.at))
    && receipt.chapterId === chapterId && receipt.chapterVersion === DEEP_VERSION
    && typeof receipt.assisted === 'boolean' && skills.has(receipt.skill)
    && (receipt.courseVersion === undefined || typeof receipt.courseVersion === 'string');
}

function validOpening(receipt: StudyEvidence, chapterId: string, action: 'view' | 'read') {
  return validReceipt(receipt, chapterId, openingFields) && receipt.action === action && receipt.viewIntent === 'study';
}

function validAttempt(receipt: CheckpointReceipt, chapterId: string, step: PracticeStep) {
  return validReceipt(receipt, chapterId, attemptFields) && matchesLessonReceipt(receipt, chapterId, step)
    && typeof receipt.answer === 'string' && Boolean(receipt.answer.trim()) && receipt.answer.length <= 4000
    && receipt.objectiveId === step.exercise.objectiveId && receipt.familyId === step.exercise.familyId
    && receipt.status !== undefined && grades.has(receipt.status)
    && (receipt.canonical === undefined || typeof receipt.canonical === 'string')
    && (receipt.practiceRevision === undefined || Number.isSafeInteger(receipt.practiceRevision) && receipt.practiceRevision > 0)
    && (receipt.studyIntent === undefined || receipt.studyIntent === 'review')
    && (receipt.reassessment === undefined || typeof receipt.reassessment === 'boolean')
    && (receipt.rules === undefined || typeof receipt.rules === 'number' && Number.isSafeInteger(receipt.rules) && receipt.rules > 0)
    && typeof receipt.novel === 'boolean';
}

function validDraft(draft: LessonDraft, step: LessonStep | undefined) {
  if (!draft || typeof draft.stepId !== 'string' || typeof draft.answer !== 'string' || draft.answer.length > 4000
    || !Array.isArray(draft.selected) || new Set(draft.selected).size !== draft.selected.length
    || typeof draft.hint !== 'boolean' || typeof draft.languageHelp !== 'boolean') return false;
  if (!draft.stepId) return !draft.answer && !draft.selected.length && !draft.hint && !draft.languageHelp;
  if (step?.kind !== 'practice' || draft.stepId !== step.id) return false;
  const optionCount = step.choices?.length ?? step.exercise.tokens?.length ?? 0;
  return (!step.choices || draft.selected.length <= 1)
    && draft.selected.every(index => Number.isInteger(index) && index >= 0 && index < optionCount);
}

export function readLessonSession(key: string, chapterId: string, steps: readonly LessonStep[], now = Date.now()): LessonSession | undefined {
  if (typeof window === 'undefined') return;
  const cached = checkpoints.get(key);
  try {
    let saved = cached?.saved;
    if (!cached || cached.persisted) {
      try {
        const raw = window.sessionStorage.getItem(key);
        if (!raw || raw.length > 1_000_000) return;
        saved = JSON.parse(raw) as Checkpoint;
      } catch (error) {
        if (error instanceof SyntaxError) return;
      }
    }
    if (!saved || !Number.isFinite(saved.updatedAt) || saved.updatedAt > now + 60_000 || now - saved.updatedAt > maxIdleMs
      || !Number.isSafeInteger(saved.choiceSeed) || saved.choiceSeed < 0 ||
      (saved.view !== undefined && !validOpening(saved.view, chapterId, 'view')) ||
      (saved.read !== undefined && !validOpening(saved.read, chapterId, 'read'))) return;
    const practice = new Map(steps.filter(step => step.kind === 'practice').map(step => [step.id, step]));
    if (!saved.attempts || typeof saved.attempts !== 'object' || Array.isArray(saved.attempts)
      || Object.entries(saved.attempts).some(([id, receipt]) => {
        const step = practice.get(id.replace(/:repair$/, ''));
        return !step || !validAttempt(receipt, chapterId, step);
      })) return;
    const ids = new Set(Object.values(saved.attempts).map(receipt => receipt.id));
    if (ids.size !== Object.keys(saved.attempts).length) return;
    for (const receipt of [saved.view, saved.read]) {
      if (!receipt) continue;
      if (ids.has(receipt.id)) return;
      ids.add(receipt.id);
    }
    const attemptIds = new Set(Object.values(saved.attempts).map(receipt => receipt.id));
    const rejectedIds = saved.rejectedIds === undefined ? [] : saved.rejectedIds;
    if (!Array.isArray(rejectedIds) || new Set(rejectedIds).size !== rejectedIds.length || rejectedIds.some(id => !attemptIds.has(id))
      || !Array.isArray(saved.confirmedIds) || new Set(saved.confirmedIds).size !== saved.confirmedIds.length
      || saved.confirmedIds.some(id => !attemptIds.has(id) || rejectedIds.includes(id))) return;
    const repairs = lessonRepairs(steps, saved.attempts);
    if (!Array.isArray(saved.repairIds) || saved.repairIds.length !== repairs.length
      || repairs.some((repair, index) => saved.repairIds[index] !== repair.id || !saved.attempts[repair.exercise.id])) return;
    const queue = [...steps, ...repairs];
    if (!Number.isInteger(saved.index) || saved.index < 0 || saved.index > queue.length
      || queue.slice(0, saved.index).some(step => step.kind === 'practice'
        && (!saved.attempts[step.id] || rejectedIds.includes(saved.attempts[step.id].id)))
      || !validDraft(saved.draft, queue[saved.index])) return;
    return saved;
  } catch {
    // Invalid or obsolete checkpoint.
  }
}

export function saveLessonSession(key: string, session: LessonSession, repairs: readonly PracticeStep[]) {
  const saved: Checkpoint = {...session, repairIds: repairs.map(step => step.id)};
  const cached = {saved, persisted: false};
  checkpoints.set(key, cached);
  try {
    window.sessionStorage.setItem(key, JSON.stringify(saved));
    cached.persisted = true;
  } catch {
    // The memory checkpoint still prevents resubmission after a remount.
  }
}

export function clearLessonSession(key: string) {
  try {
    window.sessionStorage.removeItem(key);
    checkpoints.delete(key);
  } catch {
    // Keep the completed checkpoint if storage could not be cleared.
  }
}

export function lessonRepairs(steps: readonly LessonStep[], attempts: Record<string, StudyEvidence>): PracticeStep[] {
  const completed = Object.keys(attempts).filter(id => id.endsWith(':repair'));
  const repairSteps = new Map<string, PracticeStep>();
  for (const step of steps) {
    if (step.kind !== 'practice') continue;
    const id = `${step.id}:repair`;
    // Keep submitted repairs in place if the first-pass receipt changes afterward.
    const repair = attempts[id] ? {...step, id, repair: true} : lessonRepair(step, attempts[step.id]?.status);
    if (repair) repairSteps.set(id, repair);
  }
  return [...completed.map(id => repairSteps.get(id)!), ...[...repairSteps.values()].filter(step => !attempts[step.id])];
}

export function recoverLessonAttempt(session: LessonSession, chapterId: string, steps: readonly LessonStep[],
  history: readonly StudyEvidence[], conflicts: ReadonlyMap<string, string>): LessonSession {
  if (!session.view) {
    const view = history.findLast(event => Date.parse(event.at) <= session.updatedAt && validOpening(event, chapterId, 'view'));
    if (view) session = {...session, view};
  }
  const step = [...steps, ...lessonRepairs(steps, session.attempts)][session.index];
  if (step?.kind !== 'practice') return session;
  const previous = session.attempts[step.id];
  if (previous && !session.rejectedIds?.includes(previous.id) && !conflicts.has(previous.id)) return session;
  const used = new Set(Object.values(session.attempts).map(receipt => receipt.id));
  const receipt = history.findLast(event => !used.has(event.id) && !conflicts.has(event.id)
    && Date.parse(event.at) > session.updatedAt && validAttempt(event, chapterId, step));
  if (!receipt) return session;
  return {...session, attempts: {...session.attempts, [step.id]: receipt},
    draft: session.draft.answer === receipt.answer ? session.draft : emptyLessonDraft,
    confirmedIds: session.confirmedIds.filter(id => id !== previous?.id),
    rejectedIds: session.rejectedIds?.filter(id => id !== previous?.id)};
}

export function resolveLessonSession(session: LessonSession, chapterId: string, base: readonly LessonStep[],
  history: ReadonlyMap<string, StudyEvidence>, retrieved: Record<string, StudyEvidence>,
  conflicts: ReadonlyMap<string, string>, hasPending: boolean): LessonSession {
  const attempts = {...session.attempts};
  const confirmed = new Set(session.confirmedIds);
  const rejected = new Set(session.rejectedIds);
  const practice = new Map(base.filter(step => step.kind === 'practice').map(step => [step.id, step]));
  let changed = false;
  for (const [stepId, receipt] of Object.entries(attempts)) {
    if (conflicts.has(receipt.id) && !rejected.has(receipt.id)) {
      rejected.add(receipt.id);
      confirmed.delete(receipt.id);
      changed = true;
    }
    if (rejected.has(receipt.id)) continue;
    const step = practice.get(stepId.replace(/:repair$/, ''));
    const accepted = history.get(receipt.id) ?? retrieved[receipt.id];
    if (step && accepted && validAttempt(accepted, chapterId, step)) {
      // A snapshot copy can be referentially different with the same stored grade.
      if (Object.keys(accepted).length !== Object.keys(receipt).length
        || Object.entries(accepted).some(([key, value]) => receipt[key as keyof StudyEvidence] !== value)) {
        attempts[stepId] = accepted;
        changed = true;
      }
      if (!hasPending && !confirmed.has(receipt.id)) {
        confirmed.add(receipt.id);
        changed = true;
      }
    }
  }
  if (!changed) return session;
  const queue = [...base, ...lessonRepairs(base, attempts)];
  const retry = queue.findIndex(step => rejected.has(attempts[step.id]?.id));
  const index = Math.min(retry < 0 ? queue.length : retry, session.index);
  return {...session, index, attempts, confirmedIds: [...confirmed], rejectedIds: [...rejected],
    draft: index === session.index && (!session.draft.stepId || session.draft.stepId === queue[index]?.id)
      ? session.draft : emptyLessonDraft};
}

export function lessonResults(steps: readonly LessonStep[], attempts: Record<string, StudyEvidence>, confirmed: ReadonlySet<string>) {
  let firstRight = 0;
  let total = 0;
  let pending = 0;
  for (const step of steps) {
    if (step.kind !== 'practice' || step.repair) continue;
    const receipt = attempts[step.id];
    if (receipt?.status === 'pending') {
      pending++;
    } else if (receipt && confirmed.has(receipt.id) && (receipt.status === 'correct' || needsStudyRepair(receipt))) {
      total++;
      if (receipt.status === 'correct' && receipt.novel === true && receipt.assisted === false) firstRight++;
    }
  }
  return {firstRight, total, pending};
}
