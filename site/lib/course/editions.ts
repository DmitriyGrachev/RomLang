import type {DeepChapter, DeepExercise, StudyEvidence} from './deep-types.ts';
import {studyAnswerFeedback, type DeepAnswerKey} from './deep-grading.ts';
import type {ListeningKey} from './listening-answers.ts';
import {writingAssignment} from './deep-writing.ts';

type Chapter = Pick<DeepChapter, 'id' | 'editionIndex'>;
type ProductiveSkill = 'writing' | 'speaking';
type Scenario = 'main' | 'transfer';
type ExerciseText = DeepAnswerKey & Pick<DeepExercise, 'prompt' | 'context' | 'choices' | 'translation' | 'explanation' | 'hint'>;
type ProductiveTask = ReturnType<typeof writingAssignment> | DeepChapter['speaking'];

// undefined inherits the shared task (the text before rules 13 or pre-11 feedback on A2), null means absent.
type History<T> = {published?: T | null; base?: T | 'published' | null};
type ExerciseHistory<T> = History<T> & {before7?: T | null; before13?: T};
/** Only the fields that rules 14 changed. Every other edition without its own text inherits them. */
type Before14 = {before14?: Partial<Pick<ExerciseText, 'answers' | 'prompt' | 'hint' | 'explanation'>>};
type WorkIndex = {
  edition: number;
  changedAt?: string;
  published?: boolean;
  // Only for revised listening scenarios. The live key stays in the catalog.
  previousQuestions?: ListeningKey[];
  sameScript?: boolean;
};
type ExerciseIndex = ExerciseHistory<DeepAnswerKey> & Before14 & {
  before9?: true;
  before10?: DeepAnswerKey;
  before11?: true;
  compatibleDrafts?: (keyof ExerciseHistory<DeepAnswerKey>)[];
};
export type EditionIndex = Record<string, ExerciseIndex | WorkIndex>;
type PreviousWording = Pick<ExerciseText, 'prompt' | 'hint' | 'explanation' | 'translation'>;
export type ChapterEditions = {
  exercises: Record<string, ExerciseHistory<ExerciseText> & Before14 & {
    before9?: PreviousWording;
    before10?: DeepAnswerKey;
    before11?: Pick<ExerciseText, 'hint' | 'explanation'>;
  }>;
  productive: Record<string, History<ProductiveTask> & {previous?: ProductiveTask} & Pick<WorkIndex, 'edition' | 'changedAt'>>;
};

export const previousEditionNote = 'Ответ дан на прежнюю редакцию задания';
export const draftEditionNote = 'Задание изменилось. Черновик прежней редакции не перенесён.';

/** The text of one early edition. undefined means that this edition had no text of its own. */
function ownEdition<T>(entry: ExerciseHistory<T> | undefined, rules: unknown): T | null | undefined {
  if (rules === undefined) return entry?.published;
  if (typeof rules !== 'number' || !Number.isSafeInteger(rules) || rules < 2) return null;
  if (rules >= 7) return undefined;
  if (rules >= 5) return entry?.before7;
  return entry?.base === 'published' ? entry.published : entry?.base;
}

function historical<T>(entry: ExerciseHistory<T> | undefined, rules: unknown): T | null | undefined {
  if (typeof rules === 'number' && rules >= 13) return ownEdition(entry, rules);
  const own = ownEdition(entry, rules);
  return own === undefined ? entry?.before13 : own;
}

/** The task as it was until rules 14. */
function until14<T extends object>(item: T, entry: Before14 | undefined, rules: unknown): T {
  return entry?.before14 && !(typeof rules === 'number' && rules >= 14) ? {...item, ...entry.before14} : item;
}

function exerciseIndex(chapter: Chapter, id: string) {
  const entry = chapter.editionIndex?.[id];
  return entry && !('edition' in entry) ? entry : undefined;
}

function archivedKey(chapter: Chapter, id: string, rules: unknown) {
  const exercise = exerciseIndex(chapter, id);
  if ((rules === 7 || rules === 8 || rules === 9) && exercise?.before10) return exercise.before10;
  return historical(exercise, rules);
}

export function importAnswerKey(chapter: Chapter, item: DeepAnswerKey & {id: string}, rules: unknown) {
  const key = archivedKey(chapter, item.id, rules);
  return key === undefined ? until14(item, exerciseIndex(chapter, item.id), rules) : key;
}

export function previousExercise(chapter: Chapter, id: string, rules: unknown) {
  const entry = exerciseIndex(chapter, id);
  // Rules 10, 13 and 14 only added answers and clarified wording: the question and all previously valid inputs stay.
  if (!ownEdition(entry, rules)) return false;
  const snapshot = rules === undefined ? 'published' : rules === 5 || rules === 6 ? 'before7' : 'base';
  return !entry?.compatibleDrafts?.includes(snapshot);
}

export function previousExerciseText(chapter: Chapter, id: string, rules: unknown) {
  const entry = chapter.editionIndex?.[id];
  if (entry && 'before11' in entry && entry.before11 && inheritsFeedback(entry, rules)) return true;
  if (entry && 'before14' in entry && entry.before14 && !(typeof rules === 'number' && rules >= 14)) return true;
  if ((rules === 7 || rules === 8) && entry && 'before9' in entry && entry.before9) return true;
  return !!archivedKey(chapter, id, rules);
}

function inheritsFeedback(entry: ExerciseHistory<unknown>, rules: unknown) {
  return (rules === undefined || (typeof rules === 'number' && rules < 11))
    && historical(entry, rules) === undefined;
}

