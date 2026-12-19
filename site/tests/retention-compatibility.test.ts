import assert from 'node:assert/strict';
import test from 'node:test';
import * as base from './fixtures/retention-9fd259e.ts';
import {archivedChapters} from './fixtures/practice-selection.mjs';
import {deepChapterMap, deepChapters} from '../lib/course/deep.ts';
import {isRetiredExercise} from '../lib/course/learner-path.ts';
import * as progress from '../lib/course/deep-progress.ts';
import * as navigation from '../lib/course/next-action.ts';
import * as queue from '../lib/course/review-queue.ts';
import {emptySnapshot} from '../lib/course/record-engine.ts';
import type {DeepChapter, DeepExercise, StudyEvidence} from '../lib/course/deep-types.ts';

// Compare the historical projection explicitly. The next live attempt always
// uses the current policy, even for an entirely historical journal.
const current = {
  ...progress, ...navigation, ...queue,
  objectiveReviewSchedules: (chapter: DeepChapter, history: StudyEvidence[]) =>
    progress.objectiveReviewSchedules(chapter, history, undefined, true),
  retentionSeries: (chapter: DeepChapter, history: StudyEvidence[], now: number) =>
    progress.retentionSeries(chapter, history, now, true),
  nextStudyReview: (id: string, history: StudyEvidence[], chapter: DeepChapter) =>
    progress.nextStudyReview(id, history, chapter, undefined, true),
  studyReviewMode: (id: string, history: StudyEvidence[], now: number, chapter: DeepChapter) =>
    progress.studyReviewMode(id, history, now, chapter, true),
  chapterCheckTarget: (id: string, history: StudyEvidence[], now: number, chapter: DeepChapter) =>
    navigation.chapterCheckTarget(id, history, now, chapter, true),
  chapterDisplayStatus: (chapter: DeepChapter, history: StudyEvidence[]) =>
    navigation.chapterDisplayStatus(chapter, history, true),
  objectiveQueueSchedules: (chapters: typeof deepChapterMap, history: StudyEvidence[], now: number) =>
    queue.objectiveQueueSchedules(chapters, history, now, true),
  objectiveSource: queue.historicalObjectiveSource,
};
const jan = (day: number) => Date.UTC(2026, 0, 1, 10) + Math.round((day - 1) * 86_400_000);
type Entry = [day: number, item: DeepExercise, kind?: 'wrong' | 'help' | 'assisted', answer?: string];

function journal(chapter: DeepChapter, entries: Entry[]) {
  const study: StudyEvidence[] = [];
  const bank = new Map([[chapter.id, chapter]]);
  for (const [day, item, kind, answer] of entries) {
    const at = new Date(jan(day)).toISOString();
    const action = kind === 'help' ? {action: 'help', targetId: item.id} : {
      action: 'attempt', exerciseId: item.id, assisted: kind === 'assisted',
      answer: answer ?? (kind === 'wrong' ? 'eroare' : item.answers[0]),
    };
    const payload = base.validateStudyPayload({chapterId: chapter.id, ...action}, bank, study, at, () => undefined);
    assert.ok(!('schedulePolicy' in payload));
    study.push({...payload, at, id: 'legacy.' + study.length} as StudyEvidence);
  }
  return study;
}

function priorBank(chapter: DeepChapter): DeepChapter {
  return {...chapter, exercises: chapter.exercises.filter(item => (item.sinceSchedulePolicy ?? 1) < 5)};
}

function compare(chapter: DeepChapter, entries: Entry[], day: number) {
  chapter = priorBank(chapter);
  const study = journal(chapter, entries);
  const now = jan(day);
  const studyChapters = new Map([[chapter.id, chapter]]);
  const catalog = {wordIds: new Set<string>(), studyChapters};
  const snapshot = {...emptySnapshot(), study};
  function result(engine: typeof current | typeof base) {
    return {
      goals: engine.objectiveProgress(chapter, study),
      schedules: engine.objectiveReviewSchedules(chapter, study),
      admission: chapter.objectives.map(o => engine === base
        ? base.retentionReadyAt(chapter.id, o.id, study)
        : progress.retentionReadyAt(chapter, o.id, study, undefined, true)),
      series: engine.retentionSeries(chapter, study, now).map(item => item.id),
      due: engine.nextStudyReview(chapter.id, study, chapter),
      mode: engine.studyReviewMode(chapter.id, study, now, chapter),
      status: engine.chapterDisplayStatus(chapter, study),
      completed: engine.completedChapterCount([chapter], study, now),
      route: engine.chapterCheckTarget(chapter.id, study, now, chapter),
      checks: engine.objectiveQueueSchedules(studyChapters, study, now).flatMap(entry => entry.goals),
      items: engine.objectiveSource.items(snapshot, now, catalog),
    };
  }
  const actual = result(current);
  try {
    assert.deepEqual(actual, result(base));
  } catch (error) {
    throw new Error(JSON.stringify({day, entries: entries.map(([d, e, k]) => [d, e.id, k])}), {cause: error});
  }
  return actual;
}

