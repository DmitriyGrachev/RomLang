// node --experimental-strip-types scripts/validate-word-sets.mjs
import {pathToFileURL} from 'node:url';
import {finish, loadDictionary, read, record, romanian, russian} from './validate-lesson-words.mjs';
import {wordSetCard} from './word-set-cards.mjs';

/** Pictures are emoji drawn by the system. Emoji 14 and later are missing in older Windows and phones. */
const lateEmoji = /[\u{1F6DC}-\u{1F6DF}\u{1F7F0}\u{1F979}\u{1F9CC}\u{1FA74}-\u{1FA77}\u{1FA7B}-\u{1FA7F}\u{1FA87}-\u{1FA8F}\u{1FAA9}-\u{1FAAF}\u{1FAB7}-\u{1FABF}\u{1FAC3}-\u{1FACF}\u{1FAD7}-\u{1FAFF}]/u;

export function pictureError(picture) {
  if (typeof picture !== 'string' || !/\p{Extended_Pictographic}|\u20E3/u.test(picture)) return 'нужна картинка';
  // Windows shows two letters instead of a flag.
  if (/\p{Regional_Indicator}/u.test(picture)) return 'флаг не виден в Windows';
  if (/[\p{L}\s]/u.test(picture)) return 'в картинке лишние знаки';
  if (lateEmoji.test(picture)) return 'картинку покажут не все устройства';
  const count = [...new Intl.Segmenter().segment(picture)].length;
  return count > 2 ? 'нужно не больше двух картинок' : undefined;
}

export function validateWordSets(sets, words = loadDictionary()) {
  if (!Array.isArray(sets)) return ['Наборы должны быть массивом'];
  const errors = [];
  const used = new Map();
  const titles = new Set();
  const sentences = new Map();
  sets.forEach((set, i) => {
    const id = 'WS.' + String(i + 1).padStart(3, '0');
    if (set?.id !== id) errors.push('Набор ' + (i + 1) + ': нужен ID ' + id);
    if (!russian(set?.title) || titles.has(set.title)) errors.push(id + ': нужно своё название по-русски');
    titles.add(set?.title);
    if (!record(set?.words)) return errors.push(id + ': нужен объект words');
    const entries = Object.entries(set.words);
    if (entries.length < 10 || entries.length > 12) errors.push(id + ': нужно от 10 до 12 слов');
    const examples = set.examples ?? {};
    for (const [key, example] of Object.entries(examples)) {
      const label = id + ' ' + key + ': ';
      if (!set.words[key]) errors.push(label + 'пример без слова в наборе');
      if (example?.ro?.split(' ').length > 8) errors.push(label + 'пример длиннее восьми слов');
      if (sentences.has(example?.ro)) errors.push(label + 'пример уже есть у ' + sentences.get(example.ro));
      sentences.set(example?.ro, key);
    }
    const meanings = new Map();
    for (const [key, picture] of entries) {
      const word = words.get(key);
      const label = id + ' ' + key + (word ? ' «' + word.word + '»' : '');
      if (!word) {
        errors.push(label + ': нет в словаре');
        continue;
      }
      const lemma = word.lexiconId ?? key;
      if (used.has(lemma)) errors.push(label + ': слово уже есть в наборе ' + used.get(lemma));
      used.set(lemma, id);
      const problem = pictureError(picture);
      if (problem) errors.push(label + ': ' + problem);
      const card = wordSetCard(word, picture, examples[key]);
      if (!romanian(card.ro) || !russian(card.ru)) errors.push(label + ': проверь слово и перевод');
      if (!romanian(card.example.ro) || !russian(card.example.ru)) errors.push(label + ': нужен пример с переводом');
      if (meanings.has(card.ru)) errors.push(label + ': перевод как у «' + meanings.get(card.ru) + '»');
      meanings.set(card.ru, card.ro);
    }
  });
  return errors;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const sets = read('word-sets');
  finish('Наборов слов', validateWordSets(sets), sets.length);
}
