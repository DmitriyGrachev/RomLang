import {envelopeFromEvents, type OrderKey} from './learning-state.ts';
import {commitLearningEvents, readAll, type LearningStore, type StoredEvent} from './learning-store.ts';
import {createAccumulator, validateEvent, type Catalog} from './records.ts';
import type {LearningEvent} from './types.ts';

export const EXPORT_PAGE_LIMIT = 2000;
export const EVENT_IDS_LIMIT = 200;
export const IMPORT_EVENTS_LIMIT = 5000;

export async function exportPage(
  store: LearningStore,
  userId: string,
  {after, limit}: {after?: OrderKey; limit: number},
): Promise<{events: LearningEvent[]; next: OrderKey | null}> {
  if (!Number.isInteger(limit) || limit < 1 || limit > EXPORT_PAGE_LIMIT) {
    throw new RangeError('Некорректный размер страницы экспорта');
  }
  const rows = await store.readOrdered(userId, {after, limit: limit + 1});
  const page = rows.slice(0, limit);
  return {
    events: page.map(({event}) => event),
    next: rows.length > limit ? page[page.length - 1].key : null,
  };
}

export async function eventsByIds(
  store: LearningStore,
  userId: string,
  ids: string[],
): Promise<LearningEvent[]> {
  if (ids.length > EVENT_IDS_LIMIT) throw new RangeError('Слишком много ID событий');
  if (!ids.length) return [];
  const rows = await store.readByIds(userId, [...new Set(ids)]);
  return rows.map(({event}) => event);
}

export async function importEvents(
  store: LearningStore,
  userId: string,
  catalog: Catalog,
  events: LearningEvent[],
  now: string,
): Promise<{accepted: number; skipped: number}> {
  if (!Array.isArray(events) || events.length > IMPORT_EVENTS_LIMIT) {
    throw new RangeError('Ожидается список из не более 5000 событий');
  }
  if (!events.length) return {accepted: 0, skipped: 0};

  const ordered = events.map(raw => {
    const time = typeof raw?.at === 'string' ? Date.parse(raw.at) : NaN;
    return {raw, time: Number.isFinite(time) ? time : Infinity};
  }).sort((a, b) => a.time - b.time);
  const {inserted} = await commitLearningEvents(store, userId, async () => {
    const existing = await readAll(store, userId);
    const envelope = envelopeFromEvents(catalog, existing);
    // Validate against the full stored state, even for backdated imports.
    const accumulator = createAccumulator(catalog, [], {
      snapshot: {...envelope.state, events: []},
      xpItems: envelope.xpItems,
    }, false);
    const seen = new Set(existing.map(({event}) => event.id));
    const fresh: StoredEvent[] = [];
    for (const {raw} of ordered) {
      if (seen.has(raw?.id)) continue;
      const event = validateEvent(raw, catalog, accumulator.snapshot);
      const createdAt = `${now}:${String(fresh.length).padStart(6, '0')}`;
      fresh.push({event, key: {at: event.at, createdAt, id: event.id}});
      seen.add(event.id);
      accumulator.append(event);
    }
    return {revision: existing.length, fresh};
  });
  return {accepted: inserted.size, skipped: events.length - inserted.size};
}
