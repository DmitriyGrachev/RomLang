import assert from 'node:assert/strict';
import test from 'node:test';
import type {DeepChapter, DeepExercise} from '../lib/course/deep-types.ts';
import {endingCardMap} from '../lib/course/ending-practice.ts';
import {createAccumulator, reduceEvents, validateEvent, type Catalog} from '../lib/course/records.ts';
import {maintenanceSteps, objectiveQueueSchedules} from '../lib/course/review-queue.ts';
import * as schedules from '../lib/course/review-schedules.ts';
import type {ExerciseItem, LearningEvent} from '../lib/course/types.ts';
import {scheduleWordPractice} from '../lib/course/word-memory.ts';

const DAY = 86_400_000;
const anchor = Date.parse('2026-01-30T12:00:00Z');
const atDay = (days: number) => new Date(anchor + days * DAY).toISOString();

test('every review schedule keeps its confirmed values', () => {
  assert.equal(schedules.DAY_MS, 86_400_000);
  assert.deepEqual([...schedules.WORD_REVIEW_STEPS_DAYS], [1, 3, 7, 14, 30]);
  assert.deepEqual([...schedules.ENDING_REVIEW_STEPS_DAYS], [1, 3, 7, 14, 30]);
  assert.deepEqual([...schedules.LEGACY_REVIEW_STEPS_DAYS], [1, 3, 7, 14, 30]);
  assert.equal(schedules.ASSISTED_RETRY_DAYS, 1);
  assert.deepEqual([...schedules.OBJECTIVE_REVIEW_STEPS_DAYS], [1, 7, 21]);
  assert.equal(schedules.OBJECTIVE_RETRY_DAYS, 1);
  assert.equal(schedules.OBJECTIVE_RETENTION_READY_DAYS, 1);
  assert.equal(schedules.FAMILIAR_CHECK_DAYS, 21);
  assert.deepEqual([...schedules.MAINTENANCE_STEPS_DAYS], [60, 120, 240]);
  assert.deepEqual([...maintenanceSteps], [60, 120, 240]);
});

test('schedule helpers walk each ladder and then stay on its last step', () => {
  const at = anchor;
  assert.deepEqual([1, 2, 3, 4, 5, 6, 9].map(streak => (schedules.spacedDueAfterCorrect(at, streak) - at) / DAY),
    [1, 3, 7, 14, 30, 30, 30]);
  assert.deepEqual([-2, 0, 1, 2, 3, 4, 5, 8].map(streak => (schedules.legacyDueAfterAnswer(at, streak, true) - at) / DAY),
    [1, 1, 3, 7, 14, 30, 30, 30]);
  assert.equal(schedules.legacyDueAfterAnswer(at, 3, false), at);
  assert.deepEqual([0, 1, 2, 3, 9].map(schedules.objectiveIntervalDays), [1, 7, 21, 21, 21]);
  assert.equal(schedules.addDays(at, 2), at + 2 * DAY);
});

const item: ExerciseItem = {
  id: 'A1.03.e1', type: 'gap', prompt: 'Eu ___ Dima', answers: ['sunt'], explanation: 'fi', hint: 'fi', tag: 'a-fi', skill: 'grammar',
};
const objectiveId = 'G.A1.01.o1';
const chapter = {
  id: 'G.A1.01', objectives: [{id: objectiveId, label: 'fi', skill: 'grammar'}],
  exercises: ['c1', 'c2', 'r1', 'r2', 'r3', 'r4', 'r5'].map(familyId => ({
    id: `G.A1.01.${familyId}`, familyId, objectiveId, mode: familyId.startsWith('c') ? 'control' : 'retention',
    kind: 'gap', prompt: 'Tu ___ aici.', answers: ['ești'], hint: 'fi', explanation: 'tu',
  }) as DeepExercise),
} as DeepChapter;
const wordId = 'A1.d001';
const ending = endingCardMap.get('ending.verb.canta.1s')!;
const catalog = {
  exercises: new Map([[item.id, item]]), lessonIds: new Set(), wordIds: new Set([wordId]),
  missions: new Map(), lessonExercises: new Map(), studyChapters: new Map([[chapter.id, chapter]]),
  wordRecall: new Map([[wordId, {wordId, prompt: 'книга', answers: ['carte'], note: ''}]]),
} satisfies Catalog;

