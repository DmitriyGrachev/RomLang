import assert from 'node:assert/strict';
import test from 'node:test';
import {studyDays} from '../app/shell/study-days.ts';
import {dailyMinuteProgress, dailyStudyActivity} from '../lib/course/daily-study.ts';
import {catalog} from '../lib/course/data.ts';
import {envelopeFromEvents, resumeEnvelope, toWire} from '../lib/course/learning-state.ts';
import {createAccumulator, reduceEvents, validateEvent} from '../lib/course/records.ts';
import {activeMinutes} from '../lib/course/speaking-route.ts';
import type {LearningEvent} from '../lib/course/types.ts';

const start = Date.parse('2026-12-01T10:00:00Z');
const minute = 60_000;
function review(index: number, time: number, answer = 'greșit'): LearningEvent {
  return {
    id: 'ending-' + index, type: 'endingReview', at: new Date(time).toISOString(),
    payload: {cardId: 'ending.verb.canta.' + (index % 3 + 1) + 's', answer, assisted: !answer},
  };
}

function journal(events: LearningEvent[]) {
  const acc = createAccumulator(catalog);
  return events.map(input => {
    const event = validateEvent(input, catalog, acc.snapshot);
    acc.append(event);
    return {event, key: {at: event.at, createdAt: event.at, id: event.id}};
  });
}

test('three errors and three repairs take five minutes in full, resumed and overlapping histories', () => {
  const rows = journal([
    {id: 'plan', type: 'preference', at: new Date(start - minute).toISOString(), payload: {dailyMinutes: 5}},
    ...['greșit', 'greșit', 'greșit', 'cânt', 'cânți', 'cântă'].map((answer, i) =>
      review(i, start + i * minute, answer)),
  ]);
  const full = reduceEvents(rows.map(row => row.event), catalog);
  const env = envelopeFromEvents(catalog, rows);
  const fold = resumeEnvelope(catalog, envelopeFromEvents(catalog, rows.slice(0, 4)));
  for (const {event, key} of rows.slice(4)) assert.equal(fold.append(event, key), 'applied');
  assert.deepEqual(fold.envelope(), env);
  assert.deepEqual(env.state.endingReviews, toWire(full.endingReviews));
  const now = start + 5 * minute;
  for (const snapshot of [full, fold.snapshot(), {...env.state, events: full.events.slice(2)}]) {
    assert.deepEqual(dailyMinuteProgress(snapshot, now), {minutes: 5, target: 5, remaining: 0, reached: true});
    assert.equal(activeMinutes(snapshot, now - minute), 4);
  }
  assert.equal(dailyStudyActivity(fold.snapshot(), new Date(now), env).today.endings, 3);
});

test('older dates survive a gap, compaction and resume from a legacy envelope', () => {
  const day = 1440 * minute;
  const rows = journal([0, 1, 15].map((n, i) => review(i * 3, start + n * day)));
  const env = envelopeFromEvents(catalog, rows);
  assert.deepEqual(env.state.endingActivity?.['2026-12-01'], []);
  assert.equal(studyDays({...env.state, events: []}, '2026-12-16', env).count, 3);
  const old = envelopeFromEvents(catalog, rows.slice(0, 2));
  delete old.state.endingActivity;
  const fold = resumeEnvelope(catalog, old);
  assert.equal(fold.append(rows[2].event, rows[2].key), 'applied');
  assert.equal(studyDays(fold.snapshot(), '2026-12-16', fold.envelope()).count, 3);
  fold.appendProvisional(rows[0].event, rows[0].key);
  assert.deepEqual(fold.snapshot().endingActivity?.['2026-12-01'], []);
});

test('the day count is a lower bound only when the streak remembers a day without its answers', () => {
  const day = 1440 * minute;
  const rows = journal(Array.from({length: 12}, (_, i) => review(i, start + i * day)));
  const env = envelopeFromEvents(catalog, rows);
  const state = {...env.state, events: []};
  assert.equal(env.derived.streakBefore, 4);
  assert.deepEqual(studyDays(state, '2026-12-12', env), {count: 12, minimum: false});
  const first = envelopeFromEvents(catalog, rows.slice(0, 3));
  assert.deepEqual(studyDays({...first.state, events: []}, '2026-12-03', first), {count: 3, minimum: false});
  delete env.derived.studyDates;
  delete first.derived.studyDates;
  assert.deepEqual(studyDays({...first.state, events: []}, '2026-12-03', first), {count: 3, minimum: false});
  // An answer to a card rewritten later disappears from the summary, but not from the streak.
  const endingActivity = {...state.endingActivity};
  delete endingActivity['2026-12-03'];
  assert.deepEqual(studyDays({...state, endingActivity}, '2026-12-12', env), {count: 12, minimum: true});
});

test('legacy lastAt remains usable when the next review replaces it', () => {
  const rows = journal([0, 1, 2, 3].map(i => review(i, start + i * minute)));
  const old = envelopeFromEvents(catalog, rows.slice(0, 3));
  delete old.state.endingActivity;
  assert.equal(activeMinutes({...old.state, events: []}, start + 3 * minute), 2);
  const fold = resumeEnvelope(catalog, old);
  fold.append(rows[3].event, rows[3].key);
  assert.equal(activeMinutes(fold.snapshot(), start + 3 * minute), 3);
});

test('Bucharest midnight, long pauses and opening an answer do not add minutes', () => {
  const midnight = Date.parse('2026-12-01T22:00:00Z');
  const rows = journal([-1, 0, 2, 4, 6].map((n, i) =>
    review(i, midnight + n * minute, i === 3 ? '' : 'greșit')));
  const env = envelopeFromEvents(catalog, rows);
  assert.equal(activeMinutes({...env.state, events: []}, midnight + 6 * minute), 2);
  assert.equal(studyDays({...env.state, events: []}, '2026-12-02').count, 2);
});
