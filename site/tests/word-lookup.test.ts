import test from 'node:test';
import assert from 'node:assert/strict';
import {dictionary} from '../lib/course/data.ts';
import {dictionaryInCatalogOrder, dictionaryLevels, createWordLookup} from '../lib/course/word-lookup.ts';

test('shard order reproduces the bundled dictionary order', () => {
  const shards = dictionaryLevels.map(level => dictionary.filter(word => word.moduleId.split('.')[0] === level));
  const rebuilt = dictionaryInCatalogOrder(shards);
  assert.equal(rebuilt.length, dictionary.length);
  assert.deepEqual(rebuilt.map(word => word.id), dictionary.map(word => word.id));
});

test('lookup loads each shard once and retries after a failure', async () => {
  const calls: string[] = [];
  let fail = true;
  const lookup = createWordLookup(async level => {
    calls.push(level);
    if (fail && level === 'B1') throw new Error('offline');
    return {words: dictionary.filter(word => word.moduleId.split('.')[0] === level)};
  });
  await assert.rejects(lookup(), /offline/);
  fail = false;
  const first = await lookup();
  assert.equal(await lookup(), first);
  assert.equal(first.length, dictionary.length);
  assert.equal(calls.length, 8);
});
