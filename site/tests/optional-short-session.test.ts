import assert from 'node:assert/strict';
import {register} from 'node:module';
import {test, type TestContext} from 'node:test';
import {isValidElement, type ReactElement, type ReactNode} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import type {Learning} from '../app/components/useLearning';
import {ActiveStudySession} from '../lib/course/active-study-session.ts';
import {createContentClient} from '../lib/course/content-client.ts';
import {deepChapterMap, deepChapters} from '../lib/course/deep.ts';
import {isOptionalChapter, isRetiredExercise} from '../lib/course/learner-path.ts';
import {emptySnapshot} from '../lib/course/record-engine.ts';
import {resumeSessionDestination} from '../lib/course/study-navigation.ts';
import {
  openStudySession, readStoredStudySession, startStudySession, studySessionStep, studySessionStorageKey,
  type StudySessionSize, type StudySessionState,
} from '../lib/course/study-session-core.ts';
import {chapterRows, pathDestination, type PathChapter} from '../lib/course/view-data/path.ts';
import {loadTodayContent} from '../lib/course/view-data/today-content.ts';
import {mount} from './fixtures/lesson-hook-harness.mjs';

register('./fixtures/jsx-loader.mjs', import.meta.url, {data: {lessonInteractions: true}});
const {default: LearningSession} = await import('../app/components/LearningSession.tsx');
const chapter = deepChapterMap.get('G.A0.02')!;
const required = 'G.A1.25';
const scope = 'a'.repeat(64);
const key = studySessionStorageKey(scope)!;
const options = {chapters: deepChapters};

function practice(size: StudySessionSize) {
  return startStudySession({source: chapter.id, id: chapter.id + '~' + size, size}, [], scope, options)!;
}

function oldRound(size: 5 | 10) {
  const exercises = chapter.exercises.filter(x => x.mode === 'practice' && x.sinceSchedulePolicy !== 5).slice(0, size);
  const items = exercises.map(x => ({chapterId: chapter.id, exerciseId: x.id}));
  const text = JSON.stringify(exercises.map(x => [chapter.id, x]));
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return {...practice(size), items, contentKey: (hash >>> 0).toString(16), draft: 'încă', hintOpen: true};
}

type Element = ReactElement<Record<string, unknown>>;
function elements(tree: ReactNode): Element[] {
  if (Array.isArray(tree)) return tree.flatMap(elements);
  return isValidElement<Record<string, unknown>>(tree) ? [tree, ...elements(tree.props.children as ReactNode)] : [];
}

function button(tree: ReactNode, label: string | number) {
  const node = elements(tree).find(({type, props}) => type === 'button' && (props.children === label
    || Array.isArray(props.children) && props.children[0] === label));
  assert.ok(node, String(label));
  return node.props;
}

function archive(tree: ReactNode) {
  const details = elements(tree).find(node => node.type === 'details'
    && elements(node).some(child => child.type === 'summary' && child.props.children === 'Архив снятых заданий'));
  assert.ok(details);
  return renderToStaticMarkup(details);
}

function fixture(t: TestContext, initial: StudySessionState) {
  const values = new Map([[key, JSON.stringify(initial)]]);
  const storage = {
    getItem: (name: string) => values.get(name) ?? null,
    setItem: (name: string, value: string) => { values.set(name, value); },
  };
  Object.defineProperty(globalThis, 'window', {configurable: true, value: {sessionStorage: storage}});
  Object.defineProperty(globalThis, 'requestAnimationFrame', {configurable: true, value: () => 0});
  t.after(() => {
    Reflect.deleteProperty(globalThis, 'window');
    Reflect.deleteProperty(globalThis, 'requestAnimationFrame');
  });
  const memory = new ActiveStudySession();
  const learning = {snapshot: emptySnapshot(), accountScope: scope, status: 'saved',
    whenQueued: async () => true, send: t.mock.fn()} as unknown as Learning;
  const navigate = t.mock.fn();
  function open(id?: string, sessionMemory = memory) {
    const screen = mount();
    const session = LearningSession({id, learning, navigate, sessionMemory});
    const render = (): ReactNode => {
      const tree = screen.render(session.type, session.props);
      screen.commit();
      return tree;
    };
    return {render, unmount: screen.unmount};
  }
  const stored = () => readStoredStudySession(storage, scope, [], options)!;
  return {open, memory, stored, storage, navigate};
}

function manualEntry(memory: ActiveStudySession) {
  const rows = chapterRows({id: chapter.id, optional: true, legacyLessonIds: [], academyIds: []} as unknown as PathChapter,
    {lessons: [], academy: []});
  const action = rows.find(row => row.key === 'session')!.actions[0];
  const target = pathDestination(action, {lessonExercises: {}}, emptySnapshot(), Date.now());
  assert.deepEqual(target, {page: 'session', id: chapter.id});
  return resumeSessionDestination(target.id, memory.read(), scope);
}

