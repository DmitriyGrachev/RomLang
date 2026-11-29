import assert from 'node:assert/strict';
import test from 'node:test';
import {gzipSync} from 'node:zlib';
import {missionCompleted} from '../lib/course/activity.ts';
import {dailyStudyActivity} from '../lib/course/daily-study.ts';
import {catalog} from '../lib/course/data.ts';
import {
  compareOrderKey, envelopeFromEvents, resumeEnvelope, toWire,
  type LearningEnvelope, type OrderKey,
} from '../lib/course/learning-state.ts';
import {reduceEvents} from '../lib/course/records.ts';
import type {LearningEvent, Snapshot} from '../lib/course/types.ts';
import {generate, seededRandom} from '../scripts/bench-event-log.mjs';

function ordered(events: LearningEvent[]) {
  return events.map((event, index) => ({
    event,
    key: {at: event.at, createdAt: String(index).padStart(6, '0'), id: event.id},
  })).sort((a, b) => compareOrderKey(a.key, b.key));
}

function withoutEvents(snapshot: Snapshot): Omit<Snapshot, 'events'> {
  const {events, ...state} = toWire(snapshot);
  assert.ok(Array.isArray(events));
  return state;
}

const exerciseId = catalog.exercises.keys().next().value!;
const [zeroGood, legacy, guidedOnly] = [...catalog.missions.keys()].slice(0, 3);
const cardId = 'custom.envelope';

function legacyEvents(day: string, beforeMidnight: string, afterMidnight: string): LearningEvent[] {
  const card = {action: 'upsert', cardId, ru: 'fruit', example: ''};
  const report = {exerciseId, text: 'First question'};
  return [
    {id: 'card', type: 'customCard', at: beforeMidnight, payload: {...card, ro: 'mere'}},
    {id: 'recall', type: 'wordReview', at: beforeMidnight, payload: {wordId: cardId, mode: 'recall', answer: 'mere'}},
    {id: 'recognition', type: 'wordReview', at: beforeMidnight, payload: {wordId: cardId, mode: 'recognition', recalled: true}},
    {id: 'report-a', type: 'report', at: beforeMidnight, payload: report},
    {id: 'card-edit', type: 'customCard', at: afterMidnight, payload: {...card, ro: 'pere'}},
    {id: 'mission-zero', type: 'mission', at: afterMidnight, payload: {missionId: zeroGood, variant: 0, good: 0, total: 1, mode: 'independent'}},
    {id: 'mission-legacy', type: 'mission', at: afterMidnight, payload: {missionId: legacy, variant: 0, good: 1, total: 1}},
    {id: 'mission-guided', type: 'mission', at: afterMidnight, payload: {missionId: legacy, variant: 0, good: 1, total: 1, mode: 'guided'}},
    {id: 'mission-guided-only', type: 'mission', at: afterMidnight, payload: {missionId: guidedOnly, variant: 0, good: 1, total: 1, mode: 'guided'}},
    {id: 'report-b', type: 'report', at: afterMidnight, payload: {...report, text: 'Second question'}},
    {id: 'submission', type: 'study', at: day, payload: {action: 'writing', chapterId: 'chapter', scenario: 'transfer'}},
    {id: 'submission-repeat', type: 'study', at: day, payload: {action: 'writing', chapterId: 'chapter', scenario: 'transfer'}},
    {id: 'submission-main', type: 'study', at: day, payload: {action: 'writing', chapterId: 'chapter'}},
    {id: 'ending', type: 'endingReview', at: day, payload: {cardId: 'ending-a', answer: 'yes'}},
    {id: 'ending-blank', type: 'endingReview', at: day, payload: {cardId: 'ending-b', answer: '  '}},
    correctAttempt('legacy-attempt', day),
  ];
}

function correctAttempt(id: string, at: string): LearningEvent {
  return {id, at, type: 'attempt', payload: {
    exerciseId, answer: 'answer', result: {correct: true, spelling: false, canonical: 'answer'},
  }};
}

