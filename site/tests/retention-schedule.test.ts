import assert from 'node:assert/strict';
import test from 'node:test';
import {deepChapterMap, deepChapters, deepCounts} from '../lib/course/deep.ts';
import {isRetiredExercise} from '../lib/course/learner-path.ts';
import {importAnswerKey} from '../lib/course/editions.ts';
import {exportPage, importEvents} from '../lib/course/learning-io.ts';
import {MemoryLearningStore} from '../lib/course/learning-store.ts';
import {getStateV2, postEventsV2} from '../lib/course/learning-sync-v2.ts';
import {DEEP_VERSION, familiarCheckAt, nextStudyReview, objectiveProgress, retentionAccess, retentionReadyAt, retentionSeries, validateStudyPayload} from '../lib/course/deep-engine.ts';
import {completedChapterCount} from '../lib/course/next-action.ts';
import type {StudyEvidence} from '../lib/course/deep-types.ts';
import {practiceItems, readPracticeDraft, savePracticeDraft} from '../lib/course/practice-draft.ts';
import {validateEvent} from '../lib/course/record-engine.ts';
import {reduceEvents, withGradingData} from '../lib/course/records.ts';
import {objectiveQueueSchedules, objectiveSource} from '../lib/course/review-queue.ts';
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

test('A2.29 requires a Romanian fraction after recognizing the number of guests', () => {
  const chapterId = 'G.A2.29';
  const numbers = deepChapterMap.get(chapterId)!;
  for (const answer of ['4', 'un sfert', 'o pătrime']) {
    const history: StudyEvidence[] = [];
    for (const [suffix, text] of [['control.12', '2'], ['retention.10', answer]]) {
      const at = jan(history.length + 1);
      const payload = validateStudyPayload({
        action: 'attempt', chapterId, exerciseId: chapterId + '.' + suffix, answer: text,
      }, deepChapterMap, history, at);
      history.push({...payload, at, id: suffix} as StudyEvidence);
    }
    assert.equal(history[0].status, 'correct');
    assert.equal(history[1].status, answer === '4' ? 'incorrect' : 'correct');
    assert.equal(objectiveProgress(numbers, history).find(o => o.id === chapterId + '.o3')!.retained, answer !== '4');
  }
});

