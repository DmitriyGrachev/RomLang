import {AccountScopeError} from './account-scope.ts';
import {newLearningEvent} from './learning-event.ts';
import {validateIncomingEvent} from './learning-errors.ts';
import {envelopeFromEvents, resumeEnvelope, type OrderKey} from './learning-state.ts';
import type {LearningExportPage} from './learning-io.ts';
import type {GradingCatalog} from './record-engine.ts';
import {coalesceLearningEvent, selectLearningBatch, type SyncState} from './sync.ts';
import {retainCheckpointReceipts, type CachedBase, type LearningCache, type LearningCacheUpdate} from './learning-cache.ts';
import {recoveryEventLimit, type LearningConflict, type RecoveryStore} from './recovery.ts';
import type {LearningEvent} from './types.ts';

type Ack = {revision: number; accepted: (LearningEvent & {key: OrderKey})[]; rebase: boolean};
export type LearningTransportV2 = {
  load: (etag: string | null) => Promise<CachedBase | null>;
  save: (events: LearningEvent[], baseRevision: number) => Promise<Ack>;
  receipts: (ids: string[]) => Promise<LearningEvent[]>;
  exportPage: (after: OrderKey | null) => Promise<LearningExportPage>;
  importBatch: (events: LearningEvent[]) => Promise<{accepted: number}>;
};

type RequestError = Error & {status?: number; code?: string};
const errorText = (error: unknown) => error instanceof Error ? error.message : 'Не удалось синхронизировать прогресс.';
const recoveryWarning = 'Локальная копия недоступна. Несохранённые ответы остаются в этой вкладке.';

function mergeEvents(first: LearningEvent[], second: LearningEvent[]) {
  const events = new Map(first.map(event => [event.id, event]));
  for (const event of second) if (!events.has(event.id)) events.set(event.id, event);
  return [...events.values()];
}

