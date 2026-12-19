import assert from 'node:assert/strict';
import test from 'node:test';
import {GRADING_RULES} from '../lib/course/grading-rules.ts';
import {deepChapterMap, deepChapters, deepCounts} from '../lib/course/deep.ts';
import {DEEP_VERSION} from '../lib/course/deep-grading.ts';
import {objectiveProgress, objectiveReviewSchedules, retentionAccess, retentionReadyAt, retentionSeries, nextStudyReview} from '../lib/course/deep-progress.ts';
import type {DeepChapter, DeepExercise, StudyEvidence} from '../lib/course/deep-types.ts';
import {buildCoverage} from '../lib/course/coverage.ts';
import {isRetiredExercise} from '../lib/course/learner-path.ts';
import {chapterDisplayStatus, completedChapterCount} from '../lib/course/next-action.ts';
import {importEvents, eventsByIds} from '../lib/course/learning-io.ts';
import {MemoryLearningStore} from '../lib/course/learning-store.ts';
import {postEventsV2} from '../lib/course/learning-sync-v2.ts';
import {studyContactTime} from '../lib/course/learning-event.ts';
import {validateIncomingEvent} from '../lib/course/learning-errors.ts';
import {buildLessonSteps, lessonPracticePayload} from '../lib/course/lesson-steps.ts';
import {changePracticeItem, insertPracticeLetter, preparePracticeAttempt, practiceSelection, readPracticeDraft, savePracticeDraft} from '../lib/course/practice-draft.ts';
import {emptySnapshot, validateEvent} from '../lib/course/record-engine.ts';
import {reduceEvents, withGradingData} from '../lib/course/records.ts';
import {objectiveQueueSchedules, objectiveSource} from '../lib/course/review-queue.ts';
import type {LearningEvent} from '../lib/course/types.ts';
import {todayViewData} from '../lib/course/view-data/today.ts';
import type {TodayContent} from '../lib/course/view-data/today-content.ts';
import * as legacy from './fixtures/retention-9fd259e.ts';

const catalog = withGradingData({
  exercises: new Map(), lessonIds: new Set<string>(), wordIds: new Set<string>(),
  missions: new Map(), lessonExercises: new Map(), studyChapters: deepChapterMap,
});
const queueCatalog = {wordIds: new Set<string>(), studyChapters: deepChapterMap};
const a0 = deepChapterMap.get('G.A0.01')!;
// Today excludes optional A0 chapters. A1.09 has two active controls and two delayed families for o1.
const a1 = deepChapterMap.get('G.A1.09')!;
const b2 = deepChapterMap.get('G.B2.26')!;
const previousChapters = new Map(deepChapters.filter(c => (c.sinceSchedulePolicy ?? 1) < 5).map(c =>
  [c.id, {...c, exercises: c.exercises.filter(e => (e.sinceSchedulePolicy ?? 1) < 5)}]));
const day = (n: number) => Date.UTC(2026, 0, n, 10);
const iso = (time: number) => new Date(time).toISOString();
const task = (chapter: DeepChapter, suffix: string) => chapter.exercises.find(item => item.id === chapter.id + '.' + suffix)!;
const snapshot = (events: LearningEvent[]) => reduceEvents(events, catalog);

function event(id: string, item: DeepExercise, time: number, kind?: 'wrong' | 'help' | 'assisted'): LearningEvent {
  const chapterId = item.objectiveId.split('.').slice(0, 3).join('.');
  const action = kind === 'help' ? {action: 'help', targetId: item.id} : {
    action: 'attempt', exerciseId: item.id, assisted: kind === 'assisted',
    answer: kind === 'wrong' ? 'eroare' : item.answers[0],
  };
  return {id, at: iso(time), type: 'study', payload: {chapterId, ...action}};
}

function frozen(raw: LearningEvent[]) {
  const history: StudyEvidence[] = [];
  return raw.map(e => {
    const payload = legacy.validateStudyPayload(e.payload, previousChapters, history, e.at, () => undefined);
    history.push({...payload, at: e.at, id: e.id} as StudyEvidence);
    return {...e, payload};
  });
}

function deliver(order: LearningEvent[]) {
  const events: LearningEvent[] = [];
  for (const raw of order) {
    // Already persisted policy-1 rows remain unchanged. Live events are
    // validated on the sender and again on the receiving device.
    if (raw.payload.status) events.push(raw);
    else {
      const current = snapshot(events);
      const pending = validateEvent(raw, catalog, current);
      events.push(validateEvent(pending, catalog, current, 'receipt'));
    }
  }
  return events;
}

function* permutations<T>(items: T[]): Generator<T[]> {
  if (!items.length) yield [];
  for (const [index, item] of items.entries()) {
    for (const rest of permutations(items.filter((_, i) => i !== index))) yield [item, ...rest];
  }
}

