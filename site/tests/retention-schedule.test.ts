import assert from 'node:assert/strict';
import test from 'node:test';
import {deepChapterMap, deepChapters} from '../lib/course/deep.ts';
import {DEEP_VERSION, nextStudyReview, objectiveProgress, retentionAccess, retentionReadyAt, validateStudyPayload} from '../lib/course/deep-engine.ts';
import type {StudyEvidence} from '../lib/course/deep-types.ts';
import {practiceItems, readPracticeDraft, savePracticeDraft} from '../lib/course/practice-draft.ts';
import {validateEvent} from '../lib/course/record-engine.ts';
import {reduceEvents, withGradingData} from '../lib/course/records.ts';
import {objectiveQueueSchedules} from '../lib/course/review-queue.ts';
import {DAY_MS} from '../lib/course/review-schedules.ts';
import type {LearningEvent} from '../lib/course/types.ts';
import {todayViewData} from '../lib/course/view-data/today.ts';
import type {TodayContent} from '../lib/course/view-data/today-content.ts';

const chapter = deepChapterMap.get('G.B2.26')!;
const goal = 'G.B2.26.o2';
const catalog = withGradingData({
  exercises: new Map(), lessonIds: new Set<string>(), wordIds: new Set<string>(),
  missions: new Map(), lessonExercises: new Map(), studyChapters: deepChapterMap,
});
const jan = (day: number) => new Date(Date.UTC(2026, 0, day, 10)).toISOString();
const state = (events: LearningEvent[]) => reduceEvents(events, catalog);
const progress = (events: LearningEvent[]) => objectiveProgress(chapter, state(events).study)[1];

function answer(events: LearningEvent[], suffix: string, at: string, wrong = false) {
  const item = chapter.exercises.find(item => item.id === chapter.id + '.' + suffix)!;
  const payload = {
    action: 'attempt', chapterId: chapter.id, exerciseId: item.id,
    answer: wrong ? 'eroare' : item.answers[0], schedulePolicy: 1,
  };
  const event = validateEvent({id: item.id + at.slice(0, 10), type: 'study', at, payload}, catalog, state(events));
  assert.equal(event.payload.schedulePolicy, 2);
  return event;
}

function assertDue(events: LearningEvent[], now: string, due: string) {
  const snapshot = state(events);
  const study = snapshot.study;
  assert.equal(nextStudyReview(chapter.id, study, chapter), due);
  assert.equal(retentionReadyAt(chapter.id, goal, study), Date.parse(due));
  const practice = chapter.exercises.find(item => item.id === 'G.B2.26.practice.01')!;
  const screen = retentionAccess(chapter, practice, study, Date.parse(now));
  assert.equal(screen.readyAt, Date.parse(due));
  assert.equal(screen.available, false);
  const [schedule] = objectiveQueueSchedules(deepChapterMap, study, Date.parse(now));
  assert.equal(schedule.goals[0].checks[0].due, due);
  const content = {
    index: {deep: [chapter]},
    projection: {chapterVersion: DEEP_VERSION, chapters: [chapter], sections: []},
  } as unknown as TodayContent;
  assert.equal(todayViewData({content, snapshot, now: new Date(now)}).nextReviewDue, Date.parse(due));
}

test('G.B2.26.o2: early visits train on familiar practice, leaving both new families for their dates', () => {
  const events = [answer([], 'practice.01', jan(1))];
  events.push(answer(events, 'control.02', jan(1)));
  assertDue(events, jan(1), jan(2));
  const draft = (day: number) => readPracticeDraft(null, chapter.id + '~retention~' + goal,
    chapter, 'retention', state(events).study, goal, Date.parse(jan(day)));
  assert.deepEqual(draft(2).ids, ['G.B2.26.retention.01']);
  events.push(answer(events, 'retention.01', jan(2)));
  assertDue(events, jan(2), jan(9));
  for (const day of [3, 4]) {
    const training = draft(day);
    assert.equal(training.mode, 'practice');
    assert.deepEqual(training.ids, ['G.B2.26.practice.01']);
    events.push(answer(events, 'practice.01', jan(day)));
    assertDue(events, jan(day), jan(9));
    assert.equal(progress(events).evidence.length, 2);
  }
  assert.deepEqual(draft(9).ids, ['G.B2.26.retention.06']);
  const next = chapter.exercises.find(item => item.id === draft(9).ids[0])!;
  assert.equal(retentionAccess(chapter, next, state(events).study, Date.parse(jan(9)) - 1).available, false);
  assert.equal(retentionAccess(chapter, next, state(events).study, Date.parse(jan(9))).available, true);
  events.push(answer(events, 'retention.06', jan(9)));
  assertDue(events, jan(9), jan(30));
  assert.deepEqual(draft(30).ids, ['G.B2.26.o2.recovery']);
  events.push(answer(events, 'o2.recovery', jan(30)));
  assertDue(events, jan(30), '2026-03-30T21:00:00.000Z');
});

test('a legacy short interval straddling UTC midnight is kept until the next due Bucharest check', () => {
  const old = [answer([], 'control.02', jan(1))];
  old.push(answer(old, 'retention.01', '2026-01-02T23:30:00Z'));
  old.push(answer(old, 'retention.06', '2026-01-03T00:30:00Z'));
  for (const event of old) delete event.payload.schedulePolicy;
  assertDue(old, jan(3), '2026-01-24T00:30:00.000Z');
  // Both historic successes were on 3 January locally. The third answer
  // therefore completes only the second Bucharest date, not maintenance.
  const next = answer(old, 'o2.recovery', jan(24));
  assertDue([...old, next], jan(24), jan(45));
});

