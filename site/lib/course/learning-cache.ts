import type {LearningEnvelope} from './learning-state.ts';
import type {LearningConflict} from './recovery.ts';
import type {LearningEvent} from './types.ts';

export type CachedBase = {envelope: LearningEnvelope; etag: string | null};
export type LearningCacheData = {
  base: CachedBase | null;
  pending: LearningEvent[];
  conflicts: LearningConflict[];
  receipts?: LearningEvent[];
};
export type LearningCache = {
  read: () => Promise<LearningCacheData | undefined>;
  update: (change: (current: LearningCacheData) => LearningCacheData) => Promise<void>;
  notifyQueueChanged?: () => void;
  watchQueue?: (onChange: () => void) => () => void;
};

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
  const database = new Promise<IDBDatabase>((resolve, reject) => {
    const request = factory.open('romana-learning-v2', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('accounts');
    request.onsuccess = () => resolve(request.result);
    request.onerror = request.onblocked = () => reject(new Error('IndexedDB недоступна'));
  });

  return {
    notifyQueueChanged() {
      if (watcher) {
        watcher.postMessage(null);
        return;
      }
      const channel = openChannel();
      channel?.postMessage(null);
      channel?.close();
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
      return new Promise((resolve, reject) => {
        const request = db.transaction('accounts').objectStore('accounts').get(accountScope);
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
    },
    async update(change) {
      const db = await database;
      return new Promise<void>((resolve, reject) => {
        const tx = db.transaction('accounts', 'readwrite');
        const store = tx.objectStore('accounts');
        const request = store.get(accountScope);
        request.onsuccess = () => store.put(change(request.result ?? {
          base: null, pending: [], conflicts: [],
        }), accountScope);
        tx.oncomplete = () => resolve();
        tx.onabort = () => reject(tx.error);
      });
    },
  };
}
