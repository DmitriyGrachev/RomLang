import {compareOrderKey, type OrderKey} from './learning-state.ts';
import type {LearningEvent} from './types.ts';

export type StoredEvent = {event: LearningEvent; key: OrderKey};
export type OrderedPage = {after?: OrderKey; limit: number};

export interface LearningStore {
  count(userId: string): Promise<number>;
  readOrdered(userId: string, options: OrderedPage): Promise<StoredEvent[]>;
  readByIds(userId: string, ids: string[]): Promise<StoredEvent[]>;
  insert(userId: string, rows: StoredEvent[]): Promise<string[]>;
}

export async function readAll(store: LearningStore, userId: string): Promise<StoredEvent[]> {
  const limit = 2_000;
  const rows: StoredEvent[] = [];
  let after: OrderKey | undefined;
  for (;;) {
    const page = await store.readOrdered(userId, {after, limit});
    rows.push(...page);
    if (page.length < limit) return rows;
    after = page[page.length - 1].key;
  }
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

  async insert(userId: string, rows: StoredEvent[]) {
    let events = this.users.get(userId);
    if (!events) this.users.set(userId, events = new Map());
    const inserted: string[] = [];
    for (const row of rows) {
      if (events.has(row.event.id)) continue;
      events.set(row.event.id, row);
      inserted.push(row.event.id);
    }
    return inserted;
  }
}
