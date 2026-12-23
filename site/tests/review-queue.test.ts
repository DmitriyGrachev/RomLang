import assert from 'node:assert/strict';
import test from 'node:test';
import {deepChapterMap} from '../lib/course/deep.ts';
import type {ContentIndex, TodayProjection} from '../lib/course/content-client.ts';
import {nextStudyReview, objectiveProgress} from '../lib/course/deep-engine.ts';
import {bucharestDay} from '../lib/course/daily-event.ts';
import {DEEP_VERSION} from '../lib/course/deep-grading.ts';
import {studyDayStart} from '../lib/course/review-schedules.ts';
import type {DeepChapter, DeepExercise} from '../lib/course/deep-types.ts';
import {endingCardMap} from '../lib/course/ending-practice.ts';
import {isRetiredExercise} from '../lib/course/learner-path.ts';
import {practiceItems, readPracticeDraft, savePracticeDraft} from '../lib/course/practice-draft.ts';
import {createAccumulator, emptySnapshot, reduceEvents, validateEvent, type Catalog} from '../lib/course/records.ts';
import {
  buildDailyQueue, endingSource, historicalObjectiveSource, legacySource, maintenanceSteps, objectiveQueueSchedules, objectiveSource, wordSource,
  type ReviewItem, type ReviewKind, type ReviewSource,
} from '../lib/course/review-queue.ts';
import type {LearningEvent} from '../lib/course/types.ts';
import {loadProjectedReviewQueue, reviewCandidateChapterIds, reviewPortion, reviewQueueData, reviewTarget, todayReviewSummary} from '../lib/course/view-data/review.ts';

const objectiveId = 'G.A1.01.o1';
const exercises: DeepExercise[] = ['c1', 'c2', 'r1', 'r2', 'r3', 'r4', 'r5'].map(familyId => ({
  id: `G.A1.01.${familyId}`, familyId, objectiveId,
  mode: familyId.startsWith('c') ? 'control' : 'retention',
  kind: 'gap', prompt: 'Tu ___ aici.', answers: ['ești'], hint: 'fi', explanation: 'tu',
}));
const chapter = {
  id: 'G.A1.01', objectives: [{id: objectiveId, label: 'fi', skill: 'grammar'}], exercises,
} as DeepChapter;
const wordId = 'A1.d001';
const ending = endingCardMap.get('ending.verb.canta.1s')!;
const catalog = {
  exercises: new Map(), lessonIds: new Set(), wordIds: new Set([wordId]),
  missions: new Map(), lessonExercises: new Map(), studyChapters: new Map([[chapter.id, chapter]]),
  wordRecall: new Map([[wordId, {wordId, prompt: 'книга', answers: ['carte'], note: ''}]]),
} satisfies Catalog;
const sources = [wordSource, endingSource, objectiveSource];
const dayMs = 86_400_000;
const anchor = Date.parse('2026-01-30T12:00:00Z');
const atDay = (days: number) => new Date(anchor + days * dayMs).toISOString();
/** Cards come due at the start of the study day. */
const dayStart = (days: number) => new Date(studyDayStart(bucharestDay(atDay(days))!)).toISOString();

function seed(activeCatalog: Catalog = catalog) {
  const {snapshot, append} = createAccumulator(activeCatalog);
  const record = (type: LearningEvent['type'], at: string, payload: LearningEvent['payload']) => {
    append(validateEvent({id: `event.${snapshot.events.length}`, type, at, payload}, activeCatalog, snapshot));
  };
  const attempt = (family: string, days: number, answer = 'ești', assisted = false) => {
    record('study', atDay(days), {chapterId: chapter.id, action: 'attempt', exerciseId: `G.A1.01.${family}`, answer, assisted});
  };
  const completeShortCycle = () => {
    attempt('c1', -29);
    attempt('c2', -29);
    attempt('r1', -28);
    attempt('r2', -21);
    attempt('r3', 0);
  };
  return {snapshot, record, attempt, completeShortCycle};
}

function seedA0(chapterId = 'G.A0.01') {
  const chapter = deepChapterMap.get(chapterId)!;
  const goal = chapter.objectives[0].id;
  const exercises = chapter.exercises.filter(item => item.objectiveId === goal && !isRetiredExercise(item.id));
  const controls = exercises.filter(item => item.mode === 'control');
  const retention = exercises.filter(item => item.mode === 'retention');
  assert.equal(controls.length, 2);
  assert.equal(retention.length, 2);
  const delayed = retention.find(item => !item.recovery);
  const recovery = retention.find(item => item.recovery);
  assert.ok(delayed && recovery, goal);
  const activeCatalog = {...catalog, studyChapters: deepChapterMap};
  const {snapshot, record} = seed(activeCatalog);
  const attempt = (item: DeepExercise, days: number, answer = item.answers[0]) => {
    record('study', atDay(days), {chapterId: chapter.id, action: 'attempt', exerciseId: item.id, answer});
  };
  const help = (item: DeepExercise, days: number, chapterVersion?: string) => {
    record('study', atDay(days), {chapterId: chapter.id, action: 'help', targetId: item.id, chapterVersion});
  };
  const due = (days: number, accountScope?: string) => objectiveSource.items(snapshot, Date.parse(atDay(days)), activeCatalog, accountScope);
  return {chapter, goal, controls, delayed, recovery, snapshot, attempt, help, due, activeCatalog};
}

