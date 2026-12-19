import assert from 'node:assert/strict';
import test from 'node:test';
import {deepChapterMap, deepChapters, deepCounts, studyLevels} from '../lib/course/deep.ts';
import {bucharestDay} from '../lib/course/daily-event.ts';
import {isRetiredExercise} from '../lib/course/learner-path.ts';
import {DAY_MS} from '../lib/course/review-schedules.ts';
import {chapterProgress, controlSeries, nextStudyReview, retentionAccess, retentionSeries} from '../lib/course/deep-progress.ts';
import {familiarWait} from '../lib/course/retention-schedule.ts';
import type {DeepChapter, StudyEvidence} from '../lib/course/deep-types.ts';
import {preparePracticeAttempt, readPracticeDraft} from '../lib/course/practice-draft.ts';
import {emptySnapshot} from '../lib/course/record-engine.ts';
import {objectiveSource} from '../lib/course/review-queue.ts';
import {validateStudyPayload} from '../lib/course/study-validation.ts';

function followQueue(chapter: DeepChapter, goal: string, failFirst: boolean) {
  const snapshot = emptySnapshot();
  const history = snapshot.study;
  const studyChapters = new Map([[chapter.id, chapter]]);
  const catalog = {studyChapters, wordIds: new Set<string>()};
  const items = chapter.exercises.filter(e => e.objectiveId === goal && e.mode !== 'practice' && !isRetiredExercise(e.id));
  const remaining = new Set(items.map(e => e.id));
  const firstDays = new Map<string, number>();
  let now = Date.parse('2026-01-10T12:00:00Z');
  const start = Date.parse(bucharestDay(now)!);
  let cycles = 0;
  let failed = false;
  while (remaining.size && cycles < 20) {
    let mode: 'control' | 'retention' = 'control';
    let queued;
    if (history.length) {
      const due = nextStudyReview(chapter.id, history, chapter, now);
      assert.ok(due, goal);
      now = Math.max(now, Date.parse(due));
      [queued] = objectiveSource.items(snapshot, now, catalog);
      assert.ok(queued?.route, goal);
      mode = queued.route.includes('~retention~') ? 'retention' : 'control';
      cycles++;
    }
    const route = chapter.id + '~' + mode + '~' + goal;
    const draft = readPracticeDraft(null, route, chapter, mode, history, goal, now);
    assert.equal(draft.mode, mode, goal);
    if (queued) {
      assert.equal(queued.route, route);
      assert.equal(queued.exerciseId, draft.ids[draft.index]);
    }
    for (const id of draft.ids.slice(draft.index)) {
      assert.equal(isRetiredExercise(id), false, id);
      const item = items.find(e => e.id === id)!;
      const access = retentionAccess(chapter, item, history, now);
      if (mode === 'retention') assert.ok(access.available, id);
      const wrong: boolean = failFirst && !failed && item.mode === 'retention';
      const input = preparePracticeAttempt(chapter, item, history, now, access.role,
        wrong ? 'ошибка' : item.answers[0], false);
      assert.ok(input, id);
      const at = new Date(now++).toISOString();
      const payload = validateStudyPayload(input, studyChapters, history, at, () => undefined);
      assert.equal(payload.status, wrong ? 'incorrect' : 'correct', id);
      if (access.familiarAt && access.available) {
        assert.equal(payload.novel, false, id);
        assert.equal(payload.reassessment, true, id);
      }
      if (failed && cycles === 2) assert.ok(item.recovery, id);
      failed ||= wrong;
      history.push({...payload, at, id: 'check-' + history.length} as StudyEvidence);
      if (remaining.delete(id)) firstDays.set(id, (Date.parse(bucharestDay(at)!) - start) / DAY_MS);
    }
  }
  assert.equal(failed, failFirst);
  assert.deepEqual(chapterProgress(chapter, history).attempts, history, goal);
  return {cycles, history, missing: [...remaining], firstDays};
}

type Run = {firstDays: Map<string, number>; clean: number; retry: number};

function calendarStats(runs: Run[]) {
  const checks = runs.flatMap(run => [...run.firstDays.values()]);
  const objectives = runs.map(run => Math.max(...run.firstDays.values()));
  const stats = (days: number[]) => {
    days.sort((a, b) => a - b);
    const middle = Math.floor(days.length / 2);
    const median = (days[middle] + days[Math.floor((days.length - 1) / 2)]) / 2;
    const after = (limit: number) => days.filter(day => day > limit).length;
    return {count: days.length, max: days.at(-1), median, after90: after(90), after180: after(180), after365: after(365)};
  };
  return {checks: stats(checks), objectives: stats(objectives),
    clean: Math.max(...runs.map(run => run.clean)), retry: Math.max(...runs.map(run => run.retry))};
}

