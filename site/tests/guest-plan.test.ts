import assert from 'node:assert/strict';
import { register } from 'node:module';
import test from 'node:test';
import { mount } from './fixtures/lesson-hook-harness.mjs';
import { DEEP_VERSION } from '../lib/course/deep-grading.ts';
import type { DeepChapter, StudyEvidence } from '../lib/course/deep-types.ts';
import { emptyLessonSession, lessonStorageKey, saveLessonSession } from '../lib/course/lesson-session.ts';
import { emptySnapshot } from '../lib/course/record-engine.ts';
import type { TodayContent } from '../lib/course/view-data/today-content.ts';
import { todayViewData } from '../lib/course/view-data/today.ts';

register('./fixtures/jsx-loader.mjs', import.meta.url, { data: { lessonInteractions: true } });
const { LessonRun } = await import('../app/screens/LessonFlow.tsx');
const now = new Date('2026-12-19T13:00:00Z');
const id = 'G.A1.03';
const exerciseId = id + '.practice.01';
const chapter = {
  id, level: 'A1', title: 'Урок', prerequisites: [], objectives: [], forms: [], examples: [],
  legacyLessonIds: [], sections: [{ key: 'usage', title: 'Мы', body: ['Пример.'] }],
  exercises: [{ id: exerciseId, objectiveId: 'o', familyId: 'f', mode: 'practice', kind: 'gap',
    prompt: '___ suntem aici.', answers: ['Noi'], hint: 'Кто?', explanation: 'Мы.' }],
} as unknown as DeepChapter;
const answer: StudyEvidence = {
  id: 'attempt-1', chapterId: id, chapterVersion: DEEP_VERSION, exerciseId, at: now.toISOString(),
  action: 'attempt', mode: 'practice', skill: 'grammar', status: 'correct', assisted: false, answer: 'Noi',
};

test('Сегодня учитывает очередь гостя после 401, но ждёт при истекшем входе в аккаунт', () => {
  const content = {
    projection: { chapters: [chapter], chapterVersion: DEEP_VERSION, sections: [], academy: [] },
    index: { deep: [chapter], academy: [], life: [] }, review: null,
  } as unknown as TodayContent;
  const snapshot = { ...emptySnapshot(), study: [answer] };
  const pendingEventIds = new Set([answer.id, 'preference-1']);
  const plan = (accountScope: string | null, status: 'signin' | 'saving') =>
    todayViewData({ content, snapshot, now, pendingEventIds, accountScope, status });
  assert.equal(plan(null, 'saving').awaitingResults, true);
  assert.equal(plan('account', 'signin').awaitingResults, true);
  assert.equal(plan('account', 'signin').tasks, 0);
  const guest = plan(null, 'signin');
  assert.equal(guest.awaitingResults, false);
  assert.equal(guest.tasks, 1);
  assert.deepEqual([...pendingEventIds], [answer.id, 'preference-1']);
  // Unsent workbook answers do not hide the plan. Anything else still does.
  const waits = (ids: string[], pendingWorkbook: number) => todayViewData({
    content, snapshot, now, pendingEventIds: new Set(ids), pendingWorkbook, accountScope: 'account', status: 'error',
  }).awaitingResults;
  assert.equal(waits(['workbook-1', 'workbook-2'], 2), false);
  assert.equal(waits(['workbook-1', 'preference-1'], 1), true);
  assert.equal(waits(['workbook-1', answer.id], 1), true);
});

test('переход к разговору после 401 оставляет ответ гостя в очереди', () => {
  const bundle = { chapter, coverage: {}, visuals: [], sources: {} };
  const key = lessonStorageKey(null, id, bundle);
  const screen = mount();
  const navigate = test.mock.fn();
  const learning = {
    accountScope: null, conflicts: [], hasPending: true, pendingEventIds: new Set([answer.id]),
    snapshot: { study: [{ ...answer, id: 'read', action: 'read' }, answer] },
    status: 'saving', send() {},
  };
  saveLessonSession(null, key, { ...emptyLessonSession, index: 2, receipts: { [exerciseId]: answer.id } });
  try {
    const render = () => screen.render(LessonRun, { bundle, learning, navigate, onClose() {} });
    assert.equal(render().props.stepKey, 'summary');
    assert.doesNotMatch(render().props.feedback.actionLabel, /Разговор/);
    learning.status = 'signin';
    const summary = render();
    assert.match(summary.props.feedback.actionLabel, /Разговор/);
    summary.props.feedback.onAction();
    assert.deepEqual(navigate.mock.calls[0].arguments, ['talk', id]);
    assert.equal(learning.pendingEventIds.has(answer.id), true);
    assert.equal(learning.snapshot.study.at(-1), answer);
  } finally {
    screen.unmount();
    saveLessonSession(null, key);
  }
});
