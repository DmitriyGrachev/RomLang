import type {StudyLevel} from './deep-types.ts';
import {gradeDeepAnswer} from './deep-grading.ts';
import {orderedOptions, orderedTokens} from './exercise-order.ts';
import {workbookChapters} from './workbook-index.ts';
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
  words: Record<string, string>;
  rule: string;
  examples: Line[];
  tasks: WorkbookTask[];
  talk: {cue: string; translation: string; ask: string; sample: string; meaning: string};
};

// Only load the selected level, including its word hints. The Path and lesson
// summary need the stable ID map only. Several old files cover adjacent levels.
const loadLevel = {
  A0: () => import('./workbook-levels/A0.ts'),
  A1: () => import('./workbook-levels/A1.ts'),
  A2: () => import('./workbook-levels/A2.ts'),
  B1: () => import('./workbook-levels/B1.ts'),
  B2: () => import('./workbook-levels/B2.ts'),
};

export async function loadWorkbook(level: StudyLevel): Promise<WorkbookLesson[]> {
  const block = await loadLevel[level]();
  const words: Record<string, Record<string, string>> = block.words;
  const found = new Map<string, WorkbookLesson>();
  for (const source of block.lessons) {
    if (source.level !== level) continue;
    if (found.has(source.chapter) || workbookChapters.get(source.chapter) !== source.id) {
      throw new Error('Invalid workbook chapter ' + source.chapter);
    }
    found.set(source.chapter, {
      ...source, level, words: words[source.id] ?? {},
      tasks: (source.tasks as Prompt[]).map((prompt, index): WorkbookTask => ({
        ...prompt, id: source.id + '.practice.' + (index + 1), objectiveId: source.id + '.o1',
        mode: 'practice', practiceRevision: 1,
      })),
    });
  }
  return [...workbookChapters.keys()].filter(id => id.startsWith('G.' + level + '.')).map(id => {
    const lesson = found.get(id);
    if (!lesson) throw new Error('Missing workbook lesson for ' + id);
    return lesson;
  });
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
