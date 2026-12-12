import {createLearningSyncV2} from '../../lib/course/client-sync-v2.ts';
import {MemoryLearningStore} from '../../lib/course/learning-store.ts';
import {getStateV2, postEventsV2} from '../../lib/course/learning-sync-v2.ts';
import type {GradingCatalog} from '../../lib/course/record-engine.ts';
import type {LearningEvent} from '../../lib/course/types.ts';

export function contactSync(catalog: GradingCatalog) {
  const store = new MemoryLearningStore();
  const user = 'student';
  const load = () => getStateV2(store, user, catalog);
  const save = (events: LearningEvent[], baseRevision: number) =>
    postEventsV2(store, user, catalog, {baseRevision, events}, '2026-03-01T10:00:00.000Z');

  async function post(events: LearningEvent[]) {
    for (let i = 0; i < events.length; i += 75) await save(events.slice(i, i + 75), 0);
  }

  async function client(time: number) {
    let online = true;
    const sync = createLearningSyncV2({
      load: async () => ({...await load(), etag: null}),
      save: async (events, revision) => {
        if (!online) throw new Error('offline');
        try {
          return await save(events, revision);
        } catch (error) {
          throw Object.assign(error as Error, {status: 400, code: 'invalid_event'});
        }
      },
      receipts: async ids => (await store.readByIds(user, ids)).map(row => row.event),
      exportPage: async () => { throw new Error('unexpected export'); },
      importBatch: async () => { throw new Error('unexpected import'); },
    }, catalog, () => ({
      read: async () => ({base: null, pending: [], conflicts: []}),
      readQueue: async () => ({pending: [], conflicts: []}),
      readReceipts: async () => [],
      update: async () => true,
    }), undefined, () => new Date(time).toISOString());
    await sync.initialize();
    return {...sync, online(value: boolean) { online = value; }};
  }
  return {store, user, post, client, load};
}
