import {compareOrderKey, type OrderKey} from './learning-state.ts';
import {createAccumulator, type GradingCatalog} from './record-engine.ts';
import type {LearningEvent} from './types.ts';

export type StoredEvent = {event: LearningEvent; key: OrderKey};
export type OrderedPage = {after?: OrderKey; limit: number; order?: 'commit'};
export const LEARNING_PAGE_LIMIT = 2000;
const PAYLOAD_PAGE_BYTES = 8_000_000;

export function compareCommitKey(a: OrderKey, b: OrderKey): number {
  if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? -1 : 1;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

export function nextCommitTimestamp(now: string, lastCreatedAt: string) {
  // Concurrent requests can share a millisecond or retry with an earlier timestamp.
  return `${now}:000000` > lastCreatedAt ? now
    : new Date(Date.parse(lastCreatedAt.slice(0, 24)) + 1).toISOString();
}

export function fittingRowCount<T>(rows: T[], limit: number, bytesOf: (row: T) => number, offset: number): number {
  let bytes = 0;
  let length = 0;
  const end = Math.min(offset + limit, rows.length);
  for (let i = offset; i < end; i++) {
    bytes += bytesOf(rows[i]);
    if (bytes > PAYLOAD_PAGE_BYTES) break;
    length++;
  }
  // D1's individual row size limit is lower than the page budget.
  if (offset < rows.length && !length) throw new RangeError('Learning event exceeds the page byte budget');
  return length;
}

export interface LearningStore {
  count(userId: string): Promise<number>;
  lastKey(userId: string): Promise<OrderKey | undefined>;
  readOrdered(userId: string, options: OrderedPage): AsyncIterable<{rows: StoredEvent[]; hasMore: boolean}>;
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

export async function foldLearningJournal<T>(
  store: LearningStore,
  userId: string,
  start: () => T | Promise<T>,
  append: (state: T, row: StoredEvent) => void,
) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const revision = await store.count(userId);
    const state = await start();
    let scanned = 0;
    let after: OrderKey | undefined;
    let ordered = true;
    if (revision > 0) {
      for await (const {rows} of store.readOrdered(userId, {limit: LEARNING_PAGE_LIMIT})) {
        if (scanned + rows.length > revision) break;
        for (const row of rows) {
          if (after && compareOrderKey(row.key, after) <= 0) {
            ordered = false;
            break;
          }
          append(state, row);
          scanned++;
          after = row.key;
        }
        if (!ordered || scanned === revision) break;
      }
    }
    const afterCount = await store.count(userId);
    if (ordered && scanned === revision && revision === afterCount) {
      return {revision, state, watermark: after};
    }
  }
  throw new Error('Could not read a consistent learning journal after 3 attempts');
}

export function readLearningValidationState(store: LearningStore, userId: string, catalog: GradingCatalog) {
  return foldLearningJournal(store, userId,
    () => ({accumulator: createAccumulator(catalog, [], undefined, false), seen: new Set<string>(), lastCreatedAt: ''}),
    (state, {event, key}) => {
      state.accumulator.append(event);
      state.seen.add(event.id);
      if (key.createdAt > state.lastCreatedAt) state.lastCreatedAt = key.createdAt;
    },
  );
}

export class MemoryLearningStore implements LearningStore {
  private readonly users = new Map<string, Map<string, StoredEvent>>();

  async count(userId: string) {
    return this.users.get(userId)?.size ?? 0;
  }

  async lastKey(userId: string) {
    let last: OrderKey | undefined;
    for (const {key} of this.users.get(userId)?.values() ?? []) {
      if (!last || compareOrderKey(key, last) > 0) last = key;
    }
    return last;
  }

  async *readOrdered(userId: string, {after, limit, order}: OrderedPage) {
    const compare = order === 'commit' ? compareCommitKey : compareOrderKey;
    const rows = [...(this.users.get(userId)?.values() ?? [])];
    const ordered = rows.filter(row => !after || compare(row.key, after) > 0)
      .sort((a, b) => compare(a.key, b.key));
    const encoder = new TextEncoder();
    const bytesOf = (row: StoredEvent) => encoder.encode(JSON.stringify(row.event.payload)).length;
    for (let offset = 0; offset < ordered.length;) {
      const length = fittingRowCount(ordered, limit, bytesOf, offset);
      const rows = ordered.slice(offset, offset + length);
      offset += length;
      yield {rows, hasMore: offset < ordered.length};
    }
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
