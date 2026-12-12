// Из site/ на срезе этапа 5: node --experimental-strip-types docs/audits/2026-12-12-stage5/verify.mjs
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {deepChapters, deepSources, studyLevels} from '../../../lib/course/deep.ts';
import {spacePracticeAnswers} from '../../../lib/course/exercise-order.ts';
import {stageFiveEditions} from '../../../lib/course/lesson-editions.ts';
import {lessonStorageKey} from '../../../lib/course/lesson-session.ts';
import {buildLessonSteps} from '../../../lib/course/lesson-steps.ts';
import {visualsForChapter} from '../../../lib/course/theory-visuals.ts';
import {coverageLink} from '../../../lib/course/coverage-material.ts';
import editions from '../../../content/deep/editions.json' with {type: 'json'};
import {addRecoveryChecks} from '../../../lib/course/deep-recovery.ts';
import {gradeDeepAnswer} from '../../../lib/course/deep-grading.ts';
import {currentPracticeRevision} from '../../../lib/course/practice-progress.ts';
import {importAnswerKey} from '../../../lib/course/editions.ts';
import {buildCoverage} from '../../../lib/course/coverage.ts';
import {pathProjection} from '../../../scripts/build-content-bundles.mjs';

function snapshot(path) {
  return JSON.parse(execFileSync('git', ['show', 'f77037e:site/' + path + '.json'],
    {encoding: 'utf8', maxBuffer: 32 << 20}));
}

const original = file => snapshot('content/deep/' + file);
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
    assert.equal(item.sinceSchedulePolicy, 4, item.id);
    counts[item.recovery ? 'reserve' : item.mode]++;
    if (item.mode === 'practice' && prior) {
      assert.equal(item.practiceRevision, currentPracticeRevision(prior) + 1, item.id);
    }
    for (const rules of [undefined, 2, 3, 4]) assert.equal(importAnswerKey(chapter, item, rules), null, item.id);
    if (item.kind === 'explain') continue;
    for (const key of item.answers) {
      assert.equal(gradeDeepAnswer(key, item).status, 'correct', item.id);
      keys++;
    }
    assert.equal(gradeDeepAnswer('răspuns greșit', item).status, 'incorrect', item.id);
  }
  report.push({id: chapter.id, revision: currentPracticeRevision(chapter), ...counts});
}
assert.equal(unchanged, 3946);
assert.equal(report.length, stageFiveEditions.size + 3);
assert.equal(deepChapters.length, 127);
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

let missingMarks = 0;
let wrongPunctuation = 0;
let wrongCase = 0;
for (const c of deepChapters) for (const item of c.exercises) {
  if (item.sinceSchedulePolicy !== 4 || item.kind === 'explain' || item.kind === 'choice') continue;
  const accepted = new Set(item.answers);
  for (const answer of accepted) {
    const plain = answer.normalize('NFD').replace(/\p{M}/gu, '');
    if (plain !== answer && !accepted.has(plain)) {
      assert.equal(gradeDeepAnswer(plain, item).status, 'spelling', item.id + ' ' + plain);
      missingMarks++;
    }
    if (item.punctuationSensitive) {
      for (const m of answer.matchAll(/[.?!,\-]/g)) {
        const bad = answer.slice(0, m.index) + answer.slice(m.index + 1);
        if (accepted.has(bad)) continue;
        assert.equal(gradeDeepAnswer(bad, item).status, 'incorrect', item.id + ' ' + bad);
        wrongPunctuation++;
      }
    }
    if (item.caseSensitive && answer !== answer.toLowerCase() && !accepted.has(answer.toLowerCase())) {
      assert.equal(gradeDeepAnswer(answer.toLowerCase(), item).status, 'incorrect', item.id);
      wrongCase++;
    }
  }
}
console.log({missingMarks, wrongPunctuation, wrongCase});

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
const p1 = rows('../2026-12-12-stage0/p1-map.md').filter(row => row[4] === '5').map(row => row[0]);
assert.equal(p1.length, 25);
assert.deepEqual(matrix.filter(row => row[1] === 'P1').map(row => row[0]).sort(), p1.sort());
assert.equal(new Set(matrix.map(row => row[0])).size, matrix.length);
assert.equal(matrix.length, 92);
const p2 = rows('../2026-12-12-stage0/grammar-matrix.md')
  .filter(row => row[15] === 'P2' && Number(row[0].slice(1)) >= 156);
assert.equal(p2.length, 52);
for (const [id] of p2) assert.ok(matrix.some(row => row[0] === id && row[1] === 'P2'), id);
for (const [id, , , , status, chapterId, examples, practice, control, retention, transfer] of matrix) {
  const c = deepChapters.find(ch => ch.id === chapterId);
  assert.equal(status, 'ПОЛНО', id);
  const translated = new Set();
  for (const ref of expand(examples)) {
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

// Reproduce both keys with the field order of buildContentBundles. Existing
// sources, visuals and coverage links for these chapters did not change.
const oldIndex = snapshot('lib/course/edition-index');
const oldEditions = original('editions');
function lessonBundle(chapter, archive) {
  const keys = Object.keys(chapter.editionIndex ?? {});
  const subset = group => Object.fromEntries(keys.filter(key => group[key]).map(key => [key, group[key]]));
  return {
    chapter,
    editions: keys.length ? {exercises: subset(archive.exercises), productive: subset(archive.productive)} : undefined,
    sources: Object.fromEntries(chapter.sourceIds.map(id => [id, deepSources[id]])),
    visuals: visualsForChapter(chapter.id),
    coverage: Object.fromEntries(chapter.objectives.map(({id}) => [id, coverageLink(id)])),
  };
}
const fingerprint = bundle => JSON.parse(lessonStorageKey(null, bundle.chapter.id, bundle)
  .slice('romana-lesson-v2:'.length)).slice(2);
const sequence = steps => steps.map(s => s.kind === 'practice' ? [s.id, s.exercise, s.choices] : s.id);
const pairs = new Map();
for (const {id} of report) {
  const prior = old.get(id);
  if (!prior) continue;
  if (prior.level === 'B2') {
    const series = Map.groupBy(prior.exercises.filter(e => e.mode === 'practice'), e => e.practiceRevision ?? 1);
    const practice = [...series.values()].flatMap(items => spacePracticeAnswers(items, e => e.answers));
    let index = 0;
    prior.exercises = prior.exercises.map(e => e.mode === 'practice' ? practice[index++] : e);
  }
  if (oldIndex[id]) prior.editionIndex = oldIndex[id];
  const before = lessonBundle(prior, oldEditions);
  const after = lessonBundle(deepChapters.find(c => c.id === id), editions);
  const previous = buildLessonSteps(prior, [], before.coverage);
  const expanded = buildLessonSteps(after.chapter, [], after.coverage);
  assert.deepEqual(sequence(previous), sequence(expanded.slice(0, previous.length)), id);
  pairs.set(id, [...fingerprint(before), ...fingerprint(after), previous.length]);
}
assert.deepEqual(pairs, stageFiveEditions);
console.log('Verified checkpoint pairs:', pairs.size);
