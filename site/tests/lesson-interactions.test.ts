import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile, mkdtemp, rm} from 'node:fs/promises';
import {register} from 'node:module';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test, {before, after} from 'node:test';
import {createElement, isValidElement, type ReactElement, type ReactNode} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import type {Learning} from '../app/components/useLearning';
import {deepChapters} from '../lib/course/deep.ts';
import type {DeepChapter, DeepExercise} from '../lib/course/deep-types.ts';
import {readLessonSession, lessonStorageKey} from '../lib/course/lesson-session.ts';
import {buildLessonSteps, lessonEvidence} from '../lib/course/lesson-steps.ts';
import {createAccumulator, validateEvent, type Catalog} from '../lib/course/records.ts';
import {chapterLearningState} from '../lib/course/study-navigation.ts';
import {visibleLanguageSupport, romanianTextSegments, findRomanianPhraseMatches} from '../lib/course/romanian-glossary.ts';
import type {LearningEvent} from '../lib/course/types.ts';
import {buildContentBundles} from '../scripts/build-content-bundles.mjs';
import {mount} from './fixtures/lesson-hook-harness.mjs';

register('./fixtures/jsx-loader.mjs', import.meta.url, {data: {lessonInteractions: true}});
const {DeepChapterView, DeepPracticeView} = await import('../app/components/DeepCourse.tsx');
const {LessonRun} = await import('../app/screens/LessonFlow.tsx');
const {ChoiceOptions} = await import('../app/ds/ChoiceOptions.tsx');
const {TypedAnswer} = await import('../app/ds/TypedAnswer.tsx');
const {LessonLanguageHelp, loadLessonLanguage, lessonLanguageHelp} = await import('../app/screens/lesson-help.tsx');
const {ExerciseLanguageHelp} = await import('../app/components/CourseLanguageHelp.tsx');
const original = deepChapters[0];
let accounts = 0;
const bundleFor = (chapter: DeepChapter) => ({chapter, sources: {}, visuals: [], coverage: {}});
const navigate = () => {};

let directory: string;
const originalFetch = globalThis.fetch;
before(async () => {
  directory = await mkdtemp(join(tmpdir(), 'romlang-lesson-language-'));
  buildContentBundles(directory);
  globalThis.fetch = async (path) => {
    const url = String(path);
    assert.ok(url.startsWith('/content/'), url);
    return new Response(await readFile(join(directory, decodeURI(url.slice('/content/'.length)))));
  };
});
after(async () => {
  globalThis.fetch = originalFetch;
  if (directory) await rm(directory, {recursive: true, force: true});
});

