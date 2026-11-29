import {envelopeFromEvents, replayLearningEvents} from './learning-state.ts';
import {commitLearningEvents, readAll, type LearningStore, type StoredEvent} from './learning-store.ts';
import type {Catalog} from './records.ts';
import type {LearningEvent} from './types.ts';

export async function getStateV2(store: LearningStore, userId: string, catalog: Catalog) {
  const rows = await readAll(store, userId);
  return {revision: rows.length, envelope: envelopeFromEvents(catalog, rows)};
}

export async function postEventsV2(
  store: LearningStore,
  userId: string,
  catalog: Catalog,
  {baseRevision, events}: {baseRevision: number; events: LearningEvent[]},
  now: string,
) {
  const {revision, fresh, needsRebuild, inserted} = await commitLearningEvents(store, userId, async () => {
    const existing = await readAll(store, userId);
    const seen = new Set(existing.map(({event}) => event.id));
    const replay = replayLearningEvents(catalog, existing);
    const fresh: StoredEvent[] = [];
    let needsRebuild = false;

    for (const raw of events) {
      if (seen.has(raw?.id)) continue;
      const event = replay.validate(raw);
      const key = {
        at: event.at,
        createdAt: `${now}:${String(fresh.length).padStart(6, '0')}`,
        id: event.id,
      };
      fresh.push({event, key});
      seen.add(event.id);

      if (needsRebuild || replay.append(event, key) === 'needs-rebuild') {
        // Validate the rest against events applied in request order.
        needsRebuild = true;
        replay.appendForValidation(event);
      }
    }
    return {revision: existing.length, fresh, needsRebuild};
  });

  return {
    revision: revision + inserted.size,
    accepted: fresh.filter(({event}) => inserted.has(event.id)).map(({event, key}) => ({...event, key})),
    rebase: baseRevision !== revision || needsRebuild || inserted.size !== fresh.length,
  };
}
