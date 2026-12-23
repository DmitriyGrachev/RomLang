import { courseContinuation, speakingResumeId, speakingRoutePlan } from '../lib/course/next-action.ts';
import { lessonCompletions } from '../lib/course/lesson-words.ts';
import members from '../lib/course/lesson-members.json' with {type: 'json'};
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { emptySnapshot } from '../lib/course/record-engine.ts';
import { hasBackupProgress, speakingPlan, todayViewData } from '../lib/course/view-data/today.ts';
import { planSkips, skipPlanStep } from '../lib/course/reading-place.ts';
import { DEEP_VERSION } from '../lib/course/deep-grading.ts';
import type { TodayContent } from '../lib/course/view-data/today-content.ts';

register('./fixtures/jsx-loader.mjs', import.meta.url, { data: { lessonInteractions: true } });
const { TodayPageContent } = await import('../app/screens/TodayPage.tsx');
const now = new Date('2026-12-19T13:00:00Z');
const ids = ['G.A0.09', 'G.A1.02', 'G.A1.04', 'G.A1.25', 'G.B1.01'];
function fixture(due = false) {
  const chapters = ids.map((id, order) => ({
    id, order, level: id.split('.')[1], examples: [{ ro: 'Bună ziua!', ru: 'Добрый день!' }],
    summary: 'Ответь соседу.', objectives: [], legacyLessonIds: [],
    exercises: Array.from({ length: 10 }, (_, i) => ({ id: id + '.practice.' + i, mode: 'practice' })),
  }));
  const items = due ? [{ kind: 'word', key: 'word:w', refId: 'w', due: now.toISOString(), estSeconds: 10 }] : [];
  return {
    projection: { chapters, chapterVersion: DEEP_VERSION, sections: [], academy: [] },
    index: { deep: ids.map(id => ({ id, title: 'Поздоровайся' })), academy: [], life: [] },
    review: { items, dueItems: items, minutes: 1 },
  } as unknown as TodayContent;
}

test('P5b: first visit shows two steps, one main action, no empty counters', () => {
  const data = todayViewData({ content: fixture(), now, snapshot: emptySnapshot() });
  assert.deepEqual(data.speaking.steps.map(s => s.page), ['learn', 'talk']);
  assert.equal(data.speaking.steps[0].id, ids[0]);
  const html = renderToStaticMarkup(createElement(TodayPageContent, { data, navigate() {} }));
  assert.equal(html.match(/class="rl-day-primary"/g)?.length, 1);
  assert.match(html, /Поздоровайся/);
  assert.match(html, /Начать урок/);
  assert.doesNotMatch(html, /\b0 (?:минут|фраз|дней)|нет данных|Цель/);
});

test('P5b: queue precedes lesson, fast and full orders differ, minutes stay independent', () => {
  const snapshot = emptySnapshot();
  const completed = new Map(ids.slice(0, 2).map(id => [id, +now - 86_400_000]));
  const skipped = new Set([...ids, 'T.FAMILY']);
  const fast = speakingPlan(fixture(true), snapshot, now, completed, skipped);
  assert.deepEqual(fast.steps.map(s => s.page), ['review', 'learn', 'talk']);
  assert.equal(fast.wordIds[0], 'w');
  assert.equal(fast.nextId, 'G.A1.25');
  snapshot.preferences.route = 'full';
  snapshot.preferences.dailyMinutes = 20;
  const full = speakingPlan(fixture(), snapshot, now, completed, skipped);
  assert.equal(full.nextId, 'G.A1.04');
  assert.equal(full.minutes, 20);
});

test('P5b: after a lesson offer speech, then a skippable topic and its own conversation', () => {
  const snapshot = emptySnapshot();
  const completed = new Map([[ids[0], +now - 1000], [ids[1], +now]]);
  const topic = { id: 'T.FAMILY', title: 'Семья', after: ids[1], words: ['w'], cards: {}, dialogue: 'D.T.FAMILY.1' };
  const plan = (skip: string[] = []) => speakingPlan(fixture(), snapshot, now, completed, new Set(skip), () => topic);
  const first = () => plan().steps.find(s => !s.done);
  assert.equal(first()?.page, 'talk');
  assert.equal(first()?.id, ids[1]);
  assert.equal(plan().showTopicAfterSkip, true);
  assert.equal(plan([ids[1]]).steps[0].id, topic.id);
  assert.equal(plan([ids[1]]).skipId, topic.id);
  assert.equal(plan([topic.id]).skipId, ids[1]);
  assert.equal(plan([ids[1], topic.id]).steps[0].id, ids[3]);
  snapshot.dialogues = { d: { dialogueId: 'd', chapterId: ids[1], at: now.toISOString(), step: 4, ok: true } };
  assert.equal(first()?.page, 'topic');
  assert.equal(plan([topic.id]).steps[0].page, 'learn');
  snapshot.wordAttempts.w = [{ at: now.toISOString() } as typeof snapshot.wordAttempts.w[number]];
  assert.equal(first()?.page, 'talk');
  assert.equal(first()?.id, topic.id);
});

