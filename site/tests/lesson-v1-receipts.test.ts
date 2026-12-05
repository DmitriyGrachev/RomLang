import assert from 'node:assert/strict';
import test from 'node:test';
import {deepChapters} from '../lib/course/deep.ts';
import {orderedOptions} from '../lib/course/exercise-order.ts';
import {emptyLessonDraft, lessonStorageKey, readLessonSession, rejectedLessonDraft, saveLessonSession} from '../lib/course/lesson-session.ts';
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

test('v1 detailed receipts distinguish a queued event from its later server receipt', async () => {
  const catalog: Catalog = {studyChapters: new Map(), exercises: new Map(), lessonIds: new Set(),
    wordIds: new Set(), missions: new Map(), lessonExercises: new Map()};
  const allowSave = Promise.withResolvers<void>();
  const sync = v1LearningAdapter(createLearningSync({
    load: async () => [],
    save: async events => { await allowSave.promise; return events; },
  }, catalog));
  await sync.initialize();
  const event = sync.send('preference', {dailyGoal: 15});
  try {
    assert.deepEqual(await sync.receipts([event.id]), [event]);
    assert.deepEqual(await sync.lookupReceipts([event.id]), {events: [event], queuedEventIds: new Set([event.id])});
  } finally {
    allowSave.resolve();
    await sync.retry();
  }
  assert.deepEqual(await sync.lookupReceipts([event.id]), {events: [event], queuedEventIds: new Set()});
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
  // Spacing the tokens cannot rebuild is not a valid selection either.
  assert.deepEqual(rejectedLessonDraft(step, {answer: 'la  mare'} as never), {...emptyLessonDraft, retryAssisted: true});
  assert.deepEqual(rejectedLessonDraft(step, {answer: ' la mare'} as never), {...emptyLessonDraft, retryAssisted: true});
});

test('a draftless conflict with unspellable spacing keeps the whole checkpoint, other drafts included', () => {
  const base = deepChapters[0];
  const practice = base.exercises.filter(exercise => exercise.mode === 'practice').slice(0, 2);
  const chapter = {...base, exercises: [
    {...practice[0], kind: 'gap' as const, choices: undefined, tokens: ['Ana', 'vine']},
    {...practice[1], kind: 'gap' as const, choices: undefined, tokens: undefined},
  ]};
  const steps = buildLessonSteps(chapter, [], {});
  const [bank, typed] = steps.filter(step => step.kind === 'practice');
  assert.ok(bank?.kind === 'practice' && typed?.kind === 'practice');
  const values = new Map<string, string>();
  Object.defineProperty(globalThis, 'window', {configurable: true, value: {sessionStorage: {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  }}});
  const scope = 'f'.repeat(64);
  const key = lessonStorageKey(scope, chapter.id, {chapter} as never);
  const session = {index: steps.indexOf(typed), receipts: {}, repairIds: [], drafts: {
    [bank.id]: rejectedLessonDraft(bank, {answer: 'Ana  vine'} as never),
    [typed.id]: {...emptyLessonDraft, answer: 'aici', hint: true},
  }};
  saveLessonSession(scope, key, session);
  const restored = readLessonSession(scope, key, steps, chapter.id);
  assert.ok(restored, 'the checkpoint must survive');
  assert.equal(restored.drafts[typed.id]?.answer, 'aici');
  assert.equal(restored.drafts[typed.id]?.hint, true);
  assert.equal(restored.drafts[bank.id]?.retryAssisted, true);
});

test('the app wires v1 sync through the receipt-safe adapter', async () => {
  const {readFile} = await import('node:fs/promises');
  const source = await readFile(new URL('../app/components/useLearning.ts', import.meta.url), 'utf8');
  assert.match(source, /return v1LearningAdapter\(v1\);/);
  assert.doesNotMatch(source, /receipts:async/);
});

test('checkpoints from older builds recover a bad draft on its own and never keep an unassisted retry', () => {
  const base = deepChapters[0];
  const practice = base.exercises.filter(exercise => exercise.mode === 'practice').slice(0, 2);
  const chapter = {...base, exercises: [
    {...practice[0], kind: 'gap' as const, choices: undefined, tokens: ['Ana', 'vine']},
    {...practice[1], kind: 'gap' as const, choices: undefined, tokens: undefined},
  ]};
  const steps = buildLessonSteps(chapter, [], {});
  const [bank, typed] = steps.filter(step => step.kind === 'practice');
  assert.ok(bank?.kind === 'practice' && typed?.kind === 'practice');
  const values = new Map<string, string>();
  Object.defineProperty(globalThis, 'window', {configurable: true, value: {sessionStorage: {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  }}});
  const scope = 'e'.repeat(64);
  const key = lessonStorageKey(scope, chapter.id, {chapter} as never);
  const tokens = orderedOptions(['Ana', 'vine'], bank.id);
  // Written by an older build: a double-spaced answer with both token positions, and an explicit
  // unassisted retry flag next to a valid hinted draft and a receipt.
  values.set(key, JSON.stringify({index: steps.indexOf(typed), receipts: {[bank.id]: 'event-1'}, repairIds: [], drafts: {
    [bank.id]: {answer: 'Ana  vine', selected: [tokens.indexOf('Ana'), tokens.indexOf('vine')], hint: false, languageHelp: false, retryAssisted: false},
    [typed.id]: {answer: 'aici', selected: [], hint: true, languageHelp: false, retryAssisted: false},
  }}));
  const restored = readLessonSession(scope, key, steps, chapter.id);
  assert.ok(restored, 'the checkpoint must survive');
  assert.equal(restored.receipts[bank.id], 'event-1');
  assert.deepEqual(restored.drafts[bank.id], {...emptyLessonDraft, retryAssisted: true});
  assert.deepEqual(restored.drafts[typed.id], {...emptyLessonDraft, answer: 'aici', hint: true, retryAssisted: true});

  // The old single-draft format recovers the same way.
  values.set(key, JSON.stringify({index: steps.indexOf(bank), receipts: {}, repairIds: [],
    draft: {answer: 'Ana vine', selected: [tokens.indexOf('vine')], hint: false, languageHelp: false}}));
  const migrated = readLessonSession(scope, key, steps, chapter.id);
  assert.ok(migrated);
  assert.deepEqual(migrated.drafts[bank.id]?.selected.map(index => tokens[index]), ['Ana', 'vine']);
  assert.equal(migrated.drafts[bank.id]?.retryAssisted, true);
});
