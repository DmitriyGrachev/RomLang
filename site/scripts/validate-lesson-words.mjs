// node --experimental-strip-types scripts/validate-lesson-words.mjs [--partial]
import {existsSync, readFileSync} from 'node:fs';
import {pathToFileURL} from 'node:url';
import {loadBaseDictionary, loadDeepChapters} from './lexicon-shared.mjs';
import {mergeLexicon} from '../lib/course/lexicon.ts';
import {lexiconEntries} from '../lib/course/lexicon-data.ts';

export const partial = process.argv.includes('--partial');
export const record = value => value !== null && typeof value === 'object' && !Array.isArray(value);
export const russian = value => typeof value === 'string' && /[а-яё]/iu.test(value);
export const romanian = value => typeof value === 'string' && /[a-zăâîșț]/iu.test(value)
  && !/[\p{Script=Cyrillic}şţŞŢ\u0327]/u.test(value.normalize('NFC'));
export const countWords = value => value.match(/[\p{L}\d]+(?:[-’'][\p{L}\d]+)*/gu)?.length ?? 0;
export const read = name => JSON.parse(readFileSync(new URL('../content/' + name + '.json', import.meta.url), 'utf8'));
export const chapters = new Map(loadDeepChapters().map(chapter => [chapter.id, chapter]));

export function loadDictionary() {
  const words = new Map();
  for (const word of mergeLexicon(loadBaseDictionary(), lexiconEntries)) {
    if (typeof word.id !== 'string' || !/^[A-Za-z0-9._-]+$/.test(word.id)) throw new Error('Неверный ID слова: ' + word.id);
    if (words.has(word.id)) throw new Error('Повтор ID в словаре: ' + word.id);
    words.set(word.id, word);
  }
  return words;
}

export function finish(name, errors, count) {
  console.log(name + (partial ? ' (частично)' : '') + ': ' + count);
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exitCode = 1;
  }
}

// Необязательный content/lesson-words-report.json:
// {"G.A1.03":{"short":"Причина для списка короче шести","outside":{"A1.d033":"Причина выбора"}}}
export function validateLessonWords(data, report = {}) {
  if (!record(data) || !record(report)) return ['Слова уроков и отчёт должны быть объектами'];
  const words = loadDictionary();
  const used = new Map();
  const errors = [];
  const expected = new Set([...chapters.keys()].filter(id => /^G\.[AB][12]\.\d{2}$/.test(id)));
  if (!partial) {
    for (const id of expected) if (!Object.hasOwn(data, id)) errors.push(id + ': нет списка слов');
  }
  for (const [id, ids] of Object.entries(data)) {
    if (!expected.has(id) || !Array.isArray(ids)) {
      errors.push(id + ': нужна глава A1–B2 и массив ID');
      continue;
    }
    const chapter = chapters.get(id);
    const reasons = report[id];
    if (!ids.length || ids.length > 10) errors.push(id + ': нужно от 1 до 10 слов');
    if (ids.length < 6 && !russian(reasons?.short)) errors.push(id + ': меньше 6 слов без причины в отчёте');
    for (const key of ids) {
      const word = words.get(key);
      if (!word) {
        errors.push(id + ': нет в словаре ' + JSON.stringify(key));
        continue;
      }
      if (used.has(key)) errors.push(id + ': повтор ' + key + ' из ' + used.get(key));
      used.set(key, id);
      const linked = word.lessonId === id || chapter.legacyLessonIds?.includes(word.lessonId)
        || lexiconById.get(word.lexiconId ?? key)?.chapterIds?.includes(id);
      if (!linked && !russian(reasons?.outside?.[key])) {
        const message = id + ': укажи в отчёте причину выбора ' + key + ' из ' + word.lessonId;
        if (partial) console.warn(message);
        else errors.push(message);
      }
    }
  }
  return errors;
}

const lexiconById = new Map(lexiconEntries.map(entry => [entry.id, entry]));
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const data = read('lesson-words');
  const report = existsSync(new URL('../content/lesson-words-report.json', import.meta.url))
    ? read('lesson-words-report') : {};
  finish('Глав со словами', validateLessonWords(data, report), Object.keys(data ?? {}).length);
}