function storage(fails = () => false) {
  const values = new Map<string, string>();
  Object.defineProperty(globalThis, 'window', {configurable: true, value: {
    sessionStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (fails()) throw new DOMException('Quota exceeded', 'QuotaExceededError');
        values.set(key, value);
      },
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
    accountScope: (++accounts).toString(16).padStart(64, '0'),
    snapshot: {...fold.snapshot, study: [...fold.snapshot.study], xp: 40}, status: 'saved', error: '', hasPending: false,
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
  function publish({replacements = [], pending = false, omit = [] as string[]}: {
    replacements?: LearningEvent[]; pending?: boolean; omit?: string[];
  } = {}) {
    const byId = new Map(replacements.map(event => [event.id, lessonEvidence(event)]));
    learning.snapshot = {...fold.snapshot, xp: 40 + fold.snapshot.xp, study: fold.snapshot.study.filter(event => !omit.includes(event.id))
      .map(event => byId.get(event.id) ?? event)};
    learning.hasPending = pending;
    learning.status = pending ? 'saving' : 'saved';
  }
  return {learning, publish, sent, raw, remote, append: fold.append};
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
    replayEffects: renderer.replayEffects,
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

test('PracticeRun and LessonRun send matching help, attempt and review payloads across reopen and changed receipts', async () => {
  storage();
  const lesson = driver(original);
  const legacy = driver(original);
  let flow = openLesson(original, lesson.learning);
  let practice = openPractice(legacy.learning);
  feedback(flow.render()).onAction();
  press(flow.render(), 'Подсказка');
  press(practice.render(), 'Показать подсказку');
  await loadLessonLanguage();
  await Promise.resolve();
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
  assert.equal(feedback(flow.render()).actionLabel, 'Проверить');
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

test('the lesson journals opening and only the last theory acknowledgement, then reports accepted grades without unrelated XP', () => {
  storage();
  const familiar = fixture.exercises[2];
  const baseline: LearningEvent = {id: 'old', at: '2026-01-01T00:00:00.000Z', type: 'study',
    payload: {chapterId: fixture.id, action: 'attempt', exerciseId: familiar.id, answer: familiar.answers[0]}};
  const {learning, publish, sent, raw, append} = driver(fixture, [baseline]);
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
        assert.equal((find(tree, node => node.type === LessonLanguageHelp).props.help as {translation: string}).translation,
          step.exercise.translation);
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
  append({id: 'other-finish', at: new Date().toISOString(), type: 'finish', payload: {lessonId: 'A1.01'}});
  publish({replacements, pending: true});
  assert.equal(learning.snapshot.xp, 60);
  feedback(flow.render()).onAction();
  const summary = find(flow.render(), node => Boolean(node.props.results));
  assert.deepEqual(summary.props.results, {firstRight: 2, total: 5, pending: 1});
  const html = renderToStaticMarkup((summary.type as (props: Node['props']) => ReactNode)(summary.props));
  assert.match(html, /С первого раза<\/dt><dd>2 из 5/);
  assert.doesNotMatch(html, /Очки за урок/);
  assert.match(html, /На самопроверке<\/dt><dd>1/);
  assert.match(html, /Повторено заданий<\/dt><dd>1/);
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
  const result = () => find(flow.render(), node => Boolean(node.props.results)).props.results;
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

  const key = lessonStorageKey(learning.accountScope, fixture.id, bundleFor(fixture));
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

const single = {...fixture, sections: fixture.sections.slice(0, 1), exercises: fixture.exercises.slice(0, 1)};
const stepKey = (tree: ReactNode) => find(tree, node => typeof node.props.stepKey === 'string').props.stepKey;
const fieldValue = (tree: ReactNode) => find(tree, node => node.type === TypedAnswer).props.value;

test('opening on the first card survives an effect replay and reopen, and reading matches the legacy chapter', async () => {
  const values = storage();
  const {learning, sent, publish} = driver(single);
  let flow = openLesson(single, learning);
  flow.render();
  flow.replayEffects();
  assert.deepEqual(sent.map(event => event.payload.action), ['view']);
  assert.equal(JSON.parse(values.get(lessonStorageKey(learning.accountScope, single.id, bundleFor(single)))!).view.id, sent[0].id);
  flow.unmount();
  flow = openLesson(single, learning);
  const acknowledge = feedback(flow.render()).onAction;
  acknowledge();
  acknowledge();
  flow.replayEffects();
  publish();
  assert.deepEqual(sent.map(event => event.payload.action), ['view', 'read']);
  const read = sent.at(-1)!;
  flow.unmount();

  const alreadyRead = driver(single, [read]);
  const legacy = driver(original, [read]);
  const legacyRenderer = mount();
  const textbook = legacyRenderer.render(DeepChapterView, {id: original.id + '~study', learning: legacy.learning, navigate});
  legacyRenderer.commit();
  assert.ok(await (find(textbook, node => typeof node.props.onMarkRead === 'function').props.onMarkRead as () => Promise<boolean>)());
  const revisit = openLesson(single, alreadyRead.learning);
  feedback(revisit.render()).onAction();
  assert.deepEqual(alreadyRead.raw, legacy.raw);
  assert.deepEqual(alreadyRead.raw.map(payload => payload.action), ['view']);
  revisit.unmount();
  legacyRenderer.unmount();
});

test('an explicit attempt conflict reopens the answer from the summary and requires a new submission', () => {
  storage();
  const {learning, sent, publish} = driver(single);
  let flow = openLesson(single, learning);
  feedback(flow.render()).onAction();
  edit(flow.render(), 'aici');
  feedback(flow.render()).onAction();
  const rejected = sent.at(-1)!;
  publish({omit: [rejected.id], pending: true});
  assert.equal(feedback(flow.render()).state, 'ok');
  feedback(flow.render()).onAction();
  assert.equal(stepKey(flow.render()), 'summary');
  publish({omit: [rejected.id]});
  learning.conflicts = [{event: rejected, reason: 'Ответ отклонён сервером'}];

  assert.equal(stepKey(flow.render()), single.exercises[0].id);
  assert.equal(feedback(flow.render()).state, 'idle');
  assert.equal(fieldValue(flow.render()), 'aici');
  assert.match(String(find(flow.render(), node => node.props.role === 'alert').props.children), /Ответ отклонён сервером/);
  const close = find(flow.render(), node => typeof node.props.onClose === 'function').props.onClose as () => void;
  close();
  flow.unmount();
  learning.conflicts = [];
  flow = openLesson(single, learning);
  assert.equal(fieldValue(flow.render()), 'aici');
  assert.equal(sent.filter(event => event.payload.action === 'attempt').length, 1);
  feedback(flow.render()).onAction();
  assert.equal(sent.filter(event => event.payload.action === 'attempt').length, 2);
  assert.notEqual(sent.at(-1)?.id, rejected.id);
  flow.unmount();
});

test('a quota failure preserves the submitted receipt across component remounts', () => {
  let full = false;
  const values = storage(() => full);
  const {learning, sent} = driver(single);
  let flow = openLesson(single, learning);
  feedback(flow.render()).onAction();
  edit(flow.render(), 'aici');
  const savedDraft = [...values.values()][0];
  full = true;
  feedback(flow.render()).onAction();
  assert.equal([...values.values()][0], savedDraft);
  flow.unmount();
  flow = openLesson(single, learning);
  assert.equal(feedback(flow.render()).state, 'ok');
  assert.equal(feedback(flow.render()).actionLabel, 'Дальше');
  assert.equal(sent.filter(event => event.payload.action === 'attempt').length, 1);
  flow.unmount();
});

test('a cold restore reconciles an older draft with a later attempt in the journal', () => {
  const values = storage();
  const {learning, sent, publish} = driver(single);
  let flow = openLesson(single, learning);
  feedback(flow.render()).onAction();
  edit(flow.render(), 'aici');
  flow.unmount();
  const key = lessonStorageKey(learning.accountScope, single.id, bundleFor(single));
  const checkpoint = JSON.parse(values.get(key)!);
  checkpoint.updatedAt -= 1000;
  // A different account key simulates a reload with disk data and no in-memory checkpoint.
  learning.accountScope = 'c'.repeat(64);
  values.set(lessonStorageKey(learning.accountScope, single.id, bundleFor(single)), JSON.stringify(checkpoint));
  const accepted = learning.send('study', {chapterId: single.id, action: 'attempt', exerciseId: single.exercises[0].id, answer: 'acum'});
  publish({replacements: [{...accepted, payload: {...accepted.payload, status: 'spelling', canonical: 'aici'}}]});
  flow = openLesson(single, learning);
  assert.equal(feedback(flow.render()).state, 'warn');
  assert.equal(fieldValue(flow.render()), 'acum');
  assert.equal(sent.filter(event => event.payload.action === 'attempt').length, 1);
  flow.unmount();
});

test('malformed checkpoints fall back rather than skipping cards or rendering unsafe receipt shapes', async t => {
  const values = storage();
  const {learning} = driver(single);
  const flow = openLesson(single, learning);
  feedback(flow.render()).onAction();
  edit(flow.render(), 'aici');
  feedback(flow.render()).onAction();
  flow.unmount();
  const steps = buildLessonSteps(single, []);
  const key = lessonStorageKey(learning.accountScope, single.id, bundleFor(single));
  const saved = JSON.parse(values.get(key)!);
  const id = single.exercises[0].id;
  assert.ok(readLessonSession(key, single.id, steps));
  const damaged = {
    'summary without required attempts': {...saved, attempts: {}, draft: {stepId: '', answer: '', selected: [], hint: false, languageHelp: false}, index: steps.length},
    'fabricated repair': {...saved, repairIds: [id + ':repair']},
    'object canonical': {...saved, attempts: {[id]: {...saved.attempts[id], canonical: {text: 'aici'}}}},
    'invalid time': {...saved, attempts: {[id]: {...saved.attempts[id], at: 42}}},
    'unknown grade': {...saved, attempts: {[id]: {...saved.attempts[id], status: 'great'}}},
    'nonboolean assistance': {...saved, attempts: {[id]: {...saved.attempts[id], assisted: 'false'}}},
    'wrong skill': {...saved, attempts: {[id]: {...saved.attempts[id], skill: []}}},
    'unexpected nested field': {...saved, attempts: {[id]: {...saved.attempts[id], evaluation: {}}}},
    'invalid draft indices': {...saved, draft: {...saved.draft, selected: [1, 1]}},
  };
  for (const [name, value] of Object.entries(damaged)) {
    await t.test(name, () => {
      values.set(key, JSON.stringify(value));
      assert.equal(readLessonSession(key, single.id, steps), undefined);
    });
  }
});

test('LessonFlow hides empty language help where PracticeRun has no help', async () => {
  storage();
  const chapter = deepChapters.find(chapter => chapter.id === 'G.A0.02')!;
  const exercise = chapter.exercises.find(exercise => exercise.id === 'G.A0.02.practice.02')!;
  const narrowed = {...chapter, sections: chapter.sections.slice(0, 1), exercises: [exercise]};
  const {learning, sent} = driver(narrowed);
  const flow = openLesson(narrowed, learning);
  feedback(flow.render()).onAction();
  flow.render();
  await loadLessonLanguage();
  await Promise.resolve();
  const tree = flow.render();
  assert.ok(!descendants(tree).some(node => node.props.children === 'Слова и перевод задания'), exercise.id);
  const choice = descendants(tree).find(node => node.type === ChoiceOptions);
  if (choice) (choice.props.onSelect as (index: number) => void)(0);
  else edit(tree, 'răspuns');
  feedback(flow.render()).onAction();
  assert.equal(sent.at(-1)?.payload.assisted, false);
  assert.ok(sent.every(event => event.payload.action !== 'help'));
  flow.unmount();
});

test('all practice help triggers match PracticeRun and the bundled matcher preserves the authored phrases', async () => {
  const matcher = await loadLessonLanguage();
  const legacyOutput = [];
  let authored = 0;
  let empty = 0;
  for (const chapter of deepChapters) {
    for (const exercise of chapter.exercises.filter(exercise => exercise.mode === 'practice')) {
      const {id, prompt, context, choices, translation} = exercise;
      const texts = [prompt, context ?? '', ...choices ?? []];
      const legacy = visibleLanguageSupport(texts, chapter.id);
      const segments = texts.map(text => romanianTextSegments(text, {chapterId: chapter.id}));
      const phrases = texts.map(text => findRomanianPhraseMatches(text, chapter.id));
      legacyOutput.push([id, legacy, segments, phrases]);
      assert.deepEqual(matcher.visibleLanguageSupport(texts, chapter.id), legacy, id);
      assert.deepEqual(texts.map(text => matcher.romanianTextSegments(text, {chapterId: chapter.id})), segments, id);
      assert.deepEqual(texts.map(text => matcher.findRomanianPhraseMatches(text, chapter.id)), phrases, id);
      const legacyMarkup = renderToStaticMarkup(createElement(ExerciseLanguageHelp, {
        texts, chapterId: chapter.id, translation, onHelp: navigate,
      }));
      const legacyOffersHelp = legacyMarkup.includes('<summary>Слова и перевод задания</summary>');
      if (!legacyOffersHelp) empty++;

      storage();
      const narrowed = {...chapter, sections: chapter.sections.slice(0, 1), exercises: [exercise]};
      const flow = openLesson(narrowed, driver(narrowed).learning);
      feedback(flow.render()).onAction();
      flow.render();
      await loadLessonLanguage();
      await Promise.resolve();
      const tree = flow.render();
      assert.equal(descendants(tree).some(node => node.props.children === 'Слова и перевод задания'), legacyOffersHelp, id);
      if (legacy.phrases.length) {
        authored++;
        press(tree, 'Слова и перевод задания');
        const panel = find(flow.render(), node => node.type === LessonLanguageHelp);
        assert.deepEqual((panel.props.help as {phrases: unknown}).phrases, legacy.phrases, id);
        if (id === 'G.A0.01.practice.cine-citeste') {
          const markup = renderToStaticMarkup(LessonLanguageHelp({help: lessonLanguageHelp(exercise, chapter.id, matcher)!}));
          assert.match(markup, /Ana citește\..*Ана читает\./);
        }
      }
      flow.unmount();
    }
  }
  assert.equal(legacyOutput.length, 1837);
  assert.equal(empty, 218);
  assert.equal(authored, 473);
  // Snapshot of the old adapter on the same catalog, before extracting the matcher.
  assert.equal(createHash('sha256').update(JSON.stringify(legacyOutput)).digest('hex'),
    '356dd4a3bf2523bc17443c4b954917f3993796ed75413be5b752b5a4480c8758');
});
