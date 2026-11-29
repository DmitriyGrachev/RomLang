import assert from 'node:assert/strict';
import test from 'node:test';
import {readProgressFile} from '../lib/course/progress-file.ts';

test('restore reads a backup above the old 32 MB limit once and rejects files above 256 MB before reading', async () => {
  const events = [{id: 'first'}, {id: 'second'}];
  let reads = 0;
  const text = async () => {
    reads++;
    return JSON.stringify({format: 'romana-progress', version: 1, events});
  };
  assert.deepEqual(await readProgressFile({size: 32_000_001, text}), events);
  assert.deepEqual(await readProgressFile({size: 256_000_000, text}), events);
  assert.equal(reads, 2);
  await assert.rejects(readProgressFile({size: 256_000_001, text}), /больше 256 МБ/);
  assert.equal(reads, 2);
});
