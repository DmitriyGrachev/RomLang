import {existsSync, readdirSync, readFileSync} from 'node:fs';
import test from 'node:test';
import type {WordEntry} from '../lib/course/types.ts';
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

// Compares with the real built shards when a build is present (dist/client/content/<hash>/dict/<level>.json).
function builtShards() {
  const root = new URL('../dist/client/content/', import.meta.url);
  if (!existsSync(root)) return undefined;
  const found = new Map<string, {words: WordEntry[]}>();
  for (const hash of readdirSync(root)) {
    for (const level of dictionaryLevels) {
      const file = new URL(`${hash}/dict/${level}.json`, root);
      if (existsSync(file)) found.set(level, JSON.parse(readFileSync(file, 'utf8')));
    }
  }
  return dictionaryLevels.every(level => found.has(level)) ? found : undefined;
}

test('built dictionary shards rebuild the bundled dictionary order', {skip: !builtShards() && 'no built dist/client/content in this environment'}, () => {
  const shards = builtShards()!;
  const rebuilt = dictionaryInCatalogOrder(dictionaryLevels.map(level => shards.get(level)!.words));
  assert.deepEqual(rebuilt.map(word => word.id), dictionary.map(word => word.id));
});
