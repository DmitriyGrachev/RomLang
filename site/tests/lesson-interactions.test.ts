import assert from 'node:assert/strict';
import {register} from 'node:module';
import test from 'node:test';
import {isValidElement, type ReactElement, type ReactNode} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import type {Learning} from '../app/components/useLearning';
import {deepChapters} from '../lib/course/deep.ts';
import type {DeepChapter, DeepExercise} from '../lib/course/deep-types.ts';
import {lessonStorageKey} from '../lib/course/lesson-session.ts';
import {buildLessonSteps, lessonEvidence} from '../lib/course/lesson-steps.ts';
import {createAccumulator, validateEvent, type Catalog} from '../lib/course/records.ts';
import {chapterLearningState} from '../lib/course/study-navigation.ts';
import type {LearningEvent} from '../lib/course/types.ts';
import {mount} from './fixtures/lesson-hook-harness.mjs';

register('./fixtures/jsx-loader.mjs', import.meta.url, {data: {lessonInteractions: true}});
const {DeepPracticeView} = await import('../app/components/DeepCourse.tsx');
const {LessonRun} = await import('../app/screens/LessonFlow.tsx');
const {ChoiceOptions} = await import('../app/ds/ChoiceOptions.tsx');
const {TypedAnswer} = await import('../app/ds/TypedAnswer.tsx');
const {LessonLanguageHelp} = await import('../app/screens/lesson-help.tsx');
const original = deepChapters[0];
const scope = 'a'.repeat(64);
const bundleFor = (chapter: DeepChapter) => ({chapter, sources: {}, visuals: [], coverage: {}});
const navigate = () => {};

function storage() {
  const values = new Map<string, string>();
  Object.defineProperty(globalThis, 'window', {configurable: true, value: {
    sessionStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    },
    setInterval: () => 0, clearInterval: () => {}, addEventListener: () => {}, removeEventListener: () => {},
  }});
  return values;
}

function driver(chapter: DeepChapter, baseline: LearningEvent[] = []) {
  const catalog: Catalog = {studyChapters: new Map([[chapter.id, chapter]]), exercises: new Map(), lessonIds: new Set(),
    wordIds: new Set(), missions: new Map(), lessonExercises: new Map()};
  const fold = createAccumulator(catalog);
  for (const event of baseline) fold.append(validateEvent(event, catalog, fold.snapshot));
  const sent: LearningEvent[] = [];
  const raw: LearningEvent['payload'][] = [];
  const remote = new Map<string, LearningEvent>();
  const learning: Learning = {
    accountScope: scope, snapshot: {...fold.snapshot, study: [...fold.snapshot.study], xp: 40}, status: 'saved', error: '', hasPending: false,
    recoveryWarning: '', conflicts: [],
    send(type, payload) {
      raw.push(payload);
      const event = validateEvent({id: `sent-${sent.length}`, at: new Date().toISOString(), type, payload}, catalog, fold.snapshot);
      fold.append(event);
      sent.push(event);
      return event;
    },
    whenQueued: async () => true, retry: async () => {}, restore: async () => {},
    receipts: async ids => ids.flatMap(id => remote.has(id) ? [remote.get(id)!] : []),
    exportProgress: async () => ({events: [], conflicts: [], partial: false, partialReason: ''}),
    exportConflicts: () => {},
  };
  function publish({replacements = [], pending = false, xp = 40, omit = [] as string[]}: {
    replacements?: LearningEvent[]; pending?: boolean; xp?: number; omit?: string[];
  } = {}) {
    const byId = new Map(replacements.map(event => [event.id, lessonEvidence(event)]));
    learning.snapshot = {...fold.snapshot, xp, study: fold.snapshot.study.filter(event => !omit.includes(event.id))
      .map(event => byId.get(event.id) ?? event)};
    learning.hasPending = pending;
    learning.status = pending ? 'saving' : 'saved';
  }
  return {learning, publish, sent, raw, remote};
}

type Node = ReactElement<Record<string, unknown>>;
function descendants(value: ReactNode): Node[] {
  if (Array.isArray(value)) return value.flatMap(descendants);
  if (!isValidElement<Record<string, unknown>>(value)) return [];
  return [value, ...descendants(value.props.children as ReactNode)];
}

function find(tree: ReactNode, predicate: (node: Node) => boolean) {
  const node = descendants(tree).find(predicate);
  assert.ok(node, 'Expected to find a control in the rendered screen');
  return node;
}

