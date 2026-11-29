import assert from 'node:assert/strict';
import test from 'node:test';
import {generate, seededRandom} from '../scripts/bench-event-log.mjs';
import {catalog, courseVersion} from '../lib/course/data.ts';
import {assertLearningPostAccountScope, learningAccountScope, learningStateETag} from '../lib/course/account-scope.ts';
import {compareOrderKey, envelopeFromEvents, resumeEnvelope, toWire} from '../lib/course/learning-state.ts';
import {foldLearningJournal, MemoryLearningStore, type OrderedPage, type StoredEvent} from '../lib/course/learning-store.ts';
import {getStateV2, postEventsV2} from '../lib/course/learning-sync-v2.ts';
import {reduceEvents, validateEvent, emptySnapshot} from '../lib/course/records.ts';
import type {LearningEvent} from '../lib/course/types.ts';

const user = 'learner';
const now = '2026-01-04T12:00:00.000Z';
const older = '2026-01-01T12:00:00.000Z';
const newer = '2026-01-02T12:00:00.000Z';

function preference(id: string, at = newer, minutes = 60): LearningEvent {
  return {id, at, type: 'preference', payload: {minutes}};
}

function ordered(events: LearningEvent[]): StoredEvent[] {
  return events.map((event, i) => ({
    event,
    key: {at: event.at, createdAt: `${now}:${String(i).padStart(6, '0')}`, id: event.id},
  })).sort((a, b) => compareOrderKey(a.key, b.key));
}

async function readAll(store: MemoryLearningStore, userId: string) {
  const {state} = await foldLearningJournal(store, userId, () => [] as StoredEvent[], (rows, row) => rows.push(row));
  return state;
}

test('equal revisions in different accounts have separate ETags and v2 requires a matching scope', async () => {
  const store = new MemoryLearningStore();
  await store.commit(user, 0, ordered([preference('own')]));
  await store.commit('other', 0, ordered([preference('theirs', newer, 90)]));
  const own = await learningAccountScope(user);
  const other = await learningAccountScope('other');
  const [ownRevision, otherRevision] = await Promise.all([store.count(user), store.count('other')]);
  assert.equal(ownRevision, otherRevision);
  assert.notEqual(learningStateETag(ownRevision, courseVersion, own), learningStateETag(otherRevision, courseVersion, other));

  const events = [preference('pending')];
  const conflict = {status: 409, code: 'ACCOUNT_CHANGED'};
  assert.throws(() => assertLearningPostAccountScope(true, undefined, other, events), conflict);
  assert.throws(() => assertLearningPostAccountScope(true, own, other, events), conflict);
  assert.doesNotThrow(() => assertLearningPostAccountScope(true, other, other, events));
  assert.doesNotThrow(() => assertLearningPostAccountScope(false, undefined, other, events));
  assert.throws(() => assertLearningPostAccountScope(false, undefined, other, [{...events[0], type: 'study'}]), conflict);
});

test('GET v2 replays stored history with v1 snapshot state', async () => {
  const {events}: {events: LearningEvent[]} = generate(500, 1);
  const journal = ordered(events);
  const store = new MemoryLearningStore();
  await store.commit(user, 0, journal.toReversed());
  await store.commit('other-user', 0, ordered([preference('private')]));

  const {revision, envelope} = await getStateV2(store, user, catalog);
  assert.equal(revision, events.length);
  assert.deepEqual(envelope, envelopeFromEvents(catalog, journal));
  const snapshot = toWire(reduceEvents(journal.map(row => row.event), catalog));
  assert.deepEqual({...envelope.state, events: snapshot.events}, snapshot);
});

test('random POST batches and client resume agree with GET v2', async () => {
  const {events, batch}: {events: LearningEvent[]; batch: LearningEvent[]} = generate(500, 2);
  const inputs = [...events, ...batch];
  const store = new MemoryLearningStore();
  await store.commit(user, 0, ordered(inputs.slice(0, 125)));
  const random = seededRandom(31);
  let confirmed = await getStateV2(store, user, catalog);

  for (let offset = confirmed.revision; offset < inputs.length;) {
    const pending = inputs.slice(offset, offset + 1 + random() % 23);
    const response = await postEventsV2(store, user, catalog, {
      baseRevision: confirmed.revision, events: pending,
    }, now);
    assert.equal(response.rebase, false);
    assert.equal(response.accepted.length, pending.length);
    assert.equal(response.revision, confirmed.revision + pending.length);

    const client = resumeEnvelope(catalog, confirmed.envelope);
    for (const {key, ...event} of toWire(response.accepted)) {
      assert.equal(client.append(event, key), 'applied');
    }
    confirmed = await getStateV2(store, user, catalog);
    assert.deepEqual(client.envelope(), confirmed.envelope);
    offset += pending.length;
  }
});

