// From site run node --experimental-strip-types scripts/speaking-audit.mjs
import {writeFileSync} from 'node:fs';
import {read} from './validate-lesson-words.mjs';
import {deepChapters} from '../lib/course/deep.ts';
import {publishedCoverage} from '../lib/course/coverage-material.ts';
import {buildLessonSteps, isVisibleLessonStep} from '../lib/course/lesson-steps.ts';
import {romanianTextSegments} from '../lib/course/romanian-glossary.ts';

const result = [];
const gaps = new Map();
const coverage = {};
const levels = ['A1', 'A2', 'B1', 'B2'];
const variants = Object.assign({}, ...levels.map(level => read('presentation/' + level)));
function measure(text, id, group) {
  const count = coverage[group] ??= {total: 0, matched: 0};
  for (const {text: token, entry} of romanianTextSegments(text, {chapterId: id})) {
    if (!/^[\p{Script=Latin}\p{M}]+(?:[-’'][\p{Script=Latin}\p{M}]+)*$/u.test(token)) continue;
    count.total++;
    if (entry?.ru.trim()) count.matched++;
    else {
      const key = token.toLocaleLowerCase('ro');
      if (!gaps.has(key)) gaps.set(key, new Set());
      gaps.get(key).add(id);
    }
  }
}

const rows = [];
for (const level of levels) {
  const counts = {type: 0, choice: 0, tiles: 0, listen: 0};
  for (const chapter of deepChapters) {
    if (chapter.level !== level) continue;
    let run = [];
    let listening = 0;
    const steps = buildLessonSteps(chapter, [], publishedCoverage).filter(isVisibleLessonStep);
    for (const step of steps) {
      if (step.kind !== 'practice') continue;
      const item = step.exercise;
      const entry = variants[item.id];
      const kind = entry?.as ?? (item.choices ? 'choice' : 'type');
      counts[kind]++;
      if (kind === 'listen') listening++;
      if (kind === 'type') run.push(item.id.split('.').at(-1));
      else run = [];
      if (run.length === 4) result.push(chapter.id + ' — ' + run.join(', '));
      for (const text of [item.prompt, item.context, ...item.choices ?? []]) {
        if (text) measure(text, chapter.id, 'Условия практики A1–B2');
      }
    }
    if (listening < 2) result.push(chapter.id + ' — подходящих пропусков нет.');
  }
  rows.push(counts);
}
const talks = ['A0','A1','A2','B1','B2','topics'].flatMap(level => read('dialogues/' + level));
for (const {lines,chapterId} of talks) for (const {ro} of lines) measure(ro,chapterId,'Разговоры');
function row(level, counts) {
  const {type, choice, tiles, listen} = counts;
  const total = type + choice + tiles + listen;
  return '| ' + [level,total,type,choice,tiles,listen,(100 * type / total).toFixed(1).replace('.', ',') + ' %'].join(' | ') + ' |';
}
const total = Object.fromEntries(Object.keys(rows[0]).map(k => [k, rows.reduce((s,r)=>s+r[k],0)]));
const words = Object.values(read('lesson-words')).flat();
const topics = read('topics');
const body = [
  '# Практика, разговоры и переводы', '',
  'Счёт по видимым шагам урока с доступным румынским голосом. Без него задания на слух превращаются в обычные пропуски. Контроль и проверка через несколько дней остаются письменными. Исключение — 158 вопросов с готовыми репликами: там ученик выбирает вариант, потому что ключ знает только одну из верных фраз.', '',
  '| Уровень | Заданий | Ввод | Выбор | Плитки | На слух | Доля ввода |',
  '|---|---:|---:|---:|---:|---:|---:|',
  ...rows.map((counts,i)=>row(levels[i],counts)), row('Всего',total), '',
  'В ' + Object.keys(read('lesson-words')).length + ' уроках выбрано ' + words.length + ' слов для повторения. В ' + topics.length + ' темах ' + topics.reduce((sum,t)=>sum+t.words.length,0) + ' карточек. Всего ' + talks.length + ' разговоров и ' + Object.values(read('extra-practice')).flat().length + ' дополнительных фраз.', '',
  '## Исключения', '',
  'В указанных главах B2 четыре развёрнутых объяснения идут подряд. Ученик формулирует ответ сам. Числа обозначают последние части ID заданий.', '',
  ...result.map(t=>'- ' + t), '',
  '## Перевод по нажатию', '',
  'Проверены латинские слова в исходных условиях, контексте и вариантах практики, а также все реплики. Повторы учтены. Имена, сокращения, фрагменты слов и обозначения тоже попадают в подсчёт. До проверки ответа приложение дополнительно скрывает слова, которые могут его выдать.', '',
  ...Object.entries(coverage).map(([k,{matched,total}])=>'- '+k+' — '+matched+' из '+total+' ('+(100*matched/total).toFixed(1).replace('.',',')+' %).'), '',
  '### Формы без отдельного перевода', '',
  'Рядом приведены первые три места, где встретилась форма. Список можно обновить из site командой ' + String.fromCharCode(96) + 'node --experimental-strip-types scripts/speaking-audit.mjs' + String.fromCharCode(96) + '.', '',
  ...[...gaps.entries()].sort(([a],[b])=>a.localeCompare(b,'ro')).map(([word,ids])=>'- '+word+' — '+[...ids].slice(0,3).join(', ')), '',
];
console.log(body.slice(5,12).join('\n'),coverage,gaps.size);
writeFileSync(new URL('../docs/speaking-practice.md', import.meta.url), body.join('\n'));
