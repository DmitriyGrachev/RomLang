import assert from 'node:assert/strict';
import {register} from 'node:module';
import {after, before, test, type TestContext} from 'node:test';
import {isValidElement, type ReactElement, type ReactNode} from 'react';
import type {Learning} from '../app/components/useLearning';
import {deepChapters} from '../lib/course/deep.ts';
import {endingCardMap} from '../lib/course/ending-practice.ts';
import {createAccumulator, validateEvent, type Catalog} from '../lib/course/records.ts';
import type {LearningEvent} from '../lib/course/types.ts';
import {mount} from './fixtures/lesson-hook-harness.mjs';

register('./fixtures/jsx-loader.mjs', import.meta.url, {data: {lessonInteractions: true}});
const {default: ReviewPage} = await import('../app/screens/ReviewPage.tsx');
const {TypedAnswer} = await import('../app/ds/TypedAnswer.tsx');
const {FeedbackBar} = await import('../app/ds/FeedbackBar.tsx');

const chapter = deepChapters[0];
const control = chapter.exercises.find(exercise => exercise.mode === 'control')!;
const first = 'A1.review-1';
const second = 'A1.review-2';
const custom = 'custom.review';
const endings = [...endingCardMap.values()].slice(0, 2);
const recall = {wordId: second, prompt: 'вокзал', answers: ['gară'], note: ''};
const words = [{id: first, word: 'carte', ru: 'книга'}, {id: second, word: 'gară', ru: 'вокзал'}];
const catalog: Catalog = {
  wordIds: new Set([first, second]), wordRecall: new Map([[second, recall]]),
  studyChapters: new Map([[chapter.id, chapter]]), lessonIds: new Set(),
  missions: new Map(), lessonExercises: new Map(), exercises: new Map(),
};

const paths = {'today.json': 'today', 'dict/A1.json': 'dictionary', [`deep/${chapter.id}.json`]: 'chapter'};
const bundles: Record<string, unknown> = {
  index: {
    lessonExercises: {}, bundlePaths: paths,
    fragmentOwners: {exerciseBundles: {}, words: {[first]: 'A1', [second]: 'A1', 'B2.other': 'B2'}},
  },
  today: {chapters: [chapter], wordIds: [first, second, 'B2.other']},
  dictionary: {words, recall: [recall]},
  chapter: {chapter},
};
const requested: string[] = [];
const originalFetch = globalThis.fetch;
before(() => {
  globalThis.fetch = async path => {
    const id = String(path).replace('/content/', '').replace(/\.json$/, '');
    requested.push(id);
    assert.ok(Object.hasOwn(bundles, id), String(path));
    return Response.json(bundles[id]);
  };
});
after(() => { globalThis.fetch = originalFetch; });

function driver(t: TestContext) {
  const now = Date.parse('2026-12-05T12:00:00Z');
  t.mock.timers.enable({apis: ['Date'], now});
  const storage = new Map<string, string>();
  const sessionStorage = {
    getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => { storage.set(key, value); },
    removeItem: (key: string) => { storage.delete(key); },
  };
  const window = Object.assign(new EventTarget(), {sessionStorage});
  for (const [key, value] of Object.entries({window, sessionStorage, document: {querySelector: () => null}})) {
    const old = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, {configurable: true, value});
    t.after(() => {
      if (old) Object.defineProperty(globalThis, key, old);
      else Reflect.deleteProperty(globalThis, key);
    });
  }
  const fold = createAccumulator(catalog);
  const calls: {type: LearningEvent['type']; payload: LearningEvent['payload']}[] = [];
  const lookups: string[][] = [];
  const destinations: string[][] = [];
  const navigate = (page: string, id?: string) => destinations.push(id ? [page, id] : [page]);
  const record = (type: LearningEvent['type'], payload: LearningEvent['payload'], days = 0) => {
    const event = validateEvent({
      id: `review-event-${fold.snapshot.events.length}`, type, payload,
      at: new Date(now + days * 86_400_000).toISOString(),
    }, catalog, fold.snapshot);
    fold.append(event);
    return event;
  };
  const learning: Learning = {
    accountScope: 'a'.repeat(64), snapshot: fold.snapshot, status: 'saved', error: '',
    hasPending: false, recoveryWarning: '', conflicts: [],
    send(type, payload) { calls.push({type, payload}); return record(type, payload); },
    sendPrepared: () => { throw new Error('Review uses the existing checked send path'); },
    whenQueued: async () => true, retry: async () => {}, restore: async () => {},
    receipts: async ids => {
      lookups.push(ids);
      return fold.snapshot.events.filter(event => ids.includes(event.id));
    },
    lookupReceipts: async () => ({events: [], queuedEventIds: new Set()}),
    exportProgress: async () => ({events: [], conflicts: [], partial: false, partialReason: ''}),
    exportConflicts: () => {},
  };
  return {learning, navigate, destinations, calls, record, lookups, window};
}

type Node = ReactElement<Record<string, unknown>>;
function nodes(tree: ReactNode): Node[] {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  return isValidElement<Record<string, unknown>>(tree) ? [tree, ...nodes(tree.props.children as ReactNode)] : [];
}

function find(tree: ReactNode, predicate: (node: Node) => boolean) {
  const node = nodes(tree).find(predicate);
  assert.ok(node, 'Expected review control');
  return node;
}

function press(tree: ReactNode, label: string) {
  const node = find(tree, node => typeof node.props.onClick === 'function' && node.props.children === label);
  (node.props.onClick as () => void)();
}

