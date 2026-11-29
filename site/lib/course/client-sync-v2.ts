import {AccountScopeError} from './account-scope.ts';
import {envelopeFromEvents, resumeEnvelope, type OrderKey} from './learning-state.ts';
import {validateEvent, type Catalog} from './records.ts';
import {coalesceLearningEvent, newLearningEvent, selectLearningBatch, type SyncState} from './sync.ts';
import type {CachedBase, LearningCache} from './learning-cache.ts';
import type {LearningConflict, RecoveryStore} from './recovery.ts';
import type {LearningEvent} from './types.ts';

type Ack = {revision: number; accepted: (LearningEvent & {key: OrderKey})[]; rebase: boolean};
export type LearningTransportV2 = {
  load: (etag: string | null) => Promise<CachedBase | null>;
  save: (events: LearningEvent[], baseRevision: number) => Promise<Ack>;
  receipts: (ids: string[]) => Promise<LearningEvent[]>;
  exportPage: (after: OrderKey | null) => Promise<{events: LearningEvent[]; next: OrderKey | null}>;
  importBatch: (events: LearningEvent[]) => Promise<unknown>;
};

type RequestError = Error & {status?: number; code?: string};
const errorText = (error: unknown) => error instanceof Error ? error.message : 'Не удалось синхронизировать прогресс.';
const recoveryWarning = 'Локальная копия недоступна. Несохранённые ответы остаются в этой вкладке.';
const receiptLimit = 512;

function mergeEvents(first: LearningEvent[], second: LearningEvent[]) {
  const events = new Map(first.map(event => [event.id, event]));
  for (const event of second) if (!events.has(event.id)) events.set(event.id, event);
  return [...events.values()];
}