test('maintenance checks the retention exercise that objective practice will actually serve', t => {
  t.mock.timers.enable({apis: ['Date'], now: Date.parse(atDay(103))});
  const {chapter, goal, controls, delayed, recovery, snapshot, attempt, help, due} = seedA0();
  controls.forEach(item => attempt(item, -1));
  for (const days of [0, 21, 42]) attempt(delayed, days);
  help(recovery, 102);

  const selected = practiceItems(chapter, 'retention', snapshot.study, goal);
  assert.deepEqual(selected.map(item => item.id), [controls[0].id, delayed.id]);
  assert.equal(due(103)[0].exerciseId, selected[0].id);

  const before = objectiveProgress(chapter, snapshot.study)[0].evidence;
  attempt(recovery, 103);
  assert.equal(snapshot.study.at(-1)?.assisted, true);
  assert.deepEqual(objectiveProgress(chapter, snapshot.study)[0].evidence, before);
  const [review] = due(103);
  assert.equal(review.reason, 'maintenance');
  const served = practiceItems(chapter, 'retention', snapshot.study, goal);
  assert.equal(served[0].id, review.exerciseId);
  assert.deepEqual(served.map(item => item.id), [controls[0].id, delayed.id]);
  served.forEach(item => attempt(item, 103));
  assert.equal(objectiveProgress(chapter, snapshot.study)[0].evidence.length, before.length + 2);
  assert.deepEqual(due(103), []);
});

test('a hint from an older chapter version still blocks credit for a fresh exercise', t => {
  t.mock.timers.enable({apis: ['Date'], now: Date.parse(atDay(0))});
  const {chapter, goal, controls, delayed, recovery, snapshot, attempt, help, due} = seedA0();
  controls.forEach(item => attempt(item, -1));
  help(delayed, 0, '2.0.0');

  assert.equal(practiceItems(chapter, 'retention', snapshot.study, goal)[0].id, recovery.id);
  assert.equal(due(0)[0].exerciseId, recovery.id);
  attempt(delayed, 0);
  assert.equal(snapshot.study.at(-1)?.assisted, true);
  assert.equal(objectiveProgress(chapter, snapshot.study)[0].retained, false);
  assert.equal(due(0)[0].exerciseId, recovery.id);
});

test('a failed control retry keeps its deadline when the retention alternative cannot earn credit', t => {
  t.mock.timers.enable({apis: ['Date'], now: Date.parse(atDay(30))});
  const {chapter, goal, controls, delayed, recovery, snapshot, attempt, help, due} = seedA0();
  const [correct, failed] = controls;
  attempt(correct, 0);
  attempt(failed, 0, 'greșit');
  assert.equal(due(1)[0].exerciseId, delayed.id);
  help(delayed, 0);
  help(recovery, 0, '2.0.0');

  const [review] = due(30);
  assert.equal(review?.exerciseId, correct.id);
  assert.equal(review.reason, 'failed-recently');
  assert.equal(review.due, atDay(0));
  assert.equal(review.overdueDays, 30);
  assert.deepEqual(due(20), []);
  assert.equal(nextStudyReview(chapter.id, snapshot.study, chapter), atDay(21));

  const served = practiceItems(chapter, 'control', snapshot.study, goal);
  assert.deepEqual(served.map(item => item.id), [correct.id, failed.id]);
  served.forEach(item => attempt(item, 30));
  assert.equal(objectiveProgress(chapter, snapshot.study)[0].evidence.at(-1)?.exerciseId, failed.id);
  assert.equal(objectiveProgress(chapter, snapshot.study)[0].evidence.at(-1)?.reassessment, true);
});

test('retention review keeps the control warm-up needed to restore independence and retention', t => {
  t.mock.timers.enable({apis: ['Date'], now: Date.parse(atDay(40))});
  const {chapter, goal, controls, delayed, recovery, snapshot, attempt, due} = seedA0();
  attempt(controls[0], 0);
  attempt(controls[1], 0, 'greșit');
  attempt(delayed, 1, 'greșit');
  attempt(recovery, 2, 'greșit');

  const progress = () => objectiveProgress(chapter, snapshot.study)[0];
  assert.equal(progress().independent, false);
  assert.equal(progress().retained, false);
  const [review] = due(40);
  assert.equal(review.route, `${chapter.id}~retention~${goal}`);
  const served = readPracticeDraft(null, review.route!, chapter, 'retention', snapshot.study, goal);
  assert.deepEqual(served.ids, [controls[0].id, delayed.id]);
  assert.equal(review.exerciseId, served.ids[served.index]);

  attempt(controls[0], 40);
  assert.equal(progress().independent, false);
  attempt(delayed, 40);
  assert.equal(progress().independent, true);
  assert.equal(progress().retained, true);
  assert.deepEqual(progress().evidence.slice(-2).map(e => e.exerciseId), served.ids);
});

