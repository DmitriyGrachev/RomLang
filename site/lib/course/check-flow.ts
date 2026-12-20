import type {DeepChapter, DeepExercise, StudyEvidence} from './deep-types.ts';
import {retentionAccess, retentionSeries, controlSeries} from './deep-progress.ts';
import {studyAnswerFeedback} from './deep-grading.ts';
import type {PracticeDraft} from './practice-draft.ts';
import {familiarWait} from './retention-schedule.ts';

// Only the submission made on this screen may reveal feedback automatically.
export function needsSavedReview(item: DeepExercise, receipt: StudyEvidence, liveId: string, now: number) {
  return item.mode !== 'practice' && (receipt.id !== liveId || now >= Date.parse(receipt.at) + familiarWait);
}

export function checkRoute(id: string, legacy = false) {
  const [, requested, objectiveId] = id.split('~');
  return {
    requested: requested || (legacy ? 'practice' : undefined),
    objectiveId,
    draftKey: (mode: DeepExercise['mode']) => requested || legacy ? id : id + '~' + mode,
  };
}

/** These tasks list one of several possible replies, so typing would fail right answers. */
export function checkChoices(item: DeepExercise, answer: string, answered: boolean) {
  if (item.kind !== 'choice' || !item.choices?.length) return;
  // One earlier version asked to type the reply. Show such an answer as it was given.
  if (answered && !item.choices.includes(answer)) return;
  return item.choices;
}

export function awaitingCheck(scope: string | null, id: string, pending: ReadonlySet<string> | undefined,
  hasPending: boolean) {
  return scope !== null && !!id && (pending?.has(id) ?? hasPending);
}

export function completedReceipts(draft: PracticeDraft) {
  const ids = draft.runReceipts ?? [];
  return draft.receipt && !ids.includes(draft.receipt) ? [...ids, draft.receipt] : ids;
}

export function nextCheckExample(chapter: DeepChapter, item: DeepExercise, history: StudyEvidence[], now: number) {
  return retentionSeries(chapter, history, now).find(candidate => candidate.id !== item.id
    && candidate.objectiveId === item.objectiveId && retentionAccess(chapter, candidate, history, now).available);
}

export function previousCheck(chapter: DeepChapter, history: StudyEvidence[], id?: string) {
  if (!id) return;
  const receipt = history.find(e => e.id === id && e.action === 'attempt' && e.chapterId === chapter.id);
  if (!receipt?.status || receipt.status === 'submitted') return;
  const item = chapter.exercises.find(e => e.id === receipt.exerciseId);
  if (item) return {item, receipt, ...studyAnswerFeedback(receipt.answer ?? '', item, receipt)};
}

export function checkMode(chapter: DeepChapter, history: StudyEvidence[], now: number,
  requested?: string, objectiveId?: string): DeepExercise['mode'] {
  if (requested === 'practice' || requested === 'control' || requested === 'retention') return requested;
  const includes = (item: DeepExercise) => !objectiveId || item.objectiveId === objectiveId;
  if (retentionSeries(chapter, history, now).some(includes)) return 'retention';
  if (controlSeries(chapter, history, now).some(item =>
    includes(item) && retentionAccess(chapter, item, history, now).available)) return 'control';
  return 'practice';
}

export function checkFeedback(item: DeepExercise, draft: PracticeDraft, history: StudyEvidence[],
  chapterId: string, pending: boolean) {
  if (pending || !draft.receipt) return;
  const receipt = history.find(event => event.id === draft.receipt && event.action === 'attempt'
    && event.chapterId === chapterId && event.exerciseId === item.id && event.answer === draft.answer);
  if (!receipt?.status || receipt.status === 'submitted') return;
  return {receipt, ...studyAnswerFeedback(draft.answer, item, receipt)};
}

export function checkSummary(history: StudyEvidence[], receipts: readonly string[]) {
  const ids = new Set(receipts);
  const answers = history.filter(e => ids.has(e.id) && e.action === 'attempt');
  const correct = answers.filter(e => e.status === 'correct');
  return {
    total: answers.length,
    correct: correct.length,
    pending: answers.filter(e => e.status === 'pending').length,
    training: answers.filter(e => e.assisted || e.intent === 'training' || e.mode === 'practice').length,
  };
}
