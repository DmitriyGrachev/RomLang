import {compareOrderKey, type OrderKey} from './learning-state.ts';
import type {LearningEvent} from './types.ts';

export type StoredEvent = {event: LearningEvent; key: OrderKey};
export type OrderedPage = {after?: OrderKey; limit: number};

export interface LearningStore {
  count(userId: string): Promise<number>;
  readOrdered(userId: string, options: OrderedPage): Promise<StoredEvent[]>;
  readByIds(userId: string, ids: string[]): Promise<StoredEvent[]>;
  commit(userId: string, baseRevision: number, rows: StoredEvent[]): Promise<{inserted: string[]} | {conflict: true}>;
}

export class LearningBusyError extends Error {
  readonly code = 'busy';

  constructor() {
    super('Прогресс обновляется. Попробуйте ещё раз.');
  }
}

export async function commitLearningEvents<T extends {revision: number; fresh: StoredEvent[]}>(
  store: LearningStore,
  userId: string,
  prepare: () => Promise<T>,
) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const prepared = await prepare();
    if (!prepared.fresh.length) return {...prepared, inserted: new Set<string>()};
    const result = await store.commit(userId, prepared.revision, prepared.fresh);
    if ('inserted' in result) return {...prepared, inserted: new Set(result.inserted)};
    if (attempt < 2) {
      await new Promise(resolve => setTimeout(resolve, 5 + Math.random() * 15));
    }
  }
  throw new LearningBusyError();
}

export async function readAll(store: LearningStore, userId: string): Promise<StoredEvent[]> {
  const limit = 500;
  for (let attempt = 0; attempt < 3; attempt++) {
    const before = await store.count(userId);
    const rows: StoredEvent[] = [];
    let after: OrderKey | undefined;
    let ordered = true;
    while (rows.length < before) {
      const page = await store.readOrdered(userId, {after, limit});
      for (const row of page) {
        if (after && compareOrderKey(row.key, after) <= 0) {
          ordered = false;
          break;
        }
        rows.push(row);
        after = row.key;
      }
      if (!ordered || page.length < limit) break;
    }
    const afterCount = await store.count(userId);
    if (ordered && rows.length === before && before === afterCount) return rows;
  }
  throw new Error('Could not read a consistent learning journal after 3 attempts');
}

export class MemoryLearningStore implements LearningStore {
  private readonly users = new Map<string, Map<string, StoredEvent>>();

  async count(userId: string) {
    return this.users.get(userId)?.size ?? 0;
  }

  async readOrdered(userId: string, {after, limit}: OrderedPage) {
    const rows = [...(this.users.get(userId)?.values() ?? [])];
    return rows.filter(row => !after || compareOrderKey(row.key, after) > 0)
      .sort((a, b) => compareOrderKey(a.key, b.key))
      .slice(0, limit);
  }

  async readByIds(userId: string, ids: string[]) {
    const rows = this.users.get(userId);
    return [...new Set(ids)].flatMap(id => {
      const row = rows?.get(id);
      return row ? [row] : [];
    });
  }

  async commit(userId: string, baseRevision: number, rows: StoredEvent[]) {
    let events = this.users.get(userId);
    if ((events?.size ?? 0) !== baseRevision) return {conflict: true} as const;
    if (!events) this.users.set(userId, events = new Map());
    const inserted: string[] = [];
    for (const row of rows) {
      if (events.has(row.event.id)) continue;
      events.set(row.event.id, row);
      inserted.push(row.event.id);
    }
    return {inserted};
  }
}