function today(chapter: DeepChapter, events: LearningEvent[], now: number) {
  const other = deepChapterMap.get('G.A1.01')!;
  assert.notEqual(chapter.id, other.id);
  const practice = other.exercises.filter(item => item.mode === 'practice' && item.answers.length && !isRetiredExercise(item.id)).slice(0, 5)
    .map(item => validateEvent(event(item.id, item, now), catalog, emptySnapshot()));
  assert.equal(practice.length, 5);
  const state = snapshot([...events, ...practice]);
  state.preferences.dailyTarget = 5;
  const dueItems = objectiveSource.items(state, now, queueCatalog);
  const content = {
    index: {deep: [chapter]}, review: {dueItems, minutes: 0},
    projection: {chapterVersion: DEEP_VERSION, chapters: [chapter], sections: []},
  } as unknown as TodayContent;
  const data = todayViewData({content, snapshot: state, now: new Date(now)});
  assert.equal(data.done, !dueItems.length);
  assert.equal(data.plan.every(item => item.done), data.done);
  const destination = data.plan.find(item => item.destination.page === 'deep-practice')?.destination.id;
  return {dueItems, done: data.done, nextReviewDue: data.nextReviewDue, destination};
}

function compareOrders(chapter: DeepChapter, raw: LearningEvent[], now: number, count: number) {
  function result(events: LearningEvent[]) {
    const {study} = snapshot(events);
    return {
      goals: objectiveProgress(chapter, study),
      due: nextStudyReview(chapter.id, study, chapter, now),
      series: retentionSeries(chapter, study, now).map(item => item.id),
      atlas: buildCoverage(chapter, study).map(goal => goal.evidenceState),
      today: today(chapter, events, now),
    };
  }
  const expected = result(deliver(raw));
  let seen = 0;
  for (const order of permutations(raw)) {
    assert.deepEqual(result(deliver(order)), expected, order.map(e => e.id).join(','));
    seen++;
  }
  assert.equal(seen, count);
  return expected;
}

const control = task(b2, 'control.02');
const first = task(b2, 'retention.01');
const second = task(b2, 'retention.06');
const reserve = task(b2, 'o2.recovery');
const a = event('A', control, day(1));
const b = event('B', first, day(2));
const shortCycle = [a, b, event('D', second, day(9)), event('E', reserve, day(30))];
const maintenance = Date.parse('2026-03-30T21:00:00Z');

const c1 = task(a1, 'control.01');
const c2 = task(a1, 'control.02');
const r = task(a1, 'retention.01');
const z = task(a1, 'o1.recovery');
const startA1 = [event('C1', c1, day(1)), event('R', r, day(2))];
const chapterRoute = a1.id + '~retention';
const goalRoute = chapterRoute + '~' + r.objectiveId;

// Use the third editable slot on a separate written goal for both mode changes.
const writtenCheck = task(a1, 'retention.03');
const writtenReserve = task(a1, 'o3.recovery');
const writtenStart = [event('C1', task(a1, 'control.05'), day(1)), event('R', writtenCheck, day(2))];
const writtenRoute = chapterRoute + '~' + writtenCheck.objectiveId;

const activePractice = task(a0, 'practice.04');
const activeControl = task(a0, 'control.02');
const replacement = task(a0, 'retention.acasa');
const startA0 = [event('C1', activeControl, day(1)), event('R', replacement, day(2))];

test('F1d P1-1: local submissions follow known help, but offline receipts keep the actual contact order', () => {
  const prior = deliver([startA1[0], event('hint', z, day(2) + 30000, 'help')]);
  const state = snapshot(prior);
  assert.equal(studyContactTime(a1, r.objectiveId, state.study, day(2)), day(2) + 30001);
  const local = event('local', r, day(2));
  assert.equal(validateIncomingEvent(local, catalog, state).at, iso(day(2) + 30001));
  assert.equal(validateIncomingEvent(local, catalog, state, 'receipt').at, local.at);
  const later = event('later', c2, day(1) + 144 * 60000 + 30000);
  const early = event('other-device', c2, day(1) + 144 * 60000, 'wrong');
  early.payload.intent = 'training';
  const base = deliver([startA1[0], later]);
  assert.equal(objectiveProgress(a1, snapshot(base).study)[0].independent, true);
  const projected = snapshot([...base, validateIncomingEvent(early, catalog, snapshot(base), 'receipt')]);
  assert.deepEqual(objectiveProgress(a1, projected.study)[0].evidence.map(e => e.id), ['C1']);
});

