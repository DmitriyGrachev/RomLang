import assert from 'node:assert/strict';
import test from 'node:test';
import {AccountScopeError, assertLearningAccountScope, learningAccountScope, learningStateETag} from '../lib/course/account-scope.ts';
import {cardsCheckpointKey, collectCards, createCardsCheckpoint, initialCardFilters, migrateDefaultCardsCheckpoint, restoreCardsCheckpoint} from '../lib/course/cards.ts';
import {createLearningSyncV2} from '../lib/course/client-sync-v2.ts';
import {dailyStudyActivity} from '../lib/course/daily-study.ts';
import {catalog, courseVersion} from '../lib/course/data.ts';
import {endingCardMap} from '../lib/course/ending-practice.ts';
import {endingCheckpointPrefix, restoreEndingCheckpoint} from '../lib/course/ending-round.ts';
import {activeCheckpointReceiptIds, createLearningCache, type LearningCache} from '../lib/course/learning-cache.ts';
import {eventsByIds, exportPage, importEvents} from '../lib/course/learning-io.ts';
import {envelopeFromEvents} from '../lib/course/learning-state.ts';
import {MemoryLearningStore} from '../lib/course/learning-store.ts';
import {getStateV2, postEventsV2} from '../lib/course/learning-sync-v2.ts';
import {connectionMessage, createLearningTransport} from '../lib/course/learning-transport.ts';
import {createBrowserRecovery} from '../lib/course/recovery.ts';
import {createLearningSync, v1LearningAdapter} from '../lib/course/sync.ts';
import type {LearningEvent} from '../lib/course/types.ts';

// Requests are asynchronous, and all changes within a readwrite transaction
// run before the next transaction observes the account record.
function fakeIndexedDB(rows = new Map<string, unknown>(), access?: (op: 'read' | 'write', key: string) => void) {
  type FakeRequest = {result?: unknown; onsuccess?: () => void};
  const db = {
    createObjectStore() {},
    transaction() {
      let requests = 0;
      const tx = {
        oncomplete: undefined as (() => void) | undefined,
        objectStore: () => ({
          get(key: string) {
            const request: FakeRequest = {};
            requests++;
            queueMicrotask(() => {
              access?.('read', key);
              request.result = structuredClone(rows.get(key));
              request.onsuccess?.();
              requests--;
              if (!requests) tx.oncomplete?.();
            });
            return request;
          },
          put(value: unknown, key: string) {
            access?.('write', key);
            rows.set(key, structuredClone(value));
          },
          delete(key: string) {rows.delete(key)},
        }),
      };
      queueMicrotask(() => {if (!requests) tx.oncomplete?.()});
      return tx;
    },
  };
  return {
    open() {
      const request = {result: db, onsuccess: undefined as (() => void) | undefined};
      queueMicrotask(() => request.onsuccess?.());
      return request;
    },
  } as unknown as IDBFactory;
}

const epoch = Date.parse('2026-01-01T10:00:00Z');
const cardId = 'custom.fruit';
const apple = {cardId, action: 'upsert', ro: 'mere', ru: 'apples'};
const appleReview = {wordId: cardId, mode: 'recall', answer: 'mere'};

async function fixture() {
  const store = new MemoryLearningStore();
  const disk = fakeIndexedDB();
  const scope = await learningAccountScope('learner');
  let clock = epoch;
  const now = () => new Date(clock++).toISOString();
  const stats = {loads: 0, notModified: 0, rebase: 0, posts: 0, exports: 0, imports: [] as LearningEvent[][]};
  let offline = false;
  let loseAck = false;
  let user = 'learner';
  let afterExportPage: (() => Promise<void>) | undefined;
  let postError: Response | undefined;
  let failingImport = -1;
  let serverCatalog = catalog;
  const request: typeof fetch = async (url, init) => {
    if (offline) throw new TypeError('Failed to fetch');
    const path = new URL(String(url), 'https://local.invalid');
    const headers = new Headers(init?.headers);
    const accountScope = await learningAccountScope(user);
    const timestamp = now();
    try {
      if (init?.method === 'POST') {
        const body = JSON.parse(String(init.body));
        assertLearningAccountScope(body.expectedAccountScope, accountScope);
        if (path.pathname.endsWith('/import')) {
          stats.imports.push(body.events);
          if (stats.imports.length === failingImport) return Response.json({code: 'busy'}, {status: 409});
          return Response.json(await importEvents(store, user, serverCatalog, body.events, timestamp));
        }
        assert.equal(path.search, '?v=2');
        stats.posts++;
        if (postError) {
          const failed = postError;
          postError = undefined;
          return failed;
        }
        const ack = await postEventsV2(store, user, serverCatalog, body, timestamp);
        if (ack.rebase) stats.rebase++;
        if (loseAck) {loseAck = false; throw new TypeError('lost ACK')}
        return Response.json({accountScope, ...ack});
      }
      assertLearningAccountScope(headers.get('X-Learning-Account-Scope'), accountScope);
      if (path.pathname.endsWith('/events')) {
        return Response.json({events: await eventsByIds(store, user, path.searchParams.get('ids')!.split(','))});
      }
      if (path.pathname.endsWith('/export')) {
        stats.exports++;
        const cursor = path.searchParams.get('after')?.split('|');
        const after = cursor ? {at: cursor[0], createdAt: cursor[1], id: cursor[2]} : undefined;
        const page = await exportPage(store, user, {after, limit: 1});
        await afterExportPage?.();
        return Response.json(page);
      }
      assert.equal(path.search, '?v=2');
      stats.loads++;
      const result = await getStateV2(store, user, serverCatalog);
      const ETag = learningStateETag(result.revision, courseVersion, accountScope);
      if (headers.get('If-None-Match') === ETag) {
        stats.notModified++;
        return new Response(null, {status: 304, headers: {ETag}});
      }
      return Response.json({accountScope, ...result}, {headers: {ETag}});
    } catch (error) {
      if (error instanceof TypeError || error instanceof assert.AssertionError) throw error;
      if (error instanceof AccountScopeError) {
        return Response.json({code: error.code, error: error.message}, {status: error.status});
      }
      return Response.json({code: 'invalid_event', error: (error as Error).message}, {status: 400});
    }
  };
  const cache = (key = scope) => createLearningCache(disk, key);
  const client = (key = scope, legacy?: Parameters<typeof createLearningSyncV2>[3], local = cache(key), localNow = now,
    checkpointIds?: Parameters<typeof createLearningSyncV2>[5]) =>
    createLearningSyncV2(createLearningTransport(key, request), catalog, () => local, legacy, localNow, checkpointIds);
  return {client, cache, scope, stats, store, now,
    goOffline: (value: boolean) => {offline = value},
    switchAccount: (value: string) => {user = value},
    loseAck: () => {loseAck = true},
    failPost: (status: number, code?: string) => {
      postError = Response.json({code, error: 'try again'}, {status});
    },
    failImport: (number: number) => {failingImport = number},
    onExportPage: (callback: () => Promise<void>) => {afterExportPage = callback},
    setServerCatalog: (value: typeof catalog) => {serverCatalog = value},
  };
}

