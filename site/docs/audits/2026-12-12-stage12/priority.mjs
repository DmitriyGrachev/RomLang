// Проверка адресов в матрицах. Содержательные выводы и границы приведены в README.md.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {deepChapterMap, deepChapters, deepExerciseMap} from '../../../lib/course/deep.ts';
import {examPapers, fullExamPapers, examProfile, fullExamProfile} from '../../../lib/course/exams.ts';

function table(stage, file) {
  const path = new URL('../2026-12-12-stage' + stage + '/' + file + '.md', import.meta.url);
  return readFileSync(path, 'utf8').split(/\r?\n/).filter(line => /^\| [A-Z]\d{2,3} \|/.test(line))
    .map(line => line.split('|').slice(1, -1).map(cell => cell.trim()));
}

function expand(list) {
  return list.split(',').flatMap(part => {
    const range = /^(\d+)–(\d+)$/.exec(part.trim());
    if (!range) return [part.trim()];
    const [, first, last] = range;
    assert.ok(+last >= +first);
    return Array.from({length: +last - +first + 1}, (_, i) => String(+first + i).padStart(first.length, '0'));
  });
}

const map = table(0, 'p1-map');
assert.equal(map.length, 90);
assert.equal(new Set(map.map(row => row[0])).size, 90);
assert.equal(map.filter(row => row[0].startsWith('A') || row[3] === 'P1').length, 86);
const assignments = new Map(map.map(row => [row[0], Number(row.at(-2))]));
const linked = new Set();
const chapter = id => deepChapterMap.get('G.' + id);
function check(id, mode, objective) {
  const item = deepExerciseMap.get(id);
  assert.equal(item?.mode, mode, id);
  if (objective) assert.equal(item.objectiveId, objective, id);
  linked.add(id);
}
function examples(row, column) {
  const refs = expand(row[column]);
  assert.ok(refs.length >= 2, row[0]);
  for (const n of refs) {
    const owner = deepChapterMap.get(row[5]);
    if (row[0] === 'A206' && n === 'Т') {
      assert.match(JSON.stringify(owner.sections), /În caz că nu vii, începem fără tine .«Если вдруг ты не придёшь, начнём без тебя»/);
      continue;
    }
    const contrast = /^К(\d+)(п|л)$/.exec(n);
    const example = contrast
      ? owner.contrasts[Number(contrast[1]) - 1][contrast[2] === 'п' ? 'right' : 'left']
      : owner.examples[Number(n) - 1];
    assert.ok(example?.ro && example.ru, row[0] + ' ' + n);
  }
}
const modes = ['practice', 'control', 'retention'];
for (const stage of [4, 5]) {
  const rows = table(stage, 'grammar-matrix').filter(row => row[1] === 'P1');
  assert.equal(rows.length, stage === 4 ? 36 : 25);
  for (const row of rows) {
    const id = row[0], prefix = row[5] + '.';
    assert.equal(assignments.get(id), stage, id);
    assignments.delete(id);
    assert.equal(row[4], 'ПОЛНО', id);
    examples(row, 6);
    for (const [i, mode] of modes.entries()) {
      for (const suffix of expand(row[7 + i])) check(prefix + mode + '.' + suffix, mode);
    }
    if (row[10] !== 'отсрочка') {
      for (const ref of expand(row[10])) check(prefix + ref, ref.split('.')[0]);
    }
  }
}

const communication = table(6, 'communication-matrix');
const overlap = ['C03', 'C11', 'F57', 'F58', 'F59', 'F60', 'R11'];
for (const id of ['T34', 'C07', ...overlap]) {
  const row = communication.find(row => row[0] === id);
  assert.equal(row[4], 'ПОЛНО', id);
  examples(row, 7);
  for (const mode of modes) check([row[5], mode, row[8]].join('.'), mode, row[5] + '.' + row[6]);
}
// Одна строка считается ровно один раз, даже если на неё ссылаются несколько этапов.
for (const [stage, ids] of [
  [2, 'X05 X07 X08'],
  [3, 'F57 F58 F59 F60 C03 C11 W06 W12 W15 W21 W23'],
  [6, 'T34 C07'],
  [10, 'R11 L05 L06 L07 L09 L10 L11 L12 S01 S02 S03 S04 X06'],
]) {
  for (const id of ids.split(' ')) {
    assert.equal(assignments.get(id), stage, id);
    assignments.delete(id);
  }
}
assert.equal(assignments.size, 0);
const reserves = papers => papers.filter(p => p.kind === 'reserve').map(p => p.id);
assert.deepEqual(reserves(fullExamPapers), reserves(examPapers));
assert.equal(new Set(reserves(examPapers)).size, 2);
assert.notEqual(fullExamProfile.version, examProfile.version);
assert.ok(chapter('B2.19').articleCheck && chapter('B2.19').writing.rubric.length);
assert.ok(chapter('B2.20').speaking.secondReply);
for (const id of ['A2.14', 'B2.23']) assert.ok(chapter(id).speaking.partnerCard);
assert.ok(chapter('B2.23').writing.transferRubric.length);
assert.ok(chapter('B2.25').writing.rubric.length);
assert.equal(chapter('B2.26').writing.sources.length, 2);
assert.ok(chapter('B2.32').writing.sources.some(s => s.title.includes('transcriere')));
assert.match(chapter('B2.04').writing.transferLabel, /заголовку/);
assert.match(chapter('B1.02').writing.transferLabel, /финалу/);
assert.equal(deepChapters.filter(c => c.speaking.reply).length, 110);
assert.equal(deepChapters.filter(c => c.speaking.model).length, 11);
console.log('Карта — 86 P1 и 4 дополнительные строки. Уникальных ссылок на упражнения в проверенных строках матриц —', linked.size);
