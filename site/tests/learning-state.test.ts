import {studyDays} from '../app/shell/study-days.ts';
import {progressViewData} from '../lib/course/view-data/progress.ts';
import assert from 'node:assert/strict';
import test from 'node:test';
import {gzipSync} from 'node:zlib';
import {missionCompleted} from '../lib/course/activity.ts';
import {bucharestDay, dailyRetentionStart, dailyStudyActivity, shiftCalendarDay} from '../lib/course/daily-study.ts';
import {catalog} from '../lib/course/data.ts';
import {endingCardMap} from '../lib/course/ending-practice.ts';
import {
  compareOrderKey, envelopeFromEvents, resumeEnvelope, toWire,
  type LearningEnvelope, type OrderKey,
} from '../lib/course/learning-state.ts';
import {createAccumulator, emptySnapshot, reduceEvents, validateEvent} from '../lib/course/records.ts';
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
  const {daily, missionDone, reports, streakBefore} = envelope.derived;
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
  const today = bucharestDay(now)!;
  const week = Array.from({length: 7}, (_, index) => counts(shiftCalendarDay(today, index - 6)!));
  assert.deepEqual(counts(today), activity.today);
  assert.deepEqual(week, activity.week);
  assert.equal(week.filter(day => day.total > 0).length, activity.activeDaysThisWeek);

  let streak = 0;
  const first = dailyRetentionStart(bucharestDay(envelope.watermark!.at)!)!;
  let date = counts(today).total ? today : shiftCalendarDay(today, -1);
  while (date && counts(date).total > 0) {
    streak++;
    date = shiftCalendarDay(date, -1);
  }
  if (date === shiftCalendarDay(first, -1)) streak += streakBefore;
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

test('all validated event types replay identically at every resume cut', () => {
  const lessonId = 'A1.01';
  const missionId = 'MISSION.A1.1';
  const chapter = catalog.studyChapters!.values().next().value!;
  const item = chapter.exercises.find(item => item.mode === 'practice')!;
  const paper = catalog.examPapers!.values().next().value!;
  const fixtures: Record<LearningEvent['type'], Record<string, unknown>> = {
    workbook: {lessonId: 'wb-hello', round: 1, task: 3, mark: 'bad'},
    dialogue: {chapterId: 'G.A1.03', dialogueId: 'D.A1.03.1', step: 1, ok: true},
    study: {chapterId: chapter.id, action: 'attempt', exerciseId: item.id, answer: item.answers[0] ?? 'answer'},
    exam: {action: 'start', sessionId: 'session', paperId: paper.id, paperVersion: paper.version, mode: 'learning'},
    customCard: {action: 'upsert', cardId, ro: 'mere', ru: 'fruit'},
    writing: {taskId: catalog.writingTasks!.keys().next().value!, action: 'revision',
      text: 'Bună ziua', criteria: [0], modelViewed: false},
    checkpointExposure: {exerciseId: catalog.checkpointIds!.values().next().value!},
    wordExposure: {wordId: cardId, mode: 'recognition'},
    attempt: {exerciseId, answer: 'answer'},
    assist: {key: exerciseId},
    draft: {key: exerciseId, text: 'draft'},
    cursor: {lessonId, index: 1},
    production: {lessonId, text: 'Bună ziua', criteria: [0], spoken: true},
    finish: {lessonId},
    word: {wordId: cardId, saved: true, context: {ro: 'Am mere.', ru: 'У меня есть яблоки.'}},
    endingReview: {cardId: endingCardMap.keys().next().value!, answer: 'answer'},
    wordReview: {wordId: cardId, mode: 'recall', answer: 'mere'},
    note: {wordId: cardId, text: 'note'},
    preference: {dailyTarget: 15},
    mission: {missionId, variant: 0, choices: [0, 0]},
    realLife: {missionId, text: 'Hello'},
    report: {exerciseId, text: 'Question'},
  };
  const validation = createAccumulator(catalog);
  function add(type: LearningEvent['type'], payload: Record<string, unknown>) {
    const index = validation.snapshot.events.length;
    const at = new Date(Date.UTC(2026, 0, 1 + index, 12)).toISOString();
    validation.append(validateEvent({id: `fixture-${index}`, at, type, payload}, catalog, validation.snapshot));
  }
  for (const type of Object.keys(fixtures) as LearningEvent['type'][]) {
    if (type === 'finish') {
      for (const id of catalog.lessonExercises.get(lessonId)!) {
        if (!validation.snapshot.attempts[id]) add('attempt', {...fixtures.attempt, exerciseId: id});
      }
    }
    add(type, fixtures[type]);
  }
  const journal = ordered(validation.snapshot.events);
  const envelope = envelopeFromEvents(catalog, journal);
  const snapshot = reduceEvents(validation.snapshot.events, catalog);
  assert.deepEqual(envelope.state, withoutEvents(snapshot));
  assertDerivedEquivalent(envelope, snapshot, new Date(journal.at(-1)!.key.at));
  for (let cut = 0; cut <= journal.length; cut++) {
    const resumed = resumeEnvelope(catalog, envelopeFromEvents(catalog, journal.slice(0, cut)));
    for (const {event, key} of journal.slice(cut)) assert.equal(resumed.append(event, key), 'applied');
    assert.deepEqual(resumed.envelope(), envelope, `cut at ${cut}`);
  }
});