test('F1d P2-3: the available independent route remains mandatory after a 21-day-old assisted draft', () => {
  const events = deliver([startA1[0], event('rh', r, day(2), 'help'), event('zh', z, day(3), 'help'),
    event('ah', c1, day(4), 'help'), event('bh', c2, day(4), 'help')]);
  const {study} = snapshot(events);
  for (const route of [goalRoute, chapterRoute]) {
    const goal = route === goalRoute ? r.objectiveId : undefined;
    const saved = readPracticeDraft(null, route, a1, 'retention', study.slice(0, 1), goal, day(2));
    savePracticeDraft(null, route, {...saved, answer: 'Ana', help: true});
    try {
      assert.equal(today(a1, events, day(23) - 1).done, true);
      const plan = today(a1, events, day(23));
      assert.equal(plan.done, false);
      assert.equal(plan.destination, goalRoute);
      assert.equal(plan.dueItems[0].exerciseId, r.id);
      const restored = readPracticeDraft(null, route, a1, 'retention', study, goal, day(23));
      assert.equal(restored.answer, 'Ana');
      assert.equal(restored.help, true);
    } finally {
      savePracticeDraft(null, route, {...saved, index: saved.ids.length});
    }
  }
});

test('F1d P2-4: only receipt processing preserves inferred assistance separately from explicit help', async () => {
  const first = deliver([startA0[0]]);
  const state = snapshot(first);
  const raw = startA0[1];
  for (const [field, values] of Object.entries({
    intent: [true, 'Training', null, 2], explicitHelp: ['true', null, 1], schedulePolicy: ['oops', 0, 6, 1.5, null, false],
  })) for (const value of values) {
    const invalid = {...raw, payload: {...raw.payload, [field]: value}};
    assert.throws(() => validateEvent(invalid, catalog, state));
    assert.throws(() => validateEvent(invalid, catalog, state, true));
    assert.throws(() => validateEvent(invalid, catalog, state, 'receipt'));
  }
  const contradiction = {...raw, payload: {...raw.payload, status: 'correct', schedulePolicy: 2,
    explicitHelp: false, assisted: true}};
  const live = validateEvent(contradiction, catalog, state);
  assert.equal(live.payload.explicitHelp, true);
  assert.equal(objectiveProgress(a0, snapshot([...first, live]).study)[0].retained, false);

  const withHint = snapshot(deliver([startA0[0], event('hint', replacement, day(2) - 1, 'help')]));
  const normalized = validateEvent(raw, catalog, withHint);
  assert.equal(normalized.payload.assisted, true);
  assert.equal(normalized.payload.explicitHelp, false);
  assert.deepEqual(validateEvent(normalized, catalog, state, true), normalized);
  const incoming = {...normalized, payload: {...normalized.payload, status: 'incorrect'}};
  const store = new MemoryLearningStore();
  await importEvents(store, 'restore', catalog, [...first, incoming], iso(day(3)));
  const [restored] = await eventsByIds(store, 'restore', [raw.id]);
  const synced = await postEventsV2(store, 'sync', catalog, {baseRevision: 0, events: [...first, incoming]}, iso(day(3)));
  for (const e of [restored, synced.accepted[1]]) {
    assert.equal(e.payload.assisted, true);
    assert.equal(e.payload.explicitHelp, false);
    assert.equal(e.payload.status, 'correct');
    assert.equal(objectiveProgress(a0, snapshot([...first, e]).study)[0].retained, true);
  }
  const [old] = frozen([event('practice', task(a0, 'practice.06'), day(1))]);
  const legacyStudy = snapshot([old]).study;
  const withIntent = legacyStudy.map(e => ({...e, intent: 'training' as const}));
  for (const historical of [true, false]) {
    assert.equal(nextStudyReview(a0.id, legacyStudy, a0, undefined, historical), iso(day(2)));
    assert.equal(nextStudyReview(a0.id, withIntent, a0, undefined, historical), iso(day(2)));
  }
});

test('F1d P3-6: a bad sibling or active input cannot erase Mar during a mode change', () => {
  const practice = task(a1, 'practice.16');
  const {study} = snapshot(deliver(writtenStart));
  const read = () => readPracticeDraft(null, writtenRoute, a1, 'retention', study, writtenCheck.objectiveId, day(9));
  const saved = read();
  const max = 'x'.repeat(4000);
  assert.equal(insertPracticeLetter(max, 'ș', 10, 10), max);
  assert.equal(insertPracticeLetter(max, 'ș', 0, 1), 'ș' + max.slice(1));
  const good = {mode: practice.mode, id: practice.id, answer: 'Mar', help: false, wordHelp: false};
  const bad = {...good, mode: writtenCheck.mode, id: writtenCheck.id, answer: max + 'x'};
  try {
    for (const active of [good, bad]) {
      savePracticeDraft(null, writtenRoute, {...saved, ...active, ids: [active.id], inputs: [active === good ? bad : good]});
      const restored = read();
      assert.equal(restored.ids[0], writtenReserve.id);
      assert.equal(restored.answer, '');
      assert.equal(changePracticeItem(restored, {mode: 'practice', ids: [practice.id], index: 0}).answer, 'Mar');
    }
  } finally {
    savePracticeDraft(null, writtenRoute, {...saved, index: saved.ids.length});
  }
});

