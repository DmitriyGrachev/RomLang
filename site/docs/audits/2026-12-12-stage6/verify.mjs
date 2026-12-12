// Run from site/ after rebuilding editions and the language index.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {deepChapters, deepSources, studyLevels} from '../../../lib/course/deep.ts';
import {lessonStorageKey} from '../../../lib/course/lesson-session.ts';
import {visualsForChapter} from '../../../lib/course/theory-visuals.ts';
import {coverageLink} from '../../../lib/course/coverage-material.ts';
import editions from '../../../content/deep/editions.json' with {type: 'json'};
import {createHash} from 'node:crypto';
import {gradeDeepAnswer} from '../../../lib/course/deep-grading.ts';
import {listeningAnswerKey} from '../../../lib/course/listening-answers.ts';
import {importAnswerKey} from '../../../lib/course/editions.ts';
import {buildCoverage} from '../../../lib/course/coverage.ts';
import {pathProjection} from '../../../scripts/build-content-bundles.mjs';
import {communicationChapters as added} from '../../../tests/fixtures/communication-chapters.ts';

function snapshot(path) {
  return JSON.parse(execFileSync('git', ['show', '5ac136b:site/' + path + '.json'],
    {encoding: 'utf8', maxBuffer: 32 << 20}));
}
const current = path => JSON.parse(readFileSync(path + '.json', 'utf8'));
const legacy = obj => Object.fromEntries(Object.entries(obj).filter(([id]) => !added.has(id.slice(0, 7))));
for (const level of studyLevels) {
  for (const [file, field] of [['deep', 'id'], ['visuals', 'chapterId']]) {
    const path = 'content/' + file + '/' + level;
    assert.deepEqual(current(path).filter(item => !added.has(item[field])), snapshot(path), path);
  }
  const path = 'content/coverage/' + level;
  assert.deepEqual(legacy(current(path)), snapshot(path), path);
}
for (const path of ['content/deep/recovery', 'lib/course/edition-index']) {
  assert.deepEqual(legacy(current(path)), snapshot(path), path);
}
assert.deepEqual({...editions, exercises: legacy(editions.exercises)}, snapshot('content/deep/editions'));

