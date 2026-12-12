// Из site/ на срезе этапа 4: node --experimental-strip-types docs/audits/2026-12-12-stage4/verify.mjs
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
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
console.table(report);
console.log({unchanged, keys});
const route = pathProjection().chapters;
for (const [index, chapter] of route.entries()) {
  if (old.has(chapter.id)) continue;
  assert.equal(chapter.sectionId, route[index - 1].sectionId, chapter.id);
  console.log(route[index - 1].id, chapter.id, route[index + 1].id, chapter.sectionId);
}