export function createLearningSyncV2(
  transport: LearningTransportV2, catalog: Catalog, getCache: () => LearningCache | undefined,
  legacy?: RecoveryStore, now = () => new Date().toISOString(),
) {
  const empty = envelopeFromEvents(catalog, []);
  let base: CachedBase | null = null;
  let pending: LearningEvent[] = [];
  let conflicts: LearningConflict[] = [];
  let checkpointReceipts: LearningEvent[] = [];
  let ready = false;
  let hydration: Promise<void> | undefined;
  let locked = false;
  let cache: LearningCache | undefined;
  let warning = '';
  let task: Promise<void> | null = null;
  let importing = false;
  let sending = new Set<string>();
  let ambiguous = new Set<string>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let retryTimer: ReturnType<typeof setTimeout> | undefined;
  let failures = 0;
  let unwatchQueue: (() => void) | undefined;
  let enqueued = Promise.resolve(true);
  const listeners = new Set<() => void>();
  let state: SyncState = {
    snapshot: {...empty.state, events: []}, derived: empty.derived, status: 'loading',
    error: '', hasPending: false, recoveryWarning: '', conflicts: [],
  };

  function publish(status = state.status, error = state.error) {
    if (status === 'saved' && pending.length) status = 'saving';
    const fold = resumeEnvelope(catalog, base?.envelope ?? empty);
    let key = base?.envelope.watermark;
    let provisional = false;
    for (const raw of pending) {
      if (raw.id === base?.envelope.watermark?.id) continue;
      let event: LearningEvent;
      try {
        event = fold.validate(raw);
      } catch {
        // The server decides whether a recovered or rebased entry is a conflict.
        continue;
      }
      // Serialize optimistic equal-time events after the last known server key.
      const next: OrderKey = {at: event.at, createdAt: (key?.createdAt ?? '') + '~', id: event.id};
      if (fold.append(event, next) === 'applied') key = next;
      else {
        fold.appendProvisional(event, next);
        provisional = true;
      }
    }
    const envelope = fold.envelope();
    state = {
      snapshot: {...envelope.state, events: []}, derived: envelope.derived, watermark: envelope.watermark, status, error,
      hasPending: pending.length > 0, recoveryWarning: warning, conflicts, provisional,
    };
    listeners.forEach(listener => listener());
  }

  function persist({add = [], remove = [], addedConflicts = [], saveBase = false, seedBase = false, received = []}: {
    add?: LearningEvent[]; remove?: string[]; addedConflicts?: LearningConflict[]; saveBase?: boolean; seedBase?: boolean;
    received?: LearningEvent[];
  } = {}) {
    const reviews = received.filter(event => event.type === 'endingReview' || event.type === 'wordReview');
    function retainReceipts(existing: LearningEvent[]) {
      const incoming = new Set(reviews.map(event => event.id));
      return [...existing.filter(event => !incoming.has(event.id)), ...reviews].slice(-receiptLimit);
    }
    if (reviews.length) checkpointReceipts = retainReceipts(checkpointReceipts);
    if (!cache) return Promise.resolve(false);
    const savedBase = saveBase ? base : null;
    const removed = new Set(remove);
    // Merge deltas atomically. A tab with an older snapshot must not erase another tab's queue.
    return cache.update(current => {
      const existing = new Set(current.conflicts.map(item => item.event.id));
      const remaining = current.pending.filter(event => !removed.has(event.id));
      const safeBase = savedBase && (seedBase ? !current.base :
        savedBase.envelope.revision >= (current.base?.envelope.revision ?? -1));
      return {
        base: safeBase ? savedBase : current.base,
        pending: mergeEvents(remaining, add),
        conflicts: [...current.conflicts, ...addedConflicts.filter(item => !existing.has(item.event.id))],
        receipts: reviews.length ? retainReceipts(current.receipts ?? []) : current.receipts,
      };
    }).then(() => {
      if (add.length || remove.length || addedConflicts.length) cache?.notifyQueueChanged?.();
      return true;
    }, () => {
      memoryOnly();
      if (!locked) publish();
      return false;
    });
  }

  function memoryOnly() {
    cache = undefined;
    unwatchQueue?.();
    unwatchQueue = undefined;
    warning = recoveryWarning;
  }

  function watchQueue() {
    if (!listeners.size || unwatchQueue) return;
    unwatchQueue = cache?.watchQueue?.(() => {
      if (task) void task.then(() => run(true));
      else void run(true);
    });
  }

  async function mergeQueue() {
    try {
      const cached = await cache?.read();
      if (!cached || locked) return;
      const known = new Set(pending.map(event => event.id));
      const rejected = new Map(conflicts.map(item => [item.event.id, item]));
      for (const item of cached.conflicts) rejected.set(item.event.id, item);
      conflicts = [...rejected.values()];
      pending = mergeEvents(cached.pending, pending).filter(event => !rejected.has(event.id));
      for (const event of pending) if (!known.has(event.id)) ambiguous.add(event.id);
      checkpointReceipts = mergeEvents(cached.receipts ?? [], checkpointReceipts).slice(-receiptLimit);
    } catch {
      memoryOnly();
    }
  }

  async function hydrate() {
    try {
      cache = getCache();
      watchQueue();
      if (!cache) warning = recoveryWarning;
      const data = await cache?.read();
      if (data) {
        base = data.base;
        pending = mergeEvents(data.pending, pending);
        conflicts = data.conflicts;
        checkpointReceipts = data.receipts ?? [];
      }
    } catch {
      memoryOnly();
    }
    try {
      const old = legacy?.read();
      if (old) {
        if (old.pending.some(event => typeof event?.id !== 'string')) throw new Error('Некорректный ID события');
        const seedBase = !base && old.confirmed.length > 0;
        if (seedBase) {
          const rows = mergeEvents(old.confirmed, []).map((event, index) => ({
            event, key: {at: event.at, createdAt: String(index).padStart(6, '0'), id: event.id},
          }));
          base = {envelope: envelopeFromEvents(catalog, rows), etag: null};
        }
        pending = mergeEvents(pending, old.pending);
        const existing = new Set(conflicts.map(item => item.event.id));
        const migrated = (old.conflicts ?? []).filter(item => !existing.has(item.event.id));
        conflicts = [...conflicts, ...migrated];
        if ((seedBase || old.pending.length || migrated.length) &&
          await persist({add: old.pending, addedConflicts: migrated, saveBase: seedBase, seedBase})) {
          if (old.pending.length || old.conflicts?.length) legacy?.write({...old, pending: [], conflicts: []});
        }
      }
    } catch {
      warning = 'Не удалось перенести локальную копию прежней версии.';
    }
    ambiguous = new Set(pending.map(event => event.id));
    publish();
  }

  function ensureHydrated() {
    return hydration ??= hydrate();
  }

  async function load() {
    await mergeQueue();
    const idsToCheck = pending.map(event => event.id);
    if (locked) throw new AccountScopeError();
    // Look up receipts before GET so even a concurrent insert cannot make us drop
    // an event whose effect is absent from the envelope we receive.
    const received = idsToCheck.length ? await transport.receipts(idsToCheck) : [];
    if (locked) throw new AccountScopeError();
    const loaded = await transport.load(base?.etag ?? null);
    if (locked) throw new AccountScopeError();
    if (loaded) base = loaded;
    if (!base) throw new Error('Сервер не вернул состояние прогресса.');
    const ids = new Set(received.map(event => event.id));
    pending = pending.filter(event => !ids.has(event.id));
    ambiguous.clear();
    ready = true;
    await persist({remove: [...ids], saveBase: true, received});
    publish(pending.length ? 'saving' : 'saved', '');
  }

  async function save(batch: LearningEvent[]) {
    const original = new Map(batch.map(event => [event.id, JSON.stringify(event)]));
    sending = new Set(original.keys());
    for (const id of sending) ambiguous.add(id);
    let ack: Ack;
    try {
      ack = await transport.save(batch, base!.envelope.revision);
      if (locked) throw new AccountScopeError();
    } finally {
      sending.clear();
    }
    const fold = resumeEnvelope(catalog, base!.envelope);
    const accepted = ack.accepted.map(({key: _key, ...event}) => event);
    let payloadChanged = false;
    if (ack.rebase || ack.accepted.length !== batch.length ||
      ack.revision !== base!.envelope.revision + ack.accepted.length ||
      ack.accepted.some(({key, ...event}) => {
        if (!original.has(event.id)) return true;
        if (original.get(event.id) !== JSON.stringify(event)) payloadChanged = true;
        return fold.append(event, key) === 'needs-rebuild';
      })) {
      await persist({received: accepted});
      ready = false;
      await load();
      return;
    }
    base = {envelope: fold.envelope(), etag: null};
    pending = pending.filter(event => !original.has(event.id));
    for (const id of original.keys()) ambiguous.delete(id);
    await persist({remove: [...original.keys()], saveBase: true, received: accepted});
    publish('saving', '');
    if (payloadChanged) {
      ready = false;
      await load();
    }
  }

  function handleError(error: unknown) {
    const {status, code} = error as RequestError;
    if (code === 'ACCOUNT_CHANGED' || status === 401) {
      locked = true;
      clearTimeout(retryTimer);
      base = null;
      pending = [];
      conflicts = [];
      checkpointReceipts = [];
      publish('signin', 'Аккаунт изменился или вход завершён. Перезагрузи страницу, чтобы продолжить.');
    } else {
      publish('error', errorText(error));
    }
  }

  function run(refresh = false, force = false) {
    clearTimeout(timer);
    if (locked || importing) return Promise.resolve();
    if (task) return task;
    if (retryTimer && !force) return Promise.resolve();
    clearTimeout(retryTimer);
    retryTimer = undefined;
    task = (async () => {
      try {
        await ensureHydrated();
        await mergeQueue();
        if (!ready || refresh) {
          ready = false;
          await load();
        }
        let maximum = 100;
        while (true) {
          if (!pending.length) {
            await mergeQueue();
            if (!pending.length) break;
          }
          publish('saving', '');
          const batch = selectLearningBatch(pending, maximum);
          sending = new Set(batch.map(event => event.id));
          await enqueued;
          if (locked) return;
          try {
            await save(batch);
            maximum = 100;
          } catch (error) {
            const {status, code} = error as RequestError;
            if (status !== 400 || code !== 'invalid_event') throw error;
            // The server validates the batch before inserting. Isolate a rejected
            // entry so unrelated work can still be synced.
            if (batch.length > 1) {
              maximum = 1;
              continue;
            }
            const event = batch[0];
            await load();
            if (!pending.some(item => item.id === event.id)) continue;
            const conflict = {event, reason: errorText(error)};
            conflicts = [...conflicts, conflict];
            ambiguous.delete(event.id);
            pending = pending.filter(item => item.id !== event.id);
            await persist({remove: [event.id], addedConflicts: [conflict]});
            maximum = 100;
          }
        }
        failures = 0;
        publish('saved', '');
      } catch (error) {
        handleError(error);
        if (!locked && pending.length) {
          const delay = Math.min(30_000, 1000 * 2 ** failures);
          failures++;
          retryTimer = setTimeout(() => {
            retryTimer = undefined;
            void run(refresh);
          }, delay);
          retryTimer.unref?.();
        }
      }
    })().finally(() => {task = null});
    return task;
  }

  function send(type: LearningEvent['type'], payload: LearningEvent['payload']) {
    if (locked) throw new AccountScopeError();
    const event = validateEvent({...newLearningEvent(type, payload), at: now()}, catalog, state.snapshot);
    const key = coalesceLearningEvent(event);
    const dropped = key ? pending.filter(old => !sending.has(old.id) && !ambiguous.has(old.id)
      && coalesceLearningEvent(old) === key).map(old => old.id) : [];
    pending = [...pending.filter(old => !dropped.includes(old.id)), event];
    enqueued = enqueued.then(async () => {
      await ensureHydrated();
      return persist({add: [event], remove: dropped});
    });
    publish('saving', '');
    if (key) {
      clearTimeout(timer);
      timer = setTimeout(() => void run(), 450);
    } else {
      void run();
    }
    return event;
  }

  return {
    getState: () => state,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      watchQueue();
      return () => {
        listeners.delete(listener);
        if (!listeners.size) {
          unwatchQueue?.();
          unwatchQueue = undefined;
        }
      };
    },
    initialize: () => run(),
    retry: () => run(false, true),
    refresh: () => run(true, true),
    send,
    whenQueued: () => enqueued,
    async receipts(ids: string[]) {
      if (locked) throw new AccountScopeError();
      await ensureHydrated();
      await mergeQueue();
      if (locked) throw new AccountScopeError();
      const requested = new Set(ids);
      function localReceipts() {
        return mergeEvents(checkpointReceipts, pending).filter(event => requested.has(event.id));
      }
      const local = localReceipts();
      try {
        const remote = await transport.receipts(ids);
        if (locked) throw new AccountScopeError();
        if (remote.length) await persist({received: remote});
        if (locked) throw new AccountScopeError();
        return mergeEvents(remote, mergeEvents(localReceipts(), local));
      } catch (error) {
        const {status, code} = error as RequestError;
        if (status === 401 || code === 'ACCOUNT_CHANGED') handleError(error);
        else {
          const available = mergeEvents(localReceipts(), local);
          if (ids.every(id => available.some(event => event.id === id))) return available;
        }
        throw error;
      }
    },
    async exportProgress() {
      if (locked) throw new AccountScopeError();
      await ensureHydrated();
      await enqueued;
      await mergeQueue();
      publish();
      const local = pending;
      let events: LearningEvent[] = [];
      let partialReason = '';
      try {
        for (let attempt = 0; attempt < 3; attempt++) {
          const before = await transport.load(null);
          if (!before) throw new Error('Не удалось проверить версию прогресса.');
          events = [];
          let next: OrderKey | null = null;
          do {
            const page = await transport.exportPage(next);
            events.push(...page.events);
            next = page.next;
          } while (next && events.length < before.envelope.revision);
          const after = await transport.load(before.etag);
          if ((!after || after.envelope.revision === before.envelope.revision) &&
            !next && events.length === before.envelope.revision) {
            partialReason = '';
            break;
          }
          partialReason = 'Прогресс изменился во время выгрузки. Повтори экспорт для полной копии.';
        }
      } catch (error) {
        const {status, code} = error as RequestError;
        if (status === 401 || code === 'ACCOUNT_CHANGED') {
          handleError(error);
          throw error;
        }
        partialReason ||= 'Выгружены доступные записи. Для полной копии повтори экспорт, когда появится связь.';
      }
      if (locked) throw new AccountScopeError();
      await mergeQueue();
      const rejected = new Set(conflicts.map(item => item.event.id));
      const localEvents = mergeEvents(pending, local).filter(event => !rejected.has(event.id));
      return {events: mergeEvents(events, localEvents), conflicts, partial: Boolean(partialReason), partialReason};
    },
    async restore(raw: unknown[]) {
      if (raw.length > 100_000) throw new Error('В файле больше 100 000 записей');
      if (importing) throw new Error('Восстановление уже идёт.');
      const events = (raw as LearningEvent[]).slice().sort((a, b) =>
        (typeof a?.at === 'string' ? Date.parse(a.at) || 0 : 0) -
        (typeof b?.at === 'string' ? Date.parse(b.at) || 0 : 0));
      await run(false, true);
      if (importing || state.status !== 'saved') throw new Error(state.error || 'Восстановление уже идёт.');
      importing = true;
      publish('saving', '');
      try {
        for (let i = 0; i < events.length;) {
          const batch = selectLearningBatch(events.slice(i, i + 5000), 5000);
          await transport.importBatch(batch);
          i += batch.length;
        }
      } catch (error) {
        handleError(error);
        throw error;
      } finally {
        importing = false;
        if (!locked) await run(true);
      }
      if (state.status !== 'saved') throw new Error(state.error);
    },
  };
}