test('stale revision requests rebase and skips stored and in-batch duplicates', async () => {
  const store = new MemoryLearningStore();
  const existing = preference('existing', older);
  const fresh = preference('fresh');
  await store.commit(user, 0, ordered([existing]));
  const result = await postEventsV2(store, user, catalog, {
    baseRevision: 0, events: [{...existing, payload: {}}, fresh, {...fresh, payload: {minutes: 0}}],
  }, now);
  assert.deepEqual(result, {
    revision: 2,
    rebase: true,
    accepted: [{
      ...validateEvent(fresh, catalog, emptySnapshot()),
      key: {at: newer, createdAt: '2026-01-04T12:00:00.001Z:000000', id: fresh.id},
    }],
  });
  assert.equal(await store.count(user), 2);
});

test('late events request rebase and remain visible to subsequent batch validation', async () => {
  const store = new MemoryLearningStore();
  await store.commit(user, 0, ordered([preference('existing')]));
  const card = {cardId: 'custom.late', action: 'upsert', ro: 'mere', ru: 'яблоки'};
  const inOrderCard = {...card, cardId: 'custom.in-order'};
  const result = await postEventsV2(store, user, catalog, {
    baseRevision: 1, events: [
      {id: 'in-order', at: now, type: 'customCard', payload: inOrderCard},
      {id: 'late', at: older, type: 'customCard', payload: card},
      {id: 'note', at: newer, type: 'note', payload: {wordId: card.cardId, text: 'note'}},
      {id: 'next-note', at: now, type: 'note', payload: {wordId: inOrderCard.cardId, text: 'retained'}},
      preference('late-preference', older, 90),
    ],
  }, now);
  assert.equal(result.rebase, true);
  assert.equal(result.revision, 6);
  const {envelope} = await getStateV2(store, user, catalog);
  assert.equal(envelope.state.notes[card.cardId], 'note');
  assert.equal(envelope.state.notes[inOrderCard.cardId], 'retained');
  assert.equal(envelope.state.preferences.minutes, 60);
  assert.deepEqual(envelope, envelopeFromEvents(catalog, await readAll(store, user)));
});

test('POST receipts exclude an ID inserted concurrently with a different payload', async () => {
  const winningRow = ordered([preference('raced', newer, 90)])[0];
  const store = new class extends MemoryLearningStore {
    override async commit(userId: string, revision: number, rows: StoredEvent[]) {
      if (revision === 0) await super.commit(userId, revision, [winningRow]);
      return super.commit(userId, revision, rows);
    }
  }();
  const result = await postEventsV2(store, user, catalog, {
    baseRevision: 0, events: [preference('raced'), preference('fresh')],
  }, now);
  assert.equal(result.rebase, true);
  assert.equal(result.revision, 2);
  assert.deepEqual(result.accepted.map(event => event.id), ['fresh']);
  assert.deepEqual(await store.readByIds(user, ['raced']), [winningRow]);
});

test('concurrent POSTs at one revision acknowledge distinct commits', async () => {
  const store = new MemoryLearningStore();
  const replies = await Promise.all(['a', 'b'].map(id =>
    postEventsV2(store, user, catalog, {baseRevision: 0, events: [preference(id)]}, now),
  ));
  replies.sort((a, b) => a.revision - b.revision);
  assert.deepEqual(replies.map(({revision, rebase}) => [revision, rebase]), [[1, false], [2, true]]);
  assert.deepEqual(replies.map(({accepted}) => accepted[0].id).sort(), ['a', 'b']);
});

test('concurrent custom cards are validated again at the 1000-card limit', async () => {
  const customCard = (i: number): LearningEvent => ({
    id: `card-${i}`, at: newer, type: 'customCard',
    payload: {cardId: `custom.card-${i}`, action: 'upsert', ro: 'mere', ru: 'яблоки'},
  });
  const store = new MemoryLearningStore();
  await store.commit(user, 0, ordered(Array.from({length: 999}, (_, i) => customCard(i))));
  const replies = await Promise.allSettled([999, 1000].map(i =>
    postEventsV2(store, user, catalog, {baseRevision: 999, events: [customCard(i)]}, now),
  ));
  assert.equal(replies.filter(reply => reply.status === 'fulfilled').length, 1);
  const failure = replies.find(reply => reply.status === 'rejected');
  assert.match(failure?.reason.message, /не более 1000/);
  assert.equal(await store.count(user), 1000);
});