for (const size of [5, 10] as const) test('Ручной возврат к старому подходу ~' + size + ' через экран практики', async t => {
  const prior = oldRound(size);
  const {open, memory, stored, storage} = fixture(t, prior);
  const client = createContentClient(async path => {
    if (path === '/content/index.json') return Response.json({contentHash: 'test',
      bundlePaths: {'today.json': 'today.json'}, lessonExercises: {}, fragmentOwners: {exerciseBundles: {}}});
    assert.equal(path, '/content/today.json');
    return Response.json({sections: [], chapters: [chapter, deepChapterMap.get(required)!]});
  });
  const today = await loadTodayContent({storage, accountScope: scope, sessionMemory: memory, snapshot: emptySnapshot()}, client);
  assert.equal(today?.savedSession, false);
  assert.equal(today?.continuation?.chapter.id, required);
  assert.equal(storage.getItem(key), JSON.stringify(prior));
  const automatic = open();
  automatic.render();
  await Promise.resolve();
  assert.ok(!isOptionalChapter(stored().route.source));
  automatic.unmount();

  const practice = open(manualEntry(memory));
  const preparation = practice.render();
  assert.equal(button(preparation, size)['aria-pressed'], true);
  assert.match(archive(preparation), /încă.*с помощью/);
  (button(preparation, 'Начать практику').onClick as () => void)();
  const task = practice.render();
  assert.match(archive(task), /încă.*с помощью/);
  const field = elements(task).find(node => node.props.id === 'session-answer')!;
  assert.equal(field.props.value, '');
  await Promise.resolve();
  const round = stored();
  assert.equal(round.id, prior.id);
  assert.equal(round.items.length, size === 5 ? 5 : 2);
  assert.ok(round.items.every(item => !isRetiredExercise(item.exerciseId)));
  assert.equal(round.retiredInputs?.[0].exerciseId, prior.items[0].exerciseId);
  assert.equal(round.retiredInputs?.[0].helped, true);
  assert.equal(round.hintOpen, false);
  assert.deepEqual(round.helpedExerciseIds, []);
  (field.props.onChange as (event: unknown) => void)({target: {value: 'acum'}});
  (button(task, 'Подсказка').onClick as () => void)();
  await Promise.resolve();
  practice.unmount();

  const other = open(required + '~10');
  other.render();
  await Promise.resolve();
  assert.equal(stored().route.source, required);
  other.unmount();
  const reopened = open(manualEntry(memory), new ActiveStudySession());
  const tree = reopened.render();
  await Promise.resolve();
  assert.match(archive(tree), /încă.*с помощью/);
  assert.equal(elements(tree).find(node => node.props.id === 'session-answer')?.props.value, 'acum');
  assert.deepEqual(stored().helpedExerciseIds, [studySessionStep(round)!.item.exerciseId]);
  assert.equal(stored().hintOpen, true);
  assert.equal(stored().route.size, size);
  reopened.unmount();
});

test('Сохранённые 15 заданий открываются по ссылке ~10 без потери ввода и помощи', async t => {
  const prior = practice(15);
  const saved = {...prior, draft: 'răspuns', helpedExerciseIds: [prior.items[0].exerciseId]};
  const {open, stored, memory, storage} = fixture(t, saved);
  memory.remember(saved);
  const automatic = open();
  automatic.render();
  await Promise.resolve();
  assert.ok(!isOptionalChapter(stored().route.source));
  automatic.unmount();
  const manual = open(chapter.id + '~10');
  const tree = manual.render();
  await Promise.resolve();
  assert.equal(elements(tree).find(node => node.props.id === 'session-answer')?.props.value, saved.draft);
  assert.deepEqual(stored(), saved);
  const foreign = openStudySession(chapter.id, [], 'b'.repeat(64), saved, storage, options);
  assert.equal(foreign.resumed, false);
  assert.equal(foreign.round?.draft, '');
  manual.unmount();
});

test('Явное уменьшение подхода до пяти оставляет доступным архив восьми снятых заданий', async t => {
  const {open, stored, navigate} = fixture(t, oldRound(10));
  const manual = open(chapter.id);
  (button(manual.render(), 5).onClick as () => void)();
  assert.deepEqual(navigate.mock.calls[0].arguments, ['session', chapter.id + '~5']);
  manual.unmount();
  const resized = open(chapter.id + '~5');
  assert.match(archive(resized.render()), /încă.*с помощью/);
  await Promise.resolve();
  assert.equal(stored().route.size, 5);
  assert.equal(stored().retiredInputs?.length, 8);
  assert.equal(stored().draft, '');
  resized.unmount();
});

test('Выбор десяти по тому же адресу меняет восстановленный размер без повторной навигации', async t => {
  const {open, stored, navigate} = fixture(t, oldRound(5));
  const manual = open(chapter.id + '~10');
  const first = manual.render();
  assert.equal(button(first, 5)['aria-pressed'], true);
  (button(first, 10).onClick as () => void)();
  const second = manual.render();
  assert.equal(button(second, 10)['aria-pressed'], true);
  assert.equal(navigate.mock.callCount(), 0);
  await Promise.resolve();
  assert.equal(stored().route.size, 10);
  assert.match(archive(second), /încă.*с помощью/);
  manual.unmount();
});

test('Вход без адреса не возобновляет разбор с факультативом даже после обязательного задания', () => {
  const mixed = {...practice(5), route: {source: 'mistakes', id: 'mistakes~5', size: 5 as const}};
  mixed.items[0] = {chapterId: required, exerciseId: required + '.practice.01'};
  const automatic = openStudySession(undefined, [], scope, mixed, null, options);
  assert.equal(automatic.resumed, false);
  assert.ok(automatic.round?.items.every(item => !isOptionalChapter(item.chapterId)));
  assert.equal(openStudySession('mistakes~5', [], scope, mixed, null, options).round, mixed);
});