test('a local outage after a successful request preserves an A0 answer across reload and retry', async t => {
  Object.defineProperty(globalThis, 'location', {configurable: true, value: new URL('http://127.0.0.1:5173/')});
  t.after(() => { Reflect.deleteProperty(globalThis, 'location'); });
  const remote = await fixture();
  const first = remote.client();
  await first.initialize();
  const chapterId = 'G.A0.01';
  const view = first.send('study', {chapterId, action: 'view'});
  await first.retry();
  assert.equal(first.getState().status, 'saved');

  remote.goOffline(true);
  const answer = first.send('study', {
    chapterId, action: 'attempt', exerciseId: 'G.A0.01.practice.cine-citeste', answer: 'Ana',
  });
  await first.retry();
  assert.match(first.getState().error, /START_LOCAL\.cmd/);
  assert.equal(first.getState().hasPending, true);
  assert.deepEqual((await remote.cache().read())?.pending.map(item => item.id), [answer.id]);

  const reloaded = remote.client();
  await reloaded.initialize();
  assert.match(reloaded.getState().error, /START_LOCAL\.cmd/);
  remote.goOffline(false);
  await reloaded.retry();
  await reloaded.retry();
  assert.equal(reloaded.getState().status, 'saved');
  assert.equal(reloaded.getState().hasPending, false);
  assert.equal(await remote.store.count('learner'), 2);
  assert.deepEqual(reloaded.getState().snapshot.study.map(item => item.id), [view.id, answer.id]);
  assert.equal(reloaded.getState().snapshot.study[1].status, 'correct');
});

test('a hosted connection failure and an HTTP rejection keep distinct recovery messages', async () => {
  for (const url of ['http://127.0.0.1:5174/', 'http://[::1]:5173/', 'http://localhost:5173/']) {
    assert.match(connectionMessage(new URL(url)), /прежнему адресу/);
  }
  const offline = createLearningTransport('test', async () => { throw new TypeError('Failed to fetch'); });
  await assert.rejects(offline.load(null), {message: 'Нет связи с сервером курса. Проверь подключение.'});
  const rejected = createLearningTransport('test', async () =>
    Response.json({code: 'busy', error: 'Сервер занят.'}, {status: 409}));
  await assert.rejects(rejected.load(null), {message: 'Сервер занят.', status: 409, code: 'busy'});
});

test('a lost ACK retries the same ID and rebases without duplicating evidence', async () => {
  const remote = await fixture();
  const sync = remote.client();
  await sync.initialize();
  remote.loseAck();
  const event = sync.send('study', {chapterId: 'G.A0.01', action: 'view'});
  await sync.retry();
  assert.equal(sync.getState().hasPending, true);
  assert.equal(await remote.store.count('learner'), 1);
  await sync.retry();
  assert.equal(remote.stats.posts, 2);
  assert.equal(remote.stats.rebase, 1);
  assert.equal(sync.getState().snapshot.study[0].id, event.id);
  assert.equal(sync.getState().snapshot.study.length, 1);
  assert.deepEqual(sync.getState().snapshot.events, []);
  assert.deepEqual((await remote.cache().read())?.pending, []);
});

test('refreshing a second tab reconciles the first tab’s lost ACK before an offline reload', async () => {
  const remote = await fixture();
  const first = remote.client();
  const second = remote.client();
  await first.initialize();
  await second.initialize();
  remote.loseAck();
  const event = first.send('study', {chapterId: 'G.A0.01', action: 'view'});
  await first.retry();
  await second.refresh();
  remote.goOffline(true);
  const reloaded = remote.client();
  await reloaded.initialize();
  assert.equal(reloaded.getState().hasPending, false);
  assert.deepEqual(reloaded.getState().snapshot.study.map(item => item.id), [event.id]);
});

