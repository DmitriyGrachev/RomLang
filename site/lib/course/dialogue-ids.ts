import type {DialoguePayload} from './types.ts';

// Independent of the text bundles and the learner's current route.
const chapters = new Map<string, string>();

function register(level: string, first: number, last: number, doubles?: readonly number[]) {
  for (let n = first; n <= last; n++) {
    const key = level + '.' + String(n).padStart(2, '0');
    chapters.set('D.' + key + '.1', 'G.' + key);
    if (!doubles || doubles.includes(n)) chapters.set('D.' + key + '.2', 'G.' + key);
  }
}

register('A0', 9, 20);
register('A1', 1, 26, [1, 2, 3, 4, 5, 6, 10, 11, 15, 16, 17, 18, 19, 20, 21, 22, 23, 25, 26]);
register('A2', 1, 35, [2, 3, 8, 13, 14, 26, 27, 31, 33, 35]);
register('B1', 1, 35, []);
register('B2', 1, 40, []);
for (const topic of [
  'FAMILY', 'HOME', 'COLORS', 'JOBS', 'CHORES', 'FOOD', 'WEATHER',
  'CITY', 'HOBBIES', 'BODY', 'CLOTHES', 'ANIMALS', 'HOLIDAYS',
]) {
  chapters.set('D.T.' + topic + '.1', 'T.' + topic);
}

const lessons = new Set(chapters.values());

/** Lessons followed by a conversation. The first eight about sounds and letters have none. */
export const hasDialogue = (chapterId: string) => lessons.has(chapterId);

export function dialoguePayload(payload: Record<string, unknown>): DialoguePayload {
  const {dialogueId, chapterId, step, ok} = payload;
  if (typeof dialogueId !== 'string' || typeof chapterId !== 'string' || chapters.get(dialogueId) !== chapterId) {
    throw new Error('Неизвестный разговор для этого урока или темы');
  }
  if (step !== 1 && step !== 2 && step !== 3 && step !== 4) throw new Error('Неверный шаг разговора');
  if (typeof ok !== 'boolean') throw new Error('Укажи, получилось ли ответить');
  if (Object.keys(payload).some(key => !['dialogueId', 'chapterId', 'step', 'ok', 'courseVersion'].includes(key))) {
    throw new Error('Лишние данные в записи разговора');
  }
  return {dialogueId, chapterId, step, ok};
}
