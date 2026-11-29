import assert from 'node:assert/strict';
import test from 'node:test';
import {catalog} from '../lib/course/data.ts';
import {eventsByIds, exportPage, importEvents} from '../lib/course/learning-io.ts';
import {envelopeFromEvents, type OrderKey} from '../lib/course/learning-state.ts';
import {compareCommitKey, MemoryLearningStore, type LearningStore, type StoredEvent} from '../lib/course/learning-store.ts';
import {getStateV2, postEventsV2} from '../lib/course/learning-sync-v2.ts';
import {createAccumulator, validateEvent} from '../lib/course/records.ts';
import type {LearningEvent} from '../lib/course/types.ts';

const user = 'first';
const at = '2026-01-01T12:00:00.000Z';
const later = '2026-01-02T12:00:00.000Z';
const now = '2026-01-03T12:00:00.000Z';
const cardId = 'custom.replay';
const card: LearningEvent = {
  id: 'create-card', type: 'customCard', at, payload: {cardId, action: 'upsert', ro: 'mere', ru: 'яблоки'},
};
const review: LearningEvent = {
  id: 'recall-card', type: 'wordReview', at, payload: {wordId: cardId, mode: 'recall', answer: 'mere'},
};

function preference(id: string, minutes = 75, timestamp = at): LearningEvent {
  return {id, type: 'preference', at: timestamp, payload: {minutes}};
}

function stored(event: LearningEvent, createdAt = now): StoredEvent {
  return {event, key: {at: event.at, createdAt, id: event.id}};
}

async function exportAll(store: LearningStore, userId: string, limit: number) {
  const events: LearningEvent[] = [];
  let after: OrderKey | undefined;
  for (;;) {
    const page = await exportPage(store, userId, {after, limit});
    events.push(...page.events);
    if (!page.next) return events;
    assert.ok(!after || compareCommitKey(page.next, after) > 0);
    after = page.next;
  }
}

test('export traverses ties on createdAt by ID and ends on an exact page boundary', async () => {
  const store = new MemoryLearningStore();
  const rows = [
    stored(preference('c'), at),
    stored(preference('d'), later),
    stored(preference('b'), later),
    stored(preference('a', 75, later), at),
  ];
  await store.commit(user, 0, [...rows].reverse());
  await store.commit('other', 0, [stored(preference('private'))]);
  const first = await exportPage(store, user, {limit: 2});
  assert.deepEqual(first, {events: [rows[3].event, rows[0].event], next: rows[0].key, revision: 4});
  const second = await exportPage(store, user, {after: first.next!, limit: 2});
  assert.deepEqual(second, {events: [rows[2].event, rows[1].event], next: null, revision: 4});
  assert.deepEqual(await exportAll(store, user, 1), [...first.events, ...second.events]);
  assert.deepEqual(await exportPage(store, 'missing', {limit: 2}), {events: [], next: null, revision: 0});
  await assert.rejects(exportPage(store, user, {limit: 2001}), RangeError);
});

test('receipts match unique IDs owned by the requesting user', async () => {
  const store = new MemoryLearningStore();
  const own = preference('shared', 60);
  await store.commit(user, 0, [stored(own), stored(preference('own-unrequested'))]);
  await store.commit('other', 0, [stored(preference('shared', 90)), stored(preference('private'))]);
  assert.deepEqual(await eventsByIds(store, user, ['shared', 'private', 'missing', 'shared']), [own]);
  await assert.rejects(eventsByIds(store, user, Array(201).fill('shared')), RangeError);
});

test('UTF-8 byte-bounded pages keep a cursor and replay through a short page', async () => {
  const store = new MemoryLearningStore();
  const text = 'я'.repeat(12_000);
  const lessonId = catalog.lessonIds.values().next().value!;
  const rows = Array.from({length: 360}, (_, i) => stored({
    id: `draft-${1000 + i}`, at, type: 'production', payload: {lessonId, text, criteria: []},
  }));
  await store.commit(user, 0, rows);

  const first = await exportPage(store, user, {limit: 2000});
  const payloadBytes = Buffer.byteLength(JSON.stringify(rows[0].event.payload));
  const capacity = Math.floor(8_000_000 / payloadBytes);
  assert.equal(first.events.length, capacity);
  assert.equal(first.next?.id, rows[capacity - 1].event.id);
  assert.deepEqual(await exportAll(store, user, 2000), rows.map(row => row.event));

  const {revision, envelope} = await getStateV2(store, user, catalog);
  assert.equal(revision, rows.length);
  assert.deepEqual(envelope, envelopeFromEvents(catalog, rows));
  assert.deepEqual(await importEvents(store, user, catalog, [rows.at(-1)!.event], now), {accepted: 0, skipped: 1});
  const result = await postEventsV2(store, user, catalog, {
    baseRevision: revision, events: [preference('after-drafts', 90, later)],
  }, now);
  assert.equal(result.revision, rows.length + 1);
  assert.equal(result.rebase, false);
});