test('a surviving tab exports and retries another tab’s durable queue and conflicts', async () => {
  const remote = await fixture();
  const surviving = remote.client();
  const first = remote.client();
  await surviving.initialize();
  await first.initialize();
  remote.goOffline(true);
  const event = first.send('study', {chapterId: 'G.A0.01', action: 'view'});
  await first.retry();
  const conflict = {event: {...event, id: 'rejected'}, reason: 'rejected'};
  await remote.cache().update({addedConflicts: [conflict]});
  await surviving.refresh();
  assert.equal(surviving.getState().hasPending, true);
  const backup = await surviving.exportProgress();
  assert.deepEqual(backup.events, [event]);
  assert.deepEqual(backup.conflicts, [conflict]);
  remote.goOffline(false);
  await surviving.retry();
  assert.equal(surviving.getState().status, 'saved');
  assert.deepEqual(surviving.getState().snapshot.study.map(item => item.id), [event.id]);
  assert.deepEqual((await remote.cache().read())?.pending, []);
});

test('an account-scoped broadcast prompts another tab to read the durable queue', {timeout: 2000}, async t => {
  Object.defineProperty(globalThis, 'window', {configurable: true, value: {}});
  t.after(() => {Reflect.deleteProperty(globalThis, 'window')});
  const remote = await fixture();
  const first = remote.client();
  const other = remote.client();
  const differentAccount = remote.client(await learningAccountScope('different'));
  await Promise.all([first.initialize(), other.initialize(), differentAccount.initialize()]);
  const received = Promise.withResolvers<void>();
  t.after(other.subscribe(() => {
    if (other.getState().hasPending) received.resolve();
  }));
  let foreignUpdates = 0;
  t.after(differentAccount.subscribe(() => {foreignUpdates++}));
  remote.goOffline(true);
  const event = first.send('study', {chapterId: 'G.A0.01', action: 'view'});
  await first.retry();
  await received.promise;
  assert.equal(other.getState().snapshot.study[0].id, event.id);
  assert.equal(foreignUpdates, 0);
});

test('an answer waits for durable enqueue before dispatch or checkpoint completion', async () => {
  const remote = await fixture();
  const disk = remote.cache();
  const gate = Promise.withResolvers<void>();
  const local: LearningCache = {...disk, update: async change => {
    await gate.promise;
    return disk.update(change);
  }};
  await remote.client().initialize();
  // Avoid blocking the initial base write in the tab taking the answer.
  let hold = false;
  const sync = remote.client(remote.scope, undefined, {...local, update: change =>
    hold ? local.update(change) : disk.update(change)});
  await sync.initialize();
  hold = true;
  remote.loseAck();
  const event = sync.send('study', {chapterId: 'G.A0.01', action: 'view'});
  let checkpointAdvanced = false;
  const checkpoint = sync.whenQueued().then(durable => {checkpointAdvanced = durable});
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(remote.stats.posts, 0);
  assert.equal(checkpointAdvanced, false);
  gate.resolve();
  await checkpoint;
  await sync.retry();
  assert.equal(checkpointAdvanced, true);
  assert.equal((await disk.read())?.pending[0].id, event.id);
});

test('an IndexedDB write failure exposes memory-only mode before the answer is sent', async () => {
  const remote = await fixture();
  const disk = remote.cache();
  let fail = false;
  const sync = remote.client(remote.scope, undefined, {...disk, update: async change => {
    if (fail) throw new Error('quota');
    return disk.update(change);
  }});
  await sync.initialize();
  fail = true;
  remote.goOffline(true);
  const event = sync.send('study', {chapterId: 'G.A0.01', action: 'view'});
  assert.equal(await sync.whenQueued(), false);
  await sync.retry();
  assert.match(sync.getState().recoveryWarning, /этой вкладке/);
  assert.equal(sync.getState().hasPending, true);
  assert.deepEqual((await sync.exportProgress()).events, [event]);
});

test('an answer over 20,000 events leaves the cached base untouched and reuses the pending projection', async () => {
  const scope = 'large';
  const at = new Date(epoch).toISOString();
  const payload = {chapterId: 'G.A0.01', action: 'view'};
  const rows = Array.from({length: 20_000}, (_, i) => {
    const id = 'old-' + String(i).padStart(5, '0');
    return {event: {id, type: 'study' as const, at, payload}, key: {at, createdAt: at, id}};
  });
  const base = {envelope: envelopeFromEvents(catalog, rows), etag: 'original'};
  const calls: string[] = [];
  const disk = fakeIndexedDB(new Map([[scope, {base, pending: [], conflicts: []}]]), (op, key) => calls.push(op + ' ' + key));
  let offline = false;
  const transport = {
    load: async (etag: string | null) => {
      if (offline) throw new Error('offline');
      return etag === base.etag ? null : base;
    },
    save: async (events: LearningEvent[], revision: number) => ({
      revision: revision + events.length, rebase: false,
      accepted: events.map(event => ({...event, key: {at: event.at, createdAt: event.at, id: event.id}})),
    }),
    receipts: async () => [],
    exportPage: async () => ({events: [], next: null, revision: 0}),
    importBatch: async () => ({accepted: 0}),
  };
  const client = () => createLearningSyncV2(transport, catalog, () => createLearningCache(disk, scope),
    undefined, () => new Date(epoch + 1000).toISOString());
  const sync = client();
  await sync.initialize();
  assert.equal(sync.getState().snapshot.study.length, 20_000);
  calls.length = 0;
  const snapshots: unknown[] = [];
  const unsubscribe = sync.subscribe(() => {
    if (sync.getState().hasPending) snapshots.push(sync.getState().snapshot);
  });
  const answer = sync.send('study', payload);
  await sync.retry();
  unsubscribe();
  assert.equal(sync.getState().status, 'saved');
  assert.ok(snapshots.length > 1);
  assert.ok(snapshots.every(snapshot => snapshot === snapshots[0]));
  assert.deepEqual(calls.filter(call => call.endsWith(':base')), []);
  assert.equal(calls.filter(call => call === 'write large:pending').length, 2);
  offline = true;
  const reloaded = client();
  await reloaded.initialize();
  assert.equal(reloaded.getState().snapshot.study.length, 20_001);
  assert.equal(reloaded.getState().snapshot.study.at(-1)?.id, answer.id);
});

