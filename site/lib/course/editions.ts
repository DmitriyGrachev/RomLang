import type {DeepChapter, DeepExercise, StudyEvidence} from './deep-types.ts';
import {studyAnswerFeedback} from './deep-grading.ts';
import {writingAssignment} from './deep-writing.ts';

type Chapter = Pick<DeepChapter, 'id' | 'editionIndex'>;
type ProductiveSkill = 'writing' | 'speaking';
type Scenario = 'main' | 'transfer';
type ExerciseText = Pick<DeepExercise, 'prompt' | 'context' | 'choices' | 'translation' | 'answers' | 'explanation'>;
type ProductiveTask = ReturnType<typeof writingAssignment> | DeepChapter['speaking'];

export type ChapterEditions = {
  exercises: Record<string, {since: number; previous: ExerciseText}>;
  productive: Record<string, {edition: number; previous: ProductiveTask}>;
};

export const previousEditionNote = 'Ответ дан на прежнюю редакцию задания';
export const draftEditionNote = 'Задание изменилось. Черновик прежней редакции не перенесён.';

export function previousExercise(chapter: Chapter, id: string, rules: unknown) {
  const since = chapter.editionIndex?.[id];
  return since !== undefined && (rules === undefined || (typeof rules === 'number' && Number.isInteger(rules) && rules >= 1 && rules < since));
}

export function attemptReview(item: DeepExercise, receipt: StudyEvidence, editions?: ChapterEditions) {
  const entry = editions?.exercises[item.id];
  const old = entry && (receipt.rules ?? 0) < entry.since;
  // Optional fields absent in the original must not leak in from the revised task.
  const exercise = old
    ? {...item, context: undefined, translation: undefined, choices: undefined, ...entry.previous}
    : item;
  return {
    exercise,
    note: old ? previousEditionNote : undefined,
    result: studyAnswerFeedback(receipt.answer ?? '', exercise, receipt),
  };
}

function taskKey(chapter: Chapter, skill: ProductiveSkill, scenario: Scenario) {
  return chapter.id + (skill === 'speaking' ? '.speaking' : '.writing.' + scenario);
}

export function productiveEdition(chapter: Chapter, skill: ProductiveSkill, scenario: Scenario) {
  return chapter.editionIndex?.[taskKey(chapter, skill, scenario)] ?? 1;
}

export function previousWork(chapter: Chapter, work: StudyEvidence) {
  return (work.edition ?? 1) < productiveEdition(chapter, work.skill === 'speaking' ? 'speaking' : 'writing', work.scenario ?? 'main');
}

export function workTask(chapter: DeepChapter, work: StudyEvidence, editions?: ChapterEditions) {
  const scenario = work.scenario ?? 'main';
  const speaking = work.skill === 'speaking';
  if (!previousWork(chapter, work)) return speaking ? chapter.speaking : writingAssignment(chapter, scenario);
  return editions?.productive[taskKey(chapter, speaking ? 'speaking' : 'writing', scenario)]?.previous;
}

export function writingDraft(chapter: DeepChapter, history: StudyEvidence[], scenario: Scenario) {
  return history.findLast(e => e.chapterId === chapter.id && e.skill === 'writing'
    && (e.action === 'draft' || e.action === 'writing') && (e.scenario ?? 'main') === scenario && !previousWork(chapter, e));
}
