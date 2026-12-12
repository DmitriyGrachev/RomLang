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

test('a fixed history replays into the same snapshot and due dates', () => {
  const actual = replayView(fixedHistory());
  if (process.env.PRINT_GOLDEN) console.log(JSON.stringify(actual));
  // The due control is an alternative for the same objective. All captured
  // dates, including the nominal date of the delayed check, stay unchanged.
  const withAlternative = structuredClone(expected);
  const checks = withAlternative.objective[0][0].checks;
  checks.push({...checks[0], mode: 'control'});
  assert.deepEqual(actual, withAlternative);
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