test('P5b: pending receipts suppress the main action and an old session keeps its address', () => {
  const content = fixture();
  content.savedSession = true;
  content.continuation = { chapter: content.projection.chapters[2], page: 'session', id: 'saved' };
  const snapshot = emptySnapshot();
  const plan = speakingPlan(content, snapshot, now, new Map());
  assert.equal(plan.steps[0].page, 'session');
  assert.equal(plan.steps[0].id, 'saved');
  const data = todayViewData({ content: fixture(), now, snapshot, pendingEventIds: new Set(['pending']) });
  const html = renderToStaticMarkup(createElement(TodayPageContent, { data, navigate() {} }));
  assert.match(html, /Ждём подтверждения/);
  assert.doesNotMatch(html, /rl-day-primary/);
});

test('P5b: a completed review belongs to its Bucharest day, then drops out', () => {
  const snapshot = emptySnapshot();
  snapshot.wordAttempts['phrase.A0.09.1'] = [{
    wordId: 'phrase.A0.09.1', at: '2026-12-19T21:59:00Z', mode: 'recall',
    answer: '', canonical: '', source: 'checked', correct: false, assisted: false, spelling: false,
  }];
  const at = (time: string) => speakingPlan(fixture(), snapshot, new Date(time), new Map()).steps[0];
  assert.equal(at('2026-12-19T21:58:00Z').page, 'learn');
  assert.equal(at('2026-12-19T21:59:30Z').done, true);
  assert.equal(at('2026-12-19T21:59:30Z').title, 'Повторить 1 фразу');
  assert.equal(at('2026-12-19T22:00:00Z').page, 'learn');
});

test('P5b: no missing chapter destination after the last lesson', () => {
  const finished = new Map(ids.map(id => [id, +now]));
  const last = speakingPlan(fixture(), emptySnapshot(), now, finished);
  assert.deepEqual(last.steps.map(step => [step.page, step.done]), [['learn', true], ['talk', undefined]]);
  const plan = speakingPlan(fixture(), emptySnapshot(), now, finished, new Set(ids));
  assert.deepEqual(plan.steps.map(step => step.page), ['course']);
  assert.equal(plan.nextId, undefined);
});

test('P5b: deliberate lesson view resumes before any answer, ignoring reference and future views', () => {
  const snapshot = emptySnapshot();
  const view = {
    id: 'start', chapterId: ids[1], chapterVersion: DEEP_VERSION, at: now.toISOString(),
    action: 'view', viewIntent: 'study', assisted: false, skill: 'grammar',
  } as const;
  snapshot.study.push(view, { ...view, id: 'ref', chapterId: ids[2], viewIntent: 'reference' },
    { ...view, id: 'future', chapterId: ids[3], at: new Date(+now + 1).toISOString() });
  const step = speakingPlan(fixture(), snapshot, now, new Map()).steps[0];
  assert.equal(step.id, ids[1]);
  assert.equal(step.action, 'Продолжить урок');
  assert.equal(step.label, 'Урок 1');
  assert.equal(step.title, 'Назови свой возраст и скажи, что у тебя есть');
});

test('P5b: persistent skips are scoped and preserve earlier tab skips', () => {
  function store() {
    const data = new Map<string, string>();
    return {
      getItem: (key: string) => data.get(key) ?? null,
      setItem: (key: string, value: string) => { data.set(key, value); },
    };
  }
  const local = store();
  const session = store();
  const blocked = { getItem() { throw Error(); }, setItem() { throw Error(); } };
  skipPlanStep('a', ids[1], blocked, session);
  skipPlanStep('a', 'T.FAMILY', local, session);
  assert.deepEqual(planSkips('a', local, store()), new Set([ids[1], 'T.FAMILY']));
  assert.equal(planSkips('b', local, session).size, 0);
  assert.equal(skipPlanStep('a', ids[1], blocked, blocked).has(ids[1]), true);
});

