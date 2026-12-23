// node --experimental-strip-types scripts/validate-dialogues.mjs [--partial]
import {pathToFileURL} from 'node:url';
import {chapters, countWords, finish, partial, read, romanian, russian} from './validate-lesson-words.mjs';
import {schedule, topicLinks} from './validate-topics.mjs';

const fast = {
  A1: [1, 2, 3, 25, 4, 5, 6, 10, 11, 15, 16, 17, 18, 19, 20, 21, 22, 26, 23],
  A2: [2, 3, 8, 13, 14, 31, 33, 26, 27, 35],
  B1: [],
  B2: [],
};
const wordLimits = {A1: 8, A2: 12, B1: 16, B2: 22};
const levels = ['A0', 'A1', 'A2', 'B1', 'B2', 'topics'];

function expectedDialogues(level) {
  const expected = new Map();
  if (level === 'topics') {
    for (const id of schedule.keys()) expected.set('D.' + id + '.1', {id, level: schedule.get(id).split('.')[1]});
    return expected;
  }
  for (const {id, listening} of chapters.values()) {
    if (!id.startsWith('G.' + level + '.')) continue;
    const number = Number(id.slice(-2));
    if (level === 'A0' && (number < 9 || number > 20)) continue;
    const prefix = 'D.' + id.slice(2);
    if (level === 'A0') {
      // В исходных сценариях 4–6 строк (120 реплик в 24 разговорах).
      expected.set(prefix + '.1', {id, level, script: listening.script});
      expected.set(prefix + '.2', {id, level, script: listening.transferScript});
    } else {
      expected.set(prefix + '.1', {id, level});
      if (fast[level].includes(number)) expected.set(prefix + '.2', {id, level});
    }
  }
  return expected;
}

function checkDialogue(dialogue, expected, errors) {
  const {id, chapterId, title, scene, you, partner, checks, lines} = dialogue;
  const fail = message => errors.push(id + ': ' + message);
  if (chapterId !== expected.id) fail('нужна связь с ' + expected.id);
  if (![title, scene, partner?.role].every(russian)) fail('нужны название, ситуация и роль по-русски');
  const other = partner?.name;
  if (!romanian(you) || !romanian(other) || you.trim().toLowerCase() === other.trim().toLowerCase()) {
    fail('нужны два разных имени');
  }
  if (!Array.isArray(checks) || checks.length !== 2 ||
      !checks.every(check => russian(check?.ru) && typeof check.ok === 'boolean') ||
      checks[0].ok === checks[1].ok || checks[0].ru.trim().toLowerCase() === checks[1].ru.trim().toLowerCase()) {
    fail('нужны два разных утверждения, одно верное');
  }
  if (!Array.isArray(lines)) return fail('нет массива реплик');
  const source = expected.script?.split(/\r?\n/);
  if (source ? lines.length !== source.length : lines.length < 6 || lines.length > 8) {
    fail('нужно реплик: ' + (source?.length ?? '6–8'));
  }
  const speakers = new Set();
  const limit = wordLimits[expected.level];
  for (const [index, line] of lines.entries()) {
    const {who, ro, ru, cue} = line ?? {};
    const label = 'реплика ' + (index + 1) + ' — ';
    if (who !== you && who !== other) fail(label + 'неизвестный собеседник');
    speakers.add(who);
    if (!romanian(ro) || !russian(ru)) fail(label + 'проверь румынский текст и перевод');
    if (source && source[index] !== who + ': ' + ro) fail(label + 'изменены слова или говорящий в A0');
    if (!source && romanian(ro) && countWords(ro) > limit) fail(label + 'больше ' + limit + ' слов');
    if (who === you) {
      if (!russian(cue) || /\p{Script=Latin}/u.test(cue)) fail(label + 'нужна подсказка по-русски без ответа');
    } else if (cue !== undefined) fail(label + 'подсказка нужна только ученику');
  }
  if (!speakers.has(you) || !speakers.has(other)) fail('должны говорить оба собеседника');
}

export function validateDialogues(files, topics) {
  const errors = topicLinks(topics, files.topics);
  for (const level of levels) {
    const expected = expectedDialogues(level);
    if (!Array.isArray(files[level])) {
      errors.push(level + ': нужен массив разговоров');
      continue;
    }
    const present = new Set();
    for (const dialogue of files[level]) {
      const match = expected.get(dialogue?.id);
      if (!match || present.has(dialogue.id)) {
        errors.push(level + ': неизвестный или повторный ID ' + JSON.stringify(dialogue?.id));
        continue;
      }
      present.add(dialogue.id);
      checkDialogue(dialogue, match, errors);
    }
    for (const [id, match] of expected) {
      if (!present.has(id) && (!partial || files[level].some(d => d?.chapterId === match.id))) {
        errors.push('Нет разговора ' + id);
      }
    }
  }
  return errors;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const files = Object.fromEntries(levels.map(level => [level, read('dialogues/' + level)]));
  finish('Разговоров', validateDialogues(files, read('topics')),
    Object.values(files).reduce((sum, list) => sum + (list?.length ?? 0), 0));
}