function fixedHistory() {
  const {snapshot, append} = createAccumulator(catalog);
  const record = (type: LearningEvent['type'], at: string, payload: LearningEvent['payload']) => {
    append(validateEvent({id: `event.${snapshot.events.length}`, type, at, payload}, catalog, snapshot));
  };
  const study = (family: string, days: number, answer = 'ești', assisted = false) =>
    record('study', atDay(days), {chapterId: chapter.id, action: 'attempt', exerciseId: `G.A1.01.${family}`, answer, assisted});
  // Words and endings: a miss, an assisted retry, then a run of independent answers.
  const recall = (days: number, correct: boolean, assisted = false) => {
    record('wordReview', atDay(days), {wordId, mode: 'recall', answer: correct ? 'carte' : 'bilet', assisted});
    record('endingReview', atDay(days), {cardId: ending.id, answer: correct ? ending.answers[0] : 'bilet', assisted});
  };
  recall(0, false);
  recall(1, true, true);
  for (const days of [2, 5, 12, 26, 56, 90]) recall(days, true);
  // Legacy exercise: a miss, then three correct answers.
  const legacy = (days: number, answer: string) =>
    record('attempt', atDay(days), {exerciseId: item.id, answer, assisted: false});
  legacy(0, 'este');
  legacy(1, 'sunt');
  legacy(4, 'sunt');
  legacy(11, 'sunt');
  // Objective: baseline, delayed checks, a later failure.
  study('c1', -29);
  study('c2', -29);
  study('r1', -28);
  study('r2', -21);
  study('r3', 0);
  study('r4', 50);
  study('r5', 70, 'greșit');
  return snapshot.events;
}

function replayView(events: LearningEvent[]) {
  const replay = reduceEvents(events, catalog);
  const now = Date.parse(atDay(100));
  return {
    wordReview: replay.wordReviews[`${wordId}:recall`],
    endingReview: replay.endingReviews[ending.id],
    legacy: replay.reviews[item.id],
    objective: objectiveQueueSchedules(catalog.studyChapters, replay.study, now)
      .map(({goals}) => goals.map(({id, checks, lastCheck}) => ({id, checks, lastCheck}))),
  };
}

// Captured from the code before the schedules were moved into review-schedules.ts.
const expected = JSON.parse('{"wordReview":{"due":"2026-05-30T12:00:00.000Z","streak":6,"lastAt":"2026-04-30T12:00:00.000Z","attempts":8,"lastIndependentCheck":{"at":"2026-04-30T12:00:00.000Z","correct":true}},"endingReview":{"due":"2026-05-30T12:00:00.000Z","streak":6,"lastAt":"2026-04-30T12:00:00.000Z","attempts":8,"lastIndependentCheck":{"at":"2026-04-30T12:00:00.000Z","correct":true},"lastHelpAt":1769774400000},"legacy":{"due":"2026-02-17T12:00:00.000Z","streak":3},"objective":[[{"id":"G.A1.01.o1","checks":[{"mode":"retention","due":"2026-04-10T12:00:00.000Z","reason":"failed-recently"}],"lastCheck":"2026-04-10T12:00:00.000Z"}]]}');

/** The same answers as they were saved before reviews came due by study day. */
const underRules = (events: LearningEvent[], rules?: number) =>
  events.map(event => ({...event, payload: {...event.payload, rules}}));

test('a fixed history replays into the same snapshot and due dates', () => {
  for (const rules of [undefined, 11]) assert.deepEqual(replayView(underRules(fixedHistory(), rules)), replayView(underRules(fixedHistory(), 12)));
  const actual = replayView(underRules(fixedHistory(), 12));
  if (process.env.PRINT_GOLDEN) console.log(JSON.stringify(actual));
  // The due control is an alternative for the same objective. All captured
  // dates, including the nominal date of the delayed check, stay unchanged.
  const withAlternative = structuredClone(expected);
  const checks = withAlternative.objective[0][0].checks;
  checks.push({...checks[0], mode: 'control'});
  assert.deepEqual(actual, withAlternative);
});

test('cards come due at the start of the study day, after at least eight hours of rest', () => {
  const at = (iso: string) => Date.parse(iso);
  const iso = (time: number) => new Date(time).toISOString();
  // Bucharest is two hours ahead of UTC in winter and three in summer.
  assert.equal(iso(schedules.studyDue(at('2026-01-10T15:00:00Z'), 1)), '2026-01-10T23:00:00.000Z');
  assert.equal(iso(schedules.studyDue(at('2026-01-10T09:00:00Z'), 1)), '2026-01-10T22:00:00.000Z');
  assert.equal(iso(schedules.studyDue(at('2026-01-10T21:30:00Z'), 3)), '2026-01-12T22:00:00.000Z');
  assert.equal(iso(schedules.studyDue(at('2026-01-10T22:30:00Z'), 1)), '2026-01-11T22:00:00.000Z');
  // The clocks change on March 29 and October 25.
  assert.equal(iso(schedules.studyDue(at('2026-03-28T09:00:00Z'), 1)), '2026-03-28T22:00:00.000Z');
  assert.equal(iso(schedules.studyDue(at('2026-03-28T09:00:00Z'), 3)), '2026-03-30T21:00:00.000Z');
  assert.equal(iso(schedules.studyDue(at('2026-10-24T09:00:00Z'), 1)), '2026-10-24T21:00:00.000Z');
  assert.equal(iso(schedules.studyDue(at('2026-10-24T09:00:00Z'), 3)), '2026-10-26T22:00:00.000Z');
  const shown = at('2026-01-10T09:00:00Z');
  assert.equal(schedules.stillHelps(shown, shown - 1), false);
  assert.equal(schedules.stillHelps(shown, shown), true);
  assert.equal(schedules.stillHelps(shown, at('2026-01-10T21:59:59Z')), true);
  assert.equal(schedules.stillHelps(shown, at('2026-01-10T22:00:00Z')), false);
  assert.equal(schedules.stillHelps(undefined, shown), false);
});