test('a paged export restores the identical envelope and same-time dependencies', async () => {
  const original = new MemoryLearningStore();
  const copy = new MemoryLearningStore();
  const latest = preference('latest', 90, later);
  assert.deepEqual(await importEvents(original, user, catalog, [latest, card, review], now), {accepted: 3, skipped: 0});
  const events = await exportAll(original, user, 1);
  assert.deepEqual(events.map(event => event.id), [latest.id, card.id, review.id]);

  assert.deepEqual(await importEvents(copy, user, catalog, events, now), {accepted: 3, skipped: 0});
  const originalPage = await original.readOrdered(user, {limit: 10}).next();
  const copyPage = await copy.readOrdered(user, {limit: 10}).next();
  assert.ok(!originalPage.done && !copyPage.done);
  const envelope = envelopeFromEvents(catalog, originalPage.value.rows);
  assert.deepEqual(envelopeFromEvents(catalog, copyPage.value.rows), envelope);
  assert.deepEqual(envelope.watermark, {at: later, createdAt: `${now}:000000`, id: latest.id});
  assert.equal(envelope.state.wordAttempts[cardId]?.[0]?.correct, true);
});

test('an export restores a legacy review accepted after its card despite a device clock skew', async () => {
  const store = new MemoryLearningStore();
  // Legacy workers accepted the review using the state at the time of the write.
  const sourceCard = validateEvent(card, catalog, createAccumulator(catalog).snapshot);
  const skewed = validateEvent({...review, at: '2026-01-01T11:59:30.000Z'},
    catalog, createAccumulator(catalog, [sourceCard]).snapshot);
  await store.commit(user, 0, [stored(sourceCard, at), stored(skewed, later)]);
  const backup = await exportAll(store, user, 1);
  assert.deepEqual(backup, [sourceCard, skewed]);
  assert.deepEqual(await importEvents(store, 'copy', catalog, backup, now), {accepted: 2, skipped: 0});
  const {envelope: original} = await getStateV2(store, user, catalog);
  const {envelope} = await getStateV2(store, 'copy', catalog);
  assert.deepEqual(envelope.state, original.state);
  assert.deepEqual(envelope.derived, original.derived);
  assert.equal(envelope.state.wordAttempts[cardId]?.[0]?.correct, true);

  // Restore also works across chunk boundaries when the review is backdated.
  for (const event of backup) await importEvents(store, 'chunked', catalog, [event], now);
  assert.deepEqual((await getStateV2(store, 'chunked', catalog)).envelope.state, envelope.state);
});

test('export preserves acceptance order when the server request clock repeats or moves backwards', async () => {
  const store = new MemoryLearningStore();
  const events = [preference('z'), preference('y'), preference('a')];
  await postEventsV2(store, user, catalog, {baseRevision: 0, events: [events[0]]}, later);
  await postEventsV2(store, user, catalog, {baseRevision: 1, events: [events[1]]}, later);
  await postEventsV2(store, user, catalog, {baseRevision: 2, events: [events[2]]}, at);
  assert.deepEqual((await exportAll(store, user, 1)).map(event => event.id), ['z', 'y', 'a']);
});

test('import skips stored and batch duplicates before validation and validates against stored state', async () => {
  const store = new MemoryLearningStore();
  await importEvents(store, user, catalog, [card], now);
  await store.commit('other', 0, [stored(review)]);
  const invalidDuplicate = {...card, payload: {}};
  const invalidRepeatedReview = {...review, payload: {}};
  assert.deepEqual(
    await importEvents(store, user, catalog, [invalidDuplicate, review, invalidRepeatedReview], now),
    {accepted: 1, skipped: 2},
  );
  assert.deepEqual(await importEvents(store, user, catalog, [review], now), {accepted: 0, skipped: 1});
  assert.equal(await store.count(user), 2);
});

test('an invalid event rejects the batch before any new events are written', async () => {
  const store = new MemoryLearningStore();
  await importEvents(store, user, catalog, [preference('existing')], now);
  await assert.rejects(importEvents(store, user, catalog, [card, preference('bad', 5, later)], now));
  assert.equal(await store.count(user), 1);
  assert.deepEqual(await eventsByIds(store, user, [card.id]), []);
});

test('concurrent imports report only events they actually inserted', async () => {
  const store = new MemoryLearningStore();
  const replies = await Promise.all([1, 2].map(() =>
    importEvents(store, user, catalog, [card], now),
  ));
  assert.deepEqual(replies.sort((a, b) => b.accepted - a.accepted), [
    {accepted: 1, skipped: 0}, {accepted: 0, skipped: 1},
  ]);
  assert.equal(await store.count(user), 1);
});

test('import accepts exactly 5000 events, rejects larger input and reads stored history across pages', async () => {
  const store = new MemoryLearningStore();
  const events = Array.from({length: 5000}, (_, index) => preference(`event-${index}`));
  await assert.rejects(importEvents(store, user, catalog, [...events, events[0]], now), RangeError);
  assert.equal(await store.count(user), 0);
  assert.deepEqual(await importEvents(store, user, catalog, events, now), {accepted: 5000, skipped: 0});
  assert.equal(await store.count(user), 5000);
  assert.deepEqual(await importEvents(store, user, catalog, [events.at(-1)!], now), {accepted: 0, skipped: 1});
});