test('caller skips an accepted ID across resume even when its new key is later', () => {
  const [first, resend, fresh] = ordered([
    correctAttempt('accepted-id', '2026-01-01T12:00:00Z'),
    correctAttempt('accepted-id', '2026-01-02T12:00:00Z'),
    correctAttempt('new-id', '2026-01-03T12:00:00Z'),
  ]);
  const accepted = new Set([first.event.id]);
  const resumed = resumeEnvelope(catalog, envelopeFromEvents(catalog, [first]));
  for (const {event, key} of [resend, fresh, fresh]) {
    if (accepted.has(event.id)) continue;
    assert.equal(resumed.append(event, key), 'applied');
    accepted.add(event.id);
  }
  assert.deepEqual(resumed.envelope(), envelopeFromEvents(catalog, [first, fresh]));
});

test('wire normalization matches JSON replay for sparse writing criteria', () => {
  const taskId = catalog.writingTasks!.keys().next().value!;
  const criteria = Array(1);
  assert.deepEqual(toWire(criteria), [null]);
  const event = validateEvent({
    id: 'sparse-writing', at: '2026-01-01T12:00:00Z', type: 'writing',
    payload: {taskId, action: 'revision', scenario: 'transfer', text: 'Bună ziua', criteria, modelViewed: false},
  }, catalog, emptySnapshot());
  const journal = ordered([event]);
  const envelope = envelopeFromEvents(catalog, journal);
  const expected = JSON.parse(JSON.stringify(reduceEvents([event], catalog))) as Snapshot;
  assert.deepEqual(expected.writing[taskId].criteria, [null]);
  assert.deepEqual({...envelope.state, events: expected.events}, expected);
  const resumed = resumeEnvelope(catalog, envelopeFromEvents(catalog, []));
  assert.equal(resumed.append(event, journal[0].key), 'applied');
  assert.deepEqual(resumed.snapshot(), {...expected, events: []});
  assert.deepEqual(resumeEnvelope(catalog, envelope).snapshot(), resumed.snapshot());
});

