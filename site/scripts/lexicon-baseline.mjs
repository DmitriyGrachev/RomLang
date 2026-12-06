// Baseline of the existing vocabulary layers. Writes docs/audits/2026-12-06-lexicon-baseline.md.
// Usage: node --experimental-strip-types scripts/lexicon-baseline.mjs
import fs from 'node:fs';
import path from 'node:path';
import {LEVELS, isSingleWord, lemmaKey, loadBaseDictionary, loadDeepChapters, normalize, siteRoot} from './lexicon-shared.mjs';

const cards = loadBaseDictionary();
const chapters = loadDeepChapters();

// Cards.
const cardKeys = new Map();
for (const card of cards) {
  const key = lemmaKey(card.word);
  if (!cardKeys.has(key)) cardKeys.set(key, card);
}
const singleKeys = new Set([...cardKeys.keys()].filter(isSingleWord));
const expressionKeys = [...cardKeys.keys()].filter(key => !isSingleWord(key));
const blank = value => !String(value ?? '').trim();
const noStress = cards.filter(card => blank(card.stress)).length;
// Academy cards carry the placeholder «слово / выражение» instead of a real part of speech.
const noRealPos = card => blank(card.pos) || card.pos === 'слово / выражение';
const noPos = cards.filter(noRealPos).length;
const posSpellings = new Set(cards.map(card => card.pos).filter(pos => !blank(pos)));
const noStressUnique = [...cardKeys.values()].filter(card => blank(card.stress)).length;
const noPosUnique = [...cardKeys.values()].filter(noRealPos).length;

// Chapter vocabulary.
const naiveEndings = ['ul', 'le', 'a', 'ua', 'lui', 'i'].sort((a, b) => b.length - a.length);
const naiveMatch = form => naiveEndings.some(ending => form.length > ending.length + 2 && form.endsWith(ending) && singleKeys.has(form.slice(0, -ending.length)));
const rows = chapters.flatMap(chapter => (chapter.vocabulary ?? []).map(row => ({...row, chapter: chapter.id, level: chapter.level})));
const wholePhrase = row => /Целая фраза/.test(row.note ?? '');
const byLevel = Object.fromEntries(LEVELS.map(level => [level, {rows: 0, phrases: 0}]));
for (const row of rows) {
  byLevel[row.level].rows++;
  if (wholePhrase(row)) byLevel[row.level].phrases++;
}
const surfaces = new Map();
for (const row of rows.filter(row => !wholePhrase(row))) {
  const form = normalize(row.ro);
  if (form && !surfaces.has(form)) surfaces.set(form, row);
}
const allSurfaces = [...surfaces.keys()];
const singles = allSurfaces.filter(isSingleWord);
const multi = allSurfaces.length - singles.length;
const exact = singles.filter(form => singleKeys.has(form));
const unmatched = singles.filter(form => !singleKeys.has(form));
const naive = unmatched.filter(naiveMatch);
const stillUnmatched = unmatched.length - naive.length;

const lines = [
  '# Базовый замер словаря (T1 / L1)',
  '',
  'Дата: 2026-12-06. Скрипт: `scripts/lexicon-baseline.mjs` (повторный запуск перезаписывает файл). Лемматизатора нет: сравнение по точному совпадению после нормализации (NFC, нижний регистр, седиль → запятая); у карточек глагол сравнивается без «a » / «a se ».',
  '',
  '## Карточки (`dictionary` до наложения лексикона)',
  '',
  '| Показатель | Значение |',
  '|---|---|',
  `| Записей карточек | ${cards.length} |`,
  `| Уникальных лемм (по нормализованному слову) | ${cardKeys.size} |`,
  `| из них однословных | ${singleKeys.size} |`,
  `| из них выражений (несколько слов) | ${expressionKeys.length} |`,
  `| Записей без ударения | ${noStress} (уникальных лемм: ${noStressUnique}) |`,
  `| Записей без настоящей части речи (пусто или заглушка «слово / выражение») | ${noPos} (уникальных лемм: ${noPosUnique}) |`,
  `| Разных написаний части речи в карточках | ${posSpellings.size} |`,
  '',
  '## Слова из `vocabulary` глав (`content/deep/*.json`)',
  '',
  '| Показатель | Значение |',
  '|---|---|',
  `| Глав | ${chapters.length} |`,
  `| Строк \`vocabulary\` всего | ${rows.length} |`,
  `| Строк с пометкой «Целая фраза…» | ${rows.filter(wholePhrase).length} |`,
  `| Уникальных форм (без «целых фраз») | ${allSurfaces.length} |`,
  `| из них однословных | ${singles.length} |`,
  `| из них из нескольких слов | ${multi} |`,
  `| Однословных форм, совпавших с картой точно | ${exact.length} |`,
  `| Не совпавших точно | ${unmatched.length} |`,
  `| из них совпало бы после снятия -ul/-le/-a/-ua/-lui/-i (наивно) | ${naive.length} |`,
  `| Остаются без карточки даже после наивного снятия окончаний | ${stillUnmatched} |`,
  '',
  '### По уровням',
  '',
  '| Уровень | Строк `vocabulary` | из них «Целая фраза» |',
  '|---|---|---|',
  ...LEVELS.map(level => `| ${level} | ${byLevel[level].rows} | ${byLevel[level].phrases} |`),
  '',
  `B2: записей «Целая фраза» — ${byLevel.B2.phrases}. Это предложения из разобранных примеров, а не слова: в лексикон они не входят.`,
  '',
  '## Вывод',
  '',
  `Однословных лемм в карточках: ${singleKeys.size}; цель T1 — 4 000+. Из ${singles.length} однословных форм глав ${exact.length} уже есть в карточках; ещё около ${naive.length} — словоформы (артикль, множественное число) известных лемм; около ${stillUnmatched} требуют лемматизации и новых записей (L3).`,
  '',
];

const target = path.join(siteRoot, 'docs', 'audits', '2026-12-06-lexicon-baseline.md');
fs.mkdirSync(path.dirname(target), {recursive: true});
fs.writeFileSync(target, lines.join('\n'));
console.log(lines.join('\n'));
console.log(`\nwritten ${path.relative(siteRoot, target)}`);