function press(tree: ReactNode, label: string) {
  const button = find(tree, node => typeof node.props.onClick === 'function' && node.props.children === label);
  (button.props.onClick as () => void)();
}

function feedback(tree: ReactNode) {
  return find(tree, node => Boolean(node.props.feedback)).props.feedback as {
    onAction: () => void; actionLabel: string; state: string; body?: ReactNode;
  };
}

function openLesson(chapter: DeepChapter, learning: Learning, onClose = navigate) {
  const renderer = mount();
  const bundle = bundleFor(chapter);
  return {
    render(attach?: (tree: ReactNode) => void): ReactNode {
      const tree = renderer.render(LessonRun, {bundle, learning, onClose});
      attach?.(tree);
      renderer.commit();
      return tree;
    },
    unmount: renderer.unmount,
  };
}

function openPractice(learning: Learning) {
  const renderer = mount();
  const route = DeepPracticeView({id: original.id, learning, navigate});
  assert.equal(typeof route.type, 'function');
  return {
    render(): ReactNode {
      const tree = renderer.render(route.type, route.props);
      renderer.commit();
      return tree;
    },
    unmount: renderer.unmount,
  };
}

test('PracticeRun and LessonRun send matching help, attempt and review payloads across reopen and changed receipts', () => {
  storage();
  const lesson = driver(original);
  const legacy = driver(original);
  let flow = openLesson(original, lesson.learning);
  let practice = openPractice(legacy.learning);
  feedback(flow.render()).onAction();
  press(flow.render(), 'Подсказка');
  press(practice.render(), 'Показать подсказку');
  press(flow.render(), 'Слова и перевод задания');
  const legacyWords = find(practice.render(), node => typeof node.props.onHelp === 'function');
  (legacyWords.props.onHelp as () => void)();
  const choice = find(flow.render(), node => node.type === ChoiceOptions);
  (choice.props.onSelect as (index: number) => void)((choice.props.options as string[]).indexOf('Ana'));
  const legacyChoice = find(practice.render(), node => node.props.name === original.exercises[0].id);
  (legacyChoice.props.onChange as (value: string) => void)('Ana');
  practice.render();
  flow.unmount();
  practice.unmount();
  flow = openLesson(original, lesson.learning);
  practice = openPractice(legacy.learning);
  feedback(flow.render()).onAction();
  const form = find(practice.render(), node => node.type === 'form');
  (form.props.onSubmit as (event: {preventDefault: () => void}) => void)({preventDefault() {}});
  const sentAttempt = lesson.sent.at(-1)!;
  const legacyAttempt = legacy.sent.at(-1)!;
  assert.equal(legacyAttempt.payload.action, 'attempt');
  assert.equal(sentAttempt.payload.assisted, true);
  assert.equal(feedback(flow.render()).state, 'ok');
  // The legacy screen's snapshot already includes the queued event.
  legacy.publish({pending: true});
  assert.ok(find(practice.render(), node => node.props.className === 'deep-feedback correct'));

  flow.unmount();
  practice.unmount();
  flow = openLesson(original, lesson.learning);
  practice = openPractice(legacy.learning);
  assert.equal(feedback(flow.render()).actionLabel, 'Дальше');
  assert.ok(find(practice.render(), node => node.props.className === 'deep-feedback correct'));
  assert.equal(lesson.sent.filter(event => event.payload.action === 'attempt').length, 1);
  assert.equal(legacy.sent.filter(event => event.payload.action === 'attempt').length, 1);

  const wrong = (event: LearningEvent): LearningEvent => ({...event, payload: {...event.payload, status: 'incorrect', canonical: 'Ana'}});
  lesson.publish({replacements: [wrong(sentAttempt)]});
  legacy.publish({replacements: [wrong(legacyAttempt)]});
  assert.equal(feedback(flow.render()).state, 'bad');
  const current = flow.render();
  const gradedChoice = find(current, node => node.type === ChoiceOptions);
  assert.notEqual(gradedChoice.props.correctIndex, gradedChoice.props.selectedIndex);
  assert.ok(descendants(feedback(current).body).some(node => node.props.children === 'Задание вернётся в конце урока.'));
  assert.ok(find(practice.render(), node => node.props.className === 'deep-feedback incorrect'));
  for (const render of [flow.render, practice.render]) {
    const notes = find(render(), node => node.type === 'textarea' && !node.props.id);
    (notes.props.onChange as (event: {target: {value: string}; currentTarget: {value: string}}) => void)({
      target: {value: 'Почему?'}, currentTarget: {value: 'Почему?'},
    });
    press(render(), 'Сохранить вопрос к проверке');
  }
  assert.deepEqual(lesson.raw.filter(payload => payload.action !== 'view'), legacy.raw);
  assert.deepEqual(lesson.sent.filter(event => event.payload.action !== 'view').map(event => event.payload),
    legacy.sent.map(event => event.payload));
  flow.unmount();
  practice.unmount();
});

