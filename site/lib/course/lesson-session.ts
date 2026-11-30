import {DEEP_VERSION} from './deep-grading.ts';
import type {StudyEvidence} from './deep-types.ts';
import {lessonRepair, type LessonStep} from './lesson-steps.ts';
import {needsStudyRepair} from './study-session-core.ts';

const maxIdleMs = 7 * 86_400_000;
type PracticeStep = Extract<LessonStep, {kind: 'practice'}>;
export type LessonDraft = {stepId: string; answer: string; selected: number[]; hint: boolean; languageHelp: boolean};
export type LessonSession = {
  updatedAt: number;
  index: number;
  choiceSeed: number;
  startXp: number;
  draft: LessonDraft;
  attempts: Record<string, StudyEvidence>;
  confirmedIds: string[];
};

export const emptyLessonDraft: LessonDraft = {stepId: '', answer: '', selected: [], hint: false, languageHelp: false};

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

export function readLessonSession(key: string, chapterId: string, steps: readonly LessonStep[], now = Date.now()): LessonSession | undefined {
  try {
    const raw = window.sessionStorage.getItem(key);
    if (!raw || raw.length > 1_000_000) return;
    const saved = JSON.parse(raw) as LessonSession & {repairIds: string[]};
    if (!Number.isFinite(saved.updatedAt) || saved.updatedAt > now + 60_000 || now - saved.updatedAt > maxIdleMs
      || !Number.isSafeInteger(saved.choiceSeed) || saved.choiceSeed < 0 || !Number.isFinite(saved.startXp)) return;
    if (!Array.isArray(saved.repairIds) || new Set(saved.repairIds).size !== saved.repairIds.length
      || !Number.isInteger(saved.index) || saved.index < 0 || saved.index > steps.length + saved.repairIds.length) return;
    const practice = new Map(steps.filter(step => step.kind === 'practice').map(step => [step.id, step]));
    const repairs = new Map([...practice.values()].map(step => [`${step.id}:repair`, step]));
    if (saved.repairIds.some(id => !repairs.has(id))) return;
    if (!saved.attempts || typeof saved.attempts !== 'object' || Array.isArray(saved.attempts)
      || Object.entries(saved.attempts).some(([id, receipt]) => {
        const step = practice.get(id) ?? repairs.get(id);
        return !step || !receipt || typeof receipt.id !== 'string' || !/^[a-zA-Z0-9_.:-]{1,100}$/.test(receipt.id)
          || typeof receipt.answer !== 'string' || !receipt.answer.trim() || receipt.answer.length > 4000
          || !matchesLessonReceipt(receipt, chapterId, step);
      })) return;
    const ids = new Set(Object.values(saved.attempts).map(receipt => receipt.id));
    if (ids.size !== Object.keys(saved.attempts).length || !Array.isArray(saved.confirmedIds)
      || saved.confirmedIds.some(id => !ids.has(id))) return;
    const draft = saved.draft;
    const stepId = steps[saved.index]?.id ?? saved.repairIds[saved.index - steps.length];
    if (!draft || (draft.stepId && draft.stepId !== stepId) || typeof draft.answer !== 'string' || draft.answer.length > 4000
      || !Array.isArray(draft.selected) || draft.selected.some(index => !Number.isInteger(index) || index < 0)
      || typeof draft.hint !== 'boolean' || typeof draft.languageHelp !== 'boolean') return;
    return saved;
  } catch {
    // Storage can be blocked or contain an obsolete checkpoint.
  }
}

export function saveLessonSession(key: string, session: LessonSession, repairs: readonly PracticeStep[]) {
  try {
    window.sessionStorage.setItem(key, JSON.stringify({...session, repairIds: repairs.map(step => step.id)}));
  } catch {
    // The current lesson can still be completed in memory.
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