export function withPreviousWording(item: DeepExercise, wording: PreviousWording) {
  const {prompt, hint, explanation, translation} = wording;
  const earlier = {...item, prompt, hint, explanation};
  if (translation !== undefined) earlier.translation = translation;
  return earlier;
}

// Preserve property order for the serialized practice round fingerprint.
export function priorPracticeExercise(
  current: DeepExercise, editions: ChapterEditions | undefined, rules: 8 | 9 | 10 | 12 | 13,
) {
  const entry = editions?.exercises[current.id];
  const item = until14(current, entry, rules);
  if (rules === 13) return item;
  if (entry?.before13) return {...item, ...entry.before13};
  if (rules === 12) return item;
  const wording = entry?.before11 ? {...item, ...entry.before11} : item;
  const prior = rules < 10 && entry?.before10 ? {...wording, answers: entry.before10.answers} : wording;
  return rules === 8 && entry?.before9 ? withPreviousWording(prior, entry.before9) : prior;
}

export function attemptReview(current: DeepExercise, receipt: StudyEvidence, editions?: ChapterEditions) {
  const entry = editions?.exercises[current.id];
  const item = until14(current, entry, receipt.rules);
  const old = historical(entry, receipt.rules);
  const rules = receipt.rules === 7 ? 8 : receipt.rules;
  const prior = rules === 8 || rules === 9 || rules === 10
    ? priorPracticeExercise(current, editions, rules)
    : entry?.before11 && inheritsFeedback(entry, rules) ? {...item, ...entry.before11}
    // The task did not exist in that early edition: show the wording closest to it.
    : old === null && entry?.before13 ? {...item, ...entry.before13} : item;
  // Optional fields absent in the original must not leak in from the revised task.
  const exercise = old
    ? {...item, context: undefined, translation: undefined, choices: undefined,
        caseSensitive: undefined, punctuationSensitive: undefined, ...old}
    : prior;
  if (old && old.acceptMissingMarks === undefined) delete exercise.acceptMissingMarks;
  return {
    exercise,
    note: old || prior !== current ? previousEditionNote : undefined,
    result: studyAnswerFeedback(receipt.answer ?? '', exercise, receipt),
  };
}

function taskKey(chapter: Chapter, skill: ProductiveSkill, scenario: Scenario) {
  return chapter.id + (skill === 'speaking' ? '.speaking' : '.writing.' + scenario);
}

function workIndex(chapter: Chapter, skill: ProductiveSkill, scenario: Scenario) {
  const entry = chapter.editionIndex?.[taskKey(chapter, skill, scenario)];
  return entry && 'edition' in entry ? entry : undefined;
}

export function productiveEdition(chapter: Chapter, skill: ProductiveSkill, scenario: Scenario) {
  return workIndex(chapter, skill, scenario)?.edition ?? 1;
}

export function listeningEdition(chapter: Chapter, scenario: Scenario) {
  const index = chapter.editionIndex?.[chapter.id + '.listen.' + scenario];
  return index && 'edition' in index ? index : undefined;
}

// Both skills may have a distinct second edition between base and current.
// Only unstamped events can predate a distinct local base.
function workSource(chapter: Chapter, skill: ProductiveSkill, scenario: Scenario, event: {at: string; edition?: number}) {
  const index = workIndex(chapter, skill, scenario);
  if (!index || event.edition === index.edition) return 'current';
  if (index.edition === 3 && event.edition === 2) return 'previous';
  if (event.edition === undefined && index.changedAt && Date.parse(event.at) < Date.parse(index.changedAt)) {
    return index.published ? 'published' : 'current';
  }
  return index.edition === 1 ? 'current' : 'base';
}

export function productiveHelp(
  chapter: Chapter, history: StudyEvidence[], skill: ProductiveSkill, scenario: Scenario,
  work?: {at: string; edition?: number},
) {
  const targetId = `${chapter.id}.${skill}.${scenario}`;
  const source = work ? workSource(chapter, skill, scenario, work) : 'current';
  return history.some(e => e.action === 'help'
    && (e.targetId === targetId || (skill === 'speaking' && e.targetId === chapter.id + '.speaking'))
    && workSource(chapter, skill, scenario, e) === source);
}

function sourceForWork(chapter: Chapter, work: StudyEvidence) {
  return workSource(chapter, work.skill === 'speaking' ? 'speaking' : 'writing', work.scenario ?? 'main', work);
}

export function previousWork(chapter: Chapter, work: StudyEvidence) {
  return sourceForWork(chapter, work) !== 'current';
}

export function workTask(chapter: DeepChapter, work: StudyEvidence, editions?: ChapterEditions) {
  const scenario = work.scenario ?? 'main';
  const speaking = work.skill === 'speaking';
  const source = sourceForWork(chapter, work);
  if (source === 'current') return speaking ? chapter.speaking : writingAssignment(chapter, scenario);
  const entry = editions?.productive[taskKey(chapter, speaking ? 'speaking' : 'writing', scenario)];
  return entry?.[source] === 'published' ? entry.published : entry?.[source];
}

export function writingDraft(chapter: DeepChapter, history: StudyEvidence[], scenario: Scenario) {
  return history.findLast(e => e.chapterId === chapter.id && e.skill === 'writing'
    && (e.action === 'draft' || e.action === 'writing') && (e.scenario ?? 'main') === scenario && !previousWork(chapter, e));
}