const makeExercise = (id: string, answer: string, kind: DeepExercise['kind'] = 'gap'): DeepExercise => ({
  id, kind, answers: answer ? [answer] : [], objectiveId: original.objectives[0].id, familyId: id, mode: 'practice',
  prompt: 'Переведите Sunt la gară.', context: 'Ana citește.', hint: 'Подсказка для задания.',
  explanation: 'Объяснение для задания.',
});
const fixture = {
  ...original, sections: original.sections.slice(0, 2), exercises: [
    makeExercise('x.fresh', 'aici'), {...makeExercise('x.assisted', 'gară'), translation: 'Авторский перевод'},
    makeExercise('x.familiar', 'azi'), makeExercise('x.pending', '', 'explain'),
    makeExercise('x.corrected', 'acum'), makeExercise('x.repair', 'mâine'),
  ],
};

function edit(tree: ReactNode, value: string) {
  const field = find(tree, node => node.type === TypedAnswer || node.props['aria-label'] === 'Объяснение своими словами');
  const change = field.props.onChange as (value: unknown) => void;
  change(field.type === TypedAnswer ? value : {currentTarget: {value}});
}

test('the lesson journals opening and only the last theory acknowledgement, then reports accepted grades and real XP', () => {
  storage();
  const familiar = fixture.exercises[2];
  const baseline: LearningEvent = {id: 'old', at: '2026-01-01T00:00:00.000Z', type: 'study',
    payload: {chapterId: fixture.id, action: 'attempt', exerciseId: familiar.id, answer: familiar.answers[0]}};
  const {learning, publish, sent, raw} = driver(fixture, [baseline]);
  const flow = openLesson(fixture, learning);
  let tree = flow.render();
  publish();
  assert.equal(chapterLearningState(fixture, learning.snapshot.study).theoryOpened, true);
  assert.equal(chapterLearningState(fixture, learning.snapshot.study).theoryRead, false);
  assert.deepEqual(raw, [{chapterId: fixture.id, action: 'view', viewIntent: 'study'}]);
  const steps = buildLessonSteps(fixture, []);
  let focused = 0;
  const replacements: LearningEvent[] = [];
  for (const [index, step] of steps.entries()) {
    if (step.kind === 'theory') {
      const last = !steps.slice(index + 1).some(item => item.kind === 'theory');
      assert.equal(feedback(tree).actionLabel, last ? 'Понятно' : 'Дальше');
      feedback(tree).onAction();
      publish({replacements});
      assert.equal(chapterLearningState(fixture, learning.snapshot.study).theoryRead, last);
    } else {
      const {id, answers} = step.exercise;
      if (id === 'x.assisted') {
        press(tree, 'Слова и перевод задания');
        tree = flow.render();
        assert.equal(find(tree, node => node.type === LessonLanguageHelp).props.exercise, step.exercise);
        assert.deepEqual(raw.at(-1), {chapterId: fixture.id, action: 'help', targetId: id});
      }
      edit(tree, id === 'x.corrected' || id === 'x.repair' ? 'greșit' : answers[0] ?? 'Объяснение по-русски');
      feedback(flow.render()).onAction();
      const sentAttempt = sent.at(-1)!;
      if (id === 'x.familiar') assert.equal(sentAttempt.payload.novel, false);
      if (id === 'x.assisted') assert.equal(sentAttempt.payload.assisted, true);
      if (id === 'x.corrected') {
        assert.equal(feedback(flow.render()).state, 'bad');
        replacements.push({...sentAttempt, payload: {...sentAttempt.payload, status: 'correct', canonical: answers[0]}});
      }
      publish({replacements});
      const graded = flow.render(current => {
        const scene = descendants(current).find(node => node.type === 'section' && node.props.ref);
        if (scene) (scene.props.ref as {current: unknown}).current = {closest: () => ({
          querySelector: () => ({focus: () => { focused++; }}),
        })};
      });
      if (id === 'x.pending') {
        assert.equal(feedback(graded).actionLabel, 'Дальше');
        assert.equal(focused, 1);
      }
      feedback(graded).onAction();
    }
    tree = flow.render();
  }
  assert.deepEqual(raw.filter(payload => payload.action === 'read'), [{chapterId: fixture.id, action: 'read'}]);
  assert.equal(find(tree, node => typeof node.props.stepKey === 'string').props.stepKey, 'x.repair:repair');
  edit(tree, 'mâine');
  feedback(flow.render()).onAction();
  assert.equal(sent.at(-1)?.payload.assisted, true);
  publish({replacements, pending: true, xp: 57});
  feedback(flow.render()).onAction();
  const summary = find(flow.render(), node => typeof node.props.startXp === 'number');
  assert.deepEqual(summary.props.results, {firstRight: 2, total: 5, pending: 1});
  const html = renderToStaticMarkup((summary.type as (props: Node['props']) => ReactNode)(summary.props));
  assert.match(html, /С первого раза<\/dt><dd>2 из 5/);
  assert.match(html, /Очки за урок<\/dt><dd>17/);
  assert.match(html, /На самопроверке<\/dt><dd>1/);
  assert.doesNotMatch(html, /Слов отправлено в повторение/);
  flow.unmount();
});