test('F1d P3-7: tied Z help precedes C2 and blocks actual access until 23 January', () => {
  const contacts = [event('H', z, day(9), 'help'), event('C2', c2, day(9))];
  for (const order of [contacts, contacts.toReversed()]) {
    const events = deliver([...startA1, ...order]);
    const {study} = snapshot(events);
    const [schedule] = objectiveReviewSchedules(a1, study, day(9));
    assert.deepEqual(schedule.evidence.map(e => e.id), ['C1', 'R']);
    assert.equal(schedule.retentionDue, day(9));
    assert.equal(schedule.review.at, day(23));
    assert.equal(retentionReadyAt(a1, r.objectiveId, study), day(23));
    assert.equal(retentionAccess(a1, r, study, day(9)).readyAt, day(23));
    assert.equal(nextStudyReview(a1.id, study, a1), iso(day(23)));
    assert.equal(today(a1, events, day(9)).nextReviewDue, day(23));
  }
});

test('LessonRun schedules the first control but explicit PracticeRun training creates no deadline', () => {
  const item = activePractice;
  const step = buildLessonSteps(a0, []).find(s => s.kind === 'practice' && s.exercise.id === item.id);
  assert.ok(step?.kind === 'practice');
  for (const answer of [item.answers[0], 'eroare']) {
    const lesson = lessonPracticePayload(a0.id, step, answer, false);
    const practice = preparePracticeAttempt(a0, item, [], day(1), 'training', answer, false)!;
    const run = (payload: LearningEvent['payload']) => deliver([{id: 'p', type: 'study', at: iso(day(1)), payload}]);
    const due = (payload: LearningEvent['payload']) => nextStudyReview(a0.id, snapshot(run(payload)).study, a0);
    assert.equal(due(lesson), iso(day(answer === item.answers[0] ? 2 : 1)));
    assert.equal(due(practice), undefined);
  }
});

test('P1-1: training intent survives sync, counts as exposure and never creates or moves a deadline', () => {
  const retry = task(a0, 'control.mesaj-dan');
  for (const [item, time] of [[task(a0, 'practice.06'), day(1)], [activePractice, day(1)], [retry, day(9)]] as const) {
    const before = item === retry ? startA0 : [];
    const attempt = event('training', item, time, 'wrong');
    attempt.payload.intent = 'training';
    const raw = [...before, attempt];
    const events = deliver(raw);
    const {study} = snapshot(events);
    assert.equal(study.at(-1)?.intent, 'training');
    assert.deepEqual(validateEvent(events.at(-1)!, catalog, emptySnapshot(), true), events.at(-1));
    const initial = snapshot(deliver(before)).study;
    assert.deepEqual(objectiveProgress(a0, study)[0].evidence, objectiveProgress(a0, initial)[0].evidence);
    assert.equal(nextStudyReview(a0.id, study, a0), nextStudyReview(a0.id, initial, a0));
    assert.equal(retentionAccess(a0, item, study, time).familiarAt, time + 21 * 86400000);
  }
});

test('P1-2: a receipt preserves feedback without hiding the next check or immediate recovery on either route', () => {
  for (const route of [goalRoute, chapterRoute]) for (const wrong of [false, true]) {
    const goal = route === goalRoute ? r.objectiveId : undefined;
    const events = deliver([startA1[0], event('R', r, day(2), wrong ? 'wrong' : undefined)]);
    const {study} = snapshot(events);
    const saved = readPracticeDraft(null, route, a1, 'retention', study.slice(0,1), goal, day(2));
    assert.deepEqual(saved.ids, [r.id]);
    savePracticeDraft(null, route, {...saved, receipt: 'R', answer: study[1].answer!});
    try {
      for (const now of wrong ? [day(2)] : [day(9), day(40), day(120)]) {
        const draft = readPracticeDraft(null, route, a1, 'retention', study, goal, now);
        assert.equal(draft.previousReceipt, 'R');
        assert.equal(draft.receipt, '');
        assert.equal(draft.answer, '');
        assert.equal(draft.ids[draft.index], z.id);
        const plan = today(a1, events, now);
        assert.equal(plan.done, false);
        assert.equal(plan.destination, goalRoute);
        assert.equal(plan.dueItems[0].route, plan.destination);
        assert.equal(plan.dueItems[0].exerciseId, z.id);
        assert.equal(plan.dueItems[0].reason, wrong ? 'failed-recently' : 'due');
      }
    } finally {
      savePracticeDraft(null, route, {...saved, index:saved.ids.length});
    }
  }
});

