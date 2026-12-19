import type {DeepChapter, DeepExercise, StudyEvidence} from './deep-types.ts';
import {retentionAccess, retentionSeries, controlSeries} from './deep-progress.ts';
import {studyAnswerFeedback} from './deep-grading.ts';
import type {PracticeDraft} from './practice-draft.ts';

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