test('P2-4: the control route starts with the fresh second exercise that can earn credit', () => {
  const {chapter, goal, controls, snapshot, attempt, due} = seedA0();
  attempt(controls[0], 0, 'greșit');
  const [review] = due(1);
  const served = readPracticeDraft(null, review.route!, chapter, 'control', snapshot.study, goal);
  assert.deepEqual(served.ids, [controls[1].id, controls[0].id]);
  assert.equal(review.exerciseId, controls[1].id);
  attempt(controls[1], 1);
  assert.deepEqual(objectiveProgress(chapter, snapshot.study)[0].evidence.map(e => e.exerciseId), controls.map(item => item.id));
});

test('an accepted retention failure 30 seconds ahead still selects recovery in both entry points', t => {
  const now = Date.parse(atDay(3));
  t.mock.timers.enable({apis: ['Date'], now});
  const {chapter, goal, controls, delayed, recovery, snapshot, attempt, due} = seedA0();
  controls.forEach(item => attempt(item, 0));
  attempt(delayed, 3 + 30_000 / dayMs, 'greșit');
  assert.equal(Date.parse(snapshot.study.at(-1)!.at), now + 30_000);

  const [review] = due(3);
  const served = readPracticeDraft(null, review.route!, chapter, 'retention', snapshot.study, goal);
  assert.deepEqual(served.ids, [recovery.id]);
  assert.equal(review.exerciseId, recovery.id);
  assert.equal(review.reason, 'failed-recently');
  attempt(recovery, 3);
  assert.ok(objectiveProgress(chapter, snapshot.study)[0].evidence.some(e => e === snapshot.study.at(-1)));
});

test('an accepted retention success 30 seconds ahead retires the deadline immediately', t => {
  const now = Date.parse(atDay(3));
  t.mock.timers.enable({apis: ['Date'], now});
  const {goal, controls, delayed, snapshot, attempt, due} = seedA0();
  controls.forEach(item => attempt(item, 0));
  attempt(delayed, 3 + 30_000 / dayMs);
  assert.equal(Date.parse(snapshot.study.at(-1)!.at), now + 30_000);
  assert.deepEqual(due(3).filter(item => item.refId === goal || item.key.includes(goal)), []);
  assert.deepEqual(due(3 + 31_000 / dayMs).filter(item => item.refId === goal || item.key.includes(goal)), []);
});

test('a saved retention draft preserves the original answer while the queue opens the assigned exercise', t => {
  t.mock.timers.enable({apis: ['Date'], now: Date.parse(atDay(103))});
  const storage = new Map<string, string>();
  const priorWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', {configurable: true, value: {sessionStorage: {
    getItem: (key: string) => storage.get(key),
    setItem: (key: string, value: string) => storage.set(key, value),
  }}});
  t.after(() => {
    if (priorWindow) Object.defineProperty(globalThis, 'window', priorWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  });

  const {chapter, goal, controls, delayed, recovery, snapshot, attempt, due, activeCatalog} = seedA0();
  const accountScope = 'a'.repeat(64);
  const route = `${chapter.id}~retention~${goal}`;
  const read = () => readPracticeDraft(accountScope, route, chapter, 'retention', snapshot.study, goal);
  controls.forEach(item => attempt(item, -1));
  const saved = read();
  assert.deepEqual(saved.ids, [delayed.id]);
  savePracticeDraft(accountScope, route, saved);
  for (const days of [0, 21, 42, 101]) attempt(delayed, days);

  assert.equal(due(103)[0].exerciseId, recovery.id);
  // An empty stale draft yields to a creditable candidate. An actual unsent
  // answer must remain resumable and cannot be simulated as a different task.
  assert.deepEqual(read().ids, [recovery.id]);
  saved.answer = 'răspuns';
  savePracticeDraft(accountScope, route, saved);
  const assigned = read();
  assert.deepEqual(assigned.ids, [recovery.id]);
  assert.equal(assigned.answer, '');
  assert.equal(assigned.inputs?.[0].id, delayed.id);
  assert.equal(assigned.inputs?.[0].answer, saved.answer);
  assert.equal(buildDailyQueue([objectiveSource], snapshot, activeCatalog, Date.now(), 1, accountScope).items[0].exerciseId, recovery.id);
  const before = objectiveProgress(chapter, snapshot.study)[0].evidence;
  attempt(delayed, 103);
  assert.deepEqual(objectiveProgress(chapter, snapshot.study)[0].evidence, before);
  assert.equal(due(103, accountScope)[0].exerciseId, recovery.id);

  storage.clear();
  const [review] = due(103, accountScope);
  assert.equal(review.route, route);
  assert.equal(review.exerciseId, read().ids[0]);
  assert.equal(review.exerciseId, recovery.id);
});