// A1.09 still has the classic two controls and two delayed families for o1.
// Replay the same timeline independently, without reactivating retired A0 IDs.
const classic = priorBank(deepChapterMap.get('G.A1.09')!);
const classicCheck = classic.exercises.find(item => item.id === classic.id + '.retention.01')!;

function helpOnly(chapter: DeepChapter): Entry[] {
  const item = (suffix: string) => chapter.exercises.find(e => e.id === chapter.id + '.' + suffix)!;
  return [[1, item('control.01')], [2, item('retention.01'), 'help'], [2, item('o1.recovery'), 'help']];
}

test('P3-5: two help-only exposures never qualified for a historical reassessment', () => {
  const chapter = deepChapterMap.get('G.A0.01')!;
  const item = (suffix: string) => chapter.exercises.find(e => e.id === chapter.id + '.' + suffix)!;
  const entries = helpOnly(chapter);
  assert.deepEqual(compare(chapter, entries, 45).items, []);
  const study = journal(chapter, entries);
  const prior = helpOnly(classic);
  assert.deepEqual(compare(classic, prior, 45).items, []);
  const previous = journal(classic, prior);
  assert.equal(progress.retentionAccess(classic, classicCheck, previous, jan(23) - 1).role, 'training');
  assert.equal(progress.retentionAccess(classic, classicCheck, previous, jan(45)).role, 'evidence');
  assert.equal(progress.retentionAccess(chapter, item('retention.01'), study, jan(45)).role, 'training');
  assert.equal(progress.retentionAccess(chapter, item('retention.acasa'), study, jan(45)).role, 'evidence');
});

function failedRetry(chapter: DeepChapter): Entry[] {
  const item = (suffix: string) => chapter.exercises.find(exercise => exercise.id === chapter.id + '.' + suffix)!;
  return [
    [1, item('control.01')], [2, item('retention.01')], [9, item('o1.recovery')],
    [22, item('control.01')], [23, item('control.02'), 'wrong', 'Ana este acolo.'],
  ];
}

test('P3-7: historical status follows the old clock, live access admits a spaced family without changing credit', () => {
  const chapter = deepChapterMap.get('G.A0.01')!;
  const item = (suffix: string) => chapter.exercises.find(exercise => exercise.id === chapter.id + '.' + suffix)!;
  const entries = failedRetry(chapter);
  const historical = compare(chapter, entries, 25);
  assert.equal(historical.status, 'studying');
  assert.equal(historical.due, new Date(jan(43)).toISOString());
  assert.equal(historical.route.id, chapter.id + '~control');
  assert.deepEqual(historical.items, []);
  const study = journal(chapter, entries);
  assert.deepEqual(progress.objectiveProgress(chapter, study), historical.goals);
  const prior = failedRetry(classic);
  const previous = journal(classic, prior);
  const original = compare(classic, prior, 25);
  assert.equal(original.due, historical.due);
  assert.deepEqual(progress.objectiveProgress(classic, previous), original.goals);
  assert.equal(navigation.chapterDisplayStatus(classic, previous), 'pending-delayed-check');
  assert.equal(navigation.chapterCheckTarget(classic.id, previous, jan(25), classic).id, classic.id + '~retention');
  assert.equal(progress.nextStudyReview(classic.id, previous, classic, jan(25)), new Date(jan(23)).toISOString());
  assert.equal(progress.retentionSeries(classic, previous, jan(25))[0].id, classicCheck.id);

  // Both old controls were familiar. Policy 5 has an unseen control, so
  // the failed control can be retried immediately without moving the date.
  assert.equal(navigation.chapterDisplayStatus(chapter, study), 'studying');
  assert.equal(navigation.chapterCheckTarget(chapter.id, study, jan(25), chapter).id, chapter.id + '~control');
  const retry = progress.controlSeries(chapter, study, jan(25)).find(e => e.objectiveId === item('control.02').objectiveId);
  assert.equal(retry?.id, item('control.mesaj-dan').id);
  assert.equal(progress.nextStudyReview(chapter.id, study, chapter, jan(25)), new Date(jan(23)).toISOString());
  const next = progress.retentionSeries(chapter, study, jan(25))[0];
  assert.ok(next && !isRetiredExercise(next.id));
  assert.equal(next.objectiveId, item('retention.01').objectiveId);
  assert.equal(next.id, item('retention.acasa').id);
});