test('a full acknowledged tail is checkpointed by reconciliation', async () => {
  const remote = await fixture();
  const sync = remote.client();
  await sync.initialize();
  for (let i = 0; i < 100; i++) sync.send('study', {chapterId: 'G.A0.01', action: 'view'});
  await sync.retry();
  const disk = remote.cache();
  assert.equal((await disk.read()).tail?.accepted.length, 100);
  assert.equal(remote.stats.loads, 1);
  const answer = sync.send('study', {chapterId: 'G.A0.01', action: 'view'});
  await sync.retry();
  const {base, tail, pending} = await disk.read();
  assert.equal(base?.envelope.revision, 101);
  assert.deepEqual(tail?.accepted, []);
  assert.deepEqual(pending, []);
  assert.equal(sync.getState().snapshot.study.at(-1)?.id, answer.id);
});

test('a pre-version replay base is discarded while the outbox survives and refetches', async () => {
  const remote = await fixture();
  const scope = remote.scope;
  const answer: LearningEvent = {
    id: 'old-pending', type: 'study', at: remote.now(), payload: {chapterId: 'G.A0.01', action: 'view'},
  };
  const conflict = {event: {...answer, id: 'old-conflict'}, reason: 'rejected'};
  const obsolete = {...answer, id: 'obsolete-view'};
  const envelope = envelopeFromEvents(catalog, [{event: obsolete, key: {at: obsolete.at, createdAt: obsolete.at, id: obsolete.id}}]);
  const rows = new Map<string, unknown>([
    [scope + ':base', {schemaVersion: 1, etag: `"r1-${courseVersion}-${scope}"`, envelope}],
    [scope + ':tail', {revision: 1, accepted: []}],
    [scope + ':pending', [answer]],
    [scope + ':conflicts', [conflict]],
  ]);
  const disk = createLearningCache(fakeIndexedDB(rows), scope);
  remote.goOffline(true);
  const sync = remote.client(scope, undefined, disk);
  await sync.initialize();
  assert.deepEqual(sync.getState().snapshot.study.map(item => item.id), [answer.id]);
  assert.deepEqual(sync.getState().conflicts, [conflict]);
  assert.equal(sync.getState().recoveryWarning, '');
  assert.equal(rows.has(scope + ':base'), false);
  remote.goOffline(false);
  await sync.retry();
  assert.equal(sync.getState().status, 'saved');
  const data = await disk.read();
  assert.equal(data.base?.envelope.revision, 1);
  assert.equal(data.tail?.revision, 1);
  assert.deepEqual(data.pending, []);
  assert.deepEqual(data.conflicts, [conflict]);
});

test('offline reload restores the envelope, exact pending IDs and migrated sessionStorage', async () => {
  const remote = await fixture();
  const sync = remote.client();
  await sync.initialize();
  sync.send('customCard', apple);
  await sync.retry();
  remote.goOffline(true);
  const review = sync.send('wordReview', appleReview);
  await sync.retry();
  const session = new Map<string, string>();
  const legacy = createBrowserRecovery({getItem: key => session.get(key) ?? null, setItem: (key, value) => {session.set(key, value)}}, remote.scope);
  legacy.write({
    confirmed: [],
    pending: [{id: 'migrated', type: 'note', at: remote.now(), payload: {wordId: cardId, text: 'offline'}}],
  });
  const reloaded = remote.client(remote.scope, legacy);
  await reloaded.initialize();
  assert.equal(reloaded.getState().status, 'error');
  assert.equal(reloaded.getState().snapshot.wordAttempts[cardId].length, 1);
  assert.equal(reloaded.getState().snapshot.notes[cardId], 'offline');
  assert.equal((await reloaded.receipts([review.id]))[0].id, review.id);
  assert.deepEqual(legacy.read()?.pending, []);
  remote.goOffline(false);
  await reloaded.retry();
  assert.equal(reloaded.getState().hasPending, false);
  assert.equal(await remote.store.count('learner'), 3);
});