test('word and ending adapters reuse projected due instants for validated card histories', () => {
  const {snapshot, record} = seed();
  for (const days of [-28, -27, -24, -17, -3, 27]) {
    record('wordReview', atDay(days), {wordId, mode: 'recognition', recalled: true});
    record('endingReview', atDay(days), {cardId: ending.id, answer: ending.answers[0]});
  }
  record('wordReview', atDay(27), {wordId, mode: 'recall', answer: 'bilet'});
  const customId = 'custom.personal:card';
  record('customCard', atDay(27), {cardId: customId, action: 'upsert', ro: 'carte', ru: 'книга'});
  record('wordReview', atDay(27), {wordId: customId, mode: 'recognition', recalled: false});
  const now = Date.parse(atDay(57));
  const words = wordSource.items(snapshot, now, catalog);
  assert.deepEqual(words.map(({key, refId, due, reason}) => ({key, refId, due, reason})), [
    // The recognition answer of the same moment helps until the next study day.
    {key: `word:${wordId}:recall`, refId: wordId, due: dayStart(28), reason: 'failed-recently'},
    {key: `word:${customId}:recognition`, refId: customId, due: atDay(27), reason: 'failed-recently'},
  ]);
  const [item] = endingSource.items(snapshot, now, catalog);
  assert.equal(item.due, snapshot.endingReviews[ending.id].due);
  assert.equal(item.due, dayStart(57));
  assert.deepEqual(endingSource.items(snapshot, Date.parse(dayStart(57)) - 1, catalog), []);
  assert.deepEqual(wordSource.items(snapshot, now - 1, catalog).map(item => item.reason), ['failed-recently', 'failed-recently']);
  record('customCard', atDay(58), {cardId: customId, action: 'delete'});
  assert.equal(wordSource.items(snapshot, Date.parse(atDay(58)), catalog).some(item => item.refId === customId), false);
});

test('objective adapter shares the existing short schedule, including familiar task cooldowns', () => {
  const {snapshot, attempt} = seed();
  function assertLegacyDue() {
    const due = nextStudyReview(chapter.id, snapshot.study, chapter)!;
    assert.ok(due);
    assert.deepEqual(objectiveSource.items(snapshot, Date.parse(due) - 1, catalog), []);
    const [item] = objectiveSource.items(snapshot, Date.parse(due), catalog);
    assert.equal(item.due, due);
    assert.equal(item.refId, objectiveId);
  }
  attempt('c1', -29);
  assertLegacyDue();
  attempt('c2', -29);
  attempt('r1', -28);
  assert.equal(objectiveProgress(chapter, snapshot.study)[0].retained, true);
  assertLegacyDue();
  attempt('r2', -21);
  assertLegacyDue();

  // With only two retention tasks, a fresh check must wait for one to cool down.
  const smallChapter = {...chapter, exercises: exercises.slice(0, 4)};
  const smallCatalog = {...catalog, studyChapters: new Map([[chapter.id, smallChapter]])};
  const due = nextStudyReview(chapter.id, snapshot.study, smallChapter)!;
  assert.equal(objectiveSource.items(snapshot, Date.parse(due), smallCatalog)[0].due, due);
});

test('assisted corrections keep word and ending failures at the front of the queue after replay', () => {
  const {snapshot, record} = seed();
  record('wordReview', atDay(0), {wordId, mode: 'recall', answer: 'bilet'});
  record('endingReview', atDay(0), {cardId: ending.id, answer: 'bilet'});
  record('wordReview', atDay(1), {wordId, mode: 'recall', answer: 'carte', assisted: true});
  record('endingReview', atDay(1), {cardId: ending.id, answer: ending.answers[0], assisted: true});

  const now = Date.parse(atDay(2));
  const replay = reduceEvents(snapshot.events, catalog);
  const results = (state: typeof snapshot) => buildDailyQueue(sources, state, catalog, now, 1).items;
  assert.deepEqual(results(replay), results(snapshot));
  assert.deepEqual(results(replay).map(({refId, due, reason}) => ({refId, due, reason})), [
    {refId: wordId, due: dayStart(2), reason: 'failed-recently'},
    {refId: ending.id, due: dayStart(2), reason: 'failed-recently'},
  ]);

  record('wordReview', atDay(2), {wordId, mode: 'recall', answer: 'carte'});
  record('endingReview', atDay(2), {cardId: ending.id, answer: ending.answers[0]});
  const later = Date.parse(atDay(3));
  assert.equal(wordSource.items(snapshot, later, catalog)[0].reason, 'due');
  assert.equal(endingSource.items(snapshot, later, catalog)[0].reason, 'due');
});

test('an independent success before the deadline leaves word and ending failures in the queue', () => {
  const {snapshot, record} = seed();
  const review = (days: number, correct: boolean, assisted = false) => {
    record('wordReview', atDay(days), {wordId, mode: 'recall', answer: correct ? 'carte' : 'bilet', assisted});
    record('endingReview', atDay(days), {cardId: ending.id, answer: correct ? ending.answers[0] : 'bilet', assisted});
  };
  review(0, false);
  review(1, true, true);
  review(1.3, true);

  const replay = reduceEvents(snapshot.events, catalog);
  const states = [replay.wordReviews[`${wordId}:recall`], replay.endingReviews[ending.id]];
  // The last practice was at 21:12, so the card waits eight hours instead of coming back at midnight.
  const rested = new Date(Date.parse(atDay(1.3)) + 8 * 3_600_000).toISOString();
  assert.ok(rested > dayStart(2) && rested < atDay(2));
  for (const state of states) {
    assert.equal(state.due, rested);
    assert.equal(state.streak, 0);
    assert.equal(state.attempts, 3);
    assert.deepEqual(state.lastIndependentCheck, {at: atDay(0), correct: false});
  }
  const [word, endingItem] = [wordSource, endingSource].map(source => source.items(replay, Date.parse(atDay(2)), catalog)[0]);
  assert.equal(word.reason, 'failed-recently');
  assert.equal(endingItem.reason, 'failed-recently');

  review(2, true);
  assert.equal(snapshot.wordReviews[`${wordId}:recall`].streak, 1);
  assert.equal(snapshot.endingReviews[ending.id].streak, 1);
  assert.equal(wordSource.items(snapshot, Date.parse(atDay(3)), catalog)[0].reason, 'due');
  assert.equal(endingSource.items(snapshot, Date.parse(atDay(3)), catalog)[0].reason, 'due');
});

