import {bucharestDay} from './daily-event.ts';
import {validateIncomingEvent} from './learning-errors.ts';
import {compareOrderKey, createLearningReplay} from './learning-state.ts';
import {commitLearningEvents, foldLearningJournal, nextCommitTimestamp, readLearningValidationState, type LearningStore, type StoredEvent} from './learning-store.ts';
import type {GradingCatalog} from './record-engine.ts';
import type {LearningEvent} from './types.ts';

export async function getStateV2(store: LearningStore, userId: string, catalog: GradingCatalog) {
  const {revision, state} = await foldLearningJournal(store, userId,
    async () => createLearningReplay(catalog, await store.lastKey(userId)),
    (replay, row) => replay.appendStored(row),
  );
  return {revision, envelope: state.envelope()};
}

export async function postEventsV2(
  store: LearningStore,
  userId: string,
  catalog: GradingCatalog,
  {baseRevision, events}: {baseRevision: number; events: LearningEvent[]},
  now: string,
) {
  const {revision, fresh, needsRebuild, inserted} = await commitLearningEvents(store, userId, async () => {
    const {revision, state: {accumulator, seen, lastCreatedAt}, watermark} = await readLearningValidationState(store, userId, catalog);
    const timestamp = nextCommitTimestamp(now, lastCreatedAt);
    const fresh: StoredEvent[] = [];
    let needsRebuild = false;
    let previous = watermark;

    for (const raw of events) {
      if (seen.has(raw?.id)) continue;
      const event = validateIncomingEvent(raw, catalog, accumulator.snapshot, 'receipt');
      const key = {
        at: event.at,
        createdAt: `${timestamp}:${String(fresh.length).padStart(6, '0')}`,
        id: event.id,
      };
      fresh.push({event, key});
      seen.add(event.id);

      needsRebuild ||= !!previous && (compareOrderKey(key, previous) <= 0 ||
        Date.parse(bucharestDay(key.at) ?? '') < Date.parse(bucharestDay(previous.at) ?? ''));
      previous = key;
      accumulator.append(event);
    }
    // Two tabs can merge their pending writes in delivery order. A reveal listed
    // after an answer can still precede its lock time. Never revisit stored grades.
    const revealed = new Set<string>();
    for (let i = fresh.length - 1; i >= 0; i--) {
      const row = fresh[i];
      const {type, payload} = row.event;
      if (typeof payload.wordId !== 'string' || !payload.wordId.startsWith('phrase.A0.')) continue;
      if (type === 'wordExposure') revealed.add(payload.wordId);
      if (type === 'wordReview' && !payload.assisted && revealed.has(payload.wordId)) {
        row.event = validateIncomingEvent(row.event, catalog, accumulator.snapshot, 'receipt');
      }
    }
    return {revision, fresh, needsRebuild};
  });

  return {
    revision: revision + inserted.size,
    accepted: fresh.filter(({event}) => inserted.has(event.id)).map(({event, key}) => ({...event, key})),
    rebase: baseRevision !== revision || needsRebuild || inserted.size !== fresh.length,
  };
}