test('sessionStorage recovers an offline draft and syncs its original ID once without IndexedDB', async () => {
  const remote = await fixture();
  const session = new Map<string, string>();
  const local = {...remote.cache(), read: async () => {throw new Error('IndexedDB blocked')}};
  const client = () => remote.client(remote.scope, createBrowserRecovery({
    getItem: key => session.get(key) ?? null,
    setItem: (key, value) => {session.set(key, value)},
  }, remote.scope), local);
  const key = [...catalog.exercises.keys()][0];
  const sync = client();
  await sync.initialize();
  remote.goOffline(true);
  const draft = sync.send('draft', {key, text: 'sunt'});
  assert.equal(await sync.whenQueued(), true);
  await sync.retry();
  assert.equal(sync.getState().recoveryWarning, '');

  const reloaded = client();
  await reloaded.initialize();
  assert.equal(reloaded.getState().snapshot.drafts[key], 'sunt');
  assert.deepEqual(await reloaded.receipts([draft.id]), [draft]);
  remote.goOffline(false);
  await reloaded.retry();
  assert.equal(reloaded.getState().status, 'saved');
  await client().initialize();
  assert.equal(remote.stats.posts, 1);
  assert.deepEqual(await eventsByIds(remote.store, 'learner', [draft.id]), [draft]);

  remote.failPost(400, 'invalid_event');
  const rejected = reloaded.send('draft', {key, text: 'încercare'});
  await reloaded.retry();
  remote.goOffline(true);
  const withConflict = client();
  await withConflict.initialize();
  assert.equal(withConflict.getState().hasPending, false);
  assert.deepEqual(withConflict.getState().conflicts.map(({event}) => event), [rejected]);
});

test('unavailable IndexedDB and sessionStorage leave the draft in memory with a warning', async () => {
  const remote = await fixture();
  const local = {...remote.cache(), read: async () => {throw new Error('IndexedDB blocked')}};
  const recovery = createBrowserRecovery({
    getItem: () => null,
    setItem: () => {throw new Error('sessionStorage blocked')},
  }, remote.scope);
  remote.goOffline(true);
  const sync = remote.client(remote.scope, recovery, local);
  await sync.initialize();
  const key = [...catalog.exercises.keys()][0];
  sync.send('draft', {key, text: 'sunt'});
  assert.equal(await sync.whenQueued(), false);
  await sync.retry();
  assert.equal(sync.getState().snapshot.drafts[key], 'sunt');
  assert.match(sync.getState().recoveryWarning, /этой вкладке/);
});

test('offline upgrade seeds confirmed legacy history and retains the legacy outbox if IndexedDB fails', async () => {
  const remote = await fixture();
  remote.goOffline(true);
  const session = new Map<string, string>();
  const legacy = createBrowserRecovery({getItem: key => session.get(key) ?? null, setItem: (key, value) => {session.set(key, value)}}, remote.scope);
  const card: LearningEvent = {id: 'legacy-card', type: 'customCard', at: remote.now(), payload: apple};
  const note: LearningEvent = {id: 'legacy-note', type: 'note', at: remote.now(), payload: {wordId: cardId, text: 'legacy'}};
  legacy.write({confirmed: [card], pending: [note]});
  const disk = remote.cache();
  const failed = remote.client(remote.scope, legacy, {...disk, update: async () => {throw new Error('quota')}});
  await failed.initialize();
  assert.equal(failed.getState().snapshot.customCards[cardId].ro, apple.ro);
  assert.deepEqual(legacy.read()?.pending, [note]);

  const upgraded = remote.client(remote.scope, legacy);
  await upgraded.initialize();
  assert.equal(upgraded.getState().snapshot.customCards[cardId].ro, apple.ro);
  assert.equal(upgraded.getState().snapshot.notes[cardId], 'legacy');
  const data = await disk.read();
  assert.equal(data?.base?.envelope.state.customCards[cardId].ro, apple.ro);
  assert.deepEqual(data?.pending, [note]);
  assert.deepEqual(legacy.read()?.pending, []);
});

test('an offline partial export carries only the outbox, never unordered confirmed history', async () => {
  const remote = await fixture();
  remote.goOffline(true);
  const session = new Map<string, string>();
  const legacy = createBrowserRecovery({getItem: key => session.get(key) ?? null, setItem: (key, value) => {session.set(key, value)}}, remote.scope);
  const card: LearningEvent = {id: 'legacy-card', type: 'customCard', at: remote.now(), payload: apple};
  legacy.write({confirmed: [card], pending: []});
  const sync = remote.client(remote.scope, legacy);
  await sync.initialize();
  const backup = await sync.exportProgress();
  assert.equal(backup.partial, true);
  assert.deepEqual(backup.events, []);
});