test('maintenance returns at +60, +120, +240 and +480 Bucharest days', t => {
  t.mock.timers.enable({apis: ['Date'], now: Date.parse(atDay(480))});
  const {snapshot, attempt, completeShortCycle} = seed();
  completeShortCycle();
  const offsets = [...maintenanceSteps, 480];
  const dates = [
    '2026-03-30T21:00:00.000Z', '2026-05-29T21:00:00.000Z',
    '2026-09-26T21:00:00.000Z', '2027-05-24T21:00:00.000Z',
  ];
  // An eligible check before the first maintenance day leaves its deadline in place.
  attempt('r4', 50);
  for (const [index, days] of offsets.entries()) {
    const now = Date.parse(dates[index]);
    assert.deepEqual(objectiveSource.items(snapshot, now - 1, catalog), []);
    const [item] = objectiveSource.items(snapshot, now, catalog);
    assert.equal(item.reason, 'maintenance');
    assert.equal(item.due, dates[index]);
    assert.equal(item.overdueDays, 0);
    attempt(index === 0 ? 'r5' : 'r1', days);
    assert.deepEqual(objectiveSource.items(snapshot, Date.parse(atDay(days)), catalog), []);
  }
});

test('maintenance waits for familiar tasks after hints and keeps the original deadline', () => {
  const {snapshot, record, completeShortCycle} = seed();
  completeShortCycle();
  const smallChapter = {...chapter, exercises: exercises.slice(0, 5)};
  const smallCatalog = {...catalog, studyChapters: new Map([[chapter.id, smallChapter]])};
  for (const item of smallChapter.exercises) {
    record('study', '2026-03-30T10:00:00.000Z', {chapterId: chapter.id, action: 'help', targetId: item.id});
  }
  const due = '2026-03-30T21:00:00.000Z';
  const eligibleAt = Date.parse('2026-04-20T10:00:00.000Z');
  const projection = {wordIds: [], chapters: [project(smallChapter)]} as unknown as TodayProjection;
  const index = {lessonExercises: {}, fragmentOwners: {exerciseBundles: {}}} as unknown as ContentIndex;
  const queue = reviewQueueData({
    projection, index, chapters: smallCatalog.studyChapters, snapshot, now: Date.parse(due) - 1,
  });
  assert.equal(queue.nextDue, eligibleAt);
  assert.deepEqual(objectiveSource.items(snapshot, Date.parse(due), smallCatalog), []);
  assert.deepEqual(objectiveSource.items(snapshot, eligibleAt - 1, smallCatalog), []);
  const [item] = objectiveSource.items(snapshot, eligibleAt, smallCatalog);
  assert.equal(item.due, due);
  assert.equal(item.overdueDays, 20);
});

test('legacy maintenance starts after three credited Bucharest days crossing UTC midnight', () => {
  const {snapshot, record, attempt} = seed();
  attempt('c1', -29);
  attempt('c2', -29);
  for (const event of snapshot.study) delete event.schedulePolicy;
  const check = (family: string, at: string) => {
    record('study', at, {
      chapterId: chapter.id, action: 'attempt', exerciseId: `${chapter.id}.${family}`, answer: exercises[0].answers[0],
    });
    // The historical checks were less than seven days apart, which only v1 credited.
    delete snapshot.study.at(-1)!.schedulePolicy;
  };
  check('r1', '2026-01-03T12:00:00Z');
  check('r2', '2026-01-04T23:30:00Z');
  check('r3', '2026-01-05T00:30:00Z');
  assert.equal(objectiveProgress(chapter, snapshot.study)[0].retained, true);
  const [shortReview] = objectiveSource.items(snapshot, Date.parse('2026-01-26T00:30:00Z'), catalog);
  assert.equal(shortReview.reason, 'due');

  check('r4', '2026-01-06T00:30:00Z');
  const [maintenance] = objectiveSource.items(snapshot, Date.parse('2026-03-06T22:00:00Z'), catalog);
  assert.equal(maintenance.reason, 'maintenance');
  assert.equal(maintenance.due, '2026-03-06T22:00:00.000Z');
});

test('an overdue maintenance item persists until an eligible success or a failure', () => {
  const {snapshot, attempt, completeShortCycle} = seed();
  completeShortCycle();
  attempt('r4', 60, 'ești', true);
  const [late] = objectiveSource.items(snapshot, Date.parse(atDay(150)), catalog);
  assert.equal(late.reason, 'maintenance');
  assert.equal(late.overdueDays, 90);
  attempt('r5', 150);
  assert.deepEqual(objectiveSource.items(snapshot, Date.parse(atDay(150)), catalog), []);
  attempt('r1', 240, 'suntem');
  assert.equal(objectiveProgress(chapter, snapshot.study)[0].retained, false);
  const now = Date.parse(atDay(240));
  const [retry] = objectiveSource.items(snapshot, now, catalog);
  assert.equal(retry.reason, 'failed-recently');
  assert.equal(retry.due, nextStudyReview(chapter.id, snapshot.study, chapter));
});

