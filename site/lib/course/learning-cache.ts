import {cardsCheckpointPrefix} from './cards.ts';
import {endingRoundSize} from './ending-practice.ts';
import {endingCheckpointPrefix} from './ending-round.ts';
import type {LearningEnvelope, OrderKey} from './learning-state.ts';
import type {LearningConflict} from './recovery.ts';
import type {LearningEvent} from './types.ts';

export type CachedBase = {envelope: LearningEnvelope; etag: string | null};
type CachedQueue = {
  pending: LearningEvent[];
  conflicts: LearningConflict[];
};
type AcceptedEvent = LearningEvent & {key: OrderKey};
type CachedTail = {revision: number; accepted: AcceptedEvent[]};
type VersionedBase = CachedBase & {schemaVersion: number};
type LearningCacheData = CachedQueue & {
  base: CachedBase | null;
  tail?: CachedTail;
  receipts?: LearningEvent[];
};
export type LearningCacheUpdate = {
  add?: LearningEvent[];
  remove?: string[];
  addedConflicts?: LearningConflict[];
  base?: CachedBase;
  seedBase?: boolean;
  ack?: {baseRevision: number; accepted: AcceptedEvent[]};
  received?: LearningEvent[];
};
export type LearningCache = {
  read: () => Promise<LearningCacheData>;
  readQueue: () => Promise<CachedQueue>;
  readReceipts: () => Promise<LearningEvent[]>;
  update: (change: LearningCacheUpdate) => Promise<boolean>;
  notifyQueueChanged?: () => void;
  watchQueue?: (onChange: () => void) => () => void;
};

const tailLimit = 100;
const receiptLimit = 512;
const baseSchemaVersion = 1;

export function activeCheckpointReceiptIds(storage: Pick<Storage, 'length' | 'key' | 'getItem'>, accountScope: string, now: number) {
  const cards = cardsCheckpointPrefix(accountScope);
  const endings = endingCheckpointPrefix(accountScope);
  const wanted = new Set<string>();
  for (let index = 0; index < storage.length; index++) {
    const key = storage.key(index);
    if (!key) continue;
    const isCards = key.startsWith(cards);
    if (!isCards && !key.startsWith(endings)) continue;
    const raw = storage.getItem(key);
    if (!raw || raw.length > (isCards ? 60_000 : 12_000)) continue;
    try {
      const checkpoint = JSON.parse(raw);
      const started = isCards ? checkpoint?.startedAt : checkpoint?.started;
      if (!Number.isFinite(started) || started > now + 60_000 || now - started > 7 * 86_400_000) continue;
      const ids = isCards ? checkpoint.eventIds : checkpoint.events;
      if (Array.isArray(ids) && ids.length <= (isCards ? 24 : endingRoundSize * 2) &&
          ids.every(id => typeof id === 'string')) {
        for (const id of ids) wanted.add(id);
      }
    } catch {
      // A malformed checkpoint must not prevent migrating the outbox.
    }
  }
  return wanted;
}

function compatibleEnvelope(base: CachedBase | null | undefined): base is CachedBase {
  const envelope = base?.envelope;
  return Boolean(envelope?.state && Array.isArray(envelope.xpItems) &&
    Number.isSafeInteger(envelope.revision) && envelope.revision >= 0 &&
    envelope.derived?.daily && envelope.derived.missionDone && Array.isArray(envelope.derived.reports));
}

export function retainCheckpointReceipts(existing: LearningEvent[], incoming: LearningEvent[]) {
  const ids = new Set(incoming.map(event => event.id));
  return [...existing.filter(event => !ids.has(event.id)), ...incoming].slice(-receiptLimit);
}