test('P2-3: previous versions expose the same exercise or family but supply no evidence', () => {
  const old = event('old', r, day(1) + 12 * 3600000);
  old.payload.chapterVersion = '2.0.0';
  const events = deliver([startA1[0], old, startA1[1]]);
  assert.equal(events[1].payload.status, 'pending');
  assert.equal(events[2].payload.novel, false);
  const {study} = snapshot(events);
  for (const prior of [study[1], {...study[1], familyId: 'old-family'}, {...study[1], exerciseId: 'old-id'}]) {
    const history = [study[0], prior];
    assert.equal(retentionAccess(a1, r, history, day(2)).familiarAt, day(22) + 12 * 3600000);
    assert.equal(retentionAccess(a1, r, history, day(2)).role, 'training');
    history.push({...study[2], novel: true});
    const goal = objectiveProgress(a1, history)[0];
    assert.deepEqual(goal.evidence.map(e => e.id), ['C1']);
    assert.equal(goal.attempts, 2);
    assert.notEqual(buildCoverage(a1, history)[0].evidenceState, 'fresh');
    assert.equal(retentionSeries(a1, history, day(2))[0].id, z.id);
  }
  assert.equal(today(a1, events, day(2)).dueItems[0].exerciseId, z.id);
  assert.equal(study[2].status, 'correct');
});

test('P2-4: control cannot bypass a delayed family cooldown after failure or help', () => {
  for (const kind of ['wrong', 'help'] as const) {
    const raw = [...startA1, event('Z', z, day(9), kind)];
    const events = deliver(raw);
    const {study} = snapshot(events);
    const access = retentionAccess(a1, c2, study, day(9));
    assert.equal(access.role, 'training');
    assert.equal(access.available, false);
    assert.equal(access.readyAt, day(23));
    assert.equal(nextStudyReview(a1.id, study, a1, day(9)), iso(day(23)));
    assert.equal(today(a1, events, day(9)).done, true);
    const after = snapshot(deliver([...raw, event('C2', c2, day(9) + 1, kind === 'help' ? 'wrong' : undefined)]));
    assert.deepEqual(objectiveProgress(a1, after.study)[0].evidence, objectiveProgress(a1, study)[0].evidence);
    assert.equal(nextStudyReview(a1.id, after.study, a1), iso(day(23)));
    const atDue = retentionAccess(a1, c2, study, day(23));
    assert.equal(atDue.role, 'evidence');
    assert.equal(atDue.readyAt, day(23));
    const checks = objectiveQueueSchedules(deepChapterMap, study, day(23))[0].goals[0].checks;
    assert.deepEqual(checks.map(check => [check.mode, check.due, check.availableAt]), [
      ['retention', iso(day(9)), iso(day(23))], ['control', iso(day(9)), iso(day(23))],
    ]);
    assert.equal(practiceSelection(a1, 'control', study, c2.objectiveId, day(23)).ids[0], c2.id);
    assert.equal(today(a1, events, day(23)).dueItems.length, 1);
  }
});

test('P2-5: changing mode in either direction keeps draft text on the original question', () => {
  const {study} = snapshot(deliver(writtenStart));
  const synced = snapshot(deliver([...writtenStart, event('Z', writtenReserve, day(9))])).study;
  const read = (now: number, history = study) =>
    readPracticeDraft(null, writtenRoute, a1, 'retention', history, writtenCheck.objectiveId, now);
  const early = read(day(3));
  const practice = task(a1, 'practice.16');
  assert.equal(early.ids[2], practice.id);
  try {
    savePracticeDraft(null, writtenRoute, {...early, index: 2, answer: 'Mar'});
    const due = read(day(9));
    assert.equal(due.ids[0], writtenReserve.id);
    assert.equal(due.answer, '');
    assert.equal(due.inputs?.[0].answer, 'Mar');
    assert.equal(today(a1, deliver(writtenStart), day(9)).dueItems[0].exerciseId, writtenReserve.id);
    savePracticeDraft(null, writtenRoute, {...due, answer: 'Radu este'});
    const back = read(day(10), synced);
    assert.equal(back.mode, 'practice');
    assert.equal(back.answer, '');
    savePracticeDraft(null, writtenRoute, back);
    const restored = read(day(10), synced);
    assert.equal(changePracticeItem(restored, {...early, index: 2}).answer, 'Mar');
    assert.equal(changePracticeItem(restored, due).answer, 'Radu este');
    savePracticeDraft(null, writtenRoute, {...restored, index: restored.ids.length});
    assert.equal(read(day(10), synced).inputs?.length, 2);
  } finally {
    savePracticeDraft(null, writtenRoute, {...early, index: early.ids.length});
  }
});