// Keep the field order of buildContentBundles, because it is part of the draft key.
function checkpoint(chapter) {
  const keys = Object.keys(chapter.editionIndex ?? {});
  const subset = group => Object.fromEntries(keys.filter(key => group[key]).map(key => [key, group[key]]));
  return lessonStorageKey(null, chapter.id, {
    chapter,
    editions: keys.length ? {exercises: subset(editions.exercises), productive: subset(editions.productive)} : undefined,
    sources: Object.fromEntries(chapter.sourceIds.map(id => [id, deepSources[id]])),
    visuals: visualsForChapter(chapter.id),
    coverage: Object.fromEntries(chapter.objectives.map(({id}) => [id, coverageLink(id)])),
  });
}
const hash = chapters => createHash('sha256').update(JSON.stringify(chapters.map(checkpoint))).digest('hex');
// Digest of all 127 real lessonStorageKey values before the first insertion (5ac136b).
const original = deepChapters.filter(c => !added.has(c.id));
assert.equal(original.length, 127);
assert.equal(original.flatMap(c => c.exercises).length, 4315);
assert.equal(hash(original), '05bd9dd809f4c7119e3031b80d8eacc187792e0e2ce26492f50e8f75865d3bd7');
console.log('Previous lessons, checkpoint keys and archive entries unchanged:', original.length);

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
function rows(path) {
  return read(path).split(/\r?\n/).filter(line => /^\| [FRTC]\d\d \|/.test(line))
    .map(line => line.split('|').slice(1, -1).map(s => s.trim()));
}
const planned = rows('../2026-12-12-stage0/communication-matrix.md').filter(row => row.at(-1) !== '—');
const matrix = rows('./communication-matrix.md');
assert.equal(planned.length, 130);
assert.deepEqual(matrix.map(row => row[0]).sort(), planned.map(row => row[0]).sort());
const assigned = rows('../2026-12-12-stage0/p1-map.md').filter(row => row[5] === '6');
assert.deepEqual(assigned.map(row => row[0]).sort(), ['C07', 'T34']);
const route = pathProjection().chapters;
assert.equal(route.length, 144);
const report = [];
let keys = 0, missingMarks = 0, listening = 0;
for (const [id, {after, topics}] of added) {
  const pos = route.findIndex(c => c.id === id);
  const c = deepChapters.find(ch => ch.id === id);
  assert.equal(route[pos - 1].id, after, id);
  assert.equal(route[pos].sectionId, route[pos - 1].sectionId, id);
  assert.ok(c.prerequisites.includes(after), id);
  assert.equal(c.sinceSchedulePolicy, 4, id);
  assert.ok(visualsForChapter(id).length, id);
  for (const row of buildCoverage(c, [])) {
    assert.equal(row.editorial, 'available', row.objective.id + ' ' + [...row.gaps, ...row.unlinked]);
  }
  const note = read('authors/' + id.slice(2) + '.md');
  for (const [i, topic] of topics.entries()) {
    assert.ok(note.includes(topic), topic + ' missing from author notes');
    const [code, priority, name, before, now, chapter, goal, range, suffix] = matrix.find(r => r[0] === topic);
    const old = planned.find(r => r[0] === topic);
    assert.deepEqual([code, priority, name, before, now, chapter, range, suffix],
      [topic, old.at(-1), old[2], old[11], 'ПОЛНО', id, (2*i+1) + '–' + (2*i+2), topic.toLowerCase()]);
    const word = c.vocabulary[i];
    assert.ok(word?.ro && word.ru, topic);
    assert.ok(coverageLink(id + '.' + goal).vocabulary.includes(word.ro), topic + ' vocabulary');
    const pair = c.examples.slice(2*i, 2*i+2);
    assert.equal(new Set(pair.map(x => x.ro)).size, 2, topic);
    assert.ok(pair.every(ex => ex.ro && ex.ru && ex.why), topic);
    for (const mode of ['practice', 'control', 'retention']) {
      const expected = [id, mode, suffix].join('.');
      const task = c.exercises.find(item => item.id === expected);
      assert.equal(task?.objectiveId, id + '.' + goal, expected);
      assert.equal(task.mode, mode, expected);
      assert.equal(task.familyId, expected, expected);
    }
  }
  const counts = {practice: 0, control: 0, retention: 0, reserve: 0};
  for (const task of c.exercises) {
    counts[task.recovery ? 'reserve' : task.mode]++;
    assert.equal(task.sinceSchedulePolicy, 4, task.id);
    for (const rules of [undefined, 2, 3, 4]) assert.equal(importAnswerKey(c, task, rules), null, task.id);
    if (task.kind === 'explain') continue;
    assert.equal(gradeDeepAnswer('răspuns greșit', task).status, 'incorrect', task.id);
    for (const answer of task.answers) {
      assert.equal(gradeDeepAnswer(answer, task).status, 'correct', task.id);
      keys++;
      const plain = answer.normalize('NFD').replace(/\p{M}/gu, '');
      if (plain !== answer && task.kind !== 'choice' && !task.answers.includes(plain)) {
        assert.equal(gradeDeepAnswer(plain, task).status, 'spelling', task.id + ' ' + plain);
        missingMarks++;
      }
    }
  }
  for (const q of [...c.listening.questions, ...c.listening.transferQuestions]) {
    const key = listeningAnswerKey(q);
    for (const answer of key.answers) {
      assert.equal(gradeDeepAnswer(answer, key).status, 'correct', id + ' ' + answer);
      listening++;
    }
  }
  assert.equal(counts.practice, c.level === 'B2' ? 20 : 12, id);
  assert.equal(counts.reserve, 3, id);
  report.push({id, after, section: route[pos].sectionId, topics: topics.length, ...counts});
}
console.table(report);
const totals = Object.fromEntries(['topics', 'practice', 'control', 'retention', 'reserve']
  .map(k => [k, report.reduce((n, row) => n + row[k], 0)]));
assert.equal(totals.topics, 130);
console.log({keys, missingMarks, listening, ...totals});