test('coming earlier every day still moves the cards on; older answers keep their exact dates', () => {
  // Every visit is an hour and a half earlier than the last one.
  const visit = (day: number, visits: number) => new Date(anchor + day * DAY - visits * 5_400_000).toISOString();
  const {snapshot, append} = createAccumulator(catalog);
  [0, 1, 4, 11, 25].forEach((day, visits) => {
    for (const [type, payload] of [
      ['wordReview', {wordId, mode: 'recall', answer: 'carte'}],
      ['wordReview', {wordId, mode: 'recognition', recalled: true}],
      ['endingReview', {cardId: ending.id, answer: ending.answers[0]}],
    ] as const) append(validateEvent({id: type + visits + snapshot.events.length, type, at: visit(day, visits), payload}, catalog, snapshot));
  });
  const streaks = (events: LearningEvent[]) => {
    const {wordReviews, endingReviews} = reduceEvents(events, catalog);
    return [wordReviews[wordId + ':recall'], wordReviews[wordId + ':recognition'], endingReviews[ending.id]].map(({streak}) => streak);
  };
  assert.deepEqual(streaks(snapshot.events), [5, 5, 5]);
  // Under older rules the second visit was an hour and a half too early and did not count.
  for (const rules of [undefined, 12]) assert.deepEqual(streaks(underRules(snapshot.events, rules)), [4, 4, 4]);
  assert.deepEqual(reduceEvents(snapshot.events, catalog), snapshot);
});

test('a card from the exact schedule opens at the start of its day once the new rules apply', () => {
  const old = scheduleWordPractice(undefined, true, false, '2026-01-10T19:00:00.000Z');
  assert.equal(old.due, '2026-01-11T19:00:00.000Z');
  assert.equal(scheduleWordPractice(old, true, false, '2026-01-11T08:00:00.000Z').streak, 1);
  const next = scheduleWordPractice(old, true, false, '2026-01-11T08:00:00.000Z', true);
  assert.deepEqual([next.streak, next.due], [2, '2026-01-13T22:00:00.000Z']);
});

test('the word ladder from scheduleWordPractice is unchanged', () => {
  let state = scheduleWordPractice(undefined, true, false, atDay(0));
  const days = [(Date.parse(state.due) - anchor) / DAY];
  for (let step = 1; step < 7; step++) {
    state = scheduleWordPractice(state, true, false, state.due);
    days.push((Date.parse(state.due) - Date.parse(state.lastAt)) / DAY);
  }
  assert.deepEqual(days, [1, 3, 7, 14, 30, 30, 30]);
});

test('practice shortly before midnight does not make the next day an easy check', () => {
  // 15:00, then 23:50 and 00:05 in Bucharest.
  const first = scheduleWordPractice(undefined, true, false, '2026-01-10T13:00:00.000Z', true);
  assert.equal(first.due, '2026-01-10T22:00:00.000Z');
  const evening = scheduleWordPractice(first, true, false, '2026-01-10T21:50:00.000Z', true);
  assert.deepEqual([evening.streak, evening.due], [1, '2026-01-11T05:50:00.000Z']);
  const midnight = scheduleWordPractice(evening, true, false, '2026-01-10T22:05:00.000Z', true);
  assert.deepEqual([midnight.streak, midnight.due], [1, '2026-01-11T06:05:00.000Z']);
  const morning = scheduleWordPractice(midnight, true, false, '2026-01-11T07:00:00.000Z', true);
  assert.deepEqual([morning.streak, morning.due], [2, '2026-01-13T22:00:00.000Z']);
  // Practice in the afternoon leaves the date alone, and so do answers under older rules.
  assert.equal(scheduleWordPractice(first, true, false, '2026-01-10T13:30:00.000Z', true).due, first.due);
  const old = scheduleWordPractice(undefined, true, false, '2026-01-10T13:00:00.000Z');
  assert.equal(scheduleWordPractice(old, true, false, '2026-01-11T12:50:00.000Z').due, old.due);
});