test('P1-A: early insertion never changes legacy credit, including an entire chapter', () => {
  const old = frozen(a1.objectives.flatMap(({id}) => ['control', 'retention'].map((mode, index) => {
    const item = a1.exercises.find(e => e.objectiveId === id && e.mode === mode && (e.sinceSchedulePolicy ?? 1) < 5)!;
    return event(item.id, item, day(index + 1));
  })));
  const expected = objectiveProgress(a1, snapshot(old).study);
  for (const kind of [undefined, 'wrong'] as const) {
    const early = event('early', task(a1, 'retention.01'), day(1) + 43_200_000, kind);
    let count = 0;
    for (const order of permutations([...old, early])) {
      const {study} = snapshot(deliver(order));
      const goals = objectiveProgress(a1, study);
      assert.deepEqual(goals.map(g => g.evidence), expected.map(g => g.evidence));
      assert.equal(chapterDisplayStatus(a1, study), 'credited');
      assert.equal(completedChapterCount([a1], study, day(9)), 1);
      assert.equal(nextStudyReview(a1.id, study, a1), iso(day(9)));
      count++;
    }
    assert.equal(count, 5040);
    compareOrders(a1, [...old.slice(0, 2), early], day(9), 6);
  }
});

test('interleaved control failures cannot reinterpret an already credited legacy transition', () => {
  const old = frozen([a, b]);
  const failure = event('C', task(b2, 'control.10'), day(1) + 43_200_000, 'wrong');
  const {goals, due} = compareOrders(b2, [...old, failure], day(3), 6);
  assert.equal(goals[1].retained, true);
  assert.equal(due, iso(day(9)));
});

test('same-tick hints precede answers, equal-time attempts use their IDs, and earlier hints expire after a gap', () => {
  for (const delay of [-10_000, 0, 1]) {
    const h = event('Z', first, day(2) + delay, 'help');
    const {goals} = compareOrders(b2, [a, b, h], day(3), 6);
    assert.equal(goals[1].retained, delay > 0);
  }
  for (const t of [day(2), day(3)]) {
    const {goals} = compareOrders(b2, [a, b, event('C', first, t, 'wrong')], day(4), 6);
    assert.deepEqual(goals[1].evidence.map(e => e.id), ['A', 'B']);
  }
  for (const kind of [undefined, 'wrong'] as const) {
    const {goals} = compareOrders(b2, [a, b, event('H', first, day(6), 'help'), event('C', first, day(23), kind)], day(24), 24);
    assert.deepEqual(goals[1].evidence.map(e => e.id), ['A', 'B']);
  }
  const h = event('H', first, day(2), 'help');
  const {goals, atlas} = compareOrders(b2, [a, h, event('C', first, day(23))], day(24), 6);
  assert.equal(goals[1].evidence.at(-1)?.reassessment, true);
  assert.equal(atlas[1], 'spaced');
});

test('legacy policy-2 receipts keep stored assistance when the explicit field is absent', () => {
  const explicit = event('C', first, day(27), 'assisted');
  explicit.payload.explicitHelp = false;
  const events = deliver([a, b, explicit]);
  assert.equal(events.at(-1)?.payload.explicitHelp, true);
  const last = events.at(-1)!;
  delete last.payload.explicitHelp;
  assert.deepEqual(validateEvent(last, catalog, emptySnapshot(), true), last);
  const {study} = snapshot(events);
  assert.deepEqual(objectiveProgress(b2, study)[1].evidence.map(e => e.id), ['A', 'B']);
  const access = retentionAccess(b2, second, study, day(28), true);
  assert.equal(access.retained, true);
  assert.equal(access.role, 'training');
  assert.equal(access.available, false);
});

test('maintenance is unavailable after hints even before the nominal deadline passes', () => {
  const hints = ['retention.01', 'retention.02', 'retention.03', 'retention.06', 'retention.a296', 'o2.recovery']
    .map(suffix => event(suffix, task(b2, suffix), day(89), 'help'));
  const earliest = day(110);
  let count = 0;
  for (const order of permutations(hints)) {
    const events = deliver([...shortCycle, ...order]);
    const plan = today(b2, events, day(90));
    assert.equal(plan.done, true);
    assert.equal(plan.nextReviewDue, earliest);
    const [review] = today(b2, events, earliest).dueItems;
    assert.equal(review.due, iso(maintenance));
    assert.equal(review.overdueDays, 20);
    count++;
  }
  assert.equal(count, 720);
});