for (const policy of [2, 3] as const) test(`new delayed families cannot admit an old control from policy ${policy} during cooldown`, async () => {
  let affected = 0;
  for (const current of deepChapters) {
    const original = current.exercises.filter(item => policy === 2
      ? importAnswerKey(current, item, 4) !== null : (item.sinceSchedulePolicy ?? 1) <= policy);
    if (!original.length) continue;
    const before = {...current, exercises: original};
    for (const {id} of current.objectives) {
      const additions = current.exercises.filter(item => item.mode === 'retention'
        && item.objectiveId === id && item.sinceSchedulePolicy === policy + 1);
      if (!additions.length) continue;
      affected++;
      assert.ok(additions.every(item => !original.includes(item)), id);
      const pool = original.filter(item => item.objectiveId === id);
      const first = pool.find(item => item.mode === 'control')!;
      const second = pool.find(item => item.mode === 'control' && item.familyId !== first.familyId)!;
      const [delayed, ...others] = pool.filter(item => item.mode === 'retention');
      const events: LearningEvent[] = [];
      function record(item: typeof first, day: number, hint = false, wrong = false) {
        const action = hint ? {action: 'help', targetId: item.id}
          : {action: 'attempt', exerciseId: item.id, answer: wrong ? 'eroare' : item.answers[0]};
        const receipt = validateEvent({id: item.id, at: jan(day), type: 'study',
          payload: {chapterId: current.id, ...action}}, catalog, state(events));
        if (!hint) receipt.payload.schedulePolicy = policy;
        events.push(receipt);
      }
      record(first, 1);
      record(delayed, 2);
      for (const item of others) record(item, 9, true);
      record(second, 10, false, true);
      const saved = state(events).study;
      const prior = objectiveProgress(before, saved).find(o => o.id === id)!;
      assert.equal(prior.retained, true, id);
      assert.deepEqual(objectiveProgress(current, saved).find(o => o.id === id), prior, id);
      const source = new MemoryLearningStore();
      await source.commit('old', 0, events.map(event => ({event, key: {at: event.at, createdAt: event.at, id: event.id}})));
      const backup = await exportPage(source, 'old', {limit: 100});
      const restored = new MemoryLearningStore();
      const result = await importEvents(restored, 'new', catalog, backup.events, jan(11));
      assert.equal(result.accepted, events.length, id);
      const progressAfter = (study: StudyEvidence[]) => {
        const o = objectiveProgress(current, study).find(o => o.id === id)!;
        return {independent: o.independent, retained: o.retained, credited: o.evidence.map(e => e.id),
          policies: study.filter(e => e.action === 'attempt').map(e => e.schedulePolicy),
          due: nextStudyReview(current.id, study, current, Date.parse(jan(11)))};
      };
      const imported = (await getStateV2(restored, 'new', catalog)).envelope.state.study;
      assert.deepEqual(progressAfter(imported), progressAfter(saved), id);
      const late = new MemoryLearningStore();
      await importEvents(late, 'late', catalog, backup.events.filter(e => e.payload.action !== 'help'), jan(11));
      await importEvents(late, 'late', catalog, backup.events.filter(e => e.payload.action === 'help'), jan(12));
      const reordered = (await getStateV2(late, 'late', catalog)).envelope.state.study;
      assert.deepEqual(progressAfter(reordered), progressAfter(saved), id + ' late');
      const addition = additions[0];
      const fresh = {...events.at(-1)!, id: addition.id, at: jan(13),
        payload: {...events.at(-1)!.payload, exerciseId: addition.id, answer: 'eroare', status: 'correct'}};
      const importedNew = await importEvents(restored, 'new', catalog, [fresh], jan(14));
      assert.equal(importedNew.accepted, 1, id);
      const last = (await getStateV2(restored, 'new', catalog)).envelope.state.study.find(e => e.id === addition.id)!;
      assert.equal(last.schedulePolicy, 5, id);
      assert.equal(last.status, 'incorrect', id);
      // The next live attempt has the new pool, even if the client supplies an old stamp.
      const stale = events.pop()!;
      const live = validateEvent(stale, catalog, state(events));
      assert.equal(live.payload.schedulePolicy, 5);
      const delivery = await postEventsV2(source, 'old', catalog, {
        baseRevision: backup.revision, events: [{...stale, id: 'submitted-again'}],
      }, jan(12));
      assert.equal(delivery.accepted[0].payload.schedulePolicy, 5, id);
      const next = state([...events, live]).study;
      assert.equal(objectiveProgress(current, next).find(o => o.id === id)!.retained, false, id);
    }
  }
  if (policy === 2) assert.equal(affected, 19);
  else assert.equal(affected, 52);
});

function answer(events: LearningEvent[], suffix: string, at: string, wrong = false) {
  const item = chapter.exercises.find(item => item.id === chapter.id + '.' + suffix)!;
  const payload = {
    action: 'attempt', chapterId: chapter.id, exerciseId: item.id,
    answer: wrong ? 'eroare' : item.answers[0], schedulePolicy: 1,
  };
  const event = validateEvent({id: item.id + at.slice(0, 10), type: 'study', at, payload}, catalog, state(events));
  assert.equal(event.payload.schedulePolicy, 5);
  return event;
}

function assertDue(events: LearningEvent[], now: string, due: string, admission = due, queueDue = due) {
  const snapshot = state(events);
  const study = snapshot.study;
  assert.equal(nextStudyReview(chapter.id, study, chapter), due);
  assert.equal(retentionReadyAt(chapter, goal, study), Date.parse(admission));
  const practice = chapter.exercises.find(item => item.id === 'G.B2.26.practice.01')!;
  const screen = retentionAccess(chapter, practice, study, Date.parse(now));
  assert.equal(screen.readyAt, Date.parse(admission));
  assert.equal(screen.available, Date.parse(now) >= Date.parse(admission));
  const [schedule] = objectiveQueueSchedules(deepChapterMap, study, Date.parse(now));
  assert.equal(schedule.goals[0].checks[0].due, queueDue);
  const content = {
    index: {deep: [chapter]},
    projection: {chapterVersion: DEEP_VERSION, chapters: [chapter], sections: []},
  } as unknown as TodayContent;
  assert.equal(todayViewData({content, snapshot, now: new Date(now)}).nextReviewDue, Date.parse(due));
}

