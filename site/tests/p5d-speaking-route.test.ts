import assert from 'node:assert/strict';
import test from 'node:test';
import {emptySnapshot} from '../lib/course/record-engine.ts';
import {DEEP_VERSION} from '../lib/course/deep-grading.ts';
import {dailyMinuteProgress, dailyMinuteTarget, dailyStudyActivity} from '../lib/course/daily-study.ts';
import {lessonNeighbours} from '../lib/course/learner-path.ts';
import {speakingRoutePlan} from '../lib/course/next-action.ts';
import {activeMinutes, fastLessonIds, routeLessonIds, speakingPath} from '../lib/course/speaking-route.ts';
import type {LearningEvent} from '../lib/course/types.ts';

const now = Date.parse('2026-07-01T22:00:00Z');
const at = (seconds: number) => new Date(now + seconds * 1000).toISOString();
const chapterId = 'G.A0.09';
const dialogue = {dialogueId: 'D.A0.09.1', chapterId, step: 4, ok: true} as const;
function answer(seconds: number): LearningEvent {
  return {id: String(seconds), at: at(seconds), type: 'dialogue', payload: {...dialogue}};
}

test('41 first, 32 deferred before B1, eight optional in either path', () => {
  const ids = ['A0', 'A1', 'A2'].flatMap((level, i) =>
    Array.from({length: [20, 26, 35][i]}, (_, j) => 'G.' + level + '.' + String(j + 1).padStart(2, '0')));
  ids.push('G.B1.01', 'G.B2.01');
  const fast = speakingPath(ids);
  assert.equal(new Set(fastLessonIds).size, 41);
  assert.deepEqual(fast.required.slice(0, 41), fastLessonIds);
  assert.deepEqual(fast.required.slice(41, 73), ids.slice(8, -2).filter(id => !fastLessonIds.includes(id)));
  assert.deepEqual(fast.required.slice(73), ids.slice(-2));
  assert.deepEqual(fast.optional, ids.slice(0, 8));
  assert.deepEqual(routeLessonIds(ids, 'full'), ids);
  assert.deepEqual(speakingPath(ids, {route: 'full'}).required, ids.slice(8));
  assert.equal(lessonNeighbours(fast.required, 'G.A1.03')?.next, 'G.A1.25');
  assert.equal(lessonNeighbours(fast.required, 'G.A2.26')?.previous, 'G.A2.33');
  assert.equal(lessonNeighbours(ids, chapterId)?.previous, undefined);
  assert.equal(lessonNeighbours(ids, 'G.B2.01')?.next, undefined);
  assert.equal(lessonNeighbours(ids, 'G.A0.01'), undefined);
});

test('active time uses whole minutes, excludes long gaps and ignores unrelated events', () => {
  const s = emptySnapshot();
  assert.equal(activeMinutes(s, now), 0);
  assert.equal(activeMinutes(s, NaN), 0);
  for (const dailyMinutes of [5, 10, 20, 30, 45, 60, 90]) assert.equal(dailyMinuteTarget({dailyMinutes}), dailyMinutes);
  assert.equal(dailyMinuteTarget({dailyMinutes: 15, minutes: 90}), 10);
  s.preferences.dailyMinutes = 5;
  s.events = [0, -30, -60, -181, -301, -421, -421, 60].map(answer);
  s.events.push({...answer(-120), type: 'preference', payload: {dailyMinutes: 5}});
  const before = JSON.stringify(s);
  assert.deepEqual(dailyMinuteProgress(s, now), {target: 5, minutes: 5, reached: true, remaining: 0});
  assert.equal(JSON.stringify(s), before);
  assert.equal(dailyStudyActivity(s, new Date(now)).today.total, 1);
});

test('Bucharest midnight, invalid stamps and the repeated autumn hour', () => {
  const s = emptySnapshot();
  s.events = [answer(-3660), answer(-3600), answer(-3541), {...answer(0), at: 'invalid'}];
  assert.equal(activeMinutes(s, now), 0);
  assert.equal(dailyStudyActivity(s, new Date(now)).streak, 2);
  s.events = [{...answer(0), at: '2026-10-25T03:59:00+03:00'}, {...answer(1), at: '2026-10-25T03:01:00+02:00'}];
  assert.equal(activeMinutes(s, Date.parse('2026-10-25T01:02Z')), 2);
});

