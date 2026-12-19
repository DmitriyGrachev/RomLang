import assert from 'node:assert/strict';
import { register } from 'node:module';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { emptySnapshot } from '../lib/course/record-engine.ts';
import { speakingPlan, todayViewData } from '../lib/course/view-data/today.ts';
import type { TodayContent } from '../lib/course/view-data/today-content.ts';

register('./fixtures/jsx-loader.mjs', import.meta.url, { data: { lessonInteractions: true } });
const { TodayPageContent } = await import('../app/screens/TodayPage.tsx');
const now = new Date('2026-12-19T13:00:00Z');
const ids = ['G.A0.09', 'G.A1.02', 'G.A1.04', 'G.A1.25', 'G.B1.01'];
function fixture(due = false) {
  const chapters = ids.map((id, order) => ({
    id, order, level: id.split('.')[1], examples: [{ ro: 'Bună ziua!', ru: 'Добрый день!' }],
    summary: 'Ответь соседу.', objectives: [], exercises: [], legacyLessonIds: [],
  }));
  const items = due ? [{ kind: 'word', refId: 'w', due: now.toISOString() }] : [];
  return {
    projection: { chapters, sections: [], academy: [] },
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
  const completed = new Map(ids.slice(0, 2).map(id => [id, +now]));
  const skipped = new Set(ids);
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
  const plan = speakingPlan(fixture(), emptySnapshot(), now, new Map(ids.map(id => [id, +now])));
  assert.deepEqual(plan.steps.map(step => step.page), ['course']);
  assert.equal(plan.nextId, undefined);
});