test('offline upgrade saves receipts for active word and ending checkpoints', async () => {
  const remote = await fixture();
  const {scope} = remote;
  const at = remote.now();
  const started = Date.parse(at) - 1000;
  const endings = [...endingCardMap.values()].slice(0, 2);
  const events: LearningEvent[] = [
    {id: 'card', at, type: 'customCard', payload: apple},
    {id: 'word', at, type: 'wordReview', payload: appleReview},
    {id: 'ending', at, type: 'endingReview', payload: {cardId: endings[0].id, answer: endings[0].answers[0]}},
    {id: 'unrelated', at, type: 'wordReview', payload: appleReview},
  ];
  const {accepted} = await postEventsV2(remote.store, 'learner', catalog, {baseRevision: 0, events}, at);
  const {envelope} = await getStateV2(remote.store, 'learner', catalog);
  const cards = collectCards([], envelope.state.customCards);
  const wordRoute = 'all~recall';
  const wordCheckpoint = JSON.stringify({
    ...createCardsCheckpoint(scope, '', initialCardFilters(wordRoute), cards, started), eventIds: ['word'],
  });
  const endingCheckpoint = JSON.stringify({
    group: 'all', scope: 'all', started, ids: endings.map(card => card.id), events: ['ending'],
  });
  const session = new Map([
    [cardsCheckpointKey(scope), wordCheckpoint],
    [endingCheckpointPrefix(scope) + 'all', endingCheckpoint],
    [cardsCheckpointKey('other'), JSON.stringify({startedAt: started, eventIds: ['unrelated']})],
    [cardsCheckpointKey(scope, 'expired'), JSON.stringify({startedAt: 0, eventIds: ['unrelated']})],
  ]);
  const storage = {
    get length() {return session.size},
    key: (i: number) => [...session.keys()][i] ?? null,
    getItem: (key: string) => session.get(key) ?? null,
    setItem: (key: string, value: string) => {session.set(key, value)},
    removeItem: (key: string) => {session.delete(key)},
  };
  const legacy = createBrowserRecovery(storage, scope);
  legacy.write({confirmed: accepted.map(({id, type, at, payload}) => ({id, type, at, payload})), pending: []});
  remote.goOffline(true);
  const upgraded = remote.client(scope, legacy, remote.cache(), remote.now,
    () => activeCheckpointReceiptIds(storage, scope, Date.parse(at)));
  await upgraded.initialize();
  assert.deepEqual((await remote.cache().readReceipts()).map(event => event.id), ['word', 'ending']);

  const reloaded = remote.client();
  migrateDefaultCardsCheckpoint(storage, scope, Date.parse(at));
  const migrated = storage.getItem(cardsCheckpointKey(scope, wordRoute));
  assert(migrated);
  const word = restoreCardsCheckpoint(migrated, scope, wordRoute, cards, await reloaded.receipts(['word']), Date.parse(at));
  const ending = restoreEndingCheckpoint(endingCheckpoint, await reloaded.receipts(['ending']), Date.parse(at));
  assert.equal(word?.outcomes[0].correct, true);
  assert.deepEqual(ending?.round.pending, [endings[1].id]);
});

test('rollback sends the outstanding v2 answer with its original ID', async () => {
  const remote = await fixture();
  const upgraded = remote.client();
  await upgraded.initialize();
  remote.goOffline(true);
  const event = upgraded.send('study', {chapterId: 'G.A0.01', action: 'view'});
  await upgraded.retry();
  let offline = true;
  const rolledBack = createLearningSync({
    load: async () => {
      if (offline) throw new Error('offline');
      return [];
    },
    save: async events => {
      assert.deepEqual(events.map(item => item.id), [event.id]);
      return events;
    },
  }, catalog, undefined, async () => (await remote.cache().read())?.pending ?? []);
  await rolledBack.initialize();
  assert.equal(rolledBack.getState().snapshot.study[0].id, event.id);
  offline = false;
  await rolledBack.retry();
  assert.equal(rolledBack.getState().status, 'saved');
});

test('a clock behind the watermark can add and review a card offline until reconciliation', async () => {
  const remote = await fixture();
  const normal = remote.client();
  await normal.initialize();
  normal.send('study', {chapterId: 'G.A0.01', action: 'view'});
  await normal.retry();
  remote.goOffline(true);
  const local = remote.client(remote.scope, undefined, remote.cache(), () => new Date(epoch - 120_000).toISOString());
  await local.initialize();
  local.send('customCard', apple);
  assert.equal(local.getState().snapshot.customCards[cardId].ro, apple.ro);
  assert.equal(local.getState().provisional, true);
  local.send('wordReview', appleReview);
  await local.retry();
  assert.equal(local.getState().snapshot.wordAttempts[cardId][0].correct, true);
  remote.goOffline(false);
  await local.retry();
  assert.equal(local.getState().status, 'saved');
  assert.equal(local.getState().provisional, false);
  assert.equal(local.getState().snapshot.wordAttempts[cardId][0].correct, true);
});

test('two tabs merge their outbox and reconcile across a custom card edit', async () => {
  const remote = await fixture();
  const first = remote.client();
  await first.initialize();
  first.send('customCard', apple);
  await first.retry();
  const second = remote.client();
  await second.initialize();
  remote.goOffline(true);
  first.send('customCard', {...apple, ro: 'pere'});
  await first.retry();
  const review = second.send('wordReview', appleReview);
  await second.retry();
  assert.equal(second.getState().snapshot.wordAttempts[cardId][0].correct, false);
  assert.equal((await remote.cache().read())?.pending.length, 2);
  remote.goOffline(false);
  await first.retry();
  await second.retry();
  assert.equal(remote.stats.rebase, 1);
  assert.deepEqual((await remote.cache().read())?.pending, []);
  assert.equal(second.getState().snapshot.customCards[cardId].ro, 'pere');
  assert.equal(second.getState().snapshot.wordAttempts[cardId][0].correct, false);
  assert.equal((await second.receipts([review.id]))[0].id, review.id);
});

test('changed accepted payload fetches a new envelope even without server rebase', async () => {
  const remote = await fixture();
  const sync = remote.client();
  await sync.initialize();
  const exercise = catalog.exercises.values().next().value!;
  const answer = exercise.answers[0];
  remote.setServerCatalog({...catalog, exercises: new Map(catalog.exercises).set(exercise.id, {...exercise, answers: ['different']})});
  sync.send('attempt', {exerciseId: exercise.id, answer});
  await sync.retry();
  assert.equal(remote.stats.rebase, 0);
  assert.equal(remote.stats.loads, 2);
  assert.equal(sync.getState().snapshot.attempts[exercise.id][0].correct, false);
});

