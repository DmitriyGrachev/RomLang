import assert from 'node:assert/strict';
import test from 'node:test';
import {deepChapters} from '../lib/course/deep.ts';
import {orderedOptions} from '../lib/course/exercise-order.ts';
import {emptyLessonDraft, rejectedLessonDraft} from '../lib/course/lesson-session.ts';
import {buildLessonSteps} from '../lib/course/lesson-steps.ts';
import type {Catalog} from '../lib/course/records.ts';
import {createLearningSync, settledSnapshotReceipts, v1LearningAdapter} from '../lib/course/sync.ts';
import type {LearningEvent} from '../lib/course/types.ts';

test('v1 receipts: known ids resolve offline, absence needs a settled server load, sign-in stays locked', async () => {
  const catalog: Catalog = {studyChapters: new Map(), exercises: new Map(), lessonIds: new Set(), wordIds: new Set(),
    missions: new Map(), lessonExercises: new Map()};
  const known = {id: 'known-1', type: 'preference', at: '2026-01-01T10:00:00Z', payload: {dailyGoal: 15}} as LearningEvent;
  let online = false;
  const sync = v1LearningAdapter(createLearningSync({
    load: async () => { if (!online) throw new Error('offline'); return [known]; },
    save: async () => [known],
  }, catalog, {read: () => ({confirmed: [known], pending: [], conflicts: []}), write() {}}));
  await sync.initialize();
  assert.equal(sync.getState().status, 'error');
  // A card or endings round whose receipts are all in the recovery copy resumes offline.
  assert.deepEqual((await sync.receipts(['known-1'])).map(event => event.id), ['known-1']);
  // An id the copy lacks is unknown, not absent, until the server answers.
  await assert.rejects(sync.receipts(['known-1', 'missing']));
  online = true;
  await sync.retry();
  assert.equal(sync.getState().status, 'saved');
  assert.deepEqual((await sync.receipts(['known-1', 'missing'])).map(event => event.id), ['known-1']);
  assert.throws(() => settledSnapshotReceipts({status: 'signin', snapshot: sync.getState().snapshot}, ['known-1']));
});

test('a rejected word-bank answer the tokens cannot spell restores an empty, valid, assisted draft', () => {
  const base = deepChapters[0];
  const practice = base.exercises.find(exercise => exercise.mode === 'practice')!;
  const chapter = {...base, exercises: [{...practice, kind: 'gap' as const, choices: undefined, tokens: ['la', 'la mare']}]};
  const step = buildLessonSteps(chapter, [], {}).find(entry => entry.kind === 'practice');
  assert.ok(step && step.kind === 'practice');
  const full = rejectedLessonDraft(step, {answer: 'la mare'} as never);
  assert.deepEqual(full.selected.map(index => orderedOptions(['la', 'la mare'], step.id)[index]), ['la mare']);
  assert.equal(full.answer, 'la mare');
  assert.equal(full.retryAssisted, true);
  assert.deepEqual(rejectedLessonDraft(step, {answer: 'Ana pleacă'} as never), {...emptyLessonDraft, retryAssisted: true});
});

test('the app wires v1 sync through the receipt-safe adapter', async () => {
  const {readFile} = await import('node:fs/promises');
  const source = await readFile(new URL('../app/components/useLearning.ts', import.meta.url), 'utf8');
  assert.match(source, /return v1LearningAdapter\(v1\);/);
  assert.doesNotMatch(source, /receipts:async/);
});
