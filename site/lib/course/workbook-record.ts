import {workbookChapters} from './workbook-index.ts';

export type Mark = 'ok' | 'bad' | 'warn' | 'help';
export const workbookMarks: readonly Mark[] = ['ok', 'bad', 'warn', 'help'];

/** One checked task, or the end of the lesson after the conversation. */
export type WorkbookPayload = {lessonId: string; round: number} & ({task: number; mark: Mark} | {done: true});

/** What the journal knows about one workbook lesson: the marks of its latest round. */
export type WorkbookRecord = {
  round: number;
  marks: Record<string, Mark>;
  done: boolean;
  at: string;
  completedAt?: string;
};

const lessonIds = new Set(workbookChapters.values());
const count = (value: unknown, max: number): value is number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= max;

export function workbookPayload(payload: Record<string, unknown>): WorkbookPayload {
  const {lessonId, round, task, mark, done} = payload;
  if (typeof lessonId !== 'string' || !lessonIds.has(lessonId)) throw new Error('Неизвестный урок тетради');
  if (!count(round, 10_000)) throw new Error('Неверный подход к уроку тетради');
  if (Object.keys(payload).some(key => !['lessonId', 'round', 'task', 'mark', 'done', 'courseVersion'].includes(key))) {
    throw new Error('Лишние данные в записи тетради');
  }
  if (done !== undefined) {
    if (done !== true || task !== undefined || mark !== undefined) throw new Error('Неверная запись об окончании урока тетради');
    return {lessonId, round, done};
  }
  const known = workbookMarks.find(item => item === mark);
  // The limit leaves room for longer lessons: the journal must not depend on the current texts.
  if (!count(task, 40) || !known) throw new Error('Неверный ответ в тетради');
  return {lessonId, round, task, mark: known};
}

export function workbookActivityKey(payload: {lessonId?: unknown; task?: unknown; done?: unknown}) {
  const {lessonId, task, done} = payload;
  if (typeof lessonId !== 'string' || !lessonId.trim()) return;
  if (done === true) return lessonId + '|talk';
  if (count(task, 40)) return lessonId + '|' + task;
}

export function applyWorkbook(previous: WorkbookRecord | undefined, entry: WorkbookPayload, at: string): WorkbookRecord {
  const finished = 'done' in entry && (!previous?.completedAt || Date.parse(at) < Date.parse(previous.completedAt))
    ? at : previous?.completedAt;
  const completed = finished ? {completedAt: finished} : {};
  // A late answer from an earlier round on another device must not reset the current one.
  if (previous && entry.round < previous.round) return {...previous, ...completed};
  const same = previous?.round === entry.round ? previous : undefined;
  // An answer that arrives late fills a gap but does not replace a newer mark.
  const late = !!same && Date.parse(at) < Date.parse(same.at);
  const mark = 'mark' in entry ? {[entry.task]: entry.mark} : {};
  return {
    round: entry.round, at: late ? same.at : at, ...completed,
    marks: late ? {...mark, ...same.marks} : {...same?.marks, ...mark},
    done: 'done' in entry || !!same?.done,
  };
}