test('rounds recover exact receipts with pending overlay after activity on another device', async () => {
  const remote = await fixture();
  const sync = remote.client();
  await sync.initialize();
  sync.send('customCard', apple);
  await sync.retry();
  const cards = collectCards([], sync.getState().snapshot.customCards);
  const started = Date.parse(remote.now());
  const wordRoute = 'all~recall';
  const saved = createCardsCheckpoint(remote.scope, wordRoute, initialCardFilters(wordRoute), cards, started);
  const endings = [...endingCardMap.values()].slice(0, 2);
  const original = sync.send('endingReview', {cardId: endings[0].id, answer: endings[0].answers[0]});
  await sync.retry();
  const first = sync.send('wordReview', {...appleReview, answer: 'missed'});
  await sync.retry();
  const other = remote.client();
  await other.initialize();
  other.send('endingReview', {cardId: endings[0].id, answer: 'does not match'});
  other.send('wordReview', appleReview);
  await other.retry();
  remote.goOffline(true);
  const pending = sync.send('wordReview', appleReview);
  await sync.retry();
  const reloaded = remote.client();
  await reloaded.initialize();

  const receipts = await reloaded.receipts([first.id, pending.id]);
  const round = restoreCardsCheckpoint(JSON.stringify({...saved, eventIds: [first.id, pending.id]}),
    remote.scope, wordRoute, cards, receipts, Date.parse(remote.now()));
  assert.deepEqual(round?.outcomes.map(result => result.correct), [false, true]);
  const ending = restoreEndingCheckpoint(JSON.stringify({
    group: 'all', scope: 'all', started, ids: endings.map(card => card.id), events: [original.id],
  }), await reloaded.receipts([original.id]), Date.parse(remote.now()));
  assert.deepEqual(ending?.round.pending, [endings[1].id]);
  assert.equal(ending?.outcomes[0].correct, true);
});

test('rejected offline data becomes a persisted conflict and unrelated work still syncs', async () => {
  const remote = await fixture();
  const sync = remote.client();
  await sync.initialize();
  sync.send('customCard', apple);
  await sync.retry();
  const other = remote.client();
  await other.initialize();
  other.send('customCard', {action: 'delete', cardId});
  await other.retry();
  remote.goOffline(true);
  const rejected = sync.send('wordReview', appleReview);
  sync.send('study', {chapterId: 'G.A0.01', action: 'view'});
  await sync.retry();
  remote.goOffline(false);
  await sync.retry();
  const {snapshot, status, conflicts} = sync.getState();
  assert.equal(status, 'saved');
  assert.equal(snapshot.customCards[cardId].deleted, true);
  assert.equal(snapshot.study.length, 1);
  assert.equal(conflicts[0].event.id, rejected.id);
  assert.deepEqual((await remote.cache().read())?.conflicts, conflicts);
});

test('only invalid_event on HTTP 400 conflicts; other failures retain the answer and back off', async t => {
  t.mock.timers.enable({apis: ['setTimeout']});
  const remote = await fixture();
  const sync = remote.client();
  await sync.initialize();
  for (const [status, code] of [[400, 'invalid_request'], [409, 'busy'], [503, 'unavailable'], [503, 'invalid_event']] as const) {
    remote.failPost(status, code);
    const event = sync.send('study', {chapterId: 'G.A0.01', action: 'view'});
    await sync.retry();
    assert.equal(sync.getState().status, 'error');
    assert.deepEqual(sync.getState().conflicts, []);
    assert.deepEqual((await remote.cache().read())?.pending.map(item => item.id), [event.id]);
    const posts = remote.stats.posts;
    t.mock.timers.tick(999);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(remote.stats.posts, posts);
    t.mock.timers.tick(1);
    await sync.initialize();
    assert.equal(remote.stats.posts, posts + 1);
    assert.equal(sync.getState().status, 'saved');
  }
});

test('account switch locks writes and keeps the previous account queue isolated', async () => {
  const remote = await fixture();
  const sync = remote.client();
  await sync.initialize();
  remote.goOffline(true);
  const old = sync.send('customCard', apple);
  await sync.retry();
  remote.goOffline(false);
  remote.switchAccount('second');
  await sync.retry();
  assert.equal(sync.getState().status, 'signin');
  assert.deepEqual(sync.getState().snapshot.customCards, {});
  assert.throws(() => sync.send('customCard', apple), AccountScopeError);
  assert.equal((await remote.cache().read())?.pending[0].id, old.id);
  const second = remote.client(await learningAccountScope('second'));
  await second.initialize();
  assert.equal(second.getState().hasPending, false);
  assert.equal(await remote.store.count('second'), 0);
});

test('Both sync adapters retain server history after a failed POST and clear it on 401', async () => {
  let v1Status = 503;
  const v1 = v1LearningAdapter(createLearningSync({
    load: async () => [],
    save: async () => { throw Object.assign(new Error('Save failed'), {status: v1Status}); },
  }, catalog));
  const remote = await fixture();
  const v2 = remote.client();
  for (const sync of [v1, v2]) {
    assert.equal(sync.getState().hasServerSnapshot, false);
    await sync.initialize();
    assert.equal(sync.getState().hasServerSnapshot, true);
    remote.failPost(503);
    sync.send('study', {chapterId: 'G.A0.01', action: 'view'});
    await sync.retry();
    assert.equal(sync.getState().status, 'error');
    assert.equal(sync.getState().hasServerSnapshot, true);
    v1Status = 401;
    remote.failPost(401);
    await sync.retry();
    assert.equal(sync.getState().status, 'signin');
    assert.equal(sync.getState().hasServerSnapshot, false);
  }
});