test('P1-1: policy 1 retains the original admission after a later control failure', () => {
  const chapter = deepChapterMap.get('G.B2.26')!;
  const item = (suffix: string) => chapter.exercises.find(item => item.id === chapter.id + '.' + suffix)!;
  const control = item('control.02');
  const delayed = item('retention.01');
  const recovery = item('o2.recovery');
  // In the old bank both controls had been seen. The expanded bank has
  // a fresh control, so the next route changes, but the earned credit cannot.
  const prior = {...chapter, exercises: chapter.exercises.filter(e => (e.sinceSchedulePolicy ?? 1) < 4)};
  const failures: Entry[] = [[1, control], [23, item('control.10'), 'wrong']];
  const result = compare(prior, failures, 24);
  const expanded = compare(chapter, failures, 24);
  assert.deepEqual(expanded.goals, result.goals);
  assert.equal(expanded.due, new Date(jan(23)).toISOString());
  assert.equal(expanded.mode, 'control');
  assert.equal(result.due, new Date(jan(2)).toISOString());
  assert.equal(result.mode, 'retention');
  assert.equal(result.status, 'pending-delayed-check');
  assert.deepEqual(result.checks[0].checks.map(check => check.mode), ['retention', 'control']);
  assert.equal(result.route.id, 'G.B2.26~retention');

  // The other review journals, validated by the old server in delivery order.
  compare(chapter, [[1, control], [2, delayed], [2 - 10/86400, delayed, 'help']], 3);
  compare(chapter, [[1, control], [2, delayed], [23, delayed, 'wrong'], [6, delayed, 'help']], 24);
  compare(chapter, [[1, control], [3, delayed], [2, delayed]], 4);
  const checks: Entry[] = [[1, control], [2, delayed], [9, item('retention.06')], [30, recovery]];
  for (const suffix of ['retention.01', 'retention.02', 'retention.03', 'retention.06', 'o2.recovery']) {
    checks.push([89, item(suffix), 'help']);
  }
  compare(chapter, checks, 90);
});

for (const archived of [false, true]) test('policy 1 matches 9fd259e for thirteen histories per objective and a full pass per chapter on ' +
  (archived ? 'the original rules-4 bank' : 'the expanded bank before policy 5'), () => {
  let total = 0, pairs = 0;
  const chapters: DeepChapter[] = archived ? [...archivedChapters(4).values()]
    : deepChapters.filter(c => (c.sinceSchedulePolicy ?? 1) < 5).map(priorBank);
  for (const chapter of chapters) {
    const full: Entry[] = [];
    for (const {id} of chapter.objectives) {
      const tasks = chapter.exercises.filter(item => item.objectiveId === id);
      const c = tasks.find(item => item.mode === 'control')!;
      const second = tasks.find(item => item.mode === 'control' && item.familyId !== c.familyId)!;
      const p = tasks.find(item => item.mode === 'practice')!;
      const retention = tasks.filter(item => item.mode === 'retention')
        .filter((item, index, list) => list.findIndex(other => other.familyId === item.familyId) === index);
      if (retention.length === 2) pairs++;
      const [a, b, d = a] = retention;
      const cases: [number, Entry[]][] = [
        [1, [[1, p]]],
        [2, [[1, p, 'wrong'], [2, c, 'assisted']]],
        [24, [[1, c], [23, second, 'wrong']]],
        [4, [[1, c], [1, second, 'wrong'], [3, a, 'wrong']]],
        [9, [[1, c], [2, a], [3, b]]],
        [24, [[1, c], [1.5, a], [2, b], [23, a]]],
        [40, [[1, c], [1, second], [2, a, 'wrong'], [3, b, 'wrong']]],
        [30, [[1, c], [3, a], [2, a], [10, b, 'help']]],
        [31, [[1, c], [2.57, a], [2.61, b], [4, d]]],
        [91, [[1, c], [2, a], [9, b], [30, d]]],
        [260, [[1, c], [2, a], [9, b], [30, d], [91, b], [160, a]]],
        [3, [[1, c], [3 + 30/86400, a, 'wrong']]],
        [3, [[1, c], [3 + 30/86400, a, 'help']]],
      ];
      for (const [day, entries] of cases) {
        compare(chapter, entries, day);
        total++;
      }
      full.push([1, c], [2, a]);
    }
    assert.equal(compare(chapter, full, 10).completed, 1);
    total++;
  }
  assert.equal(pairs, archived ? 191 : 166);
  assert.equal(total, archived ? 4800 : 5760);
});

test('P3-F: historical candidates do not grant admission on empty and help-only journals', () => {
  const chapter = deepChapterMap.get('G.A0.01')!;
  const first = chapter.exercises.find(item => item.mode === 'retention')!;
  for (const entries of [[], [[1, first, 'help']]] as Entry[][]) {
    const study = journal(chapter, entries);
    assert.deepEqual(compare(chapter, entries, 2).series, ['01', '02', '03'].map(n => chapter.id + '.retention.' + n));
    assert.deepEqual(progress.retentionSeries(chapter, study, jan(2)), []);
    assert.equal(progress.retentionAccess(chapter, first, study, jan(2)).available, false);
  }
});