function item(kind: ReviewKind, refId: string, estSeconds: number, overdueDays = 0, reason: ReviewItem['reason'] = 'due'): ReviewItem {
  return {key: `${kind}:${refId}`, kind, refId, due: atDay(-overdueDays), overdueDays, estSeconds, reason};
}

function queue(items: ReviewItem[], minutes: number) {
  const kinds: ReviewKind[] = ['word', 'ending', 'objective'];
  const sources: ReviewSource[] = kinds.map(kind => ({kind, items: () => items.filter(item => item.kind === kind)}));
  return buildDailyQueue(sources, emptySnapshot(), catalog, anchor, minutes);
}

test('queue prioritizes failures, overdue days, then shorter items and stops at the budget', () => {
  const failed = item('objective', 'failed', 40, 0, 'failed-recently');
  const short = item('ending', 'short', 20, 5);
  const long = item('word', 'long', 30, 5);
  const yesterday = item('word', 'yesterday', 5, 1);
  const future = item('word', 'early', 5, -1);
  const items = [yesterday, long, future, short, failed];
  assert.deepEqual(queue(items, 1), {items: [failed, short], totalDue: 4, minutes: 1});
  assert.deepEqual(queue(items, 0), {items: [failed], totalDue: 4, minutes: 40 / 60});
  assert.deepEqual(queue(items, 10).items, [failed, short, long, yesterday]);
});

test('queue switches kind after five and leaves overflow due when only one kind remains', () => {
  const words = Array.from({length: 11}, (_, i) => item('word', `${i}`, 10, 11 - i));
  const ending = item('ending', 'switch', 20);
  assert.deepEqual(queue([...words, ending], 10).items, [...words.slice(0, 5), ending, ...words.slice(5, 10)]);
  assert.equal(queue([...words, ending], 10).totalDue, 12);
  assert.deepEqual(queue(words, 10).items, words.slice(0, 5));
});

test('at equal priority the queue changes kind before choosing by duration', () => {
  const first = item('word', 'first', 5);
  const second = item('word', 'second', 10);
  const ending = item('ending', 'switch', 20);
  assert.deepEqual(queue([second, ending, first], 10).items, [first, ending, second]);
});

test('overdue days advance at Bucharest midnight even on a 23-hour day', () => {
  const {snapshot, record} = seed();
  const midnight = '2026-03-28T22:00:00.000Z';
  record('wordReview', midnight, {wordId, mode: 'recognition', recalled: false});
  const nextMidnight = Date.parse('2026-03-29T21:00:00Z');
  assert.equal(wordSource.items(snapshot, nextMidnight - 1, catalog)[0].overdueDays, 0);
  assert.equal(wordSource.items(snapshot, nextMidnight, catalog)[0].overdueDays, 1);
});

test('empty state contributes zero items, backlog and minutes', () => {
  assert.deepEqual(buildDailyQueue(sources, emptySnapshot(), catalog, anchor, 10), {items: [], totalDue: 0, minutes: 0});
});

test('objective review scans 20,000 study events without revisiting other chapters', () => {
  const {snapshot, attempt} = seed();
  attempt('c1', -29);
  const [example] = snapshot.study;
  const chapters = Array.from({length: 120}, (_, i) => {
    const id = `chapter.${i}`;
    const goal = `${id}.o1`;
    return {
      ...chapter, id,
      objectives: [{...chapter.objectives[0], id: goal}],
      exercises: exercises.map(item => ({...item, id: `${id}.${item.familyId}`, objectiveId: goal})),
    };
  });
  const largeCatalog = {...catalog, studyChapters: new Map(chapters.map(entry => [entry.id, entry]))};
  let chapterReads = 0;
  snapshot.study = Array.from({length: 20_000}, (_, i) => {
    const {id, objectives, exercises} = chapters[i % chapters.length];
    return {
      ...example, id: `study.${i}`, action: i < chapters.length ? 'attempt' : 'view',
      objectiveId: objectives[0].id, exerciseId: exercises[0].id,
      get chapterId() { chapterReads++; return id; },
    };
  });
  const started = performance.now();
  const items = objectiveSource.items(snapshot, anchor, largeCatalog);
  const elapsed = performance.now() - started;
  assert.equal(items.length, chapters.length);
  assert.ok(chapterReads <= 3 * snapshot.study.length, `${chapterReads} chapter reads`);
  assert.ok(elapsed < 750, `objective review took ${elapsed.toFixed(1)} ms`);
});

function project(chapter: DeepChapter) {
  return {
    id: chapter.id,
    objectives: chapter.objectives.map(({id, label}) => ({id, label})),
    exercises: chapter.exercises.map(({id, mode, objectiveId, familyId, practiceRevision, sinceSchedulePolicy}) =>
      ({id, mode, objectiveId, familyId, practiceRevision, sinceSchedulePolicy})),
  };
}