test('export pages plus pending round-trip through server import in file order across chunks', async () => {
  const remote = await fixture();
  const sync = remote.client();
  await sync.initialize();
  sync.send('customCard', apple);
  sync.send('wordReview', appleReview);
  await sync.retry();
  const pending = sync.send('note', {wordId: cardId, text: 'queued'});
  const exported = await sync.exportProgress();
  assert.ok(remote.stats.exports >= 2);
  assert.equal(exported.events.at(-1)?.id, pending.id);
  assert.equal(exported.partial, false);
  await sync.retry();
  remote.switchAccount('second');
  const second = remote.client(await learningAccountScope('second'));
  await second.initialize();
  const at = remote.now();
  const filler: LearningEvent[] = Array.from({length: 4998}, (_, i) => ({
    id: 'filler-' + i, type: 'preference', at, payload: {minutes: 60},
  }));
  await second.restore([...filler, ...exported.events]);
  assert.deepEqual(remote.stats.imports.map(batch => batch.length), [5000, 1]);
  assert.equal(remote.stats.imports[0][0].id, filler[0].id);
  assert.equal(remote.stats.imports[0].at(-1)?.type, 'wordReview');
  assert.equal(second.getState().snapshot.notes[cardId], 'queued');
  assert.equal(second.getState().snapshot.wordAttempts[cardId].length, 1);
  assert.equal(await remote.store.count('second'), 5001);
});

test('export restarts if the journal changes during pagination and bounds repeated retries', async () => {
  const remote = await fixture();
  const sync = remote.client();
  await sync.initialize();
  sync.send('study', {chapterId: 'G.A0.01', action: 'view'});
  sync.send('study', {chapterId: 'G.A0.02', action: 'view'});
  await sync.retry();
  let added = 0;
  async function backdate() {
    await importEvents(remote.store, 'learner', catalog, [{
      id: 'backdated-' + added++, at: new Date(epoch - 1000).toISOString(),
      type: 'study', payload: {chapterId: 'G.A0.01', action: 'view'},
    }], remote.now());
  }
  remote.onExportPage(async () => {if (!added) await backdate()});
  const complete = await sync.exportProgress();
  assert.equal(complete.partial, false);
  assert.equal(complete.events.at(-1)?.id, 'backdated-0');
  const loads = remote.stats.loads;
  remote.onExportPage(backdate);
  const partial = await sync.exportProgress();
  assert.equal(remote.stats.loads - loads, 6);
  assert.equal(partial.partial, true);
  assert.match(partial.partialReason, /изменился/);
});

test('a failed later import reports newly committed events and the same file retries without duplicates', async () => {
  const remote = await fixture();
  const sync = remote.client();
  await sync.initialize();
  const at = remote.now();
  const events: LearningEvent[] = Array.from({length: 5001}, (_, i) => ({
    id: 'import-' + i, type: 'preference', at, payload: {minutes: 60},
  }));
  events[1] = events[0];
  remote.failImport(2);
  await assert.rejects(sync.restore(events), /4999\. Повторный импорт того же файла безопасен/);
  assert.equal(await remote.store.count('learner'), 4999);
  await sync.restore(events);
  assert.equal(await remote.store.count('learner'), 5000);
  assert.equal(sync.getState().status, 'saved');
});

test('restore accepts one million events and rejects one more before importing', async () => {
  const remote = await fixture();
  const sync = remote.client();
  await sync.initialize();
  const event: LearningEvent = {
    id: 'import-boundary', type: 'preference', at: remote.now(), payload: {minutes: 60},
  };
  const events = Array<LearningEvent>(1_000_001).fill(event);
  await assert.rejects(sync.restore(events), /В файле больше 1 000 000 записей/);
  assert.equal(remote.stats.imports.length, 0);

  events.pop();
  // Stop at the first request once the size check passes.
  remote.failImport(1);
  await assert.rejects(sync.restore(events), /Сервер подтвердил новые записи в количестве 0/);
  assert.equal(remote.stats.imports.length, 1);
  assert.equal(remote.stats.imports[0].length, 5000);
});

test('a cached account ETag handles a bodyless 304 on reload', async () => {
  const remote = await fixture();
  const first = remote.client();
  await first.initialize();
  first.send('customCard', apple);
  await first.retry();
  await first.refresh(); // Capture a real GET ETag after applying the POST.
  const second = remote.client();
  await second.initialize();
  assert.equal(remote.stats.notModified, 1);
  assert.equal(second.getState().status, 'saved');
  assert.equal(second.getState().snapshot.customCards[cardId].ro, apple.ro);
});

test('daily activity uses retained days and the streak prefix after a custom card edit', async () => {
  const remote = await fixture();
  const sync = remote.client();
  await sync.initialize();
  const data: LearningEvent[] = [
    {id: 'card', type: 'customCard', at: new Date(epoch).toISOString(), payload: apple},
    ...Array.from({length: 12}, (_, i): LearningEvent => ({
      id: 'review-' + i, type: 'wordReview', at: new Date(epoch + i * 86_400_000 + 1000).toISOString(), payload: appleReview,
    })),
    {id: 'edit', type: 'customCard', at: new Date(epoch + 11 * 86_400_000 + 2000).toISOString(), payload: {...apple, ro: 'pere'}},
  ];
  await sync.restore(data);
  const {snapshot, derived, watermark} = sync.getState();
  assert.deepEqual(snapshot.wordAttempts, {});
  const activity = dailyStudyActivity(snapshot, new Date(data.at(-1)!.at), {derived: derived!, watermark: watermark!});
  assert.equal(activity.streak, 12);
  assert.equal(activity.today.words, 1);
});