test('P1-B: all deliveries respect a 21-day gap, a one-millisecond difference and explicit help', () => {
  for (const offset of [0, 1]) for (const kind of [undefined, 'wrong', 'assisted'] as const) {
    const h = event('H', first, day(6) + offset, 'help');
    const c = event('C', first, day(27), kind);
    const raw = [a, b, h, c];
    const {goals, atlas} = compareOrders(b2, raw, day(28), 24);
    const counts = !offset && kind !== 'assisted';
    assert.deepEqual(goals[1].evidence.map(e => e.id), counts ? ['A', 'B', 'C'] : ['A', 'B']);
    assert.equal(goals[1].retained, !(counts && kind === 'wrong'));
    assert.equal(atlas[1], counts ? kind === 'wrong' ? 'needs-review' : 'spaced' : 'fresh');
    const stored = deliver([a, h, c, b])[2];
    assert.equal(stored.payload.explicitHelp, kind === 'assisted');
    assert.equal(stored.payload.status, kind === 'wrong' ? 'incorrect' : 'correct');
    assert.deepEqual(validateEvent(stored, catalog, emptySnapshot(), true), stored);
  }
});

test('P1-C: first visit after either legacy milestone and the next live answer use the same deadline', () => {
  for (const [size, now, due] of [[2, day(3), day(9)], [4, day(55), maintenance]]) {
    const old = frozen(shortCycle.slice(0, size));
    const {today: plan} = compareOrders(b2, old, now, size === 2 ? 2 : 24);
    assert.equal(plan.done, true);
    assert.equal(plan.nextReviewDue, due);
    const item = size === 2 ? second : first;
    const early = compareOrders(b2, [...old, event('early', item, now, 'wrong')], now, size === 2 ? 6 : 120);
    assert.equal(early.goals[1].retained, true);
    assert.equal(early.due, iso(due));
    const live = compareOrders(b2, [...old, event('live', item, due)], due, size === 2 ? 6 : 120);
    assert.equal(live.goals[1].evidence.at(-1)?.id, 'live');
    assert.equal(live.due, size === 2 ? iso(day(30)) : '2026-05-29T21:00:00.000Z');
  }
});

test('P1-C: the first visit after a frozen pass keeps every old objective and its deadline', () => {
  let total = 0;
  for (const prior of previousChapters.values()) {
    const chapter = deepChapterMap.get(prior.id)!;
    for (const {id} of prior.objectives) {
      const items = prior.exercises.filter(e => e.objectiveId === id);
      const control = items.find(e => e.mode === 'control')!;
      const first = items.find(e => e.mode === 'retention')!;
      const saved = frozen([event('control', control, day(1)), event('first', first, day(2))]);
      const {study} = snapshot(saved);
      const expected = legacy.objectiveProgress(prior, study);
      assert.equal(expected.find(g => g.id === id)?.retained, true, id);
      assert.deepEqual(objectiveProgress(chapter, study), expected, id);
      assert.equal(practiceSelection(chapter, 'retention', study, id, day(3)).mode, 'practice', id);
      assert.ok(items.filter(e => e.mode === 'retention').every(e =>
        !retentionAccess(chapter, e, study, day(9) - 1).available), id);
      const due = practiceSelection(chapter, 'retention', study, id, day(9));
      assert.equal(due.mode, 'retention', id);
      assert.ok(due.ids.length && due.ids.every(key => !isRetiredExercise(key)), id);
      total++;
    }
  }
  assert.equal(total, 432);
});

test('policies 2–4 keep the closed reserve cooldown on replay and import, policy 5 offers its replacement', () => {
  const oldControl = task(a0, 'control.01');
  const oldCheck = task(a0, 'retention.01');
  const oldReserve = task(a0, 'o1.recovery');
  for (const schedulePolicy of [2, 3, 4]) {
    const prior = {...a0, exercises: a0.exercises.filter(e => (e.sinceSchedulePolicy ?? 1) <= schedulePolicy)};
    const raw = [event('C', oldControl, day(1)), event('R', oldCheck, day(2)),
      event('help', oldReserve, day(9), 'help'), event('blocked', activeControl, day(9) + 1, 'wrong')];
    const saved = frozen(raw).map(e => e.payload.action === 'help' ? e : {
      ...e, payload: {...e.payload, schedulePolicy, rules: schedulePolicy === 4 ? 6 : 5, explicitHelp: false},
    });
    const expected = objectiveProgress(prior, snapshot(saved).study);
    assert.deepEqual(expected[0].evidence.map(e => e.id), ['C', 'R']);
    for (const context of [true, 'import'] as const) {
      const events: LearningEvent[] = [];
      for (const e of saved) {
        const receipt = validateEvent(e, catalog, snapshot(events), context);
        if (e.payload.action === 'attempt') {
          assert.equal(receipt.payload.schedulePolicy, schedulePolicy);
          assert.equal(receipt.payload.intent, undefined);
        }
        events.push(receipt);
      }
      const {study} = snapshot(events);
      const goal = objectiveProgress(a0, study)[0];
      assert.equal(goal.retained, true);
      assert.deepEqual(goal.evidence.map(e => e.id), ['C', 'R']);
      assert.equal(retentionSeries(a0, study, day(9) + 2)[0].id, replacement.id);
      assert.equal(retentionAccess(a0, oldReserve, study, day(30)).role, 'training');
    }
    const offline = validateEvent(saved[0], catalog, emptySnapshot(), 'receipt');
    assert.equal(offline.payload.schedulePolicy, 5);
    assert.equal(offline.payload.intent, 'training');
  }
});