test('every check is presented through the scheduled route, also after one failed retention', t => {
  const missing: string[] = [];
  const all: Run[] = [];
  for (const level of studyLevels) {
    const runs = deepChapters.filter(c => c.level === level).flatMap(chapter =>
      chapter.objectives.map(({id}) => {
        const clean = followQueue(chapter, id, false);
        const retry = followQueue(chapter, id, true);
        missing.push(...clean.missing, ...retry.missing);
        return {firstDays: clean.firstDays, clean: clean.cycles, retry: retry.cycles};
      }));
    all.push(...runs);
    t.diagnostic(JSON.stringify({level, ...calendarStats(runs)}));
  }
  const total = calendarStats(all);
  t.diagnostic(JSON.stringify(total));
  const lateChecks = all.flatMap(run => [...run.firstDays].filter(([, day]) => day > 90));
  t.diagnostic(JSON.stringify({lateChecks}));
  assert.equal(all.length, deepCounts.objectives);
  assert.deepEqual(missing, []);
  assert.equal(total.checks.after365, 0);
  assert.equal(total.checks.max, 269);
});

test('B2.21 prefers unseen examples only once their family is due, including after help', () => {
  const chapter = deepChapterMap.get('G.B2.21')!;
  const goal = 'G.B2.21.o1';
  const {history, firstDays} = followQueue(chapter, goal, false);
  const third = 'G.B2.21.retention.03';
  const fourth = 'G.B2.21.retention.04';
  assert.equal(firstDays.get(third), 149);
  assert.equal(firstDays.get(fourth), 269);
  const index = history.findIndex(e => e.exerciseId === third);
  const event = history[index];
  assert.ok(event.reassessment && !event.novel);

  // Open help just inside the cooldown window before the scheduled visit.
  const now = Date.parse(event.at);
  const before = history.slice(0, index).filter(e => Date.parse(e.at) < now - familiarWait);
  const at = new Date(now - familiarWait + 1).toISOString();
  const help = validateStudyPayload({chapterId: chapter.id, action: 'help', targetId: third},
    deepChapterMap, before, at, () => undefined);
  before.push({...help, id: 'help', at} as StudyEvidence);
  const selected = (time: number) => retentionSeries(chapter, before, time)
    .find(e => e.mode === 'retention' && e.objectiveId === goal)?.id;
  assert.equal(selected(now), 'G.B2.21.retention.05');
  assert.equal(selected(now + 1), fourth);
});

test('A059 rotates the B2.08 genitive into the familiar family without changing historical selection', () => {
  const chapter = deepChapterMap.get('G.B2.08')!;
  const {history} = followQueue(chapter, 'G.B2.08.o3', false);
  const index = history.findIndex(e => e.exerciseId === 'G.B2.08.retention.03');
  assert.ok(index > 0);
  const event = history[index];
  assert.ok(event.reassessment && !event.novel && !event.assisted);
  const before = history.slice(0, index);
  const now = Date.parse(event.at);
  assert.equal(retentionSeries(chapter, before, now, true).find(e =>
    e.mode === 'retention' && e.objectiveId === event.objectiveId)?.id, 'G.B2.08.retention.01');
});

test('a hint and a later attempt rotate controls without resetting the family cooldown', () => {
  const chapter = deepChapterMap.get('G.B2.08')!;
  const family = chapter.exercises.filter(item => item.familyId === 'G.B2.08.control.mechanism3');
  const [a, b, c] = family;
  const start = Date.parse('2026-01-10T12:00:00Z');
  const history: StudyEvidence[] = [];
  for (const [i, item] of [a, b, c, a].entries()) {
    const at = new Date(start + i).toISOString();
    const input = i === 0 ? {action: 'help', targetId: item.id}
      : {action: 'attempt', exerciseId: item.id, answer: item.answers[0]};
    const payload = validateStudyPayload({...input, chapterId: chapter.id},
      new Map([[chapter.id, chapter]]), history, at, () => undefined);
    history.push({...payload, id: 'contact-' + i, at} as StudyEvidence);
    const due = start + i + familiarWait;
    const next = controlSeries(chapter, [...history].reverse(), due).find(e => e.familyId === a.familyId)!;
    assert.equal(next.id, [b, c, a, b][i].id);
    assert.equal(retentionAccess(chapter, next, history, due - 1).available, false);
    assert.equal(retentionAccess(chapter, next, history, due).available, true);
  }
});
