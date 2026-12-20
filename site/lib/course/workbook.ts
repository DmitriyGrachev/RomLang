import type {StudyLevel} from './deep-types.ts';
import {gradeDeepAnswer} from './deep-grading.ts';
import {orderedOptions, orderedTokens} from './exercise-order.ts';
import {workbookChapters} from './workbook-index.ts';
import start from '../../content/workbook/start.json' with {type: 'json'};
import basic from '../../content/workbook/basic.json' with {type: 'json'};
import advanced from '../../content/workbook/advanced.json' with {type: 'json'};
import applied from '../../content/workbook/applied.json' with {type: 'json'};

import basicWords from '../../content/workbook-words/basic.json' with {type: 'json'};
import advancedWords from '../../content/workbook-words/advanced.json' with {type: 'json'};

export const workbookWords: Record<string, Record<string, string>> = {...basicWords, ...advancedWords};

export type Line = {ro: string; ru: string};
type Prompt = Line & {ask: string; why: string; promptRu?: string} & (
  | {kind: 'choice'; text: string; options: string[]; answers: string[]}
  | {kind: 'gap'; text: string; answers: string[]}
  | {kind: 'listen'; options: string[]; answers: string[]}
  | {kind: 'order'; tiles: string[]; alternatives?: string[]}
);
export type WorkbookTask = Prompt & {
  id: string;
  objectiveId: string;
  mode: 'practice';
  practiceRevision: 1;
};
export type WorkbookLesson = {
  id: string;
  level: StudyLevel;
  chapter: string;
  title: string;
  topic: string;
  rule: string;
  examples: Line[];
  tasks: WorkbookTask[];
  talk: {cue: string; translation: string; ask: string; sample: string; meaning: string};
};

// Only the lazy workbook screen imports these lessons. They have their own practice IDs
// and never insert a step into an existing chapter or emit a graded study event.
export const workbook: WorkbookLesson[] = [...start, ...basic, ...advanced, ...applied].map(source => ({
  ...source, level: source.level as StudyLevel,
  tasks: (source.tasks as Prompt[]).map((prompt, index): WorkbookTask => ({
    ...prompt, id: source.id + '.practice.' + (index + 1), objectiveId: source.id + '.o1',
    mode: 'practice', practiceRevision: 1,
  })),
}));
export const bookLevels = ['A0', 'A1', 'A2', 'B1', 'B2'] as const;

export function bookLessons(level: string) {
  return [...workbookChapters.values()].flatMap(id =>
    workbook.filter(lesson => lesson.level === level && lesson.id === id));
}

export function workbookOptions(task: WorkbookTask, round: number) {
  const seed = task.id + ':' + round;
  if (task.kind === 'order') {
    return orderedTokens({tokens: task.tiles, answers: [task.ro, ...task.alternatives ?? []]}, seed);
  }
  return task.kind === 'gap' ? [] : orderedOptions(task.options, seed);
}

export type Mark = 'ok' | 'bad' | 'warn' | 'help';

export function checkWorkbook(task: WorkbookTask, value: string, assisted = false): Mark {
  if (task.kind === 'gap') {
    const {status} = gradeDeepAnswer(value, task);
    if (status === 'spelling') return 'warn';
    if (status !== 'correct') return 'bad';
    return assisted ? 'help' : 'ok';
  }
  const keys = task.kind === 'order' ? [task.ro, ...task.alternatives ?? []] : task.answers;
  if (!keys.includes(value)) return 'bad';
  return assisted ? 'help' : 'ok';
}

// A bookmark, not part of the student's mastery record. Never store typed responses.
export type BookPlace = {round: number; marks: Mark[]; done: boolean; completed: boolean};
type BookStorage = Pick<Storage, 'getItem' | 'setItem'> | null;
const placeKey = (scope: string | null, id: string) => 'romlang-workbook-v1:' + (scope ?? 'guest') + ':' + id;

export function newRound(last?: BookPlace): BookPlace {
  return {round: (last?.round ?? 0) + 1, marks: [], done: false, completed: last?.completed ?? false};
}

function parsePlace(raw: string | null, lesson: WorkbookLesson): BookPlace {
  try {
    if (raw) {
      const item = JSON.parse(raw);
      if (Number.isSafeInteger(item?.round) && item.round > 0 &&
          Array.isArray(item.marks) && item.marks.length <= lesson.tasks.length &&
          item.marks.every((mark: unknown) => ['ok','bad','warn','help'].some(m => m === mark)) &&
          typeof item.completed === 'boolean' && typeof item.done === 'boolean' &&
          (!item.done || (item.completed && item.marks.length === lesson.tasks.length))) return item;
    }
  } catch { /* Corrupt or unavailable local storage must not block a lesson. */ }
  return newRound();
}

export function bookPlace(storage: BookStorage, scope: string | null, lesson: WorkbookLesson) {
  try {
    return parsePlace(storage?.getItem(placeKey(scope, lesson.id)) ?? null, lesson);
  } catch {
    return newRound();
  }
}

export type BookSave = 'saved' | 'unavailable' | 'conflict';

export function saveBookPlace(
  storage: BookStorage, scope: string | null, lesson: WorkbookLesson, previous: BookPlace, next: BookPlace,
): BookSave {
  try {
    if (!storage) return 'unavailable';
    // Another tab may already have reached the conversation or finished this round.
    const current = parsePlace(storage.getItem(placeKey(scope, lesson.id)), lesson);
    if (JSON.stringify(current) !== JSON.stringify(previous)) return 'conflict';
    storage.setItem(placeKey(scope, lesson.id), JSON.stringify(next));
    return 'saved';
  } catch {
    return 'unavailable';
  }
}