function check(tree: ReactNode, value: string, render: () => ReactNode) {
  const field = find(tree, node => node.type === TypedAnswer);
  (field.props.onChange as (value: string) => void)(value);
  const form = find(render(), node => node.type === 'form');
  (form.props.onSubmit as (event: {preventDefault: () => void}) => void)({preventDefault() {}});
}

const feedback = (tree: ReactNode) => find(tree, node => node.type === FeedbackBar).props;
const advance = (tree: ReactNode) => (feedback(tree).onAction as () => void)();
const flush = () => new Promise<void>(resolve => setImmediate(resolve));

async function openReview(props: Parameters<typeof ReviewPage>[0]) {
  const entry = ReviewPage(props);
  const screen = mount();
  screen.render(entry.type, entry.props);
  screen.commit();
  await flush();
  const tree = screen.render(entry.type, entry.props);
  const round = find(tree, node => Object.hasOwn(node.props, 'loaded'));
  const renderer = mount();
  const render = () => {
    const tree = renderer.render(round.type, round.props);
    renderer.commit();
    return tree;
  };
  render();
  await flush();
  return {render, close: () => { renderer.unmount(); screen.unmount(); }};
}

test('Review recognition resumes a revealed translation and records one self-assessment', async t => {
  const {learning, navigate, calls, record, lookups} = driver(t);
  record('wordReview', {wordId: first, mode: 'recognition', recalled: true}, -4);
  const props = {learning, navigate};
  let review = await openReview(props);
  press(review.render(), 'Показать перевод');
  assert.deepEqual(calls, [{type: 'wordExposure', payload: {wordId: first, mode: 'recall'}}]);
  review.close();

  review = await openReview(props);
  const remember = find(review.render(), node => node.props['aria-keyshortcuts'] === '2');
  (remember.props.onClick as () => void)();
  (remember.props.onClick as () => void)();
  assert.deepEqual(calls[1], {type: 'wordReview', payload: {wordId: first, mode: 'recognition', recalled: true, assisted: false}});
  assert.equal(calls.length, 2);
  assert.equal(feedback(review.render()).title, 'Помню · самооценка');
  review.close();

  review = await openReview(props);
  assert.equal(feedback(review.render()).title, 'Помню · самооценка');
  assert.deepEqual(lookups, [[learning.snapshot.events.at(-1)!.id]]);
  advance(review.render());
  find(review.render(), node => node.props.children === 'Подход завершён');
  assert.equal(calls.length, 2);
  assert.ok(requested.includes('dictionary'));
  assert.ok(!requested.includes('chapter'));
  review.close();
});

test('Review recall and ending submit checked answers, mark reveals assisted and resume mid-portion', async t => {
  const {learning, navigate, calls, record, lookups} = driver(t);
  record('customCard', {cardId: custom, action: 'upsert', ro: 'bună', ru: 'привет'}, -12);
  record('wordReview', {wordId: second, mode: 'recall', answer: 'gară'}, -11);
  record('wordReview', {wordId: custom, mode: 'recall', answer: 'bună'}, -9);
  record('endingReview', {cardId: endings[0].id, answer: endings[0].answers[0]}, -7);
  record('endingReview', {cardId: endings[1].id, answer: endings[1].answers[0]}, -5);
  const props = {learning, navigate};
  let review = await openReview(props);
  check(review.render(), 'gara', review.render);
  assert.equal(feedback(review.render()).state, 'ok');
  review.close();

  review = await openReview(props);
  assert.equal(feedback(review.render()).state, 'ok');
  assert.equal(calls.length, 2);
  assert.equal(lookups.length, 1);
  advance(review.render());
  press(review.render(), 'Показать ответ');
  assert.equal(feedback(review.render()).state, 'bad');
  advance(review.render());

  check(review.render(), endings[0].answers[0], review.render);
  assert.equal(feedback(review.render()).state, 'ok');
  advance(review.render());
  press(review.render(), 'Показать ответ');
  assert.equal(feedback(review.render()).state, 'bad');
  advance(review.render());
  find(review.render(), node => node.props.children === 'Подход завершён');
  assert.deepEqual(calls, [
    {type: 'wordReview', payload: {wordId: second, mode: 'recall', answer: 'gara', assisted: false}},
    {type: 'wordExposure', payload: {wordId: second, mode: 'recall'}},
    {type: 'wordReview', payload: {wordId: custom, mode: 'recall', answer: '', assisted: true}},
    {type: 'wordExposure', payload: {wordId: custom, mode: 'recall'}},
    {type: 'endingReview', payload: {cardId: endings[0].id, answer: endings[0].answers[0], assisted: false}},
    {type: 'endingReview', payload: {cardId: endings[1].id, answer: '', assisted: true}},
  ]);
  review.close();
});

test('Review opens the objective practice route and the legacy review route without recording an answer', async t => {
  const {learning, navigate, destinations, calls, record} = driver(t);
  record('study', {chapterId: chapter.id, action: 'attempt', exerciseId: control.id, answer: control.answers[0]}, -3);
  const review = await openReview({learning, navigate});
  const tree = review.render();
  press(tree, 'Проверить');
  const legacy = find(tree, node => node.props.href === '?page=legacy-review');
  (legacy.props.onClick as (event: {preventDefault: () => void}) => void)({preventDefault() {}});
  assert.deepEqual(destinations, [['deep-practice', `${chapter.id}~retention~${control.objectiveId}`], ['legacy-review']]);
  assert.deepEqual(calls, []);
  assert.equal(requested.filter(id => id === 'chapter').length, 1);
  review.close();
});