test('an optimistic correct grade receives no first-try credit until sync confirms it', () => {
  storage();
  const single = {...fixture, sections: fixture.sections.slice(0, 1), exercises: fixture.exercises.slice(0, 1)};
  const {learning, publish} = driver(single);
  const flow = openLesson(single, learning);
  feedback(flow.render()).onAction();
  edit(flow.render(), 'aici');
  feedback(flow.render()).onAction();
  publish({pending: true});
  assert.equal(feedback(flow.render()).state, 'ok');
  feedback(flow.render()).onAction();
  const result = () => find(flow.render(), node => typeof node.props.startXp === 'number').props.results;
  assert.deepEqual(result(), {firstRight: 0, total: 0, pending: 0});
  publish();
  assert.deepEqual(result(), {firstRight: 1, total: 1, pending: 0});
  flow.unmount();
});

test('a missing snapshot receipt is restored from learning.receipts and stale checkpoints are isolated', async () => {
  const values = storage();
  const {learning, publish, sent, remote} = driver(fixture);
  let closed = 0;
  let flow = openLesson(fixture, learning, () => { closed++; });
  feedback(flow.render()).onAction();
  edit(flow.render(), 'aici');
  feedback(flow.render()).onAction();
  const attempt = sent.at(-1)!;
  publish({omit: [attempt.id]});
  (find(flow.render(), node => typeof node.props.onClose === 'function').props.onClose as () => void)();
  assert.equal(closed, 1);
  flow.unmount();
  remote.set(attempt.id, {...attempt, payload: {...attempt.payload, status: 'spelling'}});
  flow = openLesson(fixture, learning);
  assert.equal(feedback(flow.render()).state, 'ok');
  await Promise.resolve();
  assert.equal(feedback(flow.render()).state, 'warn');
  assert.equal(sent.filter(event => event.payload.action === 'attempt').length, 1);
  feedback(flow.render()).onAction();
  flow.unmount();

  const key = lessonStorageKey(scope, fixture.id, bundleFor(fixture));
  const saved = JSON.parse(values.get(key)!);
  assert.equal(saved.attempts['x.fresh'].id, attempt.id);
  assert.deepEqual(saved.repairIds, ['x.fresh:repair']);
  const other = {...learning, accountScope: 'b'.repeat(64)};
  assert.equal(find(openLesson(fixture, other).render(), node => typeof node.props.stepKey === 'string').props.stepKey,
    `${fixture.id}:section:0`);
  const revised = {...fixture, summary: 'Новая редакция'};
  assert.equal(find(openLesson(revised, learning).render(), node => typeof node.props.stepKey === 'string').props.stepKey,
    `${fixture.id}:section:0`);
  saved.updatedAt -= 8 * 86_400_000;
  values.set(key, JSON.stringify(saved));
  assert.equal(find(openLesson(fixture, learning).render(), node => typeof node.props.stepKey === 'string').props.stepKey,
    `${fixture.id}:section:0`);
});
