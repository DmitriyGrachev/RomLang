import assert from 'node:assert/strict';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {normalizeDeep} from '../lib/course/deep-grading.ts';

const output = new URL('../content/lexicon/phrases/A0.json', import.meta.url);
const chapterIds = Array.from({length: 12}, (_, i) => 'G.A0.' + String(i + 9).padStart(2, '0'));
const read = file => JSON.parse(readFileSync(file, 'utf8'));

// Переводы могут отличаться пометой ударения или набором синонимов.
function meanings(ru) {
  return ru.replaceAll('\u0301', '').split(' / ').map(normalizeDeep);
}

export function phraseCards(chapters, previous = []) {
  const known = new Map(previous.map(card => [normalizeDeep(card.ro), card.id]));
  const reserved = new Set(known.values());
  const cards = new Map();
  for (const id of chapterIds) {
    const chapter = chapters.find(item => item.id === id);
    assert(chapter?.vocabulary?.length >= 8 && chapter.vocabulary.length <= 10, id);
    for (const {ro, ru, note} of chapter.vocabulary) {
      assert(ro?.trim() && ru?.trim() && ro.length <= 200, id);
      const text = normalizeDeep(ro);
      const repeated = cards.get(text);
      if (repeated) {
        assert(meanings(repeated.ru).some(value => meanings(ru).includes(value)), 'Проверь значение ' + ro);
        assert(!repeated.chapters.includes(id), id + ': ' + ro);
        repeated.chapters.push(id);
        continue;
      }
      let cardId = known.get(text);
      for (let n = 1; !cardId; n++) {
        const candidate = 'phrase.' + id.slice(2) + '.' + String(n).padStart(2, '0');
        if (!reserved.has(candidate)) cardId = candidate;
      }
      reserved.add(cardId);
      cards.set(text, {id: cardId, ro, ru, note, chapters: [id]});
    }
  }
  for (const key of known.keys()) assert(cards.has(key), 'Проверь сохранение ID для ' + key);
  return [...cards.values()];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const directory = process.argv[2];
  const chapters = directory ? chapterIds.map(id => read(join(directory, id + '.json')))
    : read(new URL('../content/deep/A0.json', import.meta.url));
  const result = phraseCards(chapters, existsSync(output) ? read(output) : []);
  writeFileSync(output, '[\n' + result.map(card => '  ' + JSON.stringify(card)).join(',\n') + '\n]\n');
  console.log('Карточек фраз:', result.length);
}
