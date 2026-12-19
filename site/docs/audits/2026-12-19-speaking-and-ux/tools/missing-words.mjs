// Частые слова книг, которых нет в курсе. Частое слово — не меньше 5 раз и не меньше чем в трёх книгах.
// Запуск из site/: node docs/audits/2026-12-19-speaking-and-ux/tools/missing-words.mjs ../books
import {readFileSync} from 'node:fs';
import {filesIn, readBooks, words} from './books.mjs';

const textsOf = value => typeof value === 'string' ? [value]
  : value && typeof value === 'object' ? Object.values(value).flatMap(textsOf) : [];
const all = new Set();
const lessons = new Set();
for (const file of filesIn('content', '.json')) {
  if (/editions|retired|baseline/.test(file)) continue;
  const isLesson = /deep[\\/](A0|A1|A2|B1|B2)\.json$/.test(file);
  for (const word of textsOf(JSON.parse(readFileSync(file, 'utf8'))).flatMap(words)) {
    all.add(word);
    if (isLesson) lessons.add(word);
  }
}

const uses = new Map();
const books = new Map();
for (const book of readBooks(process.argv[2])) {
  for (const word of book.words) uses.set(word, (uses.get(word) ?? 0) + 1);
  for (const word of new Set(book.words)) books.set(word, (books.get(word) ?? 0) + 1);
}

const frequent = [...uses].filter(([word, count]) => word.length > 2 && count >= 5 && books.get(word) >= 3)
  .sort((left, right) => right[1] - left[1]).map(([word]) => word);
const report = (title, list) => console.log(`${title}: ${list.length} из ${frequent.length}\n${list.join(' ')}\n`);
report('Нет нигде в курсе', frequent.filter(word => !all.has(word)));
report('Есть в словаре или старых уроках, но не в основных', frequent.filter(word => all.has(word) && !lessons.has(word)));
