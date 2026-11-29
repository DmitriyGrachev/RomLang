import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {selectionTime, serializePracticeSelection} from './fixtures/practice-selection.mjs';

// Captured from origin/main at b73dc672d03b07ae194fb7e202f64e949f426fe7.
// To reproduce, extract `git archive <baseline> site` into a scratch directory.
// Copy in this branch's bench-event-log.mjs and fixtures/practice-selection.mjs
// at their original paths, then run this from the extracted repo root:
// node --experimental-strip-types --input-type=module -e "import {writeFileSync} from 'node:fs'; import {selectionTime,serializePracticeSelection} from './site/tests/fixtures/practice-selection.mjs'; Date.now = () => selectionTime; for (const n of [1000,5000]) writeFileSync('site/tests/fixtures/practice-main-'+n+'.jsonl',serializePracticeSelection(n))"
for (const size of [1_000, 5_000]) {
  test(`practice, drafts and 5/10/15-task sessions match main with ${size} seeded events`, t => {
    t.mock.timers.enable({apis: ['Date'], now: selectionTime});
    const expected = readFileSync(new URL(`./fixtures/practice-main-${size}.jsonl`, import.meta.url), 'utf8');
    assert.equal(serializePracticeSelection(size), expected);
  });
}
