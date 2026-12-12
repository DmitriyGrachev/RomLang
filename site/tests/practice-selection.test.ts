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
  test(`practice, drafts and sessions match main except for the not-yet-due objective in ${size} events`, t => {
    t.mock.timers.enable({apis: ['Date'], now: selectionTime});
    const expected = readFileSync(new URL(`./fixtures/practice-main-${size}.jsonl`, import.meta.url), 'utf8');
    // Keep the original fixtures. Only the locked objective changes: skip it
    // in the chapter round and offer its familiar practice on a direct visit.
    const locked = size === 1_000 ? 2 : 3;
    const training = size === 1_000 ? ['intro.03', '05'] : ['02', '04', '10', '11', '16'];
    const rows = expected.trimEnd().split('\n').map(line => {
      const row = JSON.parse(line);
      const selection = row.draft ?? row;
      if (row.route === 'G.A0.01~retention') {
        selection.ids = selection.ids.filter((id: string) => id !== `G.A0.01.retention.0${locked}`);
      } else if (row.route === `G.A0.01~retention~G.A0.01.o${locked}`) {
        selection.ids = training.map(id => 'G.A0.01.practice.' + id);
        if (row.draft) row.draft.mode = 'practice';
      }
      return JSON.stringify(row);
    });
    assert.equal(serializePracticeSelection(size), rows.join('\n') + '\n');
  });
}