const exoticDates = [
  ['0999-11-29T12:00:00Z', '0999-11-29'],
  ['0000-01-01T12:00:00Z', '0000-01-01'],
  ['-271821-04-20T00:00:00Z', '-271821-04-20'],
  ['9999-12-31T23:00:00Z', '+010000-01-01'],
];
for (const [at, day] of exoticDates) {
  test(`accepted timestamp ${at} can be replayed and resumed`, t => {
    if (at.startsWith('9999')) t.mock.method(Date, 'now', () => Date.parse(at));
    const event = validateEvent({
      id: 'exotic-preference', at, type: 'preference', payload: {minutes: 60},
    }, catalog, emptySnapshot());
    assert.equal(bucharestDay(event.at), day);
    const journal = ordered([event]);
    const envelope = envelopeFromEvents(catalog, journal);
    assert.deepEqual(envelope.state, withoutEvents(reduceEvents([event], catalog)));
    assert.deepEqual(resumeEnvelope(catalog, envelope).envelope(), envelope);
    const resumed = resumeEnvelope(catalog, envelopeFromEvents(catalog, []));
    assert.equal(resumed.append(event, journal[0].key), 'applied');
    assert.deepEqual(resumed.envelope(), envelope);
  });
}

test('retains activity when the window crosses the minimum calendar date', () => {
  const endingId = endingCardMap.keys().next().value!;
  const ending = validateEvent({
    id: 'min-date-review', at: '-271821-04-20T00:00:00Z', type: 'endingReview',
    payload: {cardId: endingId, answer: 'answer'},
  }, catalog, emptySnapshot());
  const next = validateEvent({
    id: 'next-day', at: '-271821-04-21T00:00:00Z', type: 'preference',
    payload: {minutes: 60},
  }, catalog, emptySnapshot());
  const journal = ordered([ending, next]);
  const resumed = resumeEnvelope(catalog, envelopeFromEvents(catalog, journal.slice(0, 1)));
  assert.equal(resumed.append(journal[1].event, journal[1].key), 'applied');
  const envelope = envelopeFromEvents(catalog, journal);
  assert.deepEqual(envelope.derived.daily, {'-271821-04-20': {endings: [endingId]}});
  assert.deepEqual(resumed.envelope(), envelope);
});

test('a later D1 text key with an earlier Bucharest day requires rebuild before mutation', () => {
  const journal = ordered([
    {id: 'ending', at: '2026-01-02T12:00:00Z', type: 'endingReview',
      payload: {cardId: endingCardMap.keys().next().value!, answer: 'answer'}},
    {id: 'first-pref', at: '2026-01-10T23:00:00Z', type: 'preference', payload: {minutes: 60}},
    {id: 'second-pref', at: '2026-01-10T23:30:00+14:00', type: 'preference', payload: {minutes: 90}},
  ]);
  const prefix = envelopeFromEvents(catalog, journal.slice(0, 2));
  const resumed = resumeEnvelope(catalog, prefix);
  const {event, key} = journal[2];
  assert.equal(compareOrderKey(key, prefix.watermark!), 1);
  assert.equal(resumed.append(event, key), 'needs-rebuild');
  assert.deepEqual(resumed.envelope(), prefix);
  const rebuilt = envelopeFromEvents(catalog, journal);
  assert.equal(rebuilt.derived.streakBefore, 1);
  assertDerivedEquivalent(rebuilt, reduceEvents(journal.map(({event}) => event), catalog), new Date(event.at));
});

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

