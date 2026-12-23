import assert from 'node:assert/strict';
import {test} from 'node:test';
import {emptySnapshot} from '../lib/course/record-engine.ts';
import {DEEP_VERSION} from '../lib/course/deep-grading.ts';
import {speakingPlan} from '../lib/course/view-data/today.ts';
import type {TodayContent} from '../lib/course/view-data/today-content.ts';
import {scheduleWordPractice} from '../lib/course/word-memory.ts';
import {reviewedMinutes} from '../lib/course/day-plan.ts';
import {wordSets, wordsMetToday} from '../lib/course/word-sets.ts';

const now = new Date('2026-12-23T13:00:00Z');
const ids = ['G.A0.09', 'G.A1.02', 'G.A1.04', 'G.A1.25', 'G.B1.01'];
const chapters = ids.map((id, order) => ({
  id, order, level: id.split('.')[1], examples: [], summary: '', objectives: [], legacyLessonIds: [],
  exercises: Array.from({length: 10}, (_, i) => ({id: id + '.practice.' + i, mode: 'practice'})),
}));

function plan({completed = ids.slice(0, 1), minutes = 30 as 5 | 30, due = 0, skipped = [] as string[], today = false} = {}) {
  const items = Array.from({length: due}, (_, i) => ({
    kind: 'word', key: 'word:w' + i, refId: 'w' + i, due: now.toISOString(), estSeconds: 10,
  }));
  const content = {
    projection: {chapters, chapterVersion: DEEP_VERSION, sections: [], academy: []},
    index: {deep: ids.map(id => ({id, title: 'Поздоровайся'})), academy: [], life: []},
    review: {items, dueItems: items, minutes: 1},
  } as unknown as TodayContent;
  const snapshot = emptySnapshot();
  snapshot.preferences.dailyMinutes = minutes;
  if (today) for (const id of wordSets[0].words) {
    snapshot.wordReviews[id + ':recognition'] = scheduleWordPractice(undefined, true, true, now.toISOString(), true);
  }
  const done = new Map(completed.map(id => [id, +now - 86_400_000]));
  // Conversations are set aside here, so a new lesson comes first.
  return speakingPlan(content, snapshot, now, done, new Set([...ids, ...skipped]), () => undefined);
}

test('Word sets in the plan: one set after the lesson and its conversation, further lessons after it', () => {
  const {steps} = plan();
  assert.deepEqual(steps.slice(0, 3).map(step => step.page), ['learn', 'talk', 'sets']);
  assert.equal(steps[2].id, wordSets[0].id);
  assert.equal(steps.filter(step => step.page === 'sets').length, 1);
  assert.ok(steps.slice(3).every(step => step.page === 'learn'));
});

test('Word sets in the plan: nothing before the first lesson, in a short day or with a long queue', () => {
  const pages = (value: ReturnType<typeof plan>) => value.steps.map(step => step.page);
  assert.equal(pages(plan({completed: []})).includes('sets'), false);
  assert.equal(pages(plan({minutes: 5})).includes('sets'), false);
  assert.equal(pages(plan({due: 400})).includes('sets'), false);
});

test('Word sets in the plan: a finished set stays as done, a postponed one is gone until tomorrow', () => {
  const finished = plan({today: true}).steps.filter(step => step.page === 'sets');
  assert.deepEqual(finished.map(step => [step.id, step.done]), [[wordSets[0].id, true]]);
  assert.equal(plan({skipped: ['WS.2026-12-23']}).steps.some(step => step.page === 'sets'), false);
  assert.equal(plan({skipped: ['WS.2026-12-22']}).steps.some(step => step.page === 'sets'), true);
});

test('Word sets in the plan: with all lessons finished the set is first and can be put off', () => {
  const value = plan({completed: ids});
  assert.equal(value.steps[0].page, 'sets');
  assert.equal(value.skipId, 'WS.2026-12-23');
  assert.equal(value.showTopicAfterSkip, false);
});

test('Word sets in the plan: new words of a set do not use up the time for review', () => {
  const snapshot = emptySnapshot();
  const attempt = [{mode: 'recognition', correct: true, assisted: false, at: now.toISOString()}] as unknown as typeof snapshot.wordAttempts[string];
  for (const set of wordSets.slice(0, 3)) for (const id of set.words) snapshot.wordAttempts[id] = attempt;
  const met = wordsMetToday(snapshot, +now, new Map());
  assert.equal(reviewedMinutes(snapshot, +now), 5);
  assert.equal(reviewedMinutes(snapshot, +now, met), 0);
  assert.equal(met.size, 30);
});