function assertDerivedEquivalent(envelope: LearningEnvelope, snapshot: Snapshot, now: Date) {
  const {daily, missionDone, reports} = envelope.derived;
  for (const id of catalog.missions.keys()) {
    assert.equal(Object.hasOwn(missionDone, id), missionCompleted(id, snapshot.missions, snapshot.events), id);
  }
  assert.deepEqual(reports, snapshot.events.filter(event => event.type === 'report').map(event => ({
    id: event.id,
    exerciseId: String(event.payload.exerciseId),
    text: String(event.payload.text),
  })));

  const counts = (date: string) => {
    const {deep = [], legacy = [], words = [], endings = []} = daily[date] ?? {};
    return {date, deep: deep.length, legacy: legacy.length, words: words.length, endings: endings.length,
      total: deep.length + legacy.length + words.length + endings.length};
  };
  const activity = dailyStudyActivity(snapshot, now);
  const week = activity.week.map(({date}) => counts(date));
  assert.deepEqual(week, activity.week);
  assert.equal(week.filter(day => day.total > 0).length, activity.activeDaysThisWeek);

  let streak = 0;
  const date = new Date(activity.today.date + 'T12:00:00Z');
  if (!counts(activity.today.date).total) date.setUTCDate(date.getUTCDate() - 1);
  while (counts(date.toISOString().slice(0, 10)).total > 0) {
    streak++;
    date.setUTCDate(date.getUTCDate() - 1);
  }
  assert.equal(streak, activity.streak);
}

for (let seed = 1; seed <= 5; seed++) {
  test(`wire replay and derived equivalence for seed ${seed}`, () => {
    const {events}: {events: LearningEvent[]} = generate(500, seed);
    const journal = ordered([...events, ...legacyEvents(
      '2025-11-29T12:00:00.000Z', '2025-11-28T21:59:00.000Z', '2025-11-28T22:01:00.000Z',
    )]);
    const envelope = envelopeFromEvents(catalog, journal);
    const snapshot = reduceEvents(journal.map(({event}) => event), catalog);
    assert.deepEqual(envelope.state, withoutEvents(snapshot));
    assertDerivedEquivalent(envelope, snapshot, new Date(journal.at(-1)!.event.at));

    const random = seededRandom(seed);
    const cuts = [0, journal.length, ...Array.from({length: 4}, () => random() % journal.length)];
    for (const cut of cuts) {
      const prefix = envelopeFromEvents(catalog, journal.slice(0, cut));
      const resumed = resumeEnvelope(catalog, toWire(prefix));
      for (const {event, key} of journal.slice(cut)) assert.equal(resumed.append(event, key), 'applied');
      assert.deepEqual(resumed.envelope(), envelope, `cut at ${cut}`);
      assert.deepEqual(resumed.snapshot(), {...envelope.state, events: []});
    }
  });
}

test('replay retains input order for ties and resume rejects earlier and equal keys', () => {
  const at = '2026-10-25T12:00:00.000Z';
  const key: OrderKey = {at, createdAt: at, id: 'tie'};
  const drafts: LearningEvent[] = ['first', 'last'].map(text => ({
    id: text, at, type: 'draft', payload: {key: 'draft', text},
  }));
  const envelope = envelopeFromEvents(catalog, drafts.map(event => ({event, key})));
  assert.equal(envelope.state.drafts.draft, 'last');
  assert.equal(envelope.revision, 2);
  const resumed = resumeEnvelope(catalog, envelope);
  const earlierKeys = [
    {...key, at: '2026-10-24T12:00:00.000Z', id: 'zzz'},
    {...key, createdAt: '2026-10-24T12:00:00.000Z', id: 'zzz'},
    {...key, id: 'Tie'},
  ];
  for (const rejectedKey of [...earlierKeys, key]) {
    assert.equal(resumed.append(drafts[0], rejectedKey), 'needs-rebuild');
    assert.deepEqual(resumed.envelope(), envelope);
  }
  assert.equal(resumed.append(drafts[0], {...key, id: 'zzz'}), 'applied');
});