test('P5b: compact history counts for backup reminders even without raw events', () => {
  const snapshot = emptySnapshot();
  const at = now.toISOString();
  assert.equal(hasBackupProgress(snapshot, null), false);
  assert.equal(hasBackupProgress(snapshot, { at, createdAt: at, id: 'saved' }), true);
});

test('P1-02 — оба плана сохраняют старое место и продолжают незаконченный повтор', () => {
  const content = fixture();
  const chapterId = 'G.A1.03';
  const chapter = content.projection.chapters[1];
  chapter.id = chapterId;
  const catalog = content.projection.chapters.map(c => c.id);
  const snapshot = emptySnapshot();
  const at = (delta: number) => new Date(+now + delta).toISOString();
  const view = {
    id: 'legacy', chapterId, chapterVersion: DEEP_VERSION, at: at(-5000),
    action: 'view', assisted: false, skill: 'grammar',
  } as const;
  snapshot.study.push(view, {...view, id: 'earlier', chapterId: ids[0], at: at(-4000)});
  content.continuation = courseContinuation(snapshot, content.projection);
  assert.equal(content.continuation?.chapter.id, chapterId);
  const check = (page: string, id = chapterId) => {
    const completed = lessonCompletions(snapshot);
    const today = speakingPlan(content, snapshot, now, completed).steps.find(s => !s.done);
    const path = speakingRoutePlan(snapshot, catalog, {now: +now, completed}).action;
    for (const step of [today, path]) assert.deepEqual([step?.page, step?.id], [page, id]);
  };
  check('learn');
  snapshot.study.push({...view, id: 'explicit', chapterId: ids[0], viewIntent: 'study', at: at(-6000)});
  check('learn', ids[0]);
  const series = members[chapterId].map((exerciseId, i) => ({
    ...view, id: exerciseId, exerciseId, action: 'attempt' as const, mode: 'practice', at: at(-3000 + i),
  }));
  snapshot.study.push(...series);
  check('talk');
  snapshot.study.push({...series[0], id: 'review', studyIntent: 'review', at: at(-2000)},
    {...series[0], id: 'training', intent: 'training', at: at(-1500)});
  check('talk');
  const replay = series.map((e, i) => ({...e, id: 'again-' + i, at: at(-1000 + i)}));
  snapshot.study.push(replay[0]);
  check('learn');
  snapshot.study.push(...replay.slice(1));
  check('talk');
});

test('a corrected mistake or a look at a finished lesson does not open it again', () => {
  const chapterId = 'G.A1.03';
  const catalog = [ids[0], chapterId, ids[3]];
  const snapshot = emptySnapshot();
  const at = (delta: number) => new Date(+now + delta).toISOString();
  const base = {
    id: 'open', chapterId, chapterVersion: DEEP_VERSION, at: at(-9000),
    action: 'view', viewIntent: 'study', assisted: false, skill: 'grammar',
  } as const;
  const resume = () => speakingResumeId(snapshot, catalog, {now: +now, completed: lessonCompletions(snapshot)});
  const answer = (exerciseId: string, i: number, extra = {}) => ({
    ...base, id: 'a' + i, exerciseId, action: 'attempt' as const, viewIntent: undefined, mode: 'practice' as const,
    status: 'correct' as const, at: at(-8000 + i), ...extra,
  });
  const list = members[chapterId];
  snapshot.study.push(base);
  assert.equal(resume(), chapterId);
  snapshot.study.push(...list.map((id, i) => answer(id, i, i ? {} : {status: 'incorrect'})));
  assert.equal(resume(), undefined);
  snapshot.study.push(answer(list[0], 1000, {assisted: true}));
  assert.equal(resume(), undefined);
  snapshot.study.push({...base, id: 'look', at: at(-5000)});
  assert.equal(resume(), undefined);
  snapshot.study.push(answer(list[0], 4000, {assisted: true}));
  assert.equal(resume(), chapterId);
  const reopened = snapshot.study.length;
  snapshot.study.push(...list.slice(1).map((id, i) => answer(id, 4001 + i)));
  assert.equal(resume(), undefined);

  // The unfinished second series survives one more look at the lesson.
  snapshot.study.length = reopened;
  snapshot.study.push({...base, id: 'look again', at: at(-3000)});
  assert.equal(resume(), chapterId);

  // «Начать урок заново» sends no view, and every answer counts as helped. It starts from tasks that had no mistake.
  snapshot.study = snapshot.study.filter(e => Date.parse(e.at) < +now - 6000);
  assert.equal(resume(), undefined);
  snapshot.study.push(...list.slice(0, 3).map((id, i) => answer(id, 3000 + i, {assisted: true})));
  assert.equal(resume(), chapterId);
});
