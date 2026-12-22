import assert from 'node:assert/strict';
import {test} from 'node:test';
import {dailyStudyActivity} from '../lib/course/daily-study.ts';
import {catalog} from '../lib/course/data.ts';
import {envelopeFromEvents, resumeEnvelope} from '../lib/course/learning-state.ts';
import {emptySnapshot, reduceEvents, validateEvent} from '../lib/course/record-engine.ts';
import {activeMinutes} from '../lib/course/speaking-route.ts';
import {studyDays} from '../lib/course/study-days.ts';
import type {LearningEvent} from '../lib/course/types.ts';
import {applyWorkbook} from '../lib/course/workbook-record.ts';

const start = Date.parse('2026-12-01T10:00:00Z');
const minute = 60_000;
const day = 1440 * minute;
let count = 0;
const event = (type: LearningEvent['type'], payload: Record<string, unknown>, time: number): LearningEvent =>
  validateEvent({id: 'event-' + ++count, type, payload, at: new Date(time).toISOString()}, catalog, emptySnapshot());
const answer = (task: number, mark: string, time: number, round = 1) =>
  event('workbook', {lessonId: 'wb-hello', round, task, mark}, time);
const ordered = (events: LearningEvent[]) =>
  events.map(item => ({event: item, key: {at: item.at, createdAt: item.at, id: item.id}}));

test('the journal accepts only complete workbook records for known lessons', () => {
  const good = {lessonId: 'wb-a1-01', round: 1, task: 8, mark: 'help'};
  assert.deepEqual(event('workbook', good, start).payload, {...good, courseVersion: event('workbook', good, start).payload.courseVersion});
  assert.equal(event('workbook', {lessonId: 'wb-a1-01', round: 2, done: true}, start).payload.done, true);
  for (const change of [
    {lessonId: 'wb-none'}, {lessonId: 7}, {round: 0}, {round: 1.5}, {round: undefined}, {task: 0}, {task: 41}, {task: '1'},
    {mark: 'great'}, {mark: undefined}, {done: true}, {done: false}, {answer: 'Bună ziua'},
  ]) assert.throws(() => event('workbook', {...good, ...change}, start), JSON.stringify(change));
});

test('workbook answers count as study time and days but never change progress in the course', () => {
  const old = [
    event('study', {chapterId: 'G.A0.09', action: 'view', viewIntent: 'study'}, start),
    event('preference', {dailyMinutes: 30, route: 'fast'}, start + minute),
  ];
  const before = reduceEvents(old, catalog);
  assert.ok(!('workbook' in before) && !('workbookActivity' in before));
  const events = [...old, ...[0, 1, 2, 9].map((offset, i) => answer(i + 1, i ? 'ok' : 'bad', start + day + offset * minute)),
    event('workbook', {lessonId: 'wb-hello', round: 1, done: true}, start + day + 10 * minute)];
  const full = reduceEvents(events, catalog);
  const {workbook, workbookActivity, events: list, ...rest} = full;
  assert.deepEqual({...rest, events: list.slice(0, old.length)}, before);
  assert.deepEqual(workbook, {'wb-hello': {
    round: 1, marks: {1: 'bad', 2: 'ok', 3: 'ok', 4: 'ok'}, done: true,
    at: events.at(-1)!.at, completedAt: events.at(-1)!.at,
  }});
  assert.equal(workbookActivity?.['2026-12-02'].length, 5);

  const now = start + day + 11 * minute;
  const envelope = envelopeFromEvents(catalog, ordered(events));
  const compact = {...envelope.state, events: []};
  // The pause of seven minutes is not study time.
  assert.equal(activeMinutes(full, now), 3);
  assert.equal(activeMinutes(compact, now), 3);
  assert.equal(activeMinutes(compact, start + day + minute), 1);
  const activity = dailyStudyActivity(compact, new Date(now), envelope);
  assert.deepEqual([activity.today.workbook, activity.today.total, activity.streak], [5, 5, 1]);
  assert.deepEqual(dailyStudyActivity(full, new Date(now)), activity);
  assert.equal(studyDays(compact, '2026-12-02', envelope).count, 1);
  assert.equal(studyDays(full, '2026-12-02').count, 1);
});

test('resuming the journal at any point gives the same workbook state', () => {
  const events = [answer(1, 'bad', start), answer(1, 'ok', start + minute), answer(1, 'help', start + 2 * day, 2),
    event('workbook', {lessonId: 'wb-hello', round: 2, done: true}, start + 3 * day), answer(2, 'ok', start + 20 * day, 3)];
  const envelope = envelopeFromEvents(catalog, ordered(events));
  for (let cut = 0; cut <= events.length; cut++) {
    const resumed = resumeEnvelope(catalog, envelopeFromEvents(catalog, ordered(events.slice(0, cut))));
    for (const {event: item, key} of ordered(events.slice(cut))) assert.equal(resumed.append(item, key), 'applied');
    assert.deepEqual(resumed.envelope(), envelope, 'cut at ' + cut);
  }
  assert.deepEqual(envelope.state.workbook?.['wb-hello'], {
    round: 3, marks: {2: 'ok'}, done: false, at: events[4].at, completedAt: events[3].at,
  });
  // Old days keep only the date.
  assert.deepEqual(envelope.state.workbookActivity?.['2026-12-01'], []);
});

test('an older answer that arrives late does not replace a newer mark', () => {
  const at = (time: number) => new Date(time).toISOString();
  const newer = applyWorkbook(undefined, {lessonId: 'wb-hello', round: 1, task: 1, mark: 'ok'}, at(start + minute));
  const late = applyWorkbook(newer, {lessonId: 'wb-hello', round: 1, task: 1, mark: 'bad'}, at(start));
  assert.deepEqual(late, newer);
  assert.deepEqual(applyWorkbook(newer, {lessonId: 'wb-hello', round: 1, task: 2, mark: 'bad'}, at(start)),
    {...newer, marks: {1: 'ok', 2: 'bad'}});
});

test('a late answer from an earlier round does not reset the current one', () => {
  const late = [answer(1, 'ok', start, 2), answer(5, 'bad', start + minute, 1),
    event('workbook', {lessonId: 'wb-hello', round: 1, done: true}, start + 2 * minute)];
  assert.deepEqual(reduceEvents(late, catalog).workbook?.['wb-hello'], {
    round: 2, marks: {1: 'ok'}, done: false, at: late[0].at, completedAt: late[2].at,
  });
});
