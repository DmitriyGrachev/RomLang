import assert from 'node:assert/strict';
import test from 'node:test';
import {catalog} from '../lib/course/data.ts';
import {eventsByIds, exportPage, importEvents} from '../lib/course/learning-io.ts';
import {compareOrderKey, envelopeFromEvents, type OrderKey} from '../lib/course/learning-state.ts';
import type {LearningStore, StoredEvent} from '../lib/course/learning-store.ts';
import type {LearningEvent} from '../lib/course/types.ts';

class MemoryStore implements LearningStore {
  private readonly users = new Map<string, Map<string, StoredEvent>>();

  async count(userId: string) {
    return this.users.get(userId)?.size ?? 0;
  }

  async readOrdered(userId: string, {after, limit}: {after?: OrderKey; limit: number}) {
    return [...(this.users.get(userId)?.values() ?? [])]
      .filter(({key}) => !after || compareOrderKey(key, after) > 0)
      .sort((a, b) => compareOrderKey(a.key, b.key))
      .slice(0, limit);
  }

  async readByIds(userId: string, ids: string[]) {
    const rows = this.users.get(userId);
    return ids.flatMap(id => {
      const row = rows?.get(id);
      return row ? [row] : [];
    });
  }

  async insert(userId: string, rows: StoredEvent[]) {
    let journal = this.users.get(userId);
    if (!journal) this.users.set(userId, journal = new Map());
    for (const row of rows) {
      if (!journal.has(row.event.id)) journal.set(row.event.id, row);
    }
  }
}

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
    assert.ok(!after || compareOrderKey(page.next, after) > 0);
    after = page.next;
  }
}

test('export traverses ties on at and createdAt and ends on an exact page boundary', async () => {
  const store = new MemoryStore();
  const rows = [
    stored(preference('c'), at),
    stored(preference('d'), later),
    stored(preference('b'), later),
    stored(preference('a', 75, later), at),
  ];
  await store.insert(user, [...rows].reverse());
  await store.insert('other', [stored(preference('private'))]);
  const first = await exportPage(store, user, {limit: 2});
  assert.deepEqual(first, {events: [rows[0].event, rows[2].event], next: rows[2].key});
  const second = await exportPage(store, user, {after: first.next!, limit: 2});
  assert.deepEqual(second, {events: [rows[1].event, rows[3].event], next: null});
  assert.deepEqual(await exportAll(store, user, 1), [...first.events, ...second.events]);
  assert.deepEqual(await exportPage(store, 'missing', {limit: 2}), {events: [], next: null});
  await assert.rejects(exportPage(store, user, {limit: 2001}), RangeError);
});

test('receipts match unique IDs owned by the requesting user', async () => {
  const store = new MemoryStore();
  const own = preference('shared', 60);
  await store.insert(user, [stored(own), stored(preference('own-unrequested'))]);
  await store.insert('other', [stored(preference('shared', 90)), stored(preference('private'))]);
  assert.deepEqual(await eventsByIds(store, user, ['shared', 'private', 'missing', 'shared']), [own]);
  await assert.rejects(eventsByIds(store, user, Array(201).fill('shared')), RangeError);
});

test('a paged export restores the identical envelope and same-time dependencies', async () => {
  const original = new MemoryStore();
  const copy = new MemoryStore();
  const latest = preference('latest', 90, later);
  assert.deepEqual(await importEvents(original, user, catalog, [latest, card, review], now), {accepted: 3, skipped: 0});
  const events = await exportAll(original, user, 1);
  assert.deepEqual(events.map(event => event.id), [card.id, review.id, latest.id]);

  assert.deepEqual(await importEvents(copy, user, catalog, events, now), {accepted: 3, skipped: 0});
  const originalRows = await original.readOrdered(user, {limit: 10});
  const copyRows = await copy.readOrdered(user, {limit: 10});
  const envelope = envelopeFromEvents(catalog, originalRows);
  assert.deepEqual(envelopeFromEvents(catalog, copyRows), envelope);
  assert.deepEqual(envelope.watermark, {at: later, createdAt: `${now}:000002`, id: latest.id});
  assert.equal(envelope.state.wordAttempts[cardId]?.[0]?.correct, true);
});

test('import skips stored and batch duplicates before validation and validates against stored state', async () => {
  const store = new MemoryStore();
  await importEvents(store, user, catalog, [card], now);
  await store.insert('other', [stored(review)]);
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
  const store = new MemoryStore();
  await importEvents(store, user, catalog, [preference('existing')], now);
  await assert.rejects(importEvents(store, user, catalog, [card, preference('bad', 5, later)], now));
  assert.equal(await store.count(user), 1);
  assert.deepEqual(await eventsByIds(store, user, [card.id]), []);
});

test('import accepts exactly 5000 events, rejects larger input and reads stored history across pages', async () => {
  const store = new MemoryStore();
  const events = Array.from({length: 5000}, (_, index) => preference(`event-${index}`));
  await assert.rejects(importEvents(store, user, catalog, [...events, events[0]], now), RangeError);
  assert.equal(await store.count(user), 0);
  assert.deepEqual(await importEvents(store, user, catalog, events, now), {accepted: 5000, skipped: 0});
  assert.equal(await store.count(user), 5000);
  assert.deepEqual(await importEvents(store, user, catalog, [events.at(-1)!], now), {accepted: 0, skipped: 1});
});
