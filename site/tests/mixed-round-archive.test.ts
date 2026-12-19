import assert from 'node:assert/strict';
import {register} from 'node:module';
import test from 'node:test';
import {renderToStaticMarkup} from 'react-dom/server';
import type {Learning} from '../app/components/useLearning';
import {ActiveStudySession} from '../lib/course/active-study-session.ts';
import {deepChapterMap, deepChapters} from '../lib/course/deep.ts';
import {DEEP_VERSION} from '../lib/course/deep-grading.ts';
import type {StudyEvidence} from '../lib/course/deep-types.ts';
import {
  openStudySession, readStoredStudySession, saveStoredStudySession, startStudySession,
  studySessionStep, studySessionStorageKey, type StudySessionState,
} from '../lib/course/study-session-core.ts';
import {mount} from './fixtures/lesson-hook-harness.mjs';

register('./fixtures/jsx-loader.mjs', import.meta.url, {data: {lessonInteractions: true}});
const {default: LearningSession} = await import('../app/components/LearningSession.tsx');
const scope = 'a'.repeat(64);
const key = studySessionStorageKey(scope)!;
const options = {chapters: deepChapters};
const retired = {chapterId: 'G.A0.02', exerciseId: 'G.A0.02.practice.01'};
const active = {chapterId: 'G.A1.25', exerciseId: 'G.A1.25.practice.f01'};
const course = 'G.A0.09~5';

function fixture(allRetired = false) {
  const items = [retired, allRetired ? {...retired, exerciseId: 'G.A0.02.practice.02'} : active];
  const history: StudyEvidence[] = items.map((item, index) => ({
    ...item, id: 'mistake.' + index, at: new Date(Date.now() - 1000).toISOString(),
    chapterVersion: DEEP_VERSION, rules: 7, action: 'attempt', mode: 'practice',
    assisted: false, skill: 'grammar', status: 'incorrect', answer: 'greșit',
  }));
  const other = openStudySession(course, history, scope, null, null, options).round!;
  // Воспроизводим ключ старой очереди до исключения снятых заданий из отбора.
  const text = JSON.stringify(items.map(({chapterId, exerciseId}) =>
    [chapterId, deepChapterMap.get(chapterId)!.exercises.find(item => item.id === exerciseId)]));
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  const prior: StudySessionState = {
    ...other, id: 'old.mistakes', route: {source: 'mistakes', id: 'mistakes~10', size: 10},
    items, baselineEventIds: history.map(item => item.id), contentKey: (hash >>> 0).toString(16),
    draft: 'vechi', hintOpen: true,
  };
  const values = new Map([[key, JSON.stringify(prior)]]);
  const storage = {
    getItem: (name: string) => values.get(name) ?? null,
    setItem: (name: string, value: string) => { values.set(name, value); },
  };
  const open = (id?: string, memory: StudySessionState | null = null) =>
    openStudySession(id, history, scope, memory, storage, options);
  return {history, prior, other, storage, open};
}

for (const allRetired of [false, true]) {
  for (const resaved of [false, true]) {
    const kind = allRetired ? 'все задания сняты' : 'часть заданий снята';
    const stage = resaved ? 'после пересохранения' : 'до первого открытия';
    test(`Возврат в «Мои ошибки» после другого курса, ${kind}, ${stage}`, () => {
      const {history, other, prior, storage, open} = fixture(allRetired);
      if (resaved) saveStoredStudySession(storage, open(prior.route.id).round!);
      assert.equal(open().resumed, false);
      saveStoredStudySession(storage, other);
      assert.equal(open().round?.id, other.id);
      assert.equal(storage.getItem(key)?.includes('vechi'), false);
      assert.equal(openStudySession(prior.route.id, history, 'b'.repeat(64), other, storage, options).resumed, false);

      const result = open(prior.route.id, other);
      assert.equal(result.resumed, true);
      const round = result.round!;
      assert.equal(round.id, prior.id);
      assert.deepEqual(round.retiredInputs?.[0], {...retired, draft: 'vechi', helped: true, hintOpen: true, pass: 'first'});
      assert.deepEqual(round.items, allRetired ? [] : [active]);
      assert.equal(round.phase, allRetired ? 'complete' : 'first');
      assert.deepEqual(studySessionStep(round)?.item, allRetired ? undefined : active);
      assert.equal(round.draft, '');
      assert.equal(round.hintOpen, false);
      assert.deepEqual(round.helpedExerciseIds, []);
      assert.equal(round.attempts.length, 0);

      const edited = allRetired ? round : {...round, draft: 'acum'};
      saveStoredStudySession(storage, edited);
      assert.deepEqual(readStoredStudySession(storage, scope, history, options), edited);
      saveStoredStudySession(storage, other);
      assert.deepEqual(open('mistakes~5').round, edited);
    });
  }
}

test('Обычный разбор без снятых заданий не возвращается из отдельного хранилища', () => {
  const {history, other, storage, open} = fixture();
  const fresh = startStudySession({source: 'mistakes', id: 'mistakes~10', size: 10}, history, scope, options)!;
  saveStoredStudySession(storage, fresh);
  saveStoredStudySession(storage, other);
  assert.equal(open(fresh.route.id).resumed, false);
});

test('Экран полностью снятого разбора показывает архив без запуска пустой практики', async t => {
  const {history, storage} = fixture(true);
  Object.defineProperty(globalThis, 'window', {configurable: true, value: {sessionStorage: storage}});
  t.after(() => { Reflect.deleteProperty(globalThis, 'window'); });
  const sessionMemory = new ActiveStudySession();
  const send = t.mock.fn();
  const learning = {snapshot: {study: history}, status: 'saved', accountScope: scope,
    whenQueued: async () => true, send} as unknown as Learning;
  async function visit(id: string) {
    const screen = mount();
    const session = LearningSession({id, learning, sessionMemory, navigate: t.mock.fn()});
    const tree = screen.render(session.type, session.props);
    screen.commit();
    await Promise.resolve();
    screen.unmount();
    return tree;
  }
  await visit(course);
  const html = renderToStaticMarkup(await visit('mistakes~10'));
  assert.match(html, /Архив снятых заданий.*vechi.*с помощью/);
  assert.doesNotMatch(html, /Начать практику|0 из 0/);
  assert.equal(sessionMemory.read()?.phase, 'complete');
  assert.equal(send.mock.callCount(), 0);
});