test('compact snapshots use study and dialogue timestamps without counting theory or duplicates', () => {
  const s = emptySnapshot();
  s.study = [{
    id: 'a', at: at(-90), chapterId, chapterVersion: DEEP_VERSION, exerciseId: 'x',
    action: 'attempt', mode: 'practice', assisted: true, skill: 'grammar',
  }];
  s.study.push({...s.study[0], id: 'b', action: 'read', at: at(-150)});
  s.dialogues = {[dialogue.dialogueId]: {...dialogue, at: at(0), ok: false}};
  assert.equal(activeMinutes(s, now), 1);
  assert.equal(dailyStudyActivity(s, new Date(now)).streak, 1);
  s.events = [answer(0)];
  assert.equal(dailyStudyActivity(s, new Date(now)).today.total, 2);
  const projection = {derived: {daily: {}, missionDone: {}, reports: [], streakBefore: 0}, watermark: null};
  assert.equal(dailyStudyActivity(s, new Date(now), projection).today.dialogues, 1);
});

test('review → lesson → talk → optional topic or next lesson, and end of course', () => {
  const s = emptySnapshot();
  const ids = ['G.A0.01', chapterId, 'G.B1.01'];
  const completed = new Map<string, number>();
  const plan = () => speakingRoutePlan(s, ids, {now, completed});
  assert.equal(speakingRoutePlan(s, [], {now, completed}).action, undefined);
  assert.deepEqual(plan().steps.map(step => step.page), ['learn', 'talk']);
  assert.equal(speakingRoutePlan(s, ids, {now, completed, review: {count: 2, minutes: 2}}).action?.page, 'review');
  completed.set(chapterId, now);
  assert.equal(plan().action?.page, 'talk');
  s.dialogues = {[dialogue.dialogueId]: {...dialogue, at: at(0)}};
  assert.equal(speakingRoutePlan(s, ids, {now, completed, topicAfter: () => 'T.FAMILY'}).action?.page, 'topic');
  assert.deepEqual(plan().steps.map(step => step.page), ['learn', 'talk']);
  completed.set(chapterId, now - 1000).set('G.B1.01', now);
  assert.equal(plan().action?.page, 'talk');
  s.dialogues['D.B1.01.1'] = {...dialogue, dialogueId: 'D.B1.01.1', chapterId: 'G.B1.01', at: at(0)};
  assert.equal(plan().action, undefined);
});

test('route preference and explicit resume work without raw events', () => {
  const s = emptySnapshot();
  const ids = ['G.A1.04', 'G.A1.25'];
  const opts = {now, completed: new Map<string, number>()};
  assert.equal(speakingRoutePlan(s, ids, opts).chapterId, 'G.A1.25');
  s.preferences.route = 'full';
  assert.equal(speakingRoutePlan(s, ids, opts).chapterId, 'G.A1.04');
  assert.equal(speakingRoutePlan(s, ids, {...opts, resumeId: 'G.A1.25'}).chapterId, 'G.A1.25');
});

test('a later dialogue cannot finish an earlier daily plan, skipping it leaves lessons open', () => {
  const s = emptySnapshot();
  const ids = ['G.A0.09', 'G.A0.10'];
  const options = {now, completed: new Map([[chapterId, now - 1000]])};
  s.events = [answer(60)];
  assert.equal(speakingRoutePlan(s, ids, options).action?.page, 'talk');
  assert.equal(speakingRoutePlan(s, ids, {...options, skipped: new Set([chapterId])}).action?.id, ids[1]);
  assert.equal(speakingRoutePlan(s, ids, {...options, now: now + 60000}).action?.id, ids[1]);
});

test('practice resumes independently of a later reference visit and a future answer', () => {
  const s = emptySnapshot();
  const ids = ['G.A0.09', 'G.A0.10'];
  s.study = [{
    id: 'a', at: at(-90), chapterId: ids[1], chapterVersion: DEEP_VERSION, exerciseId: 'x',
    action: 'attempt', mode: 'practice', assisted: true, skill: 'grammar',
  }];
  s.study.push({...s.study[0], id: 'b', chapterId, action: 'view', viewIntent: 'reference', at: at(-60)});
  s.study.push({...s.study[0], id: 'c', chapterId, at: at(1)});
  assert.equal(speakingRoutePlan(s, ids, {now, completed: new Map()}).action?.id, ids[1]);
});
