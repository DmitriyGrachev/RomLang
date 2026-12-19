// Read-only check of the course theory: cited sources, terminology, spelling and a known gap.
// Usage, from any folder: node site/docs/audits/2026-12-19-learner-review/scripts/theory-check.mjs
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';

const site = fileURLToPath(new URL('../../../../', import.meta.url)).replace(/\\/g, '/');
const content = (file) => `${site}content/${file}`;
const levels = ['A0', 'A1', 'A2', 'B1', 'B2'];

const layers = {
  deep: levels.map((level) => content(`deep/${level}.json`)),
  legacy: ['A1', 'A2', 'B1', 'B2', 'depth-A1', 'depth-A2', 'depth-B1', 'depth-B2', 'theory-B2', 'A1-support']
    .map((name) => content(`${name}.json`)),
  academy: fs.readdirSync(content('academy')).filter((f) => f.endsWith('.json')).map((f) => content(`academy/${f}`)),
  reference: fs.readdirSync(`${site}lib/course/grammar-tables`).filter((f) => f.endsWith('.ts'))
    .map((f) => `${site}lib/course/grammar-tables/${f}`),
  guide: [`${site}app/components/GrammarSystemGuide.tsx`],
};

function stringsOf(file) {
  const raw = fs.readFileSync(file, 'utf8');
  if (!file.endsWith('.json')) return [raw];
  const out = [];
  const walk = (value) => {
    if (typeof value === 'string') out.push(value);
    else if (Array.isArray(value)) value.forEach(walk);
    else if (value && typeof value === 'object') Object.values(value).forEach(walk);
  };
  walk(JSON.parse(raw));
  return out;
}

const text = Object.fromEntries(
  Object.entries(layers).map(([name, files]) => [name, files.filter((f) => fs.existsSync(f)).flatMap(stringsOf).join('\n')]),
);
const names = Object.keys(layers);
const row = (label, re) => label.padEnd(40) + names.map((n) => String((text[n].match(re) || []).length).padStart(10)).join('');
const header = (label) => label.padEnd(40) + names.map((n) => n.padStart(10)).join('');

// 1. Sources cited by chapters and reference articles.
const chapters = levels.flatMap((level) => {
  const data = JSON.parse(fs.readFileSync(content(`deep/${level}.json`), 'utf8'));
  return Array.isArray(data) ? data : data.chapters;
});
const withRefs = chapters.filter((ch) => (ch.ruleReferences || []).length);
const refCount = withRefs.reduce((sum, ch) => sum + ch.ruleReferences.length, 0);
const cefr = withRefs.flatMap((ch) => ch.ruleReferences).filter((r) => /CEFR/.test(r.title || '')).length;
const refSources = layers.reference.reduce(
  (sum, f) => sum + (fs.readFileSync(f, 'utf8').match(/source|DOOM|GBLR|GALR|dexonline/gi) || []).length, 0);
console.log(`Главы: ${chapters.length}, без ruleReferences: ${chapters.length - withRefs.length}`);
console.log(`Ссылок в остальных главах: ${refCount}, из них на CEFR: ${cefr}`);
console.log(`Упоминаний источников в справочнике (grammar-tables): ${refSources}`);

// 2. Competing names for the same notion.
const terms = {
  'perfect compus (лат.)': /perfect compus|перфект компус/gi,
  '«составное прошедшее»': /составн\S* прошедш/gi,
  '«сложное прошедшее»': /сложн\S* прошедш/gi,
  'conjunctiv / конъюнктив': /conjunctiv|конъюнктив/gi,
  '«сослагательное»': /сослагательн/gi,
  'генитив / датив': /генитив|датив(?!н)/gi,
  'родительный / дательный': /родительн|дательн/gi,
  'клитика': /клитик/gi,
  'средний род': /средн\S* род/gi,
  'нейтральный род': /нейтральн\S* род/gi,
  'герундий': /герунди/gi,
  'деепричастие': /деепричаст/gi,
};
console.log('\n' + header('Термин'));
for (const [label, re] of Object.entries(terms)) console.log(row(label, re));

const chaptersUsing = (re) => chapters
  .filter((ch) => re.test(JSON.stringify(ch)))
  .map((ch) => ch.id);
const compound = chaptersUsing(/составн\S* прошедш/i);
const complex = chaptersUsing(/сложн\S* прошедш/i);
console.log(`\nГлавы с «составным прошедшим» (${compound.length}): ${compound.join(' ')}`);
console.log(`Главы со «сложным прошедшим» (${complex.length}): ${complex.join(' ')}`);

// 3. Spelling that the course should not contain outside lessons about it.
const spelling = {
  'седиль ş ţ': /[şţŞŢ]/g,
  'sînt, sîntem, sînteți': /\bs[îÎ]nt(em|eți|eţi)?\b/g,
  'nici un / nici o (проверить контекст)': /\bnici (un|o|unul|una)\b/gi,
  'fi-ți': /\bfi-ți\b/gi,
  'deasemenea': /\bdeasemenea\b/gi,
};
console.log('\n' + header('Написание'));
for (const [label, re] of Object.entries(spelling)) console.log(row(label, re));

// 4. Known gap: initial e in eu, el, ea, este... is pronounced with [j].
console.log('\n' + header('Пробел'));
console.log(row('«й» в eu, el, ea, este', /\[j|«й[еэ]|«ие|ieste|\bieu\b|\biel\b|йотир/gi));