test('D3: прежняя очередь G.A0.01 доступна вручную с новой отсрочкой и не попадает в «Сегодня»', async () => {
  const {chapter, goal, activeCatalog} = seedA0();
  const snapshot = reduceEvents([{
    id: 'v17-control', type: 'study', at: atDay(-1),
    payload: {
      chapterId: chapter.id, chapterVersion: DEEP_VERSION, action: 'attempt', skill: 'reading',
      objectiveId: goal, exerciseId: 'G.A0.01.control.01', familyId: 'G.A0.01.restructure-1',
      mode: 'control', answer: 'Maria este aici', status: 'correct', novel: true, assisted: false,
    },
  }], activeCatalog);
  const previous = {...chapter, exercises: chapter.exercises.filter(item => (item.sinceSchedulePolicy ?? 1) < 5)};
  const historical = historicalObjectiveSource.items(snapshot, anchor, {
    ...catalog, studyChapters: new Map([[chapter.id, previous]]),
  });
  assert.deepEqual(historical.map(item => item.exerciseId), ['G.A0.01.retention.01']);
  const manual = objectiveSource.items(snapshot, anchor, activeCatalog);
  assert.deepEqual(manual, [{...historical[0], exerciseId: 'G.A0.01.retention.acasa'}]);
  assert.equal(manual[0].due, atDay(0));
  assert.equal(manual[0].route, 'G.A0.01~retention~G.A0.01.o1');
  const draft = readPracticeDraft(null, manual[0].route, chapter, 'retention', snapshot.study, goal, anchor);
  assert.deepEqual(draft.ids, [manual[0].exerciseId]);

  const required = seedA0('G.A0.09');
  required.attempt(required.controls[0], -1);
  const projection: TodayProjection = {
    wordIds: [], chapterVersion: DEEP_VERSION, academy: [], life: [], sections: [],
    chapters: [required.chapter, chapter].map((item, order) => ({
      ...item, ...project(item), order, sectionId: item.strand,
    })),
  };
  const index = {lessonExercises: {}, fragmentOwners: {exerciseBundles: {}}} as ContentIndex;
  const input = {index, projection, snapshot, now: anchor};
  const chapters = new Map([[chapter.id, chapter], [required.chapter.id, required.chapter]]);
  assert.equal(reviewQueueData({...input, chapters, now: anchor - 1}).nextDue, Infinity);
  assert.deepEqual(reviewQueueData({...input, chapters}).dueItems, []);
  const loaded = await loadProjectedReviewQueue(input, async id => assert.fail('Загрузка факультатива ' + id));
  assert.equal(loaded.data.totalDue, 0);
  assert.equal(loaded.data.objectiveDates.has(goal), false);

  const mixed = {...snapshot, study: [...snapshot.study, ...required.snapshot.study]};
  const automatic = reviewQueueData({...input, chapters, snapshot: mixed});
  assert.deepEqual(automatic.dueItems.map(item => item.exerciseId), [required.delayed.id]);
  assert.equal(automatic.breakdown.objective, 1);
});

test('Review projection includes actual maintenance and retention-fallback chapters', t => {
  const now = Date.parse(atDay(103));
  t.mock.timers.enable({apis: ['Date'], now});
  const maintenance = seed();
  maintenance.completeShortCycle();
  const fallback = seedA0('G.A0.09');
  fallback.attempt(fallback.controls[0], 102);
  fallback.attempt(fallback.controls[1], 102, 'greșit');
  const snapshot = {...emptySnapshot(), study: [...maintenance.snapshot.study, ...fallback.snapshot.study]};
  const studyChapters = new Map([[chapter.id, chapter], [fallback.chapter.id, fallback.chapter]]);
  const projections = [...studyChapters.values()].map(project);
  const actual = objectiveSource.items(snapshot, now, {...catalog, studyChapters});
  assert.deepEqual(actual.map(item => item.reason), ['maintenance', 'failed-recently']);
  assert.equal(actual[1].route, `${fallback.chapter.id}~retention~${fallback.goal}`);
  assert.deepEqual(objectiveQueueSchedules(studyChapters, snapshot.study, now)[1].goals[0].checks.map(check => check.mode),
    ['retention', 'control']);
  assert.deepEqual(new Set(reviewCandidateChapterIds(projections, snapshot.study, now)),
    new Set(actual.map(item => item.route!.split('~')[0])));
  assert.deepEqual(reviewCandidateChapterIds(projections, maintenance.snapshot.study, Date.parse(atDay(50))), []);
});

test('Review projection keeps an accepted future-dated failure and can include blocked chapters', t => {
  const now = Date.parse(atDay(3));
  t.mock.timers.enable({apis: ['Date'], now});
  const {chapter, controls, delayed, recovery, snapshot, attempt, help, due} = seedA0('G.A0.09');
  controls.forEach(item => attempt(item, 0));
  attempt(delayed, 3 + 30_000 / dayMs, 'greșit');
  const candidates = () => reviewCandidateChapterIds([project(chapter)], snapshot.study, now);
  assert.equal(due(3)[0].exerciseId, recovery.id);
  assert.deepEqual(candidates(), [chapter.id]);
  help(recovery, 3);
  assert.deepEqual(due(3), []);
  assert.deepEqual(candidates(), [chapter.id]);
});

