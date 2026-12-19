import {validateIncomingEvent} from './learning-errors.ts';
import type {OrderKey} from './learning-state.ts';
import {commitLearningEvents, LEARNING_PAGE_LIMIT, nextCommitTimestamp, readLearningValidationState, type LearningStore, type StoredEvent} from './learning-store.ts';
import type {GradingCatalog} from './record-engine.ts';
import type {LearningEvent, Snapshot} from './types.ts';

export const EXPORT_PAGE_LIMIT = LEARNING_PAGE_LIMIT;
export const EVENT_IDS_LIMIT = 200;
export const IMPORT_EVENTS_LIMIT = 5000;

export type LearningExportPage = {events: LearningEvent[]; next: OrderKey | null; revision: number};

export async function exportPage(
  store: LearningStore,
  userId: string,
  {after, limit}: {after?: OrderKey; limit: number},
): Promise<LearningExportPage> {
  if (!Number.isInteger(limit) || limit < 1 || limit > EXPORT_PAGE_LIMIT) {
    throw new RangeError('Некорректный размер страницы экспорта');
  }
  const revision = await store.count(userId);
  for await (const {rows, hasMore} of store.readOrdered(userId, {after, limit, order: 'commit'})) {
    return {
      events: rows.map(({event}) => event),
      next: hasMore ? rows[rows.length - 1].key : null,
      revision,
    };
  }
  return {events: [], next: null, revision};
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

// A reveal delivered after an answer can precede its lock time. Recheck only
// new phrase answers against the whole batch, leaving stored grades intact.
export function recheckPhraseHelp(
  fresh: StoredEvent[], catalog: GradingCatalog, snapshot: Snapshot, context: 'receipt' | 'import',
) {
  const revealed = new Set<string>();
  for (let i = fresh.length - 1; i >= 0; i--) {
    const row = fresh[i];
    const {type, payload} = row.event;
    if (typeof payload.wordId !== 'string' || !payload.wordId.startsWith('phrase.A0.')) continue;
    if (type === 'wordExposure') revealed.add(payload.wordId);
    if (type === 'wordReview' && !payload.assisted && revealed.has(payload.wordId)) {
      row.event = validateIncomingEvent(row.event, catalog, snapshot, context);
    }
  }
}

export async function importEvents(
  store: LearningStore,
  userId: string,
  catalog: GradingCatalog,
  events: LearningEvent[],
  now: string,
): Promise<{accepted: number; skipped: number}> {
  if (!Array.isArray(events) || events.length > IMPORT_EVENTS_LIMIT) {
    throw new RangeError('Ожидается список из не более 5000 событий');
  }
  if (!events.length) return {accepted: 0, skipped: 0};

  const {inserted} = await commitLearningEvents(store, userId, async () => {
    // Validate against the full stored state, even for backdated imports.
    const {revision, state: {accumulator, seen, lastCreatedAt}} = await readLearningValidationState(store, userId, catalog);
    const timestamp = nextCommitTimestamp(now, lastCreatedAt);
    const fresh: StoredEvent[] = [];
    for (const raw of events) {
      if (seen.has(raw?.id)) continue;
      const event = validateIncomingEvent(raw, catalog, accumulator.snapshot, 'import');
      const createdAt = `${timestamp}:${String(fresh.length).padStart(6, '0')}`;
      fresh.push({event, key: {at: event.at, createdAt, id: event.id}});
      seen.add(event.id);
      accumulator.append(event);
    }
    recheckPhraseHelp(fresh, catalog, accumulator.snapshot, 'import');
    return {revision, fresh};
  });
  return {accepted: inserted.size, skipped: events.length - inserted.size};
}