test('XP is awarded once per exercise across resume and copies are isolated', () => {
  const journal = ordered([
    correctAttempt('first-attempt', '2026-10-25T12:00:00.000Z'),
    correctAttempt('second-attempt', '2026-10-26T12:00:00.000Z'),
  ]);
  const prefix = envelopeFromEvents(catalog, journal.slice(0, 1));
  const resumed = resumeEnvelope(catalog, prefix);
  const {event, key} = journal[1];
  assert.equal(resumed.append(event, key), 'applied');
  resumed.envelope().xpItems.pop();
  resumed.snapshot().attempts[exerciseId].pop();
  assert.deepEqual(resumed.envelope().xpItems, [exerciseId]);
  assert.equal(resumed.snapshot().xp, 5);
  assert.equal(resumed.snapshot().attempts[exerciseId].length, 2);
  assert.equal(prefix.state.attempts[exerciseId].length, 1);
});

const transitions = [
  {day: '2026-03-29', before: '2026-03-29T20:59:00Z', after: '2026-03-29T21:01:00Z', next: '2026-03-30'},
  {day: '2026-10-25', before: '2026-10-25T21:59:00Z', after: '2026-10-25T22:01:00Z', next: '2026-10-26'},
];
for (const {day, before, after, next} of transitions) {
  test(`Bucharest DST day ${day} preserves reviews before a card edit`, () => {
    const events = legacyEvents(after, before, after).map(event => ({...event, at: new Date(event.at).toISOString()}));
    const journal = ordered(events);
    const prefix = envelopeFromEvents(catalog, journal.filter(({event}) => event.at < new Date(after).toISOString()));
    let resumed = resumeEnvelope(catalog, prefix);
    for (const {event, key} of journal.slice(prefix.revision)) {
      assert.equal(resumed.append(event, key), 'applied');
      if (event.id === 'mission-legacy') resumed = resumeEnvelope(catalog, resumed.envelope());
    }
    const envelope = resumed.envelope();
    const snapshot = reduceEvents(journal.map(({event}) => event), catalog);
    assertDerivedEquivalent(envelope, snapshot, new Date(after));
    assert.deepEqual(envelope.derived.missionDone, {[zeroGood]: true, [legacy]: true});
    assert.equal(snapshot.missions[legacy + '.0'].mode, 'guided');
    assert.equal(envelope.state.wordAttempts[cardId], undefined);
    assert.deepEqual(envelope.derived.daily[day], {words: [cardId + '|recall', cardId + '|recognition']});
    assert.deepEqual(envelope.derived.daily[next], {
      deep: ['chapter|submission:writing:main', 'chapter|submission:writing:transfer'],
      endings: ['ending-a'],
      legacy: [exerciseId],
    });
  });
}

test('daily retention drops days across gaps and keeps a streak longer than the window', () => {
  const at = (day: number) => new Date(Date.UTC(2026, 0, day, 12)).toISOString();
  const events = [
    correctAttempt('isolated', at(1)),
    ...Array.from({length: 20}, (_, index) => correctAttempt('streak-' + index, at(10 + index))),
    {id: 'inactive-day', at: at(30), type: 'draft', payload: {key: 'draft', text: ''}} as LearningEvent,
  ];
  const envelope = envelopeFromEvents(catalog, ordered(events));
  assert.equal(Object.hasOwn(envelope.derived.daily, '2026-01-01'), false);
  assert.equal(Object.keys(envelope.derived.daily).length, 20);
  assertDerivedEquivalent(envelope, reduceEvents(events, catalog), new Date(at(30)));
});

test('logs wire size for the 20k-event benchmark', t => {
  const {events}: {events: LearningEvent[]} = generate(20_000, 1);
  const body = JSON.stringify(envelopeFromEvents(catalog, ordered(events)));
  t.diagnostic(`${events.length} events: ${Buffer.byteLength(body)} bytes raw, ${gzipSync(body).length} bytes gzip`);
});
