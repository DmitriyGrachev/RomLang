import assert from 'node:assert/strict';
import test from 'node:test';
import {createContentClient} from '../lib/course/content-client.ts';
import type {Presentation} from '../lib/course/lesson-steps.ts';
import {chapterPresentation} from '../scripts/build-content-bundles.mjs';

const chapter = {
  id: 'G.A1.03',
  level: 'A1',
  exercises: [
    {id: 'p1', mode: 'practice', answers: ['Eu']},
    {id: 'p2', mode: 'practice'},
    {id: 'p3', mode: 'practice'},
    {id: 'c', mode: 'control'},
    {id: 'r', mode: 'retention'},
  ],
};
const expected: Record<string, Presentation> = {
  p1: {as: 'listen', say: 'Eu sunt aici, tu ești acolo.', options: ['Eu', 'Tu', 'El']},
  p2: {as: 'choice', options: ['Eu', 'Tu', 'El']},
  p3: {as: 'tiles', ask: 'Собери фразу.', tokens: ['Noi', 'suntem', 'aici.'], extra: ['sunt']},
};
const levels = {
  A1: {...expected, c: expected.p2, r: expected.p2, other: expected.p1},
  A2: {p1: expected.p2},
  B1: {},
  B2: {},
};

test('chapter variants belong only to practice in the matching chapter and level', () => {
  const before = structuredClone(chapter);
  assert.deepEqual(chapterPresentation(chapter, levels), {presentation: expected});
  assert.deepEqual(chapterPresentation({...chapter, level: 'A2'}, levels), {presentation: levels.A2});
  assert.deepEqual(chapter, before);
});

test('chapters without matching practice omit presentation entirely', () => {
  for (const level of ['A0', 'B1', 'B2']) {
    assert.deepEqual(chapterPresentation({...chapter, level}, levels), {});
  }
  assert.deepEqual(chapterPresentation({...chapter, exercises: [{id: 'missing', mode: 'practice'}]}, levels), {});
});

test('loadChapter reads variants alongside the unchanged chapter in one bundle', async () => {
  const key = 'deep/' + chapter.id + '.json';
  const client = createContentClient(async path => {
    if (path === '/content/index.json') return Response.json({bundlePaths: {[key]: 'hash/' + key}});
    assert.equal(path, '/content/hash/' + key);
    return Response.json({chapter, ...chapterPresentation(chapter, levels)});
  });
  const result = await client.loadChapter(chapter.id);
  assert.deepEqual(result.chapter, chapter);
  assert.deepEqual(result.presentation, expected);
});
