import assert from 'node:assert/strict';
import { register } from 'node:module';
import { test } from 'node:test';
import { act, createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Learning } from '../app/components/useLearning';
import { ActiveStudySession } from '../lib/course/active-study-session.ts';
import { deepChapterMap } from '../lib/course/deep.ts';
import { DEEP_VERSION } from '../lib/course/deep-grading.ts';
import { emptySnapshot } from '../lib/course/record-engine.ts';
import { startStudySession, studySessionStorageKey } from '../lib/course/study-session.ts';
import { todayRoot } from './fixtures/today-dom.ts';

register('./fixtures/jsx-loader.mjs', import.meta.url, { data: { lessonInteractions: true } });
const { default: PracticeHub } = await import('../app/components/PracticeHub.tsx');

const scope = 'a'.repeat(64);
const chapter = deepChapterMap.get('G.B1.01')!;

function setup() {
  const snapshot = emptySnapshot();
  snapshot.preferences.dailyTarget = 15;
  const learning = { snapshot, accountScope: scope } as Learning;
  const sessionMemory = new ActiveStudySession();
  const calls: [string, string | undefined][] = [];
  const navigate = (page: string, id?: string) => { calls.push([page, id]); };
  const screen = createElement(PracticeHub, { learning, navigate, sessionMemory });
  return { screen, snapshot, sessionMemory, calls };
}

test('P7practice — one primary action, no empty queue and no foreign draft', async () => {
  const { screen, sessionMemory, calls, snapshot } = setup();
  const source = chapter.id;
  sessionMemory.remember(startStudySession({ source, size: 5, id: source + '~5' }, [], 'b'.repeat(64))!);
  const html = renderToStaticMarkup(screen);
  assert.equal(html.match(/rl-practice-primary/g)?.length, 1);
  assert.doesNotMatch(html, /Пора повторить|Продолжить занятие|Аудирование|Самостоятельная проверка/);
  const { root, container, close } = todayRoot();
  try {
    await act(() => root.render(screen));
    container.findButton('Начать практику')!.click();
    assert.equal(calls[0][0], 'session');
    assert.match(calls[0][1]!, /~15$/);
    for (const [label, page] of [
      ['Узнать свой уровень', 'diagnostic'], ['Письмо', 'writing'], ['Мои слова', 'cards'],
      ['Окончания', 'endings'], ['Румынский в жизни', 'contexts'],
    ]) {
      container.findButton(label)!.click();
      assert.deepEqual(calls.at(-1), [page, undefined]);
    }
    assert.deepEqual(snapshot.study, []);
  } finally { await close(); }
});

test('P7practice — exact stored route and topic links survive a change of daily target', async () => {
  const { screen, calls } = setup();
  const source = chapter.id;
  const route = { source, id: source + '~5', size: 5 as const };
  const saved = { ...startStudySession(route, [], scope)!, draft: 'Știu puțin' };
  const { root, container, close } = todayRoot();
  try {
    Object.assign(window, { sessionStorage: {
      getItem: (key: string) => key === studySessionStorageKey(scope) ? JSON.stringify(saved) : null,
    } });
    await act(() => root.render(screen));
    assert(!container.textContent.includes(saved.draft));
    for (const label of ['Продолжить занятие', 'Правило текущего задания', 'На слух', 'Речь']) {
      container.findButton(label)!.click();
    }
    assert.deepEqual(calls, [
      ['session', route.id], ['deep', source + '~study'], ['listening', source], ['speaking', source],
    ]);
  } finally { await close(); }
});

test('P7practice — resume mistakes in memory without editing the draft or recording evidence', async () => {
  const { screen, snapshot, calls, sessionMemory } = setup();
  const item = chapter.exercises.find(exercise => exercise.mode === 'practice')!;
  snapshot.study.push({
    id: item.id, chapterId: chapter.id, chapterVersion: DEEP_VERSION, action: 'attempt',
    at: new Date().toISOString(), skill: 'grammar', assisted: false, exerciseId: item.id,
    mode: item.mode, objectiveId: item.objectiveId, familyId: item.familyId, status: 'incorrect',
    novel: true, practiceRevision: item.practiceRevision, answer: 'nu',
  });
  const route = { source: 'mistakes', id: 'mistakes~5', size: 5 as const };
  const round = startStudySession(route, snapshot.study, scope);
  assert(round);
  sessionMemory.remember({ ...round, draft: 'încă' });
  const before = structuredClone([sessionMemory.read(), snapshot.study]);
  const { root, container, close } = todayRoot();
  try {
    await act(() => root.render(screen));
    container.findButton('Продолжить разбор')!.click();
    assert.deepEqual(calls, [['session', route.id]]);
    assert.deepEqual([sessionMemory.read(), snapshot.study], before);
  } finally { await close(); }
});