test('concurrent control attempts grant novelty only once', async () => {
  const store = new MemoryLearningStore();
  const chapter = catalog.studyChapters!.get('G.A1.01')!;
  const exercise = chapter.exercises.find(item => item.mode === 'control')!;
  const replies = await Promise.all(['a', 'b'].map(id =>
    postEventsV2(store, user, catalog, {baseRevision: 0, events: [{
      id, at: newer, type: 'study',
      payload: {chapterId: chapter.id, action: 'attempt', exerciseId: exercise.id, answer: exercise.answers[0]},
    }]}, now),
  ));
  replies.sort((a, b) => a.revision - b.revision);
  assert.deepEqual(replies.map(reply => reply.accepted[0].payload.novel), [true, false]);
  const {envelope} = await getStateV2(store, user, catalog);
  assert.equal(envelope.state.study.filter(attempt => attempt.novel).length, 1);
});

test('POST gives up with busy after three commit conflicts', async () => {
  let commits = 0;
  const store = new class extends MemoryLearningStore {
    override async commit() {
      commits++;
      return {conflict: true} as const;
    }
  }();
  await assert.rejects(postEventsV2(store, user, catalog, {
    baseRevision: 0, events: [preference('busy')],
  }, now), {code: 'busy'});
  assert.equal(commits, 3);
  assert.equal(await store.count(user), 0);
});

test('invalid event fails with the v1 validation error and inserts nothing', async () => {
  const store = new MemoryLearningStore();
  const journal = ordered([preference('existing', older)]);
  await store.commit(user, 0, journal);
  const invalid = preference('invalid', newer, 0);
  let expected: Error | undefined;
  try {
    validateEvent(invalid, catalog, emptySnapshot());
  } catch (error) {
    if (error instanceof Error) expected = error;
  }
  assert.ok(expected);
  await assert.rejects(postEventsV2(store, user, catalog, {
    baseRevision: 1, events: [preference('valid'), invalid],
  }, now), {message: expected.message});
  assert.deepEqual(await readAll(store, user), journal);
});

test('keyset pagination reads 5,000 events across time and creation-time ties', async () => {
  const rows = Array.from({length: 5_000}, (_, i): StoredEvent => {
    const id = `tied-${String(i).padStart(4, '0')}`;
    const at = i < 500 ? older : newer;
    return {event: preference(id, at), key: {at, createdAt: now, id}};
  });
  const store = new MemoryLearningStore();
  await store.commit(user, 0, rows.toReversed());
  const page = await store.readOrdered(user, {after: rows[1_999].key, limit: 2_000}).next();
  assert.deepEqual(page.value, {
    rows: rows.slice(2_000, 4_000), hasMore: true,
  });
  assert.deepEqual(await readAll(store, user), rows);
  assert.deepEqual(await store.readByIds(user, ['absent', rows[1_999].event.id]), [rows[1_999]]);
});

test('readAll retries when a concurrent insert lands behind the page cursor', async () => {
  const backdated = ordered([preference('backdated', older)])[0];
  let firstPageReads = 0;
  const store = new class extends MemoryLearningStore {
    override async *readOrdered(userId: string, options: OrderedPage) {
      assert.equal(options.limit, 2000);
      let first = true;
      for await (const page of super.readOrdered(userId, options)) {
        if (first && ++firstPageReads === 1) await super.commit(userId, 2001, [backdated]);
        first = false;
        yield page;
      }
    }
  }();
  const rows = ordered(Array.from({length: 2001}, (_, i) => preference(`row-${i}`)));
  await store.commit(user, 0, rows);
  assert.deepEqual(await readAll(store, user), [backdated, ...rows]);
  assert.equal(firstPageReads, 2);
});

test('readAll fails after three attempts when the last page repeats the cursor', async () => {
  let lastPageReads = 0;
  const store = new class extends MemoryLearningStore {
    override async *readOrdered(userId: string, options: OrderedPage) {
      let last: StoredEvent | undefined;
      for await (const page of super.readOrdered(userId, options)) {
        if (page.hasMore) {
          last = page.rows.at(-1);
          yield page;
        } else {
          lastPageReads++;
          assert.ok(last);
          yield {rows: [last], hasMore: false};
        }
      }
    }
  }();
  await store.commit(user, 0, ordered(Array.from({length: 2001}, (_, i) => preference(`row-${i}`))));
  await assert.rejects(readAll(store, user), /consistent learning journal after 3 attempts/);
  assert.equal(lastPageReads, 3);
});
