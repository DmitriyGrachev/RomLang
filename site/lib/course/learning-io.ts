import {envelopeFromEvents, type OrderKey} from './learning-state.ts';
import type {LearningStore, StoredEvent} from './learning-store.ts';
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

  const existing: StoredEvent[] = [];
  let after: OrderKey | undefined;
  for (;;) {
    const page = await store.readOrdered(userId, {after, limit: EXPORT_PAGE_LIMIT});
    if (!page.length) break;
    existing.push(...page);
    after = page[page.length - 1].key;
  }

  const envelope = envelopeFromEvents(catalog, existing);
  // As in v1, validate against the full stored state, even for backdated imports.
  const accumulator = createAccumulator(catalog, [], {
    snapshot: {...envelope.state, events: []},
    xpItems: envelope.xpItems,
  }, false);
  const seen = new Set(existing.map(({event}) => event.id));
  const ordered = events.map(raw => {
    const time = typeof raw?.at === 'string' ? Date.parse(raw.at) : NaN;
    return {raw, time: Number.isFinite(time) ? time : Infinity};
  }).sort((a, b) => a.time - b.time);
  const fresh: StoredEvent[] = [];
  for (const {raw} of ordered) {
    if (seen.has(raw?.id)) continue;
    const event = validateEvent(raw, catalog, accumulator.snapshot);
    const createdAt = `${now}:${String(fresh.length).padStart(6, '0')}`;
    fresh.push({event, key: {at: event.at, createdAt, id: event.id}});
    seen.add(event.id);
    accumulator.append(event);
  }

  if (fresh.length) await store.insert(userId, fresh);
  return {accepted: fresh.length, skipped: events.length - fresh.length};
}
