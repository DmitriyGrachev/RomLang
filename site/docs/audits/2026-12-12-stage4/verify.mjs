// Из site/ на срезе этапа 4: node --experimental-strip-types docs/audits/2026-12-12-stage4/verify.mjs
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {deepChapters, studyLevels} from '../../../lib/course/deep.ts';
import {addRecoveryChecks} from '../../../lib/course/deep-recovery.ts';
import {gradeDeepAnswer} from '../../../lib/course/deep-grading.ts';
import {currentPracticeRevision} from '../../../lib/course/practice-progress.ts';
import {importAnswerKey} from '../../../lib/course/editions.ts';
import {buildCoverage} from '../../../lib/course/coverage.ts';
import {pathProjection} from '../../../scripts/build-content-bundles.mjs';

function original(file) {
  return JSON.parse(execFileSync('git', ['show', '60bc5af:site/content/deep/' + file + '.json'],
    {encoding: 'utf8', maxBuffer: 32 << 20}));
}

const recovery = original('recovery');
const old = new Map(studyLevels.flatMap(original).map(c => [c.id, addRecoveryChecks(c, recovery)]));
assert.deepEqual(deepChapters.filter(c => old.has(c.id)).map(c => c.id), [...old.keys()]);
const report = [];
let unchanged = 0;
let keys = 0;
for (const chapter of deepChapters) {
  const prior = old.get(chapter.id);
  const items = new Map(chapter.exercises.map(e => [e.id, e]));
  if (prior) {
    for (const field of ['objectives', 'writing', 'speaking', 'listening', 'prerequisites', 'legacyLessonIds']) {
      assert.deepEqual(chapter[field], prior[field], chapter.id + ' ' + field);
    }
    for (const e of prior.exercises) {
      assert.deepEqual(items.get(e.id), e, e.id);
      items.delete(e.id);
      unchanged++;
    }
  } else {
    for (const row of buildCoverage(chapter, [])) {
      assert.equal(row.editorial, 'available', row.objective.id + ' ' + [...row.gaps, ...row.unlinked]);
    }
  }
  if (!items.size) continue;
  const counts = {practice: 0, control: 0, retention: 0, reserve: 0};
  for (const item of items.values()) {
    counts[item.recovery ? 'reserve' : item.mode]++;
    if (item.mode === 'practice' && prior) {
      assert.equal(item.practiceRevision, currentPracticeRevision(prior) + 1, item.id);
    }
    for (const rules of [undefined, 4]) assert.equal(importAnswerKey(chapter, item, rules), null, item.id);
    if (item.kind === 'explain') continue;
    for (const key of item.answers) {
      assert.equal(gradeDeepAnswer(key, item).status, 'correct', item.id);
      keys++;
    }
    assert.equal(gradeDeepAnswer('răspuns greșit', item).status, 'incorrect', item.id);
  }
  report.push({id: chapter.id, revision: currentPracticeRevision(chapter), ...counts});
}
assert.equal(unchanged, 3686);
assert.equal(report.length, 18);
assert.equal(deepChapters.length, 124);
console.table(report);
const totals = Object.fromEntries(['practice', 'control', 'retention', 'reserve']
  .map(k => [k, report.reduce((n, row) => n + row[k], 0)]));
console.log({unchanged, keys, ...totals});
const route = pathProjection().chapters;
for (const [index, chapter] of route.entries()) {
  if (old.has(chapter.id)) continue;
  assert.equal(chapter.sectionId, route[index - 1].sectionId, chapter.id);
  console.log(route[index - 1].id, chapter.id, route[index + 1].id, chapter.sectionId);
}

// Check the evidence references, including grouped IDs, against the actual bank.
function rows(path) {
  return readFileSync(new URL(path, import.meta.url), 'utf8').split(/\r?\n/)
    .filter(line => /^\| A\d{3} \|/.test(line))
    .map(line => line.split('|').slice(1, -1).map(s => s.trim()));
}
function expand(list) {
  return list.split(',').flatMap(entry => {
    if (!entry.includes('–')) return [entry];
    const [start, end] = entry.split('–').map(Number);
    return Array.from({length: end - start + 1}, (_, i) => String(start + i).padStart(2, '0'));
  });
}
const matrix = rows('./grammar-matrix.md');
const p1 = rows('../2026-12-12-stage0/p1-map.md').filter(row => row[4] === '4').map(row => row[0]);
assert.equal(p1.length, 36);
assert.deepEqual(matrix.filter(row => row[1] === 'P1').map(row => row[0]).sort(), p1.sort());
assert.equal(new Set(matrix.map(row => row[0])).size, 53);
for (const [id, , , , status, chapterId, examples, practice, control, retention, transfer] of matrix) {
  const c = deepChapters.find(ch => ch.id === chapterId);
  assert.equal(status, 'ПОЛНО', id);
  const translated = new Set();
  for (const ref of expand(examples)) {
    if (ref === 'Т') {
      const section = c.sections.find(s => s.key === 'contrasts');
      assert.match(section.body.join(' '), /În caz că nu vii, începem fără tine .*Если вдруг ты не придёшь/);
      translated.add('În caz că nu vii, începem fără tine.');
      continue;
    }
    const pair = /^К(\d+)([лп])$/.exec(ref);
    const example = pair ? c.contrasts[Number(pair[1]) - 1][pair[2] === 'л' ? 'left' : 'right'] : c.examples[Number(ref) - 1];
    assert.ok(example?.ro && example.ru && example.why, id + ' ' + ref);
    translated.add(example.ro);
  }
  assert.ok(translated.size >= 2, id);
  const check = (mode, suffix) => {
    const task = c.exercises.find(item => item.id === [chapterId, mode, suffix].join('.'));
    assert.equal(task?.mode, mode, [id, chapterId, mode, suffix].join(' '));
  };
  for (const [mode, list] of Object.entries({practice, control, retention})) {
    for (const suffix of expand(list)) check(mode, suffix);
  }
  if (transfer !== 'отсрочка') {
    for (const name of transfer.split(',')) check(...name.split('.'));
  }
}
console.log('Matrix:', matrix.length, 'rows including', p1.length, 'P1');