test('P1-C/P2-D: first visit and stale or hinted family selection across all objectives', () => {
  let total = 0;
  for (const chapter of deepChapters) for (const {id} of chapter.objectives) {
    const items = chapter.exercises.filter(e => e.objectiveId === id && !isRetiredExercise(e.id));
    const control = items.find(e => e.mode === 'control')!;
    const delayed = items.filter(e => e.mode === 'retention');
    assert.ok(control && new Set(delayed.map(e => e.familyId)).size >= 2, id);
    const initial = event('control', control, day(1));
    const live = deliver([initial, event('first', delayed[0], day(2))]);
    for (const {payload} of live) {
      assert.equal(payload.schedulePolicy, 5, id);
      assert.equal(payload.rules, GRADING_RULES, id);
      assert.equal(payload.intent, undefined, id);
      assert.equal(payload.status, 'correct', id);
    }
    const {study} = snapshot(live);
    assert.equal(practiceSelection(chapter, 'retention', study, id, day(3)).mode, 'practice', id);
    assert.ok(delayed.every(item => !retentionAccess(chapter, item, study, day(9) - 1).available), id);
    assert.equal(practiceSelection(chapter, 'retention', study, id, day(9)).mode, 'retention', id);
    for (const kind of [undefined, 'help'] as const) {
      const stale = event('stale', delayed[0], day(1) + 43_200_000, kind);
      const state = snapshot(deliver([initial, stale]));
      const selected = practiceSelection(chapter, 'retention', state.study, id, day(2));
      const item = delayed.find(e => e.id === selected.ids[0])!;
      assert.ok(item, id);
      assert.notEqual(item.familyId, delayed[0].familyId, id);
      assert.equal(objectiveSource.items(state, day(2), queueCatalog)[0]?.exerciseId, item.id, id);
      const passed = snapshot(deliver([initial, stale, event('passed', item, day(2))]));
      assert.equal(objectiveProgress(chapter, passed.study).find(g => g.id === id)?.retained, true, id);
    }
    total++;
  }
  assert.equal(total, deepCounts.objectives);
});

test('P2-D: Today requires the available parallel family after early exposure or a hint', () => {
  for (const kind of [undefined, 'help'] as const) {
    const raw = [event('A', c1, day(1)), event('B', r, day(1) + 43_200_000, kind)];
    const {today: plan, series} = compareOrders(a1, raw, day(2), 2);
    assert.deepEqual(series, [z.id]);
    assert.equal(plan.dueItems[0].exerciseId, series[0]);
    assert.equal(plan.done, false);
  }
});

test('P2-E: training never revokes credit or advances to maintenance, including one second around the deadline', () => {
  const recovery = z;
  for (const kind of [undefined, 'wrong'] as const) {
    for (const early of [day(3), day(9) - 1000]) {
      const raw = [event('A', c1, day(1)), event('B', r, day(2)),
        event('C', recovery, early), event('D', recovery, day(9), kind)];
      const {goals, atlas, today: plan} = compareOrders(a1, raw, day(9), 24);
      const {study} = snapshot(deliver(raw.slice(0, 3)));
      assert.equal(retentionAccess(a1, recovery, study, day(9)).role, 'training');
      assert.equal(retentionReadyAt(a1, recovery.objectiveId, study), day(23));
      assert.deepEqual(goals[0].evidence.map(e => e.id), ['A', 'B']);
      assert.equal(goals[0].retained, true);
      assert.equal(atlas[0], 'fresh');
      assert.equal(plan.done, true);
    }
    const raw = [...shortCycle.slice(0, 3), event('early', reserve, day(30) - 1000), event('late', reserve, day(30), kind)];
    const result = compareOrders(b2, raw, day(30), 120);
    assert.equal(result.goals[1].evidence.length, 3);
    assert.equal(result.goals[1].retained, true);
    assert.equal(result.due, iso(day(30)));
    assert.equal(result.today.done, false);
  }
});
