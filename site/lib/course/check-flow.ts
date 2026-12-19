import type {DeepChapter, DeepExercise, StudyEvidence} from './deep-types.ts';
import {retentionAccess, retentionSeries, controlSeries} from './deep-progress.ts';
import {studyAnswerFeedback} from './deep-grading.ts';
import type {PracticeDraft} from './practice-draft.ts';
import {familiarWait} from './retention-schedule.ts';

const replyMeanings: Readonly<Record<string, string>> = {
  'G.A0.09.control.01': 'Доброе утро, Мария!',
  'G.A0.10.control.01': 'Не знаю.',
  'G.A0.11.control.01': 'У меня нет карты.',
  'G.A0.12.control.01': 'Сколько всего выходит?',
  'G.A0.13.control.01': 'Квартира пять.',
  'G.A0.14.control.01': 'Как вас зовут?',
  'G.A0.15.control.01': 'Трамвай идёт до вокзала?',
  'G.A0.16.control.01': 'Один кофе с молоком, пожалуйста.',
  'G.A0.17.control.01': 'Сейчас пять часов.',
  'G.A0.18.control.01': 'Мне лучше.',
  'G.A0.19.control.01': 'Домофон не работает.',
  'G.A0.20.control.01': 'Сейчас я вас хорошо слышу.',
};

export function checkReplyMeaning(item: DeepExercise, mode: DeepExercise['mode']) {
  if (mode !== 'practice' && item.template === 'T2') return replyMeanings[item.id];
}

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

export function checkChoices(item: DeepExercise, mode: DeepExercise['mode'], answer: string) {
  if (item.kind !== 'choice' || !item.choices?.length) return;
  if (mode !== 'practice') return;
  // Keep partial answers in old keyboard drafts editable.
  if (!answer || item.choices.includes(answer)) return item.choices;
}

export function writtenAlternatives(item: DeepExercise, mode: DeepExercise['mode']) {
  if (mode === 'practice' || item.kind !== 'choice' || !item.choices?.length
    || item.template === 'T2' || item.id.startsWith('G.A0.')) return;
  const prompt = item.prompt;
  // An incomplete list could make a distractor look like the only possible answer.
  return item.choices.every(choice => prompt.includes(choice)) ? [] : item.choices;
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