export function createLearningCache(factory: IDBFactory, accountScope: string): LearningCache {
  const channelName = 'romana-learning-v2:' + accountScope;
  let watcher: BroadcastChannel | undefined;
  function openChannel() {
    try {
      if (typeof window !== 'undefined') return new BroadcastChannel(channelName);
    } catch {
      // Refresh and retry also read the queue directly.
    }
  }
  function migrate(db: IDBDatabase) {
    const tx = db.transaction('accounts', 'readwrite', {durability: 'strict'});
    const store = tx.objectStore('accounts');
    const request = store.get(accountScope);
    request.onsuccess = () => {
      const old = request.result as LearningCacheData | undefined;
      if (!old) return;
      if (compatibleEnvelope(old.base)) {
        store.put({...old.base, schemaVersion: baseSchemaVersion}, accountScope + ':base');
        store.put({revision: old.base.envelope.revision, accepted: []}, accountScope + ':tail');
      }
      store.put(old.pending, accountScope + ':pending');
      store.put(old.conflicts, accountScope + ':conflicts');
      if (old.receipts?.length) store.put(old.receipts, accountScope + ':receipts');
      store.delete(accountScope);
    };
    return new Promise<IDBDatabase>((resolve, reject) => {
      tx.oncomplete = () => resolve(db);
      tx.onabort = () => reject(tx.error);
    });
  }

  const database = new Promise<IDBDatabase>((resolve, reject) => {
    const request = factory.open('romana-learning-v2', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('accounts');
    request.onsuccess = () => resolve(migrate(request.result));
    request.onerror = request.onblocked = () => reject(new Error('IndexedDB недоступна'));
  });

  function read<T>(store: IDBObjectStore, key: string, fallback: T): Promise<T> {
    return new Promise((resolve, reject) => {
      const request = store.get(accountScope + key);
      request.onsuccess = () => resolve(request.result ?? fallback);
      request.onerror = () => reject(request.error);
    });
  }

  return {
    notifyQueueChanged() {
      const channel = watcher ?? openChannel();
      try {
        channel?.postMessage(null);
      } catch {
        // Notification failure does not affect the committed queue.
      } finally {
        if (!watcher) channel?.close();
      }
    },
    watchQueue(onChange) {
      const channel = openChannel();
      watcher = channel;
      if (channel) channel.onmessage = onChange;
      return () => {
        watcher = undefined;
        channel?.close();
      };
    },
    async read() {
      const db = await database;
      const store = db.transaction('accounts', 'readwrite').objectStore('accounts');
      const readBase = new Promise<CachedBase | null>((resolve, reject) => {
        const request = store.get(accountScope + ':base');
        request.onsuccess = () => {
          const cached = request.result as VersionedBase | undefined;
          if (!cached) return resolve(null);
          if (cached.schemaVersion === baseSchemaVersion && compatibleEnvelope(cached)) {
            return resolve({envelope: cached.envelope, etag: cached.etag});
          }
          store.delete(accountScope + ':base');
          store.delete(accountScope + ':tail');
          resolve(null);
        };
        request.onerror = () => reject(request.error);
      });
      const [base, tail, pending, conflicts, receipts] = await Promise.all([
        readBase, read<CachedTail | undefined>(store, ':tail', undefined),
        read<LearningEvent[]>(store, ':pending', []), read<LearningConflict[]>(store, ':conflicts', []),
        read<LearningEvent[]>(store, ':receipts', []),
      ]);
      return {base, tail: base ? tail : undefined, pending, conflicts, receipts};
    },
    async readQueue() {
      const db = await database;
      const store = db.transaction('accounts').objectStore('accounts');
      const [pending, conflicts] = await Promise.all([
        read<LearningEvent[]>(store, ':pending', []), read<LearningConflict[]>(store, ':conflicts', []),
      ]);
      return {pending, conflicts};
    },
    async readReceipts() {
      const db = await database;
      return read<LearningEvent[]>(db.transaction('accounts').objectStore('accounts'), ':receipts', []);
    },
    async update({add = [], remove = [], addedConflicts = [], base, seedBase, ack, received = []}) {
      const db = await database;
      return new Promise<boolean>((resolve, reject) => {
        const tx = db.transaction('accounts', 'readwrite', {durability: 'strict'});
        const store = tx.objectStore('accounts');
        let applied = true;
        function put(key: string, value: unknown) {
          store.put(value, accountScope + key);
        }
        function change<T>(key: string, fallback: T, apply: (current: T) => void) {
          const request = store.get(accountScope + key);
          request.onsuccess = () => apply(request.result ?? fallback);
        }
        function updateQueue() {
          if (add.length || remove.length) change<LearningEvent[]>(':pending', [], current => {
            const dropped = new Set(remove);
            const next = new Map(current.filter(event => !dropped.has(event.id)).map(event => [event.id, event]));
            for (const event of add) if (!next.has(event.id)) next.set(event.id, event);
            put(':pending', [...next.values()]);
          });
          if (addedConflicts.length) change<LearningConflict[]>(':conflicts', [], current => {
            const ids = new Set(current.map(item => item.event.id));
            put(':conflicts', [...current, ...addedConflicts.filter(item => !ids.has(item.event.id))]);
          });
          if (received.length) change<LearningEvent[]>(':receipts', [], current => {
            put(':receipts', retainCheckpointReceipts(current, received));
          });
        }
        if (base || ack) change<CachedTail | undefined>(':tail', undefined, tail => {
          if (base && (seedBase ? !tail : base.envelope.revision >= (tail?.revision ?? -1))) {
            put(':base', {...base, schemaVersion: baseSchemaVersion});
            put(':tail', {revision: base.envelope.revision, accepted: []});
          }
          if (ack) {
            const revision = ack.baseRevision + ack.accepted.length;
            if (tail?.revision === ack.baseRevision && tail.accepted.length + ack.accepted.length <= tailLimit) {
              put(':tail', {revision, accepted: [...tail.accepted, ...ack.accepted]});
            } else if (!tail || tail.revision < revision) {
              // Keep the outbox intact until a GET can checkpoint this acknowledged batch.
              applied = false;
              return;
            }
          }
          updateQueue();
        });
        else updateQueue();
        tx.oncomplete = () => resolve(applied);
        tx.onabort = () => reject(tx.error);
      });
    },
  };
}
