import assert from 'node:assert/strict';
import test from 'node:test';
import {
  createDeferredLearningSync, LearningNotReady, loadingSyncState, LEARNING_LOAD_ERROR, type SyncSurface,
} from '../lib/course/deferred-learning-sync.ts';
import type {SyncState} from '../lib/course/sync.ts';

function fakeSync() {
  const listeners = new Set<() => void>();
  let state: SyncState = {...loadingSyncState};
  const calls: string[] = [];
  const sync = {
    getState: () => state,
    subscribe: (listener: () => void) => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    send: (type: string) => { calls.push('send:' + type); return {id: 'e1'}; },
    sendPrepared: () => { calls.push('sendPrepared'); return {id: 'e2'}; },
    whenQueued: () => Promise.resolve(true),
    retry: () => { calls.push('retry'); return Promise.resolve(); },
    restore: (events: unknown[]) => { calls.push('restore:' + events.length); return Promise.resolve(); },
    receipts: (ids: string[]) => Promise.resolve(ids),
    lookupReceipts: (ids: string[]) => Promise.resolve({events: ids}),
    exportProgress: () => Promise.resolve({events: []}),
    initialize: () => { calls.push('initialize'); state = {...state, status: 'saved'}; listeners.forEach(l => l()); return Promise.resolve(); },
    refresh: () => { calls.push('refresh'); return Promise.resolve(); },
  };
  return {sync: sync as unknown as SyncSurface & typeof sync, calls, listeners};
}

test('loading state is stable, deterministic and never builds the real sync by itself', () => {
  let builds = 0;
  const deferred = createDeferredLearningSync(async () => { builds++; return fakeSync().sync; });
  assert.equal(deferred.getState(), deferred.getState());
  assert.equal(deferred.getState(), loadingSyncState);
  assert.equal(deferred.getState().status, 'loading');
  assert.equal(deferred.getState().hasPending, false);
  assert.deepEqual(deferred.getState().conflicts, []);
  const unsubscribe = deferred.subscribe(() => {});
  unsubscribe();
  assert.equal(builds, 0);
});

test('send and sendPrepared throw LearningNotReady before the catalog resolves', async () => {
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  const fake = fakeSync();
  const deferred = createDeferredLearningSync(async () => { await gate; return fake.sync; });
  assert.throws(() => (deferred.send as (...a: unknown[]) => unknown)('word'), LearningNotReady);
  assert.throws(() => (deferred.sendPrepared as (...a: unknown[]) => unknown)({}), error =>
    error instanceof LearningNotReady && /загружается/.test(error.message));
  assert.deepEqual(fake.calls, []);
  const init = deferred.initialize();
  release();
  await init;
  assert.deepEqual(fake.calls, ['initialize']);
  assert.equal((deferred.send as (...a: unknown[]) => unknown)('word') !== undefined, true);
  assert.deepEqual(fake.calls, ['initialize', 'send:word']);
});

test('promise methods wait for readiness, delegate, and notify subscribers once the sync is real', async () => {
  const fake = fakeSync();
  const deferred = createDeferredLearningSync(async () => fake.sync);
  let notified = 0;
  deferred.subscribe(() => { notified++; });
  const exported = deferred.exportProgress();
  const restored = (deferred.restore as (...a: unknown[]) => Promise<unknown>)([1, 2]);
  assert.equal(deferred.getState(), loadingSyncState);
  await Promise.all([exported, restored]);
  assert.ok(notified >= 1);
  assert.equal(deferred.getState(), fake.sync.getState());
  assert.ok(fake.calls.includes('restore:2'));
  assert.deepEqual(await (deferred.receipts as (...a: unknown[]) => Promise<unknown>)(['a']), ['a']);
  const before = notified;
  await deferred.initialize();
  assert.ok(notified > before, 'state changes of the real sync reach facade subscribers');
  assert.equal(deferred.getState().status, 'saved');
});

test('the real sync is subscribed only while the facade has listeners', async () => {
  const fake = fakeSync();
  const deferred = createDeferredLearningSync(async () => fake.sync);
  await deferred.whenQueued();
  assert.equal(fake.listeners.size, 0);
  const off = deferred.subscribe(() => {});
  assert.equal(fake.listeners.size, 1);
  const off2 = deferred.subscribe(() => {});
  assert.equal(fake.listeners.size, 1);
  off();
  assert.equal(fake.listeners.size, 1);
  off2();
  assert.equal(fake.listeners.size, 0);
});

test('a failed catalog load reports an error state and can be retried', async () => {
  let attempts = 0;
  const fake = fakeSync();
  const deferred = createDeferredLearningSync(async () => {
    if (++attempts <= 2) throw new Error("chunk failed");
    return fake.sync;
  });
  // Fire-and-forget callers get no rejection; the failure is reported through the state.
  await deferred.initialize();
  assert.equal(deferred.getState().status, 'error');
  assert.equal(deferred.getState().hasSnapshot, false);
  assert.throws(() => (deferred.send as (...a: unknown[]) => unknown)('word'),
    error => error instanceof LearningNotReady && error.message === LEARNING_LOAD_ERROR);
  await assert.rejects(deferred.exportProgress() as Promise<unknown>, /chunk failed/);
  assert.equal(deferred.getState().error, LEARNING_LOAD_ERROR);
  await (deferred.retry() as Promise<unknown>);
  assert.equal(attempts, 3);
  assert.equal(deferred.getState(), fake.sync.getState());
  assert.ok(fake.calls.includes('retry'));
});
