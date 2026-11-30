/*
 * Известные ограничения
 * Как в PracticeRun, вкладки работают независимо, а сбой или переполнение
 * хранилища может привести к повторной отправке после открытия.
 * Как в DeepCourse, отклонённые view/read не отправляются повторно автоматически,
 * а две вкладки могут одновременно отметить главу прочитанной.
 */
import {DEEP_VERSION} from './deep-grading.ts';
import type {StudyEvidence} from './deep-types.ts';
import {orderedOptions} from './exercise-order.ts';
import type {LessonStep} from './lesson-steps.ts';
import {needsStudyRepair} from './study-session-core.ts';

type PracticeStep = Extract<LessonStep, {kind: 'practice'}>;
export type LessonDraft = {
  answer: string;
  selected: number[];
  hint: boolean;
  languageHelp: boolean;
  retryAssisted?: boolean;
};
export type LessonSession = {
  index: number;
  draft: LessonDraft;
  receipts: Record<string, string>;
  repairIds: string[];
};

const guestDrafts = new Map<string, string>();
const eventId = /^[a-zA-Z0-9_.:-]{1,100}$/;
export const emptyLessonDraft: LessonDraft = {answer: '', selected: [], hint: false, languageHelp: false};
export const emptyLessonSession: LessonSession = {index: 0, draft: emptyLessonDraft, receipts: {}, repairIds: []};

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
  return {...emptyLessonDraft, answer, selected, retryAssisted: receipt.assisted};
}

export function lessonStorageKey(accountScope: string | null, chapterId: string, bundle: object) {
  const content = JSON.stringify(bundle);
  let hash = 2166136261;
  for (let i = 0; i < content.length; i++) hash = Math.imul(hash ^ content.charCodeAt(i), 16777619);
  return `romana-lesson-v2:${JSON.stringify([accountScope, chapterId, (hash >>> 0).toString(16), content.length])}`;
}

export function matchesLessonReceipt(evidence: StudyEvidence | undefined, chapterId: string, step: PracticeStep): evidence is StudyEvidence {
  return evidence?.action === 'attempt' && evidence.chapterVersion === DEEP_VERSION && evidence.chapterId === chapterId
    && evidence.exerciseId === step.exercise.id && evidence.mode === 'practice'
    && evidence.status !== undefined && evidence.status !== 'submitted';
}

function record(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function validDraft(draft: LessonDraft, step: LessonStep | undefined) {
  if (!record(draft) || Object.keys(draft).some(key => !['answer', 'selected', 'hint', 'languageHelp', 'retryAssisted'].includes(key))
    || typeof draft.answer !== 'string' || draft.answer.length > 4000
    || !Array.isArray(draft.selected) || new Set(draft.selected).size !== draft.selected.length
    || typeof draft.hint !== 'boolean' || typeof draft.languageHelp !== 'boolean'
    || (draft.retryAssisted !== undefined && typeof draft.retryAssisted !== 'boolean')) return false;
  if (step?.kind !== 'practice') return !draft.answer && !draft.selected.length && !draft.hint && !draft.languageHelp && !draft.retryAssisted;
  const options = step.choices ?? (step.exercise.tokens && orderedOptions(step.exercise.tokens, step.id)) ?? [];
  if (!options.length) return !draft.selected.length;
  return (!step.choices || draft.selected.length <= 1)
    && draft.selected.every(index => Number.isInteger(index) && index >= 0 && index < options.length)
    && draft.answer === draft.selected.map(index => options[index]).join(' ');
}

export function lessonRepairs(steps: readonly LessonStep[], ids: readonly string[]): PracticeStep[] {
  const practice = new Map(steps.filter(step => step.kind === 'practice').map(step => [step.exercise.id, step]));
  return ids.map(id => ({...practice.get(id)!, id: `${id}:repair`, repair: true}));
}

export function readLessonSession(scope: string | null, key: string, steps: readonly LessonStep[]): LessonSession | undefined {
  try {
    const raw = scope ? window.sessionStorage.getItem(key) : guestDrafts.get(key);
    if (!raw || raw.length > 100_000) return;
    const saved = JSON.parse(raw) as LessonSession;
    if (!record(saved) || Object.keys(saved).length !== 4 || !Array.isArray(saved.repairIds)
      || new Set(saved.repairIds).size !== saved.repairIds.length || !record(saved.receipts)) return;
    const exerciseIds = new Set(steps.flatMap(step => step.kind === 'practice' ? [step.exercise.id] : []));
    if (saved.repairIds.some(id => !exerciseIds.has(id))) return;
    const queue = [...steps, ...lessonRepairs(steps, saved.repairIds)];
    const practiceIds = new Set(queue.flatMap(step => step.kind === 'practice' ? [step.id] : []));
    const receipts = Object.entries(saved.receipts);
    if (!Number.isInteger(saved.index) || saved.index < 0 || saved.index > queue.length
      || receipts.some(([id, receipt]) => !practiceIds.has(id) || typeof receipt !== 'string' || !eventId.test(receipt))
      || new Set(receipts.map(([, receipt]) => receipt)).size !== receipts.length
      || queue.slice(0, saved.index).some(step => step.kind === 'practice' && !Object.hasOwn(saved.receipts, step.id))
      || !validDraft(saved.draft, queue[saved.index])) return;
    return saved;
  } catch {
    // Invalid checkpoint or unavailable browser storage.
  }
}

export function saveLessonSession(scope: string | null, key: string, session?: LessonSession) {
  try {
    if (!session) {
      if (scope) window.sessionStorage.removeItem(key);
      else guestDrafts.delete(key);
    } else {
      const value = JSON.stringify(session);
      if (scope) window.sessionStorage.setItem(key, value);
      else guestDrafts.set(key, value);
    }
  } catch {
    // As in PracticeRun, storage failure does not interrupt the current run.
  }
}

export function lessonResults(steps: readonly LessonStep[], attempts: ReadonlyMap<string, StudyEvidence>, hasPending: boolean) {
  let firstRight = 0;
  let total = 0;
  let pending = 0;
  for (const step of steps) {
    if (step.kind !== 'practice') continue;
    const receipt = attempts.get(step.id);
    if (receipt?.status === 'pending') {
      pending++;
    } else if (!hasPending && receipt && (receipt.status === 'correct' || needsStudyRepair(receipt))) {
      total++;
      if (receipt.status === 'correct' && receipt.novel === true && receipt.assisted === false) firstRight++;
    }
  }
  return {firstRight, total, pending};
}