test('Review breakdown includes all due kinds and preserves the legacy exercise count', () => {
  const {snapshot, record, attempt} = seed();
  attempt('c1', -3);
  record('wordReview', atDay(-3), {wordId, mode: 'recognition', recalled: true});
  record('wordReview', atDay(-3), {wordId, mode: 'recall', answer: 'carte'});
  record('endingReview', atDay(-3), {cardId: ending.id, answer: ending.answers[0]});
  for (const id of ['lesson', 'future', 'bank', 'unknown', 'official']) {
    snapshot.reviews[id] = {due: atDay(id === 'future' ? 3 : -1), streak: 0};
  }
  const projection = {wordIds: [wordId], chapters: [project(chapter)]} as TodayProjection;
  const index = {
    lessonExercises: {lessonId: ['lesson', 'future']},
    fragmentOwners: {exerciseBundles: {
      lesson: ['lesson', 'lessonId'], future: ['lesson', 'lessonId'],
      bank: ['lesson', 'checkpoint'], official: ['exam', 'official'],
    }},
  } as unknown as ContentIndex;
  const data = reviewQueueData({projection, index, chapters: catalog.studyChapters, snapshot, now: anchor});
  assert.deepEqual(data.breakdown, {word: 1, ending: 1, objective: 1, legacy: 1});
  assert.equal(data.totalDue, 4);
  assert.equal(data.legacyCount, 1);
  assert.equal(data.nextDue, Date.parse(atDay(3)));
  // The queue item is the exercise todayReviewSummary counts, scheduled like any other item.
  const legacyItem = data.dueItems.find(item => item.kind === 'legacy')!;
  assert.deepEqual([legacyItem.key, legacyItem.refId, legacyItem.reason, legacyItem.estSeconds, legacyItem.due],
    ['legacy:lesson', 'lesson', 'due', 30, atDay(-1)]);
  assert.equal(data.legacyCount, todayReviewSummary(index, snapshot, new Date(anchor)).count);
});

test('legacy exercises are queue items: same set as the Today count, failed ones first, budgeted like the rest', () => {
  const {snapshot} = seed();
  snapshot.reviews.a = {due: atDay(-2), streak: 0};
  snapshot.reviews.b = {due: atDay(-1), streak: 0};
  snapshot.reviews.later = {due: atDay(1), streak: 1};
  snapshot.reviews.bankUnused = {due: atDay(-1), streak: 0};
  snapshot.reviews.gone = {due: atDay(-1), streak: 0};
  snapshot.attempts.b = [{exerciseId: 'b', answer: 'x', correct: false, spelling: false, assisted: false, at: atDay(-1), tag: 't', skill: 's'}];
  const legacy = {
    exercises: new Map<string, unknown>([['a', 1], ['b', 1], ['later', 1], ['bankUnused', 1]]),
    bankIds: new Set(['bankUnused']),
  };
  const items = legacySource.items(snapshot, anchor, {wordIds: new Set(), legacy});
  assert.deepEqual(items.map(item => [item.key, item.reason]), [['legacy:a', 'due'], ['legacy:b', 'failed-recently']]);
  assert.equal(items.every(item => item.estSeconds === 30 && item.kind === 'legacy' && !item.route), true);
  assert.deepEqual(legacySource.items(snapshot, anchor, {wordIds: new Set()}), []);
  const portion = reviewPortion(items, anchor);
  assert.deepEqual(portion.items.map(item => item.key), ['legacy:b', 'legacy:a']);
  assert.equal(portion.minutes, 1);
  // Like every kind, a run of legacy items is capped at five in a row and takes part in the 15 minute budget.
  const many = [
    ...Array.from({length: 40}, (_, id) => item('legacy', `x${id}`, 30)),
    ...Array.from({length: 40}, (_, id) => item('word', `w${id}`, 20)),
  ];
  const mixed = reviewPortion(many, anchor);
  assert.equal(mixed.minutes, 15);
  assert.equal(mixed.totalDue, 80);
  assert.ok(mixed.items.some(entry => entry.kind === 'legacy') && mixed.items.some(entry => entry.kind === 'word'));
  assert.equal(mixed.remaining, 80 - mixed.items.length);
  assert.equal(reviewPortion(many.slice(0, 40), anchor).items.length, 5);
  assert.deepEqual(reviewTarget('legacy:a'), {kind: 'legacy', refId: 'a'});
  assert.equal(reviewTarget('legacy:'), undefined);
});

test('Review portions keep the 15 minute budget and leave only unseen cards for Ещё N', () => {
  const items = Array.from({length: 12}, (_, id) => [
    item('objective', `rule-${id}`, 60, 1), item('ending', `ending-${id}`, 20), item('word', `word-${id}`, 20),
  ]).flat();
  const first = reviewPortion(items, anchor);
  const second = reviewPortion(items, anchor, first.items.map(item => item.key));
  assert.equal(first.minutes, 15);
  assert.equal(first.totalDue, items.length);
  assert.equal(first.remaining, second.totalDue);
  assert.equal(second.remaining, 0);
  assert.equal(new Set([...first.items, ...second.items].map(item => item.key)).size, items.length);
  const words = items.filter(item => item.kind === 'word');
  assert.equal(reviewPortion(words, anchor).remaining, 7);
  assert.equal(reviewPortion(words, anchor, words.slice(0, 5).map(item => item.key)).remaining, 2);
});