test('edited custom cards keep isolated study days across replay and resume', () => {
  const wordId = 'custom.fruit';
  const acc = createAccumulator(catalog);
  const events: LearningEvent[] = [];
  for (const [day, ro, ru] of [['01', 'mere', 'яблоки'], ['16', 'pere', 'груши']]) {
    const at = '2026-12-' + day + 'T09:00:00Z';
    events.push(
      {id: 'edit-' + day, type: 'customCard', at, payload: {action: 'upsert', cardId: wordId, ro, ru}},
      {id: 'answer-' + day, type: 'wordReview', at, payload: {wordId, mode: 'recall', answer: ro}},
    );
  }
  const journal = ordered(events.map(input => {
    const event = validateEvent(input, catalog, acc.snapshot);
    acc.append(event);
    return event;
  }));
  function check(snapshot: Snapshot, count: number, minimum: boolean, env?: LearningEnvelope) {
    assert.deepEqual(studyDays(snapshot, '2026-12-16', env), {count, minimum});
    const {activity} = progressViewData({chapters: []}, snapshot, new Date('2026-12-16T12:00:00Z'), env);
    assert.equal(activity.activeDays, count);
    assert.equal(activity.activeDaysAreMinimum, minimum);
  }
  check(reduceEvents(journal.map(row => row.event), catalog), 2, false);
  const env = envelopeFromEvents(catalog, journal);
  assert.equal(env.state.wordAttempts[wordId].length, 1);
  assert.equal(env.derived.streakBefore, 0);
  assert.deepEqual(Object.keys(env.derived.daily), ['2026-12-16']);
  const compact = {...env.state, events: []};
  check(compact, 2, false, env);
  assert.deepEqual(studyDays(compact, '2026-12-15', env), {count: 1, minimum: false});
  const resumed = resumeEnvelope(catalog, envelopeFromEvents(catalog, journal.slice(0, 2)));
  for (const {event, key} of journal.slice(2)) assert.equal(resumed.append(event, key), 'applied');
  assert.deepEqual(resumed.envelope(), env);
  check(resumed.snapshot(), 2, false, resumed.envelope());

  delete env.derived.studyDates;
  check(compact, 1, true, env);
  const legacy = resumeEnvelope(catalog, env);
  check(legacy.snapshot(), 1, true, legacy.envelope());
});

test('daily retention drops days across gaps and keeps a streak longer than the window', () => {
  const at = (day: number) => new Date(Date.UTC(2026, 0, day, 12)).toISOString();
  const events = [
    correctAttempt('isolated', at(1)),
    ...Array.from({length: 20}, (_, index) => correctAttempt('streak-' + index, at(10 + index))),
    {id: 'inactive-day', at: at(30), type: 'draft', payload: {key: 'draft', text: ''}} as LearningEvent,
  ];
  const envelope = envelopeFromEvents(catalog, ordered(events));
  assert.equal(Object.hasOwn(envelope.derived.daily, '2026-01-01'), false);
  assert.equal(Object.keys(envelope.derived.daily).length, 7);
  assert.equal(envelope.derived.streakBefore, 13);
  const snapshot = reduceEvents(events, catalog);
  for (const day of [29, 30, 31, 32]) assertDerivedEquivalent(envelope, snapshot, new Date(at(day)));
  const journal = ordered(events);
  const resumed = resumeEnvelope(catalog, envelopeFromEvents(catalog, journal.slice(0, 16)));
  for (const {event, key} of journal.slice(16)) assert.equal(resumed.append(event, key), 'applied');
  assert.deepEqual(resumed.envelope(), envelope);
  const afterGap = ordered([{id: 'after-gap', at: at(60), type: 'preference', payload: {minutes: 60}}])[0];
  assert.equal(resumed.append(afterGap.event, afterGap.key), 'applied');
  assert.deepEqual(resumed.envelope().derived.daily, {});
  assert.equal(resumed.envelope().derived.streakBefore, 0);
});

test('bounds daily and total wire size for the 20k-event benchmark', t => {
  const {events}: {events: LearningEvent[]} = generate(20_000, 1);
  const envelope = envelopeFromEvents(catalog, ordered(events));
  const body = JSON.stringify(envelope);
  const stateBytes = Buffer.byteLength(JSON.stringify(envelope.state));
  const dailyBytes = Buffer.byteLength(JSON.stringify(envelope.derived.daily));
  const totalBytes = Buffer.byteLength(body);
  assert.equal(Object.keys(envelope.derived.daily).length, 8);
  assert.ok(dailyBytes < 16_000, `${dailyBytes} daily bytes`);
  assert.ok(totalBytes < 7_000_000, `${totalBytes} total bytes`);
  t.diagnostic(`${events.length} events: ${stateBytes} state, ${dailyBytes} daily, ${totalBytes} total, ${gzipSync(body).length} gzip (bytes)`);
});