export function createLearningSyncV2(
  transport: LearningTransportV2, catalog: GradingCatalog, getCache: () => LearningCache | undefined,
  recovery?: RecoveryStore, now = () => new Date().toISOString(),
  checkpointIds?: () => ReadonlySet<string>,
) {
  const empty = envelopeFromEvents(catalog, []);
  let base: CachedBase | null = null;
  let pending: LearningEvent[] = [];
  let conflicts: LearningConflict[] = [];
  let checkpointReceipts: LearningEvent[] = [];
  let ready = false;
  let hasServerSnapshot = false;
  let hydration: Promise<void> | undefined;
  let locked = false;
  let cache: LearningCache | undefined;
  let recoveryConfirmed: LearningEvent[] | undefined;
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
  let projectedBase: CachedBase | null | undefined;
  let projectedPending: LearningEvent[] | undefined;
  let pendingEventIds: ReadonlySet<string> = new Set();
  let projection: Pick<SyncState, 'snapshot' | 'derived' | 'watermark' | 'provisional'>;
  let state: SyncState = {
    snapshot: {...empty.state, events: []}, hasSnapshot: false, hasServerSnapshot: false, derived: empty.derived, status: 'loading',
    error: '', hasPending: false, recoveryWarning: '', conflicts: [],
  };

  function project() {
    const envelope = base?.envelope ?? empty;
    if (!pending.length) return projectionFrom(envelope, false);
    const fold = resumeEnvelope(catalog, envelope);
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
    return projectionFrom(fold.envelope(), provisional);
  }

  function projectionFrom(envelope: typeof empty, provisional: boolean) {
    return {snapshot: {...envelope.state, events: []}, derived: envelope.derived, watermark: envelope.watermark, provisional};
  }

  function publish(status = state.status, error = state.error) {
    if (status === 'saved' && pending.length) status = 'saving';
    if (base !== projectedBase || pending !== projectedPending) {
      projectedBase = base;
      projectedPending = pending;
      pendingEventIds = new Set(pending.map(event => event.id));
      projection = project();
    }
    state = {
      ...projection, hasSnapshot: base !== null && !locked, hasServerSnapshot,
      status, error, hasPending: pending.length > 0, pendingEventIds, recoveryWarning: warning, conflicts,
      pendingWorkbook: pending.filter(event => event.type === 'workbook').length,
    };
    listeners.forEach(listener => listener());
  }

  function persist(change: LearningCacheUpdate) {
    const {add, remove, addedConflicts, received = []} = change;
    const reviews = received.filter(event => event.type === 'endingReview' || event.type === 'wordReview' || event.type === 'wordExposure');
    if (reviews.length) checkpointReceipts = retainCheckpointReceipts(checkpointReceipts, reviews);
    if (!cache) return Promise.resolve(persistRecovery());
    if (!add?.length && !remove?.length && !addedConflicts?.length && !change.base && !change.ack && !reviews.length) {
      return Promise.resolve(true);
    }
    return cache.update({...change, received: reviews}).then(applied => {
      if (applied && (add?.length || remove?.length || addedConflicts?.length)) cache?.notifyQueueChanged?.();
      return applied;
    }, () => {
      disableCache();
      return persistRecovery();
    });
  }

  function disableCache() {
    cache = undefined;
    unwatchQueue?.();
    unwatchQueue = undefined;
  }

  function persistRecovery() {
    if (locked) return false;
    let saved = false;
    if (recovery && recoveryConfirmed && recoveryConfirmed.length + pending.length <= recoveryEventLimit) {
      try {
        recovery.write({confirmed: recoveryConfirmed, pending, conflicts});
        saved = true;
      } catch {
        // Storage may be blocked or out of quota.
      }
    }
    const nextWarning = saved ? '' : recoveryWarning;
    if (warning !== nextWarning) {
      warning = nextWarning;
      publish();
    }
    return saved;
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
      const cached = await cache?.readQueue();
      if (!cached || locked) return;
      const known = new Set(pending.map(event => event.id));
      const rejected = new Map(conflicts.map(item => [item.event.id, item]));
      for (const item of cached.conflicts) rejected.set(item.event.id, item);
      if (rejected.size !== conflicts.length) conflicts = [...rejected.values()];
      const merged = mergeEvents(cached.pending, pending).filter(event => !rejected.has(event.id));
      if (merged.length !== pending.length || merged.some((event, i) => event.id !== pending[i].id)) pending = merged;
      for (const event of pending) if (!known.has(event.id)) ambiguous.add(event.id);
    } catch {
      disableCache();
      persistRecovery();
    }
  }

  async function hydrate() {
    try {
      cache = getCache();
      watchQueue();
      const data = await cache?.read();
      if (data) {
        pending = mergeEvents(data.pending, pending);
        conflicts = data.conflicts;
        checkpointReceipts = data.receipts ?? [];
        base = data.base;
        if (base && data.tail?.accepted.length) {
          try {
            const fold = resumeEnvelope(catalog, base.envelope);
            const valid = data.tail.revision === base.envelope.revision + data.tail.accepted.length &&
              data.tail.accepted.every(({key, ...event}) => fold.append(event, key) === 'applied');
            base = valid ? {envelope: fold.envelope(), etag: null} : null;
          } catch {
            base = null;
          }
        }
      }
    } catch {
      disableCache();
    }
    try {
      const old = recovery?.read();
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
        recoveryConfirmed = old.confirmed;
        const missing = new Set(checkpointIds?.());
        for (const event of checkpointReceipts) missing.delete(event.id);
        const receipts = missing.size ? old.confirmed.filter(event => missing.delete(event.id)) : [];
        if (await persist({add: old.pending, addedConflicts: migrated, base: seedBase ? base ?? undefined : undefined,
          seedBase, received: receipts}) && cache && (old.pending.length || old.conflicts?.length)) {
          recovery?.write({...old, pending: [], conflicts: []});
        }
      } else if (recovery) {
        recoveryConfirmed = [];
      }
    } catch {
      warning = 'Не удалось перенести локальную копию прежней версии.';
    }
    if (!cache) persistRecovery();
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
    if (ids.size) pending = pending.filter(event => !ids.has(event.id));
    ambiguous.clear();
    ready = true;
    hasServerSnapshot = true;
    await persist({remove: [...ids], base: loaded ?? undefined, received});
    if (locked) throw new AccountScopeError();
    publish('saving', '');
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
    const accepted = ack.accepted.map(({id, type, at, payload}) => ({id, type, at, payload}));
    if (ack.rebase || ack.accepted.length !== batch.length ||
      ack.revision !== base!.envelope.revision + ack.accepted.length ||
      ack.accepted.some(({key, ...event}) => {
        if (original.get(event.id) !== JSON.stringify(event)) return true;
        return fold.append(event, key) === 'needs-rebuild';
      })) {
      await persist({received: accepted});
      ready = false;
      await load();
      return;
    }
    const persisted = await persist({
      remove: [...original.keys()], received: accepted,
      ack: {baseRevision: base!.envelope.revision, accepted: ack.accepted},
    });
    if (locked) throw new AccountScopeError();
    if (!persisted && cache) {
      ready = false;
      await load();
      return;
    }
    base = {envelope: fold.envelope(), etag: null};
    pending = pending.filter(event => !original.has(event.id));
    for (const id of original.keys()) ambiguous.delete(id);
    if (!cache) persistRecovery();
    publish('saving', '');
  }

  function handleError(error: unknown) {
    const {status, code} = error as RequestError;
    if (code === 'ACCOUNT_CHANGED' || status === 401) {
      locked = true;
      hasServerSnapshot = false;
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
        await enqueued;
        if (!ready || refresh) {
          ready = false;
          await load();
        } else {
          await mergeQueue();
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
    return sendPrepared(newLearningEvent(type, payload, now()));
  }

  function sendPrepared(prepared: LearningEvent) {
    if (locked) throw new AccountScopeError();
    const event = validateIncomingEvent(prepared, catalog, state.snapshot);
    const queued = pending.find(item => item.id === event.id);
    if (queued) {
      void run(false, true);
      return queued;
    }
    const key = coalesceLearningEvent(event, state.snapshot);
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

  async function lookupReceipts(ids: string[]) {
    if (locked) throw new AccountScopeError();
    await ensureHydrated();
    await mergeQueue();
    try {
      const cached = await cache?.readReceipts();
      if (cached) checkpointReceipts = retainCheckpointReceipts(checkpointReceipts, cached);
    } catch {
      disableCache();
      persistRecovery();
    }
    if (locked) throw new AccountScopeError();
    const requested = new Set(ids);
    function localReceipts() {
      return mergeEvents(checkpointReceipts, pending).filter(event => requested.has(event.id));
    }
    function result(events: LearningEvent[], remote: LearningEvent[] = []) {
      const confirmed = new Set([...remote, ...checkpointReceipts].map(event => event.id));
      return {events, queuedEventIds: new Set(events.filter(event => !confirmed.has(event.id)).map(event => event.id))};
    }
    const isLessonQuestion = (event: LearningEvent) => event.type === 'study' && event.payload.action === 'review';
    const local = localReceipts();
    try {
      const remote = await transport.receipts(ids);
      if (locked) throw new AccountScopeError();
      if (remote.length) await persist({received: remote});
      if (locked) throw new AccountScopeError();
      const available = mergeEvents(localReceipts(), local);
      // A queue merge can find questions that the caller's snapshot has not seen yet.
      // Keep their receipts unresolved until the server can confirm them.
      if (available.some(event => isLessonQuestion(event) && !remote.some(receipt => receipt.id === event.id))) {
        throw new Error('Вопрос ещё не подтверждён сервером');
      }
      return result(mergeEvents(remote, available), remote);
    } catch (error) {
      const {status, code} = error as RequestError;
      if (status === 401 || code === 'ACCOUNT_CHANGED') handleError(error);
      else {
        const available = mergeEvents(localReceipts(), local).filter(event => !isLessonQuestion(event));
        if (ids.every(id => available.some(event => event.id === id))) return result(available);
      }
      throw error;
    }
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
    sendPrepared,
    whenQueued: () => enqueued,
    lookupReceipts,
    receipts: async (ids: string[]) => (await lookupReceipts(ids)).events,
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
          const revision = before.envelope.revision;
          events = [];
          let next: OrderKey | null = null;
          let sameRevision = true;
          do {
            const page = await transport.exportPage(next);
            events.push(...page.events);
            next = page.next;
            sameRevision = page.revision === revision;
          } while (sameRevision && next && events.length < revision);
          const after = await transport.load(before.etag);
          if (sameRevision && (!after || after.envelope.revision === revision) &&
            !next && events.length === revision) {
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
      // A partial export carries only the outbox. Confirmed history the device still holds is not
      // ordered or complete (edits, deletions, card prerequisites), so adding it could restore wrong data.
      const localEvents = mergeEvents(pending, local).filter(event => !rejected.has(event.id));
      return {events: mergeEvents(events, localEvents), conflicts, partial: Boolean(partialReason), partialReason};
    },
    async restore(raw: unknown[]) {
      if (raw.length > 1_000_000) throw new Error('В файле больше 1 000 000 записей');
      if (importing) throw new Error('Восстановление уже идёт.');
      const events = raw as LearningEvent[];
      await run(false, true);
      if (importing || state.status !== 'saved') throw new Error(state.error || 'Восстановление уже идёт.');
      importing = true;
      publish('saving', '');
      let committed = 0;
      const importError = (cause: unknown) => new Error(
        `Сервер подтвердил новые записи в количестве ${committed}. Повторный импорт того же файла безопасен. Сервер пропустит уже сохранённые записи. ${errorText(cause)}`,
        {cause},
      );
      try {
        for (let i = 0; i < events.length;) {
          const batch = selectLearningBatch(events.slice(i, i + 5000), 5000);
          const {accepted} = await transport.importBatch(batch);
          committed += accepted;
          i += batch.length;
        }
      } catch (error) {
        handleError(error);
        throw importError(error);
      } finally {
        importing = false;
        if (!locked) await run(true);
      }
      if (state.status !== 'saved') throw importError(new Error(state.error));
    },
  };
}
