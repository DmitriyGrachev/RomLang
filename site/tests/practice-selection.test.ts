import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {selectionHistory, selectionTime, serializePracticeSelection} from './fixtures/practice-selection.mjs';

// Captured from origin/main at b73dc672d03b07ae194fb7e202f64e949f426fe7.
// To reproduce, extract `git archive <baseline> site` into a scratch directory.
// Copy in bench-event-log.mjs and fixtures/practice-selection.mjs from 66bd9e9
// at their original paths, then run this from the extracted repo root:
// node --experimental-strip-types --input-type=module -e "import {writeFileSync} from 'node:fs'; import {selectionTime,serializePracticeSelection} from './site/tests/fixtures/practice-selection.mjs'; Date.now = () => selectionTime; for (const n of [1000,5000]) writeFileSync('site/tests/fixtures/practice-main-'+n+'.jsonl',serializePracticeSelection(n))"
for (const size of [1_000, 5_000]) {
  test(`practice, drafts and sessions preserve the baseline except for admission and fresh control priority in ${size} events`, t => {
    t.mock.timers.enable({apis: ['Date'], now: selectionTime});
    const expected = readFileSync(new URL(`./fixtures/practice-main-${size}.jsonl`, import.meta.url), 'utf8');
    // Keep the original fixtures. The due controls move ahead of training
    // and a direct visit to the locked objective serves familiar practice.
    const locked = size === 1_000 ? 2 : 3;
    const training = size === 1_000 ? ['intro.03', '05'] : ['02', '04', '10', '11', '16'];
    const rows = expected.trimEnd().split('\n').map(line => {
      const row = JSON.parse(line);
      const selection = row.draft ?? row;
      if (row.route.startsWith('G.A0.01~control')) {
        const order = size === 1_000 ? [2,3,4,1,5,6] : [2,4,5,1,3,6];
        selection.ids = order.map(i => 'G.A0.01.control.0' + i).filter(id => selection.ids.includes(id));
      } else if (row.route === 'G.A0.01~retention') {
        selection.ids = selection.ids.filter((id: string) => id !== `G.A0.01.retention.0${locked}`);
      } else if (row.route === `G.A0.01~retention~G.A0.01.o${locked}`) {
        selection.ids = training.map(id => 'G.A0.01.practice.' + id);
        if (row.draft) row.draft.mode = 'practice';
      }
      return JSON.stringify(row);
    });
    const log = selectionHistory(size);
    assert.equal(serializePracticeSelection(log), rows.join('\n') + '\n');

    // The same old log on the live roster. Keep mistakes, draft metadata,
    // locked goals and all unaffected selections byte-for-byte identical.
    const prefix = 'G.A0.01.practice.';
    const closed = new Set(['02', '06', '07', '08', '12', '14', '15'].map(id => prefix + id));
    const practice = JSON.parse(rows[0]).ids as string[];
    // Of the surviving questions these were answered correctly, oldest
    // last contact first. In the longer log 04 still needs correction.
    const correct = size === 1_000 ? ['05', 'intro.03', '10']
      : ['09', 'intro.03', 'intro.02', '01', '05', '16', 'cine-citeste', '11', '10'];
    const seen = (size === 1_000 ? correct : ['04', ...correct]).map(id => prefix + id);
    const pool = [...practice.filter(id => !seen.includes(id) && !closed.has(id)), ...seen];
    assert.equal(pool.length, 13);
    const kind = (id: string) => /intro|cine-citeste/.test(id) ? 0
      : /\.0[1345]$/.test(id) ? 1 : id.endsWith('.13') ? 3 : 2;
    const live = rows.map(line => {
      const row = JSON.parse(line);
      if (row.route.startsWith('G.A0.01~') && row.items) {
        const count = Number(row.route.split('~')[1]);
        row.items = pool.slice(0, count).sort((a, b) => kind(a) - kind(b))
          .map(exerciseId => ({chapterId: 'G.A0.01', exerciseId}));
      } else if (!row.items) {
        const selection = row.draft ?? row;
        selection.ids = selection.ids.filter((id: string) => !closed.has(id)).map((id: string) =>
          id.replace('.control.01', '.control.mesaj-dan').replace('.retention.01', '.retention.acasa'));
      }
      return JSON.stringify(row);
    });
    assert.equal(serializePracticeSelection(log, true), live.join('\n') + '\n');
  });
}