test('stored grades and accelerated legacy intervals survive replay, including the cut-over to policy 2', () => {
  const old: LearningEvent[] = [];
  for (const [index, suffix] of ['control.02', 'retention.01', 'retention.06', 'o2.recovery'].entries()) {
    const event = answer(old, suffix, jan(index + 1));
    delete event.payload.schedulePolicy;
    Object.assign(event.payload, {answer: 'old key', canonical: 'saved grade', rules: 1});
    const stored = validateEvent(event, catalog, state(old), true);
    assert.deepEqual(stored, event);
    old.push(stored);
  }
  const firstThree = old.slice(0, 3);
  assertDue(firstThree, jan(3), jan(24));
  assert.equal(progress(firstThree).evidence.length, 3);
  assertDue(old, jan(4), '2026-03-04T22:00:00.000Z');
  assert.equal(progress(old).evidence.length, 4);
  const live = answer(firstThree, 'o2.recovery', jan(4));
  assert.deepEqual(validateEvent(live, catalog, state(firstThree), true), live);
  assertDue([...firstThree, live], jan(4), jan(24));
  assert.deepEqual(progress([...firstThree, live]).evidence, progress(firstThree).evidence);
  const earlyFailure = answer(old, 'retention.01', jan(28), true);
  const replay = validateEvent(earlyFailure, catalog, state(old), true);
  assert.equal(replay.payload.reassessment, true);
  assert.equal(replay.payload.novel, false);
  assertDue([...old, replay], jan(28), '2026-03-04T22:00:00.000Z');
  assert.equal(progress([...old, replay]).retained, true);
});

test('stale tab, late sync and duplicate delivery use the deadline at answer time, including failed answers', () => {
  const control = answer([], 'control.02', jan(1));
  const first = answer([control], 'retention.01', jan(2));
  const route = chapter.id + '~retention~' + goal;
  const saved = readPracticeDraft(null, route, chapter, 'retention', state([control]).study, goal, Date.parse(jan(3)));
  savePracticeDraft(null, route, saved);
  try {
    assert.equal(saved.mode, 'retention');
    const resumed = readPracticeDraft(null, route, chapter, 'retention', state([control, first]).study, goal, Date.parse(jan(3)));
    assert.equal(resumed.mode, 'practice');
  } finally {
    savePracticeDraft(null, route, {...saved, index: saved.ids.length});
  }
  for (const wrong of [false, true]) {
    const stale = answer([control], 'retention.06', jan(3), wrong);
    assert.equal(progress([control, stale]).evidence.length, 2);
    const merged = [control, stale, first, stale, first];
    assert.equal(state(merged).study.length, 3);
    assert.deepEqual(progress(merged).evidence, progress([control, first]).evidence);
    assertDue(merged, jan(4), jan(9));
    const late = answer(merged, 'o2.recovery', jan(12));
    assertDue([...merged, late], jan(12), jan(33));
  }
});

test('short intervals use elapsed time across both DST changes, maintenance starts at Bucharest midnight', () => {
  for (const [controlAt, firstAt, maintenanceAt] of [
    ['2026-03-28T22:30:00Z', '2026-03-29T22:30:00Z', '2026-06-25T21:00:00.000Z'],
    ['2026-10-24T21:30:00Z', '2026-10-25T21:30:00Z', '2027-01-20T22:00:00.000Z'],
  ]) {
    const events = [answer([], 'control.02', controlAt)];
    const first = Date.parse(firstAt);
    assert.equal(retentionReadyAt(chapter.id, goal, state(events).study), first);
    const at = (days: number, ms = 0) => new Date(first + days * DAY_MS + ms).toISOString();
    const early = answer(events, 'retention.01', at(0, -1));
    assert.equal(progress([...events, early]).retained, false);
    events.push(answer(events, 'retention.01', at(0)));
    events.push(answer(events, 'retention.06', at(7)));
    events.push(answer(events, 'o2.recovery', at(28)));
    assertDue(events, at(28), maintenanceAt);
  }
});

test('a late family exposure invalidates a stale reassessment without rewriting its grade', () => {
  const events = [answer([], 'control.02', jan(1))];
  events.push(answer(events, 'retention.01', jan(2)));
  const repeat = answer(events, 'retention.01', jan(23));
  assert.equal(repeat.payload.reassessment, true);
  assert.equal(progress([...events, repeat]).evidence.length, 3);
  const exposure = answer(events, 'retention.01', jan(6));
  const merged = [...events, repeat, exposure];
  assert.deepEqual(progress(merged).evidence, progress(events).evidence);
  assert.equal(state(merged).study.find(event => event.id === repeat.id)?.status, 'correct');
});

test('none of the 360 objectives offers a fresh second check on the following day', () => {
  let count = 0;
  for (const chapter of deepChapters) for (const {id} of chapter.objectives) {
    const history: StudyEvidence[] = [];
    for (const [index, mode] of ['control', 'retention'].entries()) {
      const item = chapter.exercises.find(e => e.objectiveId === id && e.mode === mode)!;
      const at = jan(index + 1);
      const payload = validateStudyPayload({
        action: 'attempt', chapterId: chapter.id, exerciseId: item.id, answer: item.answers[0],
      }, deepChapterMap, history, at);
      history.push({...payload, at, id: item.id} as StudyEvidence);
    }
    const early = practiceItems(chapter, 'retention', history, id, Date.parse(jan(3)));
    assert.ok(early.length && early.every(item => item.mode === 'practice'), id);
    assert.equal(practiceItems(chapter, 'retention', history, id, Date.parse(jan(9)))[0]?.mode, 'retention', id);
    count++;
  }
  assert.equal(count, 360);
});