test('G.B2.26.o2: early visits train on familiar practice, leaving all new families for their dates', () => {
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
  assert.deepEqual(draft(30).ids, ['G.B2.26.retention.a296']);
  events.push(answer(events, 'retention.a296', jan(30)));
  assert.deepEqual(draft(90).ids, ['G.B2.26.o2.recovery']);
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
    assert.equal(retentionReadyAt(chapter, goal, state(events).study), first);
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

test('none of the objectives offers a fresh second check on the following day', () => {
  let count = 0;
  for (const chapter of deepChapters) for (const {id} of chapter.objectives) {
    const history: StudyEvidence[] = [];
    for (const [index, mode] of ['control', 'retention'].entries()) {
      const item = chapter.exercises.find(e => e.objectiveId === id && e.mode === mode && !isRetiredExercise(e.id))!;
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
  assert.equal(count, deepCounts.objectives);
});

const reviewCatalog = {wordIds: new Set<string>(), studyChapters: deepChapterMap};

function hint(events: LearningEvent[], suffix: string, at: string) {
  const targetId = chapter.id + '.' + suffix;
  return validateEvent({
    id: 'help.' + targetId, type: 'study', at, payload: {action: 'help', chapterId: chapter.id, targetId},
  }, catalog, state(events));
}

test('P1-2/P2-E: a stale recovery answer starts a cooldown without changing the nominal date in all two-family objectives', () => {
  let count = 0, priorPairs = 0;
  for (const chapter of deepChapters) for (const {id} of chapter.objectives) {
    const pool = chapter.exercises.filter(item => item.mode === 'retention' && item.objectiveId === id);
    if (new Set(pool.filter(item => item.sinceSchedulePolicy !== 5).map(item => item.familyId)).size === 2) priorPairs++;
    const candidates = pool.filter(item => !isRetiredExercise(item.id));
    if (new Set(candidates.map(item => item.familyId)).size !== 2) continue;
    const control = chapter.exercises.find(item => item.objectiveId === id && item.mode === 'control' && !isRetiredExercise(item.id))!;
    const first = candidates[0];
    const recovery = candidates.find(item => item.familyId !== first.familyId)!;
    function submit(events: LearningEvent[], item: typeof control, day: number) {
      return validateEvent({
        id: item.id + '.' + day, type: 'study', at: jan(day),
        payload: {action: 'attempt', chapterId: chapter.id, exerciseId: item.id, answer: item.answers[0]},
      }, catalog, state(events));
    }
    const start = submit([], control, 1);
    const check = submit([start], first, 2);
    const early = submit([start], recovery, 3);
    const merged = [start, early, check, early, check];
    const snapshot = state(merged);
    const {study} = snapshot;
    assert.equal(study.length, 3);
    const now = Date.parse(jan(9));
    const expected = state([start, check]);
    const evidence = (history: StudyEvidence[]) => objectiveProgress(chapter, history).find(o => o.id === id)!.evidence;
    assert.deepEqual(evidence(study), evidence(expected.study), id);
    assert.equal(retentionReadyAt(chapter, id, study), Date.parse(jan(23)), id);
    assert.equal(nextStudyReview(chapter.id, study, chapter), jan(23), id);
    const duplicated = [...study, ...structuredClone(study)];
    for (const history of [study, duplicated]) {
      assert.equal(familiarCheckAt(recovery, history), Date.parse(jan(24)), id);
      assert.equal(retentionAccess(chapter, recovery, history, now).role, 'training', id);
      assert.deepEqual(retentionSeries(chapter, history, now), [], id);
    }
    assert.deepEqual(objectiveSource.items(snapshot, now, reviewCatalog), [], id);
    const [review] = objectiveSource.items(snapshot, Date.parse(jan(23)), reviewCatalog);
    assert.equal(review.due, jan(9), id);
    assert.equal(review.overdueDays, 14, id);
    const due = submit(merged, recovery, 9);
    assert.equal(due.payload.novel, false);
    assert.deepEqual(evidence(state([...merged, due]).study), evidence(expected.study), id);
    count++;
  }
  assert.equal(priorPairs, 166);
  assert.ok(count > 0);
});

test('P1-3: late hints block first credit and spaced successes or failures without rewriting grades', () => {
  const start = [answer([], 'control.02', jan(1))];
  const first = answer(start, 'retention.01', jan(2));
  const help = hint(start, 'retention.01', '2026-01-02T09:59:50.000Z');
  const onTime = [...start, help, answer([...start, help], 'retention.01', jan(2))];
  const late = [...start, first, help];
  assert.equal(progress([...start, first]).retained, true);
  assert.deepEqual(progress(late), progress(onTime));
  assert.equal(progress(late).independent, false);
  assert.equal(progress(late).retained, false);
  assert.equal(state(late).study.find(e => e.id === first.id)?.assisted, false);
  const singleGoal = {...chapter, objectives: [chapter.objectives[1]]};
  assert.equal(completedChapterCount([singleGoal], state(late).study, Date.parse(jan(3))), 0);
  const contact = hint(start, 'retention.01', jan(6));
  const after = answer([...start, contact], 'retention.01', jan(2));
  assert.equal(after.payload.assisted, false);
  assert.equal(progress([...start, contact, after]).retained, true);
  const history = [...start, first];
  for (const wrong of [false, true]) {
    const repeat = answer(history, 'retention.01', jan(23), wrong);
    assert.equal(repeat.payload.reassessment, true);
    const merged = [...history, repeat, contact];
    assert.deepEqual(progress(merged).evidence, progress(history).evidence);
    assert.equal(progress(merged).retained, true);
    assert.equal(state(merged).study.find(e => e.id === repeat.id)?.status, wrong ? 'incorrect' : 'correct');
  }
});

test('P2-4: server validation of two family contacts in reverse order credits the earlier one', () => {
  const start = [answer([], 'control.02', jan(1))];
  const first = answer(start, 'retention.01', jan(2));
  const second = answer(start, 'retention.01', jan(3));
  const normal = [...start, first, validateEvent(second, catalog, state([...start, first]))];
  const reversed = [...start, second, validateEvent(first, catalog, state([...start, second]))];
  assert.equal(reversed[2].payload.novel, true);
  assert.equal(progress(normal).retained, true);
  assert.deepEqual(progress(reversed), progress(normal));
  // Previously stored server flags can already reflect the wrong delivery order.
  reversed[2].payload.novel = false;
  assert.deepEqual(progress(reversed).evidence.map(e => e.id), [start[0].id, first.id]);
  assert.equal(nextStudyReview(chapter.id, state(reversed).study, chapter), jan(9));
});

test('P2-5: Today waits for an available maintenance task while overdue days use the nominal deadline', () => {
  const events: LearningEvent[] = [];
  for (const [i, suffix] of ['control.02', 'retention.01', 'retention.06', 'o2.recovery'].entries()) {
    events.push(answer(events, suffix, jan([1, 2, 9, 30][i])));
  }
  const now = Date.parse('2026-03-31T10:00:00Z');
  assert.equal(objectiveSource.items(state(events), now, reviewCatalog)[0].reason, 'maintenance');
  for (const suffix of ['retention.01', 'retention.02', 'retention.03', 'retention.06', 'retention.a296', 'o2.recovery']) {
    events.push(hint(events, suffix, '2026-03-30T10:00:00.000Z'));
  }
  for (const item of deepChapters[0].exercises.filter(item => item.mode === 'practice').slice(0, 5)) {
    events.push(validateEvent({
      id: item.id, type: 'study', at: new Date(now).toISOString(),
      payload: {action: 'attempt', chapterId: deepChapters[0].id, exerciseId: item.id, answer: item.answers[0]},
    }, catalog, state(events)));
  }
  const snapshot = state(events);
  snapshot.preferences.dailyTarget = 5;
  assert.deepEqual(retentionSeries(chapter, snapshot.study, now), []);
  const dueItems = objectiveSource.items(snapshot, now, reviewCatalog);
  assert.deepEqual(dueItems, []);
  const content = {
    index: {deep: [chapter]}, review: {dueItems, minutes: 0},
    projection: {chapterVersion: DEEP_VERSION, chapters: [chapter], sections: []},
  } as unknown as TodayContent;
  const today = todayViewData({content, snapshot, now: new Date(now)});
  assert.equal(today.done, true);
  assert.ok(today.plan.every(item => item.done));
  const available = Date.parse('2026-04-20T10:00:00Z');
  assert.equal(today.nextReviewDue, available);
  const [late] = objectiveSource.items(snapshot, available, reviewCatalog);
  assert.equal(late.due, '2026-03-30T21:00:00.000Z');
  assert.equal(late.overdueDays, 20);
});

test('P3: absent novel stays absent on direct reduction and uses the old default on explicit replay', () => {
  const events = [answer([], 'control.02', jan(1))];
  events.push(answer(events, 'retention.01', jan(2)));
  for (const event of events) {
    delete event.payload.schedulePolicy;
    delete event.payload.novel;
    Object.assign(event.payload, {answer: 'old key', rules: 1});
  }
  assert.ok(state(events).study.every(e => e.novel === undefined));
  assert.equal(progress(events).retained, false);
  const replay = events.map(event => validateEvent(event, catalog, state(events), true));
  assert.ok(replay.every(e => e.payload.novel === true && e.payload.rules === 1 && e.payload.status === 'correct'));
  assert.equal(progress(replay).retained, true);
  events[1].payload.novel = false;
  assert.equal(validateEvent(events[1], catalog, state(events), true).payload.novel, false);
});
