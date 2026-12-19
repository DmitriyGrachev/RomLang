// Ищет в курсе дословные куски из книг: одинаковые цепочки слов подряд.
// Запуск из site/:
//   node docs/audits/2026-12-19-speaking-and-ux/tools/check-overlap.mjs ../books
//   node docs/audits/2026-12-19-speaking-and-ux/tools/check-overlap.mjs ../books черновик.json 6
// Второй аргумент — файл или папка с новым текстом (по умолчанию content), третий — длина цепочки (по умолчанию 8).
import {readFileSync} from 'node:fs';
import {basename} from 'node:path';
import {filesIn, readBooks, words} from './books.mjs';

const [folder, target = 'content', length = '8'] = process.argv.slice(2);
const size = Number(length);
const chainsOf = list => list.slice(0, Math.max(0, list.length - size + 1))
  .map((_, index) => list.slice(index, index + size).join(' '));

const known = new Map();
for (const book of readBooks(folder)) {
  for (const chain of chainsOf(book.words)) if (!known.has(chain)) known.set(chain, book.name);
}

const found = new Map();
const visit = (value, file) => {
  if (value && typeof value === 'object') {
    for (const item of Object.values(value)) visit(item, file);
  } else if (typeof value === 'string') {
    for (const chain of chainsOf(words(value))) if (known.has(chain)) found.set(chain, file);
  }
};
for (const file of filesIn(target, '.json')) {
  // Архивы и указатели повторяют текст глав.
  if (/editions|retired|baseline|language-index/.test(basename(file))) continue;
  visit(JSON.parse(readFileSync(file, 'utf8')), file);
}

for (const [chain, file] of found) console.log(`${known.get(chain)} | ${chain} | ${file}`);
console.log(`Цепочек из ${size} слов, совпавших с книгами: ${found.size}`);
