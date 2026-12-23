import assert from 'node:assert/strict';
import {checkTitle} from '../lib/course/exercise-visibility.ts';
import {register} from 'node:module';
import {after, before, test, type TestContext} from 'node:test';
import {isValidElement, type ReactElement, type ReactNode} from 'react';
import type {Learning} from '../app/components/useLearning';
import {createLearningSyncV2, type LearningTransportV2} from '../lib/course/client-sync-v2.ts';
import {playCourseAudio} from '../lib/course/audio-playback.ts';
import {loadIndex} from '../lib/course/content-client.ts';
import {DEEP_VERSION} from '../lib/course/deep-grading.ts';
import {deepChapters} from '../lib/course/deep.ts';
import type {DeepChapter, DeepExercise} from '../lib/course/deep-types.ts';
import {endingCardMap} from '../lib/course/ending-practice.ts';
import {isRetiredExercise} from '../lib/course/learner-path.ts';
import type {LearningCache} from '../lib/course/learning-cache.ts';
import {InvalidEventError} from '../lib/course/learning-errors.ts';
import {eventsByIds} from '../lib/course/learning-io.ts';
import {MemoryLearningStore} from '../lib/course/learning-store.ts';
import {getStateV2, postEventsV2} from '../lib/course/learning-sync-v2.ts';
import {createAccumulator, emptySnapshot, validateEvent, withGradingData, type Catalog} from '../lib/course/records.ts';
import {reviewCheckpointKey} from '../lib/course/round-checkpoint.ts';
import {createLearningSync, v1LearningAdapter} from '../lib/course/sync.ts';
import type {LearningEvent} from '../lib/course/types.ts';
import {wordIsAssisted} from '../lib/course/word-ui.ts';
import {mount} from './fixtures/lesson-hook-harness.mjs';
import {loadReviewQueueData, newReviewCheckpoint, parseReviewCheckpoint} from '../lib/course/view-data/review.ts';

register('./fixtures/jsx-loader.mjs', import.meta.url, {data: {lessonInteractions: true}});
const {default: ReviewPage} = await import('../app/screens/ReviewPage.tsx');
const {TypedAnswer} = await import('../app/ds/TypedAnswer.tsx');
const {FeedbackBar} = await import('../app/ds/FeedbackBar.tsx');
const {SayButton} = await import('../app/ds/SayButton.tsx');

function activeControl(exercise: DeepExercise) {
  return exercise.mode === 'control' && !isRetiredExercise(exercise.id);
}

function practiceForReview(chapter: DeepChapter) {
  return chapter.exercises.find(exercise => exercise.mode === 'practice' && !isRetiredExercise(exercise.id)
    && chapter.exercises.some(control => activeControl(control) && control.objectiveId === exercise.objectiveId));
}

const requiredChapters = deepChapters.filter(chapter => chapter.level === 'A1');
const chapter = requiredChapters[0];
const [retryChapter, loadErrorChapter, ...otherChapters] = requiredChapters.slice(1).filter(practiceForReview).slice(0, 8);
const control = chapter.exercises.find(activeControl)!;
const first = 'A1.review-1';
const second = 'A1.review-2';
const custom = 'custom.review';
const endings = [...endingCardMap.values()].slice(0, 6);
const recall = {wordId: second, prompt: 'вокзал', answers: ['gară'], note: ''};
const words = [{id: first, word: 'carte', ru: 'книга'}, {id: second, word: 'gară', ru: 'вокзал'}];
const phrase = {id: 'phrase.A0.09.01', ro: 'Bună ziua!', ru: 'Добрый день!'};
const otherPhrase = {id: 'phrase.A0.10.01', ro: 'Bună seara!', ru: 'Добрый вечер!'};
const phraseRecall = {wordId: phrase.id, prompt: phrase.ru, answers: [phrase.ro], note: ''};
const phraseChapter = {id: 'G.A0.09', objectives: [], phraseIds: [phrase.id],
  exercises: [{id: 'G.A0.09.practice.01', mode: 'practice'}]};
const otherPhraseChapter = {id: 'G.A0.10', objectives: [], phraseIds: [otherPhrase.id],
  exercises: [{id: 'G.A0.10.practice.01', mode: 'practice'}]};
const catalog: Catalog = {
  wordIds: new Set([first, second, phrase.id, otherPhrase.id]), wordRecall: new Map([[second, recall], [phrase.id, phraseRecall]]),
  studyChapters: new Map([chapter, retryChapter, loadErrorChapter].map(chapter => [chapter.id, chapter])), lessonIds: new Set(),
  missions: new Map(), lessonExercises: new Map(), exercises: new Map(),
};

const paths = {'phrases/A0.json': 'phrases', 'today.json': 'today', 'dict/A1.json': 'dictionary', [`deep/${chapter.id}.json`]: 'chapter',
  [`deep/${retryChapter.id}.json`]: 'retry-chapter', [`deep/${loadErrorChapter.id}.json`]: 'load-error-chapter',
  ...Object.fromEntries(otherChapters.map(chapter => [`deep/${chapter.id}.json`, chapter.id]))};
const bundles: Record<string, unknown> = {
  index: {
    lessonExercises: {}, bundlePaths: paths,
    fragmentOwners: {exerciseBundles: {}, words: {[phrase.id]: 'A0', [otherPhrase.id]: 'A0', [first]: 'A1', [second]: 'A1', 'B2.other': 'B2'}},
  },
  today: {chapters: [chapter, retryChapter, loadErrorChapter, ...otherChapters, phraseChapter, otherPhraseChapter],
    wordIds: [first, second, 'B2.other', phrase.id, otherPhrase.id]},
  phrases: {words: [phrase, otherPhrase], recall: [phraseRecall]},
  dictionary: {words, recall: [recall]},
  chapter: {chapter},
  'retry-chapter': {chapter: retryChapter},
  'load-error-chapter': {chapter: loadErrorChapter},
  ...Object.fromEntries(otherChapters.map(chapter => [chapter.id, {chapter}])),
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

function driver(t: TestContext, mockTimeouts = false) {
  const now = Date.parse('2026-12-05T12:00:00Z');
  t.mock.timers.enable({apis: mockTimeouts ? ['Date', 'setTimeout'] : ['Date'], now});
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
  const writes: LearningEvent[] = [];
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
    accountScope: 'a'.repeat(64), snapshot: fold.snapshot, hasSnapshot: true, status: 'saved', error: '',
    hasPending: false, recoveryWarning: '', conflicts: [],
    send: () => { throw new Error('Review must checkpoint prepared writes'); },
    sendPrepared(prepared) {
      const saved = storage.get(reviewCheckpointKey(learning.accountScope!));
      assert.ok(saved && JSON.parse(saved).outbox.prepared.some(({event}: {event: LearningEvent}) =>
        JSON.stringify(event) === JSON.stringify(prepared)), 'The complete write is saved before sending');
      writes.push(prepared);
      calls.push({type: prepared.type, payload: prepared.payload});
      const event = validateEvent(prepared, catalog, fold.snapshot);
      fold.append(event);
      return event;
    },
    whenQueued: async () => true, retry: async () => {}, restore: async () => {},
    receipts: async () => { throw new Error('Review needs the queued receipt IDs'); },
    lookupReceipts: async ids => {
      lookups.push(ids);
      return {events: fold.snapshot.events.filter(event => ids.includes(event.id)), queuedEventIds: new Set()};
    },
    exportProgress: async () => ({events: [], conflicts: [], partial: false, partialReason: ''}),
    exportConflicts: () => {},
  };
  function check(...args: Parameters<typeof submitTyped>) {
    submitTyped(...args);
    t.mock.timers.tick(1);
  }
  return {learning, navigate, destinations, calls, writes, record, lookups, storage, window, check};
}

function reviewJournal(learning: Learning) {
  const grading = withGradingData(catalog);
  const server = new MemoryLearningStore();
  const user = learning.accountScope!;
  const disk: Awaited<ReturnType<LearningCache['read']>> = {base: null, pending: [], conflicts: []};
  const cache: LearningCache = {
    read: async () => ({...disk}),
    readQueue: async () => ({pending: disk.pending, conflicts: disk.conflicts}),
    readReceipts: async () => [],
    update: async ({base, add = [], remove = [], addedConflicts = []}) => {
      if (base) disk.base = base;
      disk.pending = [...disk.pending, ...add].filter(event => !remove.includes(event.id));
      disk.conflicts = [...disk.conflicts, ...addedConflicts];
      return true;
    },
  };
  const posts: LearningEvent[] = [];
  const post = (events: LearningEvent[], baseRevision: number) =>
    postEventsV2(server, user, grading, {events, baseRevision}, new Date().toISOString());
  const transport: LearningTransportV2 = {
    load: async () => ({envelope: (await getStateV2(server, user, grading)).envelope, etag: null}),
    save: async (events, revision) => {
      posts.push(...events);
      try {
        return await post(events, revision);
      } catch (problem) {
        if (!(problem instanceof InvalidEventError)) throw problem;
        throw Object.assign(problem, {status: 400, code: 'invalid_event'});
      }
    },
    receipts: ids => eventsByIds(server, user, ids),
    exportPage: async () => { throw new Error('Unexpected export'); },
    importBatch: async () => { throw new Error('Unexpected import'); },
  };
  async function connect() {
    const adapter = createLearningSyncV2(transport, grading, () => cache);
    await adapter.initialize();
    Object.assign(learning, adapter, adapter.getState());
    const unsubscribe = adapter.subscribe(() => Object.assign(learning, adapter.getState()));
    return {adapter, unsubscribe};
  }
  return {cache, connect, post, posts, transport};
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

function submitTyped(tree: ReactNode, value: string, render: () => ReactNode) {
  const field = find(tree, node => node.type === TypedAnswer);
  (field.props.onChange as (value: string) => void)(value);
  const form = find(render(), node => node.type === 'form');
  (form.props.onSubmit as (event: {preventDefault: () => void}) => void)({preventDefault() {}});
}

const feedback = (tree: ReactNode) => find(tree, node => node.type === FeedbackBar).props;
const advance = (tree: ReactNode) => (feedback(tree).onAction as () => void)();
const flush = () => new Promise<void>(resolve => setImmediate(resolve));

function independentCount(tree: ReactNode) {
  const row = find(tree, node => node.type === 'div' && Array.isArray(node.props.children)
    && isValidElement<{children: string}>(node.props.children[0])
    && node.props.children[0].props.children === 'Верно без подсказок');
  return find(row.props.children as ReactNode, node => node.type === 'dd').props.children;
}

async function openReview(props: Parameters<typeof ReviewPage>[0], onFocus?: (node: Node) => void) {
  let screen = mount();
  let renderer = mount();
  let previous: ReactElement | undefined;
  const render = () => {
    const entry = ReviewPage(props);
    if (previous && (previous.type !== entry.type || previous.key !== entry.key)) {
      renderer.unmount();
      screen.unmount();
      screen = mount();
      renderer = mount();
    }
    previous = entry;
    const surface = screen.render(entry.type, entry.props);
    screen.commit();
    const round = nodes(surface).find(node => Object.hasOwn(node.props, 'loaded'));
    if (!round) return surface;
    const tree = renderer.render(round.type, round.props);
    if (onFocus) {
      const layout = nodes(tree).find(node => node.props.className === 'rl-review-layout');
      const ref = layout?.props.ref as {current: unknown} | undefined;
      if (ref) ref.current = {querySelector: () => {
        const node = nodes(tree).find(node => Object.hasOwn(node.props, 'data-autofocus'));
        return node && {focus: () => onFocus(node)};
      }};
    }
    renderer.commit();
    return tree;
  };
  const settle = async () => {
    render();
    await flush();
    render();
    await flush();
    return render();
  };
  await settle();
  return {render, settle, close: () => { renderer.unmount(); screen.unmount(); }};
}

function unlockPhrase(learning: Learning, source = phraseChapter) {
  learning.snapshot.study.push({
    id: source.id, at: new Date(Date.now() - 86_400_000).toISOString(),
    chapterVersion: DEEP_VERSION, chapterId: source.id,
    exerciseId: source.exercises[0].id, mode: 'practice', action: 'attempt',
    skill: 'listening', assisted: false,
  });
}

type Review = Awaited<ReturnType<typeof openReview>>;

function playback(tree: ReactNode) {
  const {text, onPlay, onComplete} = find(tree, node => node.type === SayButton).props;
  assert.equal(typeof onPlay, 'function');
  assert.equal(typeof onComplete, 'function');
  return {text: String(text), onPlay: onPlay as () => boolean | void, onComplete: onComplete as () => void};
}

function listen(tree: ReactNode) {
  const audio = playback(tree);
  assert.notEqual(audio.onPlay(), false);
  audio.onComplete();
}

function translate(page: Review, value = 'Здравствуйте') {
  const field = find(page.render(), node => node.type === 'input' && node.props.lang === 'ru');
  (field.props.onChange as (event: {currentTarget: {value: string}}) => void)({currentTarget: {value}});
  const tree = page.render();
  const button = find(tree, node => node.props.children === 'Сравнить перевод');
  // Enter can reach the form independently of the button's disabled state.
  (find(tree, node => node.type === 'form').props.onSubmit as (event: {preventDefault: () => void}) => void)({preventDefault() {}});
  return button.props.disabled;
}

function rememberPhrase(tree: ReactNode) {
  (find(tree, node => node.props['aria-keyshortcuts'] === '2').props.onClick as () => void)();
}

test('Фраза: фиксируем перевод до раскрытия, сохраняем самооценку и проверяем обратный ввод после возврата', async t => {
  const {learning, navigate, calls, check} = driver(t);
  unlockPhrase(learning);
  const props = {learning, navigate};
  const first = await openReview(props);
  const tree = first.render();
  assert.ok(!nodes(tree).some(node => [phrase.ro, phrase.ru].includes(String(node.props.children))));
  listen(tree);
  assert.equal(translate(first), false);
  t.mock.timers.tick(1);
  const revealed = await first.settle();
  assert.ok(nodes(revealed).some(node => node.props.children === phrase.ru));
  assert.ok(!nodes(revealed).some(node => node.type === 'input'));
  const remember = find(revealed, node => node.props['aria-keyshortcuts'] === '2');
  (remember.props.onClick as () => void)();
  (remember.props.onClick as () => void)();
  await first.settle();
  assert.equal(learning.snapshot.wordReviews[phrase.id + ':recognition'].streak, 1);
  first.close();
  const waiting = await openReview(props);
  find(waiting.render(), node => node.props.children === 'На сегодня всё');
  waiting.close();
  t.mock.timers.tick(86_400_000);
  const second = await openReview(props);
  check(second.render(), phrase.ro, second.render);
  await second.settle();
  assert.equal(learning.snapshot.wordReviews[phrase.id + ':recall'].streak, 1);
  assert.deepEqual(calls.map(c => c.type), ['wordExposure', 'wordExposure', 'wordReview', 'wordReview', 'wordExposure']);
  assert.deepEqual(calls.slice(0, 2).map(c => c.payload.mode), ['recall', 'recognition']);
  assert.equal(calls[4].payload.mode, 'recognition');
  assert.equal(learning.snapshot.wordAttempts[phrase.id].length, 2);
  second.close();
});

for (const help of ['текст', 'звук', 'прерванный звук']) {
  test('Черновик RU → RO после помощи в другой вкладке · ' + help, async t => {
    const {learning, navigate, storage, record, check} = driver(t);
    unlockPhrase(learning);
    record('wordReview', {wordId: phrase.id, mode: 'recognition', recalled: true}, -4);
    record('wordReview', {wordId: phrase.id, mode: 'recall', answer: phrase.ro}, -1);
    record('wordReview', {wordId: phrase.id, mode: 'recognition', recalled: true}, -1 + 1 / 1440);
    const props = {learning, navigate};
    const first = await openReview(props);
    const field = find(first.render(), node => node.type === TypedAnswer);
    (field.props.onChange as (value: string) => void)('B');
    const tab = new Map(storage);
    first.close();
    storage.clear();
    t.mock.timers.tick(120_000);
    // The queue offers one card per phrase and day. A portion saved before that rule can still hold the other one.
    storage.set(reviewCheckpointKey(learning.accountScope!), JSON.stringify({...newReviewCheckpoint(), portion: {
      startedAt: Date.now(), updatedAt: Date.now(), keys: ['word:' + phrase.id + ':recognition'],
      previousKeys: [], shownWordIds: [], index: 0, pendingIds: [], feedback: [],
    }}));
    const second = await openReview(props);
    const tree = second.render();
    if (help === 'текст') press(tree, 'Без звука · показать текст');
    else if (help === 'звук') listen(tree);
    else {
      assert.notEqual(playback(tree).onPlay(), false);
      assert.equal(translate(second), true);
    }
    const before = await second.settle();
    assert.ok(!nodes(before).some(node => node.props.children === phrase.ru));
    find(before, node => node.type === 'input' && node.props.lang === 'ru');
    assert.equal(learning.snapshot.wordExposures[phrase.id + ':recall'], Date.now());
    if (help === 'прерванный звук') t.mock.timers.tick(800);
    second.close();
    storage.clear();
    for (const [key, value] of tab) storage.set(key, value);
    t.mock.timers.tick(60_000);
    const restored = await openReview(props);
    assert.equal(find(restored.render(), node => node.type === TypedAnswer).props.value, 'B');
    check(restored.render(), phrase.ro, restored.render);
    await restored.settle();
    assert.equal(learning.snapshot.wordAttempts[phrase.id].at(-1)?.assisted, true);
    assert.equal(learning.snapshot.wordReviews[phrase.id + ':recall'].streak, 0);
    restored.close();
  });
}

test('Дослушивание сохраняет ввод, а через ровно сутки самостоятельное узнавание увеличивает серию', async t => {
  const {learning, navigate, record} = driver(t);
  unlockPhrase(learning);
  for (const day of [-3, -1.5]) record('wordReview', {wordId: phrase.id, mode: 'recall', answer: phrase.ro}, day);
  for (const streak of [1, 2]) {
    const page = await openReview({learning, navigate});
    const audio = playback(page.render());
    assert.equal(translate(page), true);
    assert.notEqual(audio.onPlay(), false);
    assert.equal(translate(page), true);
    audio.onComplete();
    const input = find(page.render(), node => node.type === 'input');
    assert.equal(input.props.value, 'Здравствуйте');
    assert.equal(translate(page), false);
    const comparison = await page.settle();
    find(comparison, node => node.props.children === phrase.ru);
    t.mock.timers.tick(1000);
    rememberPhrase(comparison);
    await page.settle();
    const state = learning.snapshot.wordReviews[phrase.id + ':recognition'];
    assert.equal(state.streak, streak);
    page.close();
    t.mock.timers.tick(86_400_000 - 1000);
  }
});

test('Без завершённого звука, при отказе и отмене доступна только тренировка с помощью', async t => {
  const {learning, navigate, writes} = driver(t);
  unlockPhrase(learning);
  const page = await openReview({learning, navigate});
  assert.equal(translate(page), true);
  const {text, onPlay, onComplete} = playback(page.render());
  const failures: string[] = [];
  const play = () => playCourseAudio({cues: [{text}], rate: 1, onPlay, onComplete,
    onSource() {}, onFallback: message => failures.push(message)});
  play();
  await flush();
  assert.equal(failures.length, 1);
  assert.equal(translate(page), true);
  const cancel = play();
  cancel();
  await flush();
  assert.equal(failures.length, 1);
  assert.equal(translate(page), true);
  await page.settle();
  assert.deepEqual(writes, []);
  press(page.render(), 'Без звука · показать текст');
  await page.settle();
  assert.equal(translate(page), false);
  rememberPhrase(await page.settle());
  await page.settle();
  assert.equal(learning.snapshot.wordAttempts[phrase.id][0].assisted, true);
  page.close();
});

test('Завершение звука прошлой карточки не открывает сравнение на следующей', async t => {
  const {learning, navigate} = driver(t);
  unlockPhrase(learning);
  unlockPhrase(learning, otherPhraseChapter);
  const page = await openReview({learning, navigate});
  const previous = playback(page.render());
  assert.notEqual(previous.onPlay(), false);
  previous.onComplete();
  assert.equal(translate(page), false);
  t.mock.timers.tick(1);
  rememberPhrase(await page.settle());
  advance(await page.settle());
  const current = playback(page.render());
  assert.notEqual(current.text, previous.text);
  previous.onComplete();
  assert.equal(translate(page), true);
  assert.notEqual(current.onPlay(), false);
  current.onComplete();
  assert.equal(translate(page, 'Добрый вечер'), false);
  page.close();
});

test('Новая вкладка после сравнения без самооценки видит помощь из журнала в обоих направлениях', async t => {
  const {learning, navigate, storage, writes} = driver(t);
  unlockPhrase(learning);
  const props = {learning, navigate};
  const first = await openReview(props);
  listen(first.render());
  assert.equal(translate(first), false);
  t.mock.timers.tick(1);
  find(await first.settle(), node => node.props.children === phrase.ru);
  first.close();
  assert.equal(learning.snapshot.wordAttempts[phrase.id], undefined);
  storage.clear();
  t.mock.timers.tick(60_000);
  const second = await openReview(props);
  listen(second.render());
  assert.equal(translate(second), false);
  t.mock.timers.tick(1);
  rememberPhrase(await second.settle());
  await second.settle();
  assert.equal(writes.at(-1)?.payload.assisted, true);
  assert.equal(learning.snapshot.wordReviews[phrase.id + ':recognition'].streak, 0);
  assert.equal(learning.snapshot.wordExposures[phrase.id + ':recall'], Date.parse(writes[3].at));
  second.close();
});

test('Раскрытие из прежней версии с единственной отметкой recall тоже помогает при узнавании', async t => {
  const {learning, navigate, record} = driver(t);
  unlockPhrase(learning);
  record('wordExposure', {wordId: phrase.id, mode: 'recall'}, -0.5);
  const page = await openReview({learning, navigate});
  listen(page.render());
  assert.equal(translate(page), false);
  t.mock.timers.tick(1);
  rememberPhrase(await page.settle());
  await page.settle();
  assert.equal(learning.snapshot.wordAttempts[phrase.id][0].assisted, true);
  page.close();
});

test('Отложенное подтверждение раскрытия сохраняет время зафиксированного перевода и единственную самооценку', async t => {
  const {learning, navigate, writes, storage} = driver(t, true);
  unlockPhrase(learning);
  const page = await openReview({learning, navigate});
  let release!: () => void;
  const queued = new Promise<boolean>(resolve => { release = () => resolve(true); });
  learning.whenQueued = () => queued;
  const lockedAt = Date.now();
  listen(page.render());
  assert.equal(translate(page), false);
  await page.settle();
  assert.equal(writes.length, 2);
  t.mock.timers.tick(1);
  const waiting = await page.settle();
  assert.equal(writes.length, 2);
  assert.ok(!nodes(waiting).some(node => node.props.children === phrase.ru));
  t.mock.timers.tick(90_000);
  release();
  const revealed = await page.settle();
  find(revealed, node => node.props.children === phrase.ru);
  // Reconcile both original IDs through receipts before the learner confirms the answer.
  learning.snapshot = {...learning.snapshot};
  await page.settle();
  const saved = storage.get(reviewCheckpointKey(learning.accountScope!))!;
  assert.deepEqual(JSON.parse(saved).outbox.prepared, []);
  t.mock.timers.tick(60_000);
  rememberPhrase(page.render());
  await page.settle();
  assert.equal(writes.length, 3);
  assert.equal(Date.parse(writes[2].at), lockedAt);
  assert.equal(writes[2].payload.assisted, false);
  assert.equal(learning.snapshot.wordReviews[phrase.id + ':recognition'].streak, 1);
  page.close();
});

test('Сбой пакета фраз не блокирует слово A1 и личную карточку, отложенные фразы можно загрузить снова', async t => {
  const {learning, navigate, record, check, writes} = driver(t);
  unlockPhrase(learning);
  record('wordReview', {wordId: second, mode: 'recall', answer: 'gară'}, -4);
  record('customCard', {cardId: custom, action: 'upsert', ro: 'bună', ru: 'привет'}, -2);
  record('wordReview', {wordId: custom, mode: 'recall', answer: 'bună'}, -1);
  // Use a distinct URL even if another test has already filled the content client's cache.
  const {bundlePaths} = await loadIndex();
  const old = bundlePaths['phrases/A0.json'];
  bundlePaths['phrases/A0.json'] = 'phrases-retry';
  t.after(() => { bundlePaths['phrases/A0.json'] = old; });
  const fetchBundle = globalThis.fetch;
  let requests = 0;
  let offline = true;
  t.mock.method(globalThis, 'fetch', async (...args: Parameters<typeof fetch>) => {
    if (args[0] !== '/content/phrases-retry') return fetchBundle(...args);
    requests++;
    return offline ? new Response(null, {status: 503}) : Response.json(bundles.phrases);
  });
  const page = await openReview({learning, navigate});
  find(page.render(), node => node.props.children === 'вокзал');
  assert.equal(requests, 0);
  check(page.render(), 'gară', page.render);
  advance(await page.settle());
  const failed = await page.settle();
  assert.equal(requests, 1);
  press(failed, 'Отложить и продолжить');
  find(page.render(), node => node.props.children === 'привет');
  check(page.render(), 'bună', page.render);
  advance(await page.settle());
  const more = find(page.render(), node => Array.isArray(node.props.children) && node.props.children.join('') === 'Ещё 1');
  (more.props.onClick as () => void)();
  const retry = await page.settle();
  assert.ok(writes.every(event => event.payload.wordId !== phrase.id));
  offline = false;
  press(retry, 'Загрузить снова');
  assert.equal(playback(await page.settle()).text, phrase.ro);
  assert.equal(learning.snapshot.wordAttempts[phrase.id], undefined);
  page.close();
});

for (const label of ['Показать перевод', 'Без звука · показать текст']) {
  test('Фраза с помощью не растит серию · ' + label, async t => {
    const {learning, navigate} = driver(t);
    unlockPhrase(learning);
    const page = await openReview({learning, navigate});
    press(page.render(), label);
    if (label !== 'Показать перевод') press(await page.settle(), 'Показать перевод');
    const remember = find(await page.settle(), node => node.props['aria-keyshortcuts'] === '2');
    (remember.props.onClick as () => void)();
    await page.settle();
    assert.equal(learning.snapshot.wordReviews[phrase.id + ':recognition'].streak, 0);
    page.close();
  });
}

test('Review recognition resumes a revealed translation unrevealed and records one self-assessment', async t => {
  const {learning, navigate, calls, record, lookups} = driver(t);
  record('wordReview', {wordId: first, mode: 'recognition', recalled: true}, -4);
  const props = {learning, navigate};
  const translated = (tree: ReactNode) => nodes(tree).some(node => node.props.children === 'книга');
  let review = await openReview(props);
  press(review.render(), 'Показать перевод');
  await review.settle();
  assert.equal(translated(review.render()), true);
  assert.deepEqual(calls, [{type: 'wordExposure', payload: {wordId: first, mode: 'recall'}}]);
  review.close();

  review = await openReview(props);
  const restored = await review.settle();
  assert.equal(translated(restored), false);
  assert.equal(nodes(restored).some(node => node.props['aria-keyshortcuts'] === '2'), false);
  press(restored, 'Показать перевод');
  await review.settle();
  assert.equal(translated(review.render()), true);
  assert.deepEqual(calls[1], {type: 'wordExposure', payload: {wordId: first, mode: 'recall'}});
  const [, firstExposure, secondExposure] = learning.snapshot.events;
  assert.notEqual(secondExposure.id, firstExposure.id);
  const remember = find(review.render(), node => node.props['aria-keyshortcuts'] === '2');
  (remember.props.onClick as () => void)();
  (remember.props.onClick as () => void)();
  await review.settle();
  assert.deepEqual(calls[2], {type: 'wordReview', payload: {wordId: first, mode: 'recognition', recalled: true, assisted: true}});
  assert.equal(calls.length, 3);
  assert.equal(feedback(review.render()).title, 'Помню · самооценка');
  review.close();

  review = await openReview(props);
  const summary = await review.settle();
  find(summary, node => node.props.children === 'Подход завершён');
  assert.equal(nodes(summary).some(node => node.type === FeedbackBar), false);
  assert.equal(translated(summary), false);
  const answer = learning.snapshot.events[3];
  assert.ok(lookups.flat().includes(secondExposure.id));
  assert.ok(lookups.flat().includes(answer.id));
  assert.equal(calls.length, 3);
  assert.ok(requested.includes('dictionary'));
  assert.ok(!requested.includes('chapter'));
  review.close();
});

test('Review recall and ending submit checked answers, mark reveals assisted and resume mid-portion', async t => {
  const {learning, navigate, calls, record, lookups, check} = driver(t);
  record('customCard', {cardId: custom, action: 'upsert', ro: 'bună', ru: 'привет'}, -12);
  record('wordReview', {wordId: second, mode: 'recall', answer: 'gară'}, -11);
  record('wordReview', {wordId: custom, mode: 'recall', answer: 'bună'}, -9);
  record('endingReview', {cardId: endings[0].id, answer: endings[0].answers[0]}, -7);
  record('endingReview', {cardId: endings[1].id, answer: endings[1].answers[0]}, -5);
  const props = {learning, navigate};
  let review = await openReview(props);
  check(review.render(), 'gara', review.render);
  await review.settle();
  assert.equal(feedback(review.render()).state, 'ok');
  review.close();

  review = await openReview(props);
  const resumed = await review.settle();
  assert.equal(nodes(resumed).some(node => node.type === FeedbackBar), false);
  find(resumed, node => Array.isArray(node.props.children) && node.props.children.join('') === '2 / 4');
  assert.equal(calls.length, 2);
  assert.ok(lookups.length >= 1);
  press(review.render(), 'Показать ответ');
  t.mock.timers.tick(1);
  await review.settle();
  assert.equal(feedback(review.render()).state, 'bad');
  advance(review.render());

  check(review.render(), endings[0].answers[0], review.render);
  await review.settle();
  assert.equal(feedback(review.render()).state, 'ok');
  advance(review.render());
  press(review.render(), 'Показать ответ');
  await review.settle();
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

test('Review replays an absent answer with its original ID and keeps the second card', async t => {
  const {learning, navigate, record, writes, check} = driver(t);
  record('endingReview', {cardId: endings[0].id, answer: endings[0].answers[0]}, -7);
  record('endingReview', {cardId: endings[1].id, answer: endings[1].answers[0]}, -5);
  const send = learning.sendPrepared;
  const lost: LearningEvent[] = [];
  learning.sendPrepared = event => {
    lost.push(event);
    return validateEvent(event, catalog, learning.snapshot);
  };
  let release!: (queued: boolean) => void;
  learning.whenQueued = () => new Promise(resolve => { release = resolve; });
  let review = await openReview({learning, navigate});
  check(review.render(), endings[0].answers[0], review.render);
  const pending = review.render();
  assert.equal(nodes(pending).some(node => node.type === FeedbackBar), false);
  find(pending, node => node.props.children === '1 / 2' || (Array.isArray(node.props.children)
    && node.props.children.join('') === '1 / 2'));
  review.close();
  release(false);

  learning.sendPrepared = send;
  learning.whenQueued = async () => true;
  review = await openReview({learning, navigate});
  assert.deepEqual(writes, lost);
  assert.equal(nodes(review.render()).some(node => node.type === FeedbackBar), false);
  find(review.render(), node => Array.isArray(node.props.children) && node.props.children.join('') === '2 / 2');
  check(review.render(), endings[1].answers[0], review.render);
  await review.settle();
  assert.equal(feedback(review.render()).state, 'ok');
  assert.equal(writes[1].payload.cardId, endings[1].id);
  review.close();
});

test('Review keeps the first answer in the outbox after a receipt lookup error and retries it', async t => {
  const {learning, navigate, record, writes, check, storage} = driver(t);
  record('endingReview', {cardId: endings[0].id, answer: endings[0].answers[0]}, -7);
  record('endingReview', {cardId: endings[1].id, answer: endings[1].answers[0]}, -5);
  const checkpointKey = reviewCheckpointKey(learning.accountScope!);
  let review = await openReview({learning, navigate});
  const lookup = learning.lookupReceipts;
  learning.lookupReceipts = async () => { throw new Error('Квитанции недоступны'); };
  check(review.render(), endings[0].answers[0], review.render);
  await review.settle();
  review.close();

  review = await openReview({learning, navigate});
  const tree = review.render();
  find(tree, node => node.props.role === 'status' && node.props.children === 'Квитанции недоступны');
  find(tree, node => Array.isArray(node.props.children) && node.props.children.join('') === '2 / 2');
  assert.equal(nodes(tree).some(node => node.type === FeedbackBar), false);
  find(tree, node => node.type === TypedAnswer);
  assert.equal(writes.length, 1);
  assert.equal(JSON.parse(storage.get(checkpointKey)!).outbox.prepared.length, 1);
  learning.lookupReceipts = lookup;
  press(tree, 'Повторить сохранение');
  await review.settle();
  assert.deepEqual(JSON.parse(storage.get(checkpointKey)!).outbox.prepared, []);
  assert.equal(nodes(review.render()).some(node => node.type === FeedbackBar), false);
  assert.equal(writes.length, 1);
  review.close();
});

test('Review replays a lost translation exposure with the same ID and marks the answer assisted', async t => {
  const {learning, navigate, record, writes, storage} = driver(t);
  record('wordReview', {wordId: first, mode: 'recognition', recalled: true}, -4);
  const props = {learning, navigate};
  let review = await openReview(props);
  press(review.render(), 'Показать перевод');
  // Leave before the send effect runs, with only the checkpoint on disk.
  const raw = JSON.parse(storage.get(reviewCheckpointKey(learning.accountScope!))!);
  const exposure = raw.outbox.prepared[0].event;
  assert.equal(exposure.type, 'wordExposure');
  assert.equal(writes.length, 0);
  review.close();

  review = await openReview(props);
  assert.deepEqual(writes, [exposure]);
  assert.equal(nodes(review.render()).some(node => node.props.children === 'книга'), false);
  press(review.render(), 'Показать перевод');
  await review.settle();
  assert.equal(writes[1].type, 'wordExposure');
  assert.notEqual(writes[1].id, exposure.id);
  const remember = find(review.render(), node => node.props['aria-keyshortcuts'] === '2');
  (remember.props.onClick as () => void)();
  await review.settle();
  assert.equal(writes[2].payload.assisted, true);
  review.close();
});

test('Review keeps a typed answer independent if only its later exposure reached the journal', async t => {
  const {learning, navigate, record, writes, check} = driver(t);
  record('wordReview', {wordId: second, mode: 'recall', answer: 'gară'}, -7);
  const send = learning.sendPrepared;
  let lost: LearningEvent | undefined;
  learning.sendPrepared = event => {
    if (event.type === 'wordExposure') return send(event);
    lost = event;
    return validateEvent(event, catalog, learning.snapshot);
  };
  let review = await openReview({learning, navigate});
  check(review.render(), 'gară', review.render);
  await review.settle();
  review.close();

  learning.sendPrepared = send;
  review = await openReview({learning, navigate});
  assert.deepEqual(writes.map(event => event.type), ['wordExposure', 'wordReview']);
  assert.deepEqual(writes[1], lost);
  assert.equal(learning.snapshot.events.find(event => event.id === lost?.id)?.payload.assisted, false);
  const summary = await review.settle();
  find(summary, node => node.props.children === 'Подход завершён');
  assert.equal(nodes(summary).some(node => node.type === FeedbackBar || node.props.children === 'gară'), false);
  assert.equal(independentCount(summary), 1);
  review.close();
});

test('Review shows recovered due words and preserves a started portion across snapshot changes', async t => {
  const {learning, navigate, record} = driver(t);
  const history = learning.snapshot;
  learning.snapshot = emptySnapshot();
  learning.hasSnapshot = false;
  learning.status = 'error';
  learning.error = 'История недоступна';
  let retries = 0;
  learning.retry = async () => { retries++; };
  const review = await openReview({learning, navigate});
  find(review.render(), node => node.props.role === 'alert' && node.props.children === learning.error);
  assert.equal(nodes(review.render()).some(node => node.props.children === 'Повторение появится после первого урока'), false);
  press(review.render(), 'Повторить');
  assert.equal(retries, 1);

  record('wordReview', {wordId: second, mode: 'recall', answer: 'gară'}, -7);
  Object.assign(learning, {snapshot: {...history}, hasSnapshot: true, status: 'saved', error: ''});
  await review.settle();
  find(review.render(), node => node.props.children === 'вокзал');
  const field = find(review.render(), node => node.type === TypedAnswer);
  (field.props.onChange as (value: string) => void)('gar');

  record('wordReview', {wordId: second, mode: 'recall', answer: 'gară'});
  learning.snapshot = {...history};
  await review.settle();
  assert.equal(find(review.render(), node => node.type === TypedAnswer).props.value, 'gar');
  find(review.render(), node => node.props.children === 'вокзал');
  assert.equal(find(review.render(), node => node.type === 'dd').props.children, 0);
  review.close();
});

test('an open Review reloads its queue when the next item falls due', async t => {
  const {learning, navigate, record} = driver(t, true);
  record('wordReview', {wordId: second, mode: 'recall', answer: 'gară'});
  const {data} = await loadReviewQueueData(learning.snapshot, Date.now(), learning.accountScope);
  assert.equal(data.dueItems.length, 0);
  assert.ok(Number.isFinite(data.nextDue));
  const review = await openReview({learning, navigate});
  const prompt = (tree: ReactNode) => nodes(tree).some(node => node.props.children === 'вокзал');
  assert.equal(prompt(review.render()), false);

  t.mock.timers.tick(data.nextDue - Date.now());
  await review.settle();
  assert.equal(prompt(review.render()), true);
  review.close();
});

test('Review shows a queue error when the first load with history fails and can retry immediately', async t => {
  const {learning, navigate, record} = driver(t, true);
  learning.status = 'loading';
  const review = await openReview({learning, navigate});
  const fetchBundle = globalThis.fetch;
  let requests = 0;
  t.mock.method(globalThis, 'fetch', async (...args: Parameters<typeof fetch>) => {
    if (args[0] === '/content/load-error-chapter' && ++requests === 1) return new Response(null, {status: 503});
    return fetchBundle(...args);
  });
  const exercise = loadErrorChapter.exercises.find(activeControl)!;
  record('study', {chapterId: loadErrorChapter.id, action: 'attempt', exerciseId: exercise.id, answer: exercise.answers[0]}, -3);
  Object.assign(learning, {snapshot: {...learning.snapshot}, status: 'saved'});
  const failed = await review.settle();
  find(failed, node => node.props.role === 'alert' && node.props.children === 'Не удалось загрузить очередь.');
  assert.equal(nodes(failed).some(node => node.props.children === 'Повторение появится после первого урока'), false);
  press(failed, 'Загрузить снова');
  const ready = await review.settle();
  find(ready, node => node.props.children === checkTitle(loadErrorChapter));
  assert.ok(!nodes(ready).some(node => node.props.children === loadErrorChapter.title ||
    loadErrorChapter.objectives.some(goal => node.props.children === goal.label)));
  assert.equal(requests, 2);
  review.close();
});

test('Review keeps the loaded queue and backs off after a failed deadline refresh', async t => {
  const {learning, navigate, record} = driver(t, true);
  const exercise = retryChapter.exercises.find(activeControl)!;
  record('study', {chapterId: retryChapter.id, action: 'attempt', exerciseId: exercise.id, answer: exercise.answers[0]});
  const {data} = await loadReviewQueueData(learning.snapshot, Date.now(), learning.accountScope);
  assert.equal(data.dueItems.length, 0);
  assert.ok(Number.isFinite(data.nextDue));
  assert.equal(data.nextDue, Date.now() + 86_400_000);
  const fetchBundle = globalThis.fetch;
  let requests = 0;
  t.mock.method(globalThis, 'fetch', async (...args: Parameters<typeof fetch>) => {
    if (args[0] === '/content/retry-chapter' && ++requests <= 4) return new Response(null, {status: 503});
    return fetchBundle(...args);
  });
  const review = await openReview({learning, navigate});
  t.mock.timers.tick(data.nextDue - Date.now());
  for (const [index, delay] of [5_000, 30_000, 120_000, 120_000].entries()) {
    find(await review.settle(), node => node.props.children === 'На сегодня всё повторено');
    assert.equal(requests, index + 1);
    t.mock.timers.tick(delay - 1);
    await review.settle();
    assert.equal(requests, index + 1);
    t.mock.timers.tick(1);
  }
  find(await review.settle(), node => node.props.children === checkTitle(retryChapter));
  assert.equal(requests, 5);
  review.close();
});

test('Review rearms a 30-day deadline and preserves the portion, cursor and draft', async t => {
  const {learning, navigate, record, check} = driver(t, true);
  record('wordReview', {wordId: second, mode: 'recall', answer: 'gară'});
  const due = Date.now() + 30 * 86_400_000;
  learning.snapshot.wordReviews[`${second}:recall`].due = new Date(due).toISOString();
  for (const card of endings.slice(0, 2)) {
    record('endingReview', {cardId: card.id, answer: card.answers[0]}, -7);
  }
  const review = await openReview({learning, navigate});
  check(review.render(), endings[0].answers[0], review.render);
  await review.settle();
  advance(review.render());
  const field = (tree: ReactNode) => find(tree, node => node.type === TypedAnswer);
  (field(review.render()).props.onChange as (value: string) => void)('черновик');
  t.mock.timers.tick(2_147_483_647);
  await review.settle();
  t.mock.timers.tick(due - Date.now());
  const refreshed = await review.settle();
  assert.equal(field(refreshed).props.value, 'черновик');
  find(refreshed, node => Array.isArray(node.props.children) && node.props.children.join('') === '2 / 2');
  assert.equal(find(refreshed, node => node.type === 'dd').props.children, 1);
  review.close();
});

test('Review unmounts previous-account feedback on signin and scopes the checkpoint', async t => {
  const {learning, navigate, record, storage, check} = driver(t);
  record('endingReview', {cardId: endings[0].id, answer: endings[0].answers[0]}, -7);
  const review = await openReview({learning, navigate});
  check(review.render(), endings[0].answers[0], review.render);
  await review.settle();
  assert.equal(feedback(review.render()).state, 'ok');

  const oldKey = reviewCheckpointKey(learning.accountScope!);
  Object.assign(learning, {snapshot: emptySnapshot(), status: 'signin'});
  const signin = review.render();
  find(signin, node => node.type === 'p' && String(node.props.children).includes('Войди'));
  assert.equal(nodes(signin).some(node => node.type === FeedbackBar || Object.hasOwn(node.props, 'loaded')), false);
  assert.ok(storage.has(oldKey));

  Object.assign(learning, {accountScope: 'b'.repeat(64), status: 'saved'});
  await review.settle();
  find(review.render(), node => node.props.children === 'Повторение появится после первого урока');
  assert.equal(storage.has(reviewCheckpointKey(learning.accountScope!)), false);
  review.close();
});

test('Guest Review schedules ending attempts and excludes success within 24 hours of help', async t => {
  const {learning, navigate, record, writes, check} = driver(t);
  record('endingReview', {cardId: endings[1].id, answer: endings[1].answers[0]}, -7);
  learning.accountScope = null;
  let review = await openReview({learning, navigate});
  press(review.render(), 'Показать ответ');
  advance(review.render());
  review.close();

  const focused: string[] = [];
  review = await openReview({learning, navigate}, node => { focused.push(String(node.props.children)); });
  check(review.render(), endings[1].answers[0], review.render);
  assert.equal(feedback(review.render()).state, 'ok');
  find(feedback(review.render()).body as ReactNode, node => node.props.children === 'С подсказкой');
  advance(review.render());
  const summary = find(review.render(), node => node.props.children === 'Подход завершён');
  assert.equal(summary.props.tabIndex, -1);
  assert.equal(focused.at(-1), 'Подход завершён');
  assert.equal(independentCount(review.render()), 0);
  assert.deepEqual(writes, []);
  review.close();
});

test('Guest Review remembers a word exposure when opening the next portion', async t => {
  const {learning, navigate, record, writes, check} = driver(t);
  record('wordReview', {wordId: second, mode: 'recall', answer: 'gară'}, -7);
  learning.accountScope = null;
  let review = await openReview({learning, navigate});
  press(review.render(), 'Показать ответ');
  advance(review.render());
  review.close();

  review = await openReview({learning, navigate});
  check(review.render(), 'gară', review.render);
  assert.equal(feedback(review.render()).state, 'ok');
  find(feedback(review.render()).body as ReactNode, node => node.props.children === 'С подсказкой');
  advance(review.render());
  assert.deepEqual(writes, []);
  review.close();
});

test('Review v1 retries loading history before replaying an absent prepared answer', async t => {
  const {learning, navigate, record, storage, check} = driver(t);
  const due = record('endingReview', {cardId: endings[0].id, answer: endings[0].answers[0]}, -7);
  let review = await openReview({learning, navigate});
  check(review.render(), endings[0].answers[0], review.render);
  const prepared = JSON.parse(storage.get(reviewCheckpointKey(learning.accountScope!))!).outbox.prepared[0].event;
  review.close();

  let offline = true;
  const sent: LearningEvent[] = [];
  const adapter = v1LearningAdapter(createLearningSync({
    load: async () => {
      if (offline) throw new Error('offline');
      return [due];
    },
    save: async events => {
      sent.push(...events);
      return [due, ...events];
    },
  }, catalog));
  await adapter.initialize();
  Object.assign(learning, adapter, adapter.getState());
  const unsubscribe = adapter.subscribe(() => Object.assign(learning, adapter.getState()));
  t.after(unsubscribe);
  review = await openReview({learning, navigate});
  find(review.render(), node => node.props.role === 'status' && node.props.children === 'История ещё не загружена с сервера');
  find(review.render(), node => node.props.children === 'Подход завершён');
  assert.equal(sent.length, 0);
  offline = false;
  press(review.render(), 'Повторить сохранение');
  await review.settle();
  assert.equal(nodes(review.render()).some(node => node.type === FeedbackBar), false);
  assert.equal(independentCount(review.render()), 1);
  assert.equal(sent.length, 1);
  const {id, at, type, payload} = sent[0];
  assert.deepEqual({id, at, type, payload: {cardId: payload.cardId, answer: payload.answer, assisted: payload.assisted}}, prepared);
  review.close();
});

test('Review keeps a custom-card answer until account history reloads', async t => {
  const {learning, navigate, record, storage, writes, check} = driver(t);
  record('customCard', {cardId: custom, action: 'upsert', ro: 'bună', ru: 'привет'}, -12);
  record('wordReview', {wordId: custom, mode: 'recall', answer: 'bună'}, -11);
  const history = learning.snapshot;
  const checkpointKey = reviewCheckpointKey(learning.accountScope!);
  let review = await openReview({learning, navigate});
  check(review.render(), 'bună', review.render);
  const prepared = JSON.parse(storage.get(checkpointKey)!).outbox.prepared;
  review.close();

  Object.assign(learning, {snapshot: emptySnapshot(), hasSnapshot: false, status: 'error', error: 'История недоступна'});
  const send = learning.sendPrepared;
  learning.sendPrepared = event => {
    try {
      validateEvent(event, catalog, learning.snapshot);
    } catch (problem) {
      throw new InvalidEventError((problem as Error).message, event.id);
    }
    return send(event);
  };
  learning.retry = async () => {
    Object.assign(learning, {snapshot: history, hasSnapshot: true, status: 'saved', error: ''});
  };
  review = await openReview({learning, navigate});
  assert.equal(writes.length, 0);
  assert.deepEqual(JSON.parse(storage.get(checkpointKey)!).outbox.prepared, prepared);
  press(review.render(), 'Повторить сохранение');
  await review.settle();
  assert.deepEqual(writes, prepared.map(({event}: {event: LearningEvent}) => event));
  assert.equal(nodes(review.render()).some(node => node.type === FeedbackBar), false);
  assert.equal(independentCount(review.render()), 1);
  review.close();
});

test('Review resets a future v2 portion and replays its original answer when the clock catches up', async t => {
  const {learning, navigate, record, storage, writes, check} = driver(t, true);
  record('wordReview', {wordId: second, mode: 'recall', answer: 'gară'}, -7);
  const checkpointKey = reviewCheckpointKey(learning.accountScope!);
  const key = `ending:${endings[0].id}`;
  const future = Date.now() + 120_000;
  const event: LearningEvent = {id: 'future-review', type: 'endingReview', at: new Date(future).toISOString(),
    payload: {cardId: endings[0].id, answer: endings[0].answers[0], assisted: false}};
  storage.set(checkpointKey, JSON.stringify({
    v: 2, startedAt: future, keys: [key], previousKeys: [], shownWordIds: [second], index: 0, prepared: [{key, event}],
  }));
  const review = await openReview({learning, navigate});
  find(review.render(), node => node.props.children === 'вокзал');
  assert.equal(writes.length, 0);
  const migrated = JSON.parse(storage.get(checkpointKey)!);
  assert.equal(migrated.v, 3);
  assert.equal(migrated.portion, null);
  assert.deepEqual(migrated.outbox.prepared, [{key, event}]);

  check(review.render(), 'gară', review.render);
  await review.settle();
  assert.equal(writes[0].payload.assisted, true);
  assert.equal(writes.some(write => write.id === event.id), false);
  t.mock.timers.tick(120_000);
  await review.settle();
  assert.deepEqual(writes.filter(write => write.id === event.id), [event]);
  review.close();
});

test('Review keeps both writes when receipts succeed but cached history predates a custom card', async t => {
  const {learning, navigate, record, storage, check} = driver(t);
  const journal = reviewJournal(learning);
  const earlier = record('endingReview', {cardId: endings[0].id, answer: endings[0].answers[0]});
  await journal.post([earlier], 0);
  await journal.cache.update({base: (await journal.transport.load(null))!});
  const card = record('customCard', {cardId: custom, action: 'upsert', ro: 'bună', ru: 'привет'}, -12);
  const due = record('wordReview', {wordId: custom, mode: 'recall', answer: 'bună'}, -11);
  await journal.post([card, due], 1);
  const checkpointKey = reviewCheckpointKey(learning.accountScope!);
  let review = await openReview({learning, navigate});
  check(review.render(), 'bună', review.render);
  const {prepared} = JSON.parse(storage.get(checkpointKey)!).outbox;
  review.close();

  const load = journal.transport.load;
  let offline = true;
  journal.transport.load = async etag => {
    if (offline) throw new Error('История недоступна');
    return load(etag);
  };
  const receipts = t.mock.method(journal.transport, 'receipts');
  const {adapter, unsubscribe} = await journal.connect();
  t.after(unsubscribe);
  assert.equal(learning.hasSnapshot, true);
  assert.equal(learning.hasServerSnapshot, false);
  assert.equal(learning.snapshot.customCards[custom], undefined);
  review = await openReview({learning, navigate});
  const ids = prepared.map(({event}: {event: LearningEvent}) => event.id);
  assert.deepEqual(receipts.mock.calls[0].arguments[0], ids);
  assert.deepEqual(await receipts.mock.calls[0].result, []);
  assert.deepEqual(JSON.parse(storage.get(checkpointKey)!).outbox.prepared, prepared);
  assert.equal(journal.posts.length, 0);

  offline = false;
  press(review.render(), 'Повторить сохранение');
  await review.settle();
  await adapter.retry();
  await review.settle();
  assert.equal(learning.hasServerSnapshot, true);
  assert.deepEqual(journal.posts.map(event => event.id), ids);
  assert.deepEqual(JSON.parse(storage.get(checkpointKey)!).outbox.prepared, []);
  assert.equal(nodes(review.render()).some(node => node.type === FeedbackBar), false);
  assert.equal(independentCount(review.render()), 1);
  review.close();
});

test('Review hands a persisted v2 date conflict to the conflict banner and keeps its help', async t => {
  const {learning, navigate, record, storage} = driver(t);
  const journal = reviewJournal(learning);
  const due = record('wordReview', {wordId: second, mode: 'recall', answer: 'gară'}, -7);
  await journal.post([due], 0);
  const now = Date.now();
  const future = now + 120_000;
  const key = `word:${second}:recall`;
  const event: LearningEvent = {id: 'date-conflict', type: 'wordReview', at: new Date(future).toISOString(),
    payload: {wordId: second, mode: 'recall', answer: 'gară', assisted: true}};
  const checkpointKey = reviewCheckpointKey(learning.accountScope!);
  storage.set(checkpointKey, JSON.stringify({
    v: 3, outbox: {prepared: [{key, event}], shownAt: {[second]: now}}, portion: null,
  }));
  await journal.cache.update({add: [event]});
  const first = await journal.connect();
  const conflicts = [{event, reason: 'Некорректная дата'}];
  assert.deepEqual((await journal.cache.readQueue()).conflicts, conflicts);
  assert.deepEqual(journal.posts, [event]);
  first.unsubscribe();

  t.mock.timers.setTime(future);
  const {adapter, unsubscribe} = await journal.connect();
  t.after(unsubscribe);
  const review = await openReview({learning, navigate});
  await adapter.retry();
  await review.settle();
  assert.deepEqual(JSON.parse(storage.get(checkpointKey)!).outbox, {prepared: [], shownAt: {[second]: now}, endingShownAt: {}});
  assert.equal(learning.status, 'saved');
  assert.deepEqual(learning.conflicts, conflicts);
  assert.deepEqual(journal.posts, [event]);
  review.close();
});

test('Review status counts an unsaved answer and its exposure as two records', async t => {
  const {learning, navigate, record, check} = driver(t);
  record('wordReview', {wordId: second, mode: 'recall', answer: 'gară'}, -7);
  const review = await openReview({learning, navigate});
  check(review.render(), 'gară', review.render);
  find(review.render(), node => node.props.role === 'status'
    && Array.isArray(node.props.children) && node.props.children.join('') === 'Записей ждут сохранения: 2');
  review.close();
});

test('Review leaves a retired summary closed when its last receipt arrives late', async t => {
  const {learning, navigate, record, storage, destinations, check} = driver(t);
  record('endingReview', {cardId: endings[0].id, answer: endings[0].answers[0]}, -7);
  const checkpointKey = reviewCheckpointKey(learning.accountScope!);
  const send = learning.sendPrepared;
  let prepared!: LearningEvent;
  learning.sendPrepared = event => {
    prepared = event;
    learning.pendingEventIds = new Set([event.id]);
    return validateEvent(event, catalog, learning.snapshot);
  };
  let review = await openReview({learning, navigate});
  check(review.render(), endings[0].answers[0], review.render);
  await review.settle();
  advance(review.render());
  assert.equal(JSON.parse(storage.get(checkpointKey)!).portion, null);

  let confirm!: (event: LearningEvent) => void;
  learning.pendingEventIds = new Set();
  learning.lookupReceipts = () => new Promise(resolve => {
    confirm = event => resolve({events: [event], queuedEventIds: new Set()});
  });
  press(review.render(), 'На сегодня всё');
  assert.deepEqual(destinations, [['today']]);
  const receipt = send(prepared);
  record('endingReview', {cardId: endings[1].id, answer: endings[1].answers[0]}, -7);
  confirm(receipt);
  await review.settle();
  review.close();

  const saved = JSON.parse(storage.get(checkpointKey)!);
  assert.equal(saved.portion, null);
  assert.deepEqual(saved.outbox.prepared, []);
  review = await openReview({learning, navigate});
  find(review.render(), node => node.type === TypedAnswer);
  assert.equal(nodes(review.render()).some(node => node.props.children === 'Подход завершён'), false);
  review.close();
});

test('Review restores help for both directions throughout a portion saved before they took turns', async t => {
  const {learning, navigate, record, writes, storage, check} = driver(t);
  record('wordReview', {wordId: second, mode: 'recognition', recalled: true}, -10);
  record('wordReview', {wordId: second, mode: 'recall', answer: 'gară'}, -7);
  storage.set(reviewCheckpointKey(learning.accountScope!), JSON.stringify({...newReviewCheckpoint(), portion: {
    startedAt: Date.now(), updatedAt: Date.now(), previousKeys: [], shownWordIds: [], index: 0, pendingIds: [], feedback: [],
    keys: ['recognition', 'recall'].map(mode => `word:${second}:${mode}`),
  }}));
  let review = await openReview({learning, navigate});
  press(review.render(), 'Показать перевод');
  await review.settle();
  review.close();

  t.mock.timers.setTime(Date.now() + 29 * 60_000);
  review = await openReview({learning, navigate});
  assert.equal(nodes(review.render()).some(node => node.props.children === 'вокзал'), false);
  press(review.render(), 'Показать перевод');
  await review.settle();
  const remember = find(review.render(), node => node.props['aria-keyshortcuts'] === '2');
  (remember.props.onClick as () => void)();
  await review.settle();
  advance(review.render());
  check(review.render(), 'gară', review.render);
  await review.settle();
  assert.equal(writes.find(event => event.type === 'wordReview' && event.payload.mode === 'recall')?.payload.assisted, true);
  assert.equal(feedback(review.render()).state, 'ok');
  review.close();
});

test('Review keeps the opened translation as help and does not ask to write the same word that day', async t => {
  const {learning, navigate, record, writes} = driver(t);
  record('wordReview', {wordId: second, mode: 'recognition', recalled: true}, -10);
  record('wordReview', {wordId: second, mode: 'recall', answer: 'gară'}, -7);
  let review = await openReview({learning, navigate});
  press(review.render(), 'Показать перевод');
  await review.settle();
  review.close();

  t.mock.timers.setTime(Date.now() + 29 * 60_000);
  review = await openReview({learning, navigate});
  assert.equal(nodes(review.render()).some(node => node.props.children === 'вокзал'), false);
  press(review.render(), 'Показать перевод');
  await review.settle();
  const remember = find(review.render(), node => node.props['aria-keyshortcuts'] === '2');
  (remember.props.onClick as () => void)();
  await review.settle();
  assert.equal(writes.find(event => event.type === 'wordReview')?.payload.assisted, true);
  assert.equal(feedback(review.render()).state, 'ok');
  advance(review.render());
  await review.settle();
  assert.equal(nodes(review.render()).some(node => node.type === TypedAnswer), false);
  review.close();
});

test('Review resumes the next item and its draft after 29 minutes without redisplaying feedback', async t => {
  const {learning, navigate, record, writes, check} = driver(t);
  record('endingReview', {cardId: endings[0].id, answer: endings[0].answers[0]}, -10);
  record('wordReview', {wordId: second, mode: 'recall', answer: 'gară'}, -7);
  record('endingReview', {cardId: endings[1].id, answer: endings[1].answers[0]}, -5);
  const props = {learning, navigate};
  let review = await openReview(props);
  check(review.render(), endings[0].answers[0], review.render);
  await review.settle();
  advance(review.render());
  t.mock.timers.tick(10 * 60_000);
  check(await review.settle(), 'wrong', review.render);
  await review.settle();
  assert.equal(feedback(review.render()).state, 'bad');
  const before = [...writes];
  assert.deepEqual(before.map(event => event.type), ['endingReview', 'wordReview', 'wordExposure']);
  review.close();

  t.mock.timers.tick(29 * 60_000);
  review = await openReview(props);
  const restored = review.render();
  assert.equal(nodes(restored).some(node => node.type === FeedbackBar || node.props.children === 'gară'), false);
  find(restored, node => Array.isArray(node.props.children) && node.props.children.join('') === '3 / 3');
  const field = (tree: ReactNode) => find(tree, node => node.type === TypedAnswer);
  assert.equal(field(review.render()).props.value, '');
  (field(review.render()).props.onChange as (value: string) => void)('черновик');
  review.close();

  t.mock.timers.tick(29 * 60_000);
  review = await openReview(props);
  assert.equal(field(review.render()).props.value, 'черновик');
  find(review.render(), node => Array.isArray(node.props.children) && node.props.children.join('') === '3 / 3');
  assert.deepEqual(writes, before);
  review.close();
});

test('Review discards a 31-minute-old portion and replays its outbox with both help timestamps', async t => {
  const {learning, navigate, record, writes, check, storage, lookups} = driver(t);
  const now = Date.now();
  const card = endings[0];
  record('endingReview', {cardId: card.id, answer: card.answers[0]}, -7);
  const checkpointKey = reviewCheckpointKey(learning.accountScope!);
  const shownAt = {[second]: now};
  const endingShownAt = {[card.id]: now};
  storage.set(checkpointKey, JSON.stringify({v: 3, portion: null, outbox: {prepared: [], shownAt, endingShownAt}}));
  const props = {learning, navigate};
  let review = await openReview(props);
  check(review.render(), 'wrong', review.render);
  const {portion, outbox} = JSON.parse(storage.get(checkpointKey)!);
  assert.equal(portion.draft, 'wrong');
  assert.equal(outbox.prepared.length, 1);
  assert.equal(writes.length, 0);
  review.close();

  t.mock.timers.tick(31 * 60_000);
  review = await openReview(props);
  assert.deepEqual(writes, outbox.prepared.map(({event}: {event: LearningEvent}) => event));
  assert.ok(lookups.flat().includes(writes[0].id));
  const tree = review.render();
  assert.equal(find(tree, node => node.type === TypedAnswer).props.value, '');
  assert.equal(nodes(tree).some(node => node.type === FeedbackBar), false);
  learning.snapshot = {...learning.snapshot};
  await review.settle();
  assert.deepEqual(JSON.parse(storage.get(checkpointKey)!), {
    v: 3, portion: null, outbox: {prepared: [], shownAt, endingShownAt},
  });
  review.close();
});

test('Review discards v3 portions with missing or excessively future timestamps and keeps their outbox', t => {
  const {record} = driver(t);
  const now = Date.now();
  const {id, answers} = endings[0];
  const key = `ending:${id}`;
  const event = record('endingReview', {cardId: id, answer: answers[0]});
  const outbox = {prepared: [{key, event}], shownAt: {[second]: now}, endingShownAt: {[id]: now}};
  const portion = {startedAt: now, keys: [key], previousKeys: [], shownWordIds: [], index: 0,
    pendingIds: [event.id], feedback: []};
  for (const updatedAt of [undefined, now + 2 * 60_000, now + 2 * 60_000 + 1]) {
    const saved = {...portion, updatedAt};
    const restored = parseReviewCheckpoint(JSON.stringify({v: 3, outbox, portion: saved}), now);
    // The answered item is not redisplayed: a kept portion resumes after it.
    assert.deepEqual(restored.portion, updatedAt === now + 2 * 60_000 ? {...saved, index: 1} : null);
    assert.deepEqual(JSON.parse(JSON.stringify(restored.outbox)), outbox);
  }
});

test('Review discards feedback after 48 hours and reconciles or replays original outbox IDs', async t => {
  const {learning, navigate, record, writes, check, storage, lookups} = driver(t);
  record('wordReview', {wordId: second, mode: 'recall', answer: 'gară'}, -7);
  const checkpointKey = reviewCheckpointKey(learning.accountScope!);
  const send = learning.sendPrepared;
  learning.sendPrepared = event => event.type === 'wordExposure' ? send(event)
    : validateEvent(event, catalog, learning.snapshot);
  let finishQueue!: (durable: boolean) => void;
  learning.whenQueued = () => new Promise(resolve => { finishQueue = resolve; });
  let review = await openReview({learning, navigate});
  check(review.render(), 'wrong', review.render);
  const pending = await review.settle();
  assert.equal(nodes(pending).some(node => node.type === FeedbackBar), false);
  const originals = JSON.parse(storage.get(checkpointKey)!).outbox.prepared
    .map(({event}: {event: LearningEvent}) => event) as LearningEvent[];
  assert.deepEqual(originals.map(event => event.type), ['wordReview', 'wordExposure']);
  assert.deepEqual(writes, [originals[1]]);
  review.close();
  finishQueue(false);

  t.mock.timers.tick(2 * 86_400_000);
  learning.sendPrepared = send;
  learning.whenQueued = async () => true;
  review = await openReview({learning, navigate});
  const fresh = await review.settle();
  assert.equal(find(fresh, node => node.type === TypedAnswer).props.value, '');
  assert.equal(nodes(fresh).some(node => node.type === FeedbackBar), false);
  assert.deepEqual(lookups[0], originals.map(event => event.id));
  assert.deepEqual(writes, [originals[1], originals[0]]);
  const saved = JSON.parse(storage.get(checkpointKey)!);
  assert.equal(saved.portion, null);
  assert.deepEqual(saved.outbox.prepared, []);
  review.close();
});

test('After 48 hours Review shows a fresh prompt and leaves the original Cards exposure expired', async t => {
  const {learning, navigate, record, writes, check} = driver(t);
  record('wordReview', {wordId: second, mode: 'recall', answer: 'gară'}, -7);
  const props = {learning, navigate};
  let review = await openReview(props);
  check(review.render(), 'wrong', review.render);
  await review.settle();
  assert.equal(feedback(review.render()).state, 'bad');
  assert.deepEqual(writes.map(event => event.type), ['wordReview', 'wordExposure']);
  review.close();

  t.mock.timers.setTime(Date.now() + 2 * 86_400_000);
  const cardsAssisted = () => wordIsAssisted(second, 'recall', new Map(), [],
    learning.snapshot.wordAttempts[second] ?? [], Date.now(), learning.snapshot.wordExposures);
  assert.equal(cardsAssisted(), false);
  review = await openReview(props);
  const tree = await review.settle();
  assert.equal(find(tree, node => node.type === TypedAnswer).props.value, '');
  assert.equal(nodes(tree).some(node => node.type === FeedbackBar), false);
  assert.deepEqual(writes.map(event => event.type), ['wordReview', 'wordExposure']);
  const cardsAnswer = record('wordReview', {wordId: second, mode: 'recall', answer: 'gară', assisted: cardsAssisted()}, 2);
  assert.equal(cardsAnswer.payload.assisted, false);
  review.close();
});

test('After 48 hours Review discards ending feedback and allows an independent answer', async t => {
  const {learning, navigate, record, storage, writes, check} = driver(t);
  const card = [...endingCardMap.values()].find(card => card.answers[0] === 'cânt')!;
  const checkpointKey = reviewCheckpointKey(learning.accountScope!);
  record('endingReview', {cardId: card.id, answer: 'cânt'}, -7);
  let review = await openReview({learning, navigate});
  press(review.render(), 'Показать ответ');
  assert.equal(feedback(await review.settle()).state, 'bad');
  review.close();

  const reopenedAt = Date.now() + 2 * 86_400_000;
  t.mock.timers.setTime(reopenedAt);
  review = await openReview({learning, navigate});
  const tree = review.render();
  assert.equal(find(tree, node => node.type === TypedAnswer).props.value, '');
  assert.equal(nodes(tree).some(node => node.type === FeedbackBar), false);
  assert.equal(writes.length, 1);
  assert.deepEqual(JSON.parse(storage.get(checkpointKey)!).outbox.endingShownAt, {});
  assert.equal(JSON.parse(storage.get(checkpointKey)!).portion, null);
  check(review.render(), 'cânt', review.render);
  assert.equal(feedback(await review.settle()).state, 'ok');
  assert.equal(writes[1].payload.assisted, false);
  advance(review.render());
  assert.equal(independentCount(review.render()), 1);
  review.close();
});

function cardsRecallAssisted(learning: Learning, wordId: string) {
  return wordIsAssisted(wordId, 'recall', new Map(), [], learning.snapshot.wordAttempts[wordId] ?? [], Date.now(),
    learning.snapshot.wordExposures);
}

test('After the clock moves back Review resumes past an answered recall without its solution', async t => {
  const {learning, navigate, record, writes, check} = driver(t);
  record('wordReview', {wordId: second, mode: 'recall', answer: 'gară'}, -7);
  record('endingReview', {cardId: endings[0].id, answer: endings[0].answers[0]}, -5);
  const props = {learning, navigate};
  let review = await openReview(props);
  find(review.render(), node => node.props.children === 'вокзал');
  check(review.render(), 'wrong', review.render);
  await review.settle();
  find(feedback(review.render()).body as ReactNode, node => node.props.children === 'gară');
  assert.deepEqual(writes.map(event => event.type), ['wordReview', 'wordExposure']);
  review.close();

  // The clock is corrected by one minute: the journal exposure is now in the future, so Cards ignores it.
  t.mock.timers.setTime(Date.now() - 60_000);
  assert.equal(cardsRecallAssisted(learning, second), false);
  review = await openReview(props);
  const tree = await review.settle();
  assert.equal(nodes(tree).some(node => node.type === FeedbackBar || node.props.children === 'gară'), false);
  find(tree, node => Array.isArray(node.props.children) && node.props.children.join('') === '2 / 2');
  assert.equal(find(tree, node => node.type === TypedAnswer).props.value, '');
  assert.equal(writes.length, 2);
  review.close();

  const cardsAnswer = record('wordReview', {wordId: second, mode: 'recall', answer: 'gară',
    assisted: cardsRecallAssisted(learning, second)}, -60_000 / 86_400_000);
  assert.equal(cardsAnswer.payload.assisted, false);
});

test('A receipt arriving 48 hours later neither extends the Review portion nor redisplays its solution', async t => {
  const {learning, navigate, record, writes, check, storage} = driver(t);
  record('wordReview', {wordId: second, mode: 'recall', answer: 'gară'}, -7);
  const checkpointKey = reviewCheckpointKey(learning.accountScope!);
  const send = learning.sendPrepared;
  learning.sendPrepared = event => validateEvent(event, catalog, learning.snapshot);
  const props = {learning, navigate};
  let review = await openReview(props);
  check(review.render(), 'wrong', review.render);
  await review.settle();
  find(feedback(review.render()).body as ReactNode, node => node.props.children === 'gară');
  const answered = JSON.parse(storage.get(checkpointKey)!);
  const originals = answered.outbox.prepared.map(({event}: {event: LearningEvent}) => event) as LearningEvent[];
  assert.deepEqual(originals.map(event => event.type), ['wordReview', 'wordExposure']);

  // The tab stays open; the original writes reach the journal two days later.
  t.mock.timers.setTime(Date.now() + 2 * 86_400_000);
  learning.sendPrepared = send;
  for (const event of originals) send(event);
  learning.snapshot = {...learning.snapshot};
  await review.settle();
  const settled = JSON.parse(storage.get(checkpointKey)!);
  assert.deepEqual(settled.outbox.prepared, []);
  review.close();

  assert.equal(cardsRecallAssisted(learning, second), false);
  review = await openReview(props);
  const tree = await review.settle();
  assert.equal(nodes(tree).some(node => node.type === FeedbackBar || node.props.children === 'gară'), false);
  assert.equal(find(tree, node => node.type === TypedAnswer).props.value, '');
  assert.deepEqual(writes.map(event => event.id), originals.map(event => event.id));
  review.close();
  assert.equal(settled.portion.updatedAt, answered.portion.updatedAt);

  const cardsAnswer = record('wordReview', {wordId: second, mode: 'recall', answer: 'gară',
    assisted: cardsRecallAssisted(learning, second)}, 2);
  assert.equal(cardsAnswer.payload.assisted, false);
});

test('A translation revealed 48 hours earlier in an open tab is not redisplayed after «Помню»', async t => {
  const {learning, navigate, record, writes} = driver(t);
  record('wordReview', {wordId: second, mode: 'recognition', recalled: true}, -4);
  const translated = (tree: ReactNode) => nodes(tree).some(node => node.props.children === 'вокзал');
  const props = {learning, navigate};
  let review = await openReview(props);
  press(review.render(), 'Показать перевод');
  await review.settle();
  assert.equal(translated(review.render()), true);
  assert.deepEqual(writes.map(event => event.type), ['wordExposure']);

  t.mock.timers.setTime(Date.now() + 2 * 86_400_000);
  const remember = find(review.render(), node => node.props['aria-keyshortcuts'] === '2');
  (remember.props.onClick as () => void)();
  await review.settle();
  assert.equal(feedback(review.render()).title, 'Помню · самооценка');
  assert.deepEqual(writes.map(event => event.type), ['wordExposure', 'wordReview']);
  review.close();

  assert.equal(cardsRecallAssisted(learning, second), false);
  review = await openReview(props);
  const tree = await review.settle();
  assert.equal(translated(tree), false);
  assert.equal(nodes(tree).some(node => node.type === FeedbackBar), false);
  find(tree, node => node.props.children === 'Подход завершён');
  assert.equal(writes.length, 2);
  review.close();

  const cardsAnswer = record('wordReview', {wordId: second, mode: 'recall', answer: 'gară',
    assisted: cardsRecallAssisted(learning, second)}, 2);
  assert.equal(cardsAnswer.payload.assisted, false);
});

test('Review replaces the provisional summary with the confirmed v1 grade', async t => {
  const {learning, navigate, record, check} = driver(t);
  const due = record('endingReview', {cardId: endings[0].id, answer: endings[0].answers[0]}, -7);
  let confirm!: () => void;
  const adapter = v1LearningAdapter(createLearningSync({
    load: async () => [due],
    save: events => new Promise(resolve => {
      confirm = () => resolve([due, ...events.map(event => ({...event, payload: {...event.payload, assisted: true}}))]);
    }),
  }, catalog));
  await adapter.initialize();
  Object.assign(learning, adapter, adapter.getState());
  t.after(adapter.subscribe(() => Object.assign(learning, adapter.getState())));
  let review = await openReview({learning, navigate});
  check(review.render(), endings[0].answers[0], review.render);
  await review.settle();
  advance(review.render());
  assert.equal(independentCount(review.render()), 1);
  confirm();
  await adapter.retry();
  await review.settle();
  assert.equal(independentCount(review.render()), 0);
  review.close();

  review = await openReview({learning, navigate});
  assert.equal(nodes(review.render()).some(node => node.props.children === 'Подход завершён'), false);
  review.close();
});

test('Review keeps five offline writes through More and replays the same IDs after reload', async t => {
  const {learning, navigate, record, storage} = driver(t);
  const due = endings.map(ending => record('endingReview', {cardId: ending.id, answer: ending.answers[0]}, -7));
  const checkpointKey = reviewCheckpointKey(learning.accountScope!);
  const recovery = {read: () => null, write: () => { throw new Error('Storage quota'); }};
  let offline = false;
  const received: LearningEvent[] = [];
  async function connect() {
    const adapter = v1LearningAdapter(createLearningSync({
      load: async () => { if (offline) throw new Error('offline'); return [...due, ...received]; },
      save: async events => {
        if (offline) throw new Error('offline');
        received.push(...events);
        return [...due, ...received];
      },
    }, catalog, recovery));
    await adapter.initialize();
    Object.assign(learning, adapter, adapter.getState());
    return adapter.subscribe(() => Object.assign(learning, adapter.getState()));
  }
  const unsubscribe = await connect();
  offline = true;
  let review = await openReview({learning, navigate});
  for (let i = 0; i < 5; i++) {
    press(review.render(), 'Показать ответ');
    await review.settle();
    advance(review.render());
  }
  assert.ok(learning.recoveryWarning);
  const original = JSON.parse(storage.get(checkpointKey)!).outbox.prepared.map((write: {event: LearningEvent}) => write.event);
  assert.equal(original.length, 5);
  const more = find(review.render(), node => Array.isArray(node.props.children) && node.props.children.join('') === 'Ещё 1');
  (more.props.onClick as () => void)();
  assert.equal(JSON.parse(storage.get(checkpointKey)!).outbox.prepared.length, 5);
  review.close();
  unsubscribe();

  t.after(await connect());
  review = await openReview({learning, navigate});
  find(review.render(), node => node.type === TypedAnswer);
  assert.equal(received.length, 0);
  offline = false;
  press(review.render(), 'Повторить сохранение');
  await review.settle();
  assert.deepEqual(received.map(event => event.id), original.map((event: LearningEvent) => event.id));
  assert.deepEqual(JSON.parse(storage.get(checkpointKey)!).outbox.prepared, []);
  find(review.render(), node => node.type === TypedAnswer);
  review.close();
});

test('Review skips a permanently rejected deleted card and opens the next item', async suite => {
  for (const rejection of ['local validation', 'server rejection'] as const) {
    await suite.test(rejection, async t => {
      const {learning, navigate, record, storage, check} = driver(t);
      record('customCard', {cardId: custom, action: 'upsert', ro: 'bună', ru: 'привет'}, -12);
      record('wordReview', {wordId: custom, mode: 'recall', answer: 'bună'}, -11);
      record('endingReview', {cardId: endings[0].id, answer: endings[0].answers[0]}, -7);
      let review = await openReview({learning, navigate});
      check(review.render(), 'bună', review.render);
      review.close();
      if (rejection === 'local validation') record('customCard', {cardId: custom, action: 'delete'});

      const posts: string[] = [];
      const adapter = v1LearningAdapter(createLearningSync({
        load: async () => learning.snapshot.events,
        save: async ([event]) => {
          posts.push(event.id);
          throw Object.assign(new Error('Неизвестное слово'), {status: 400, code: 'invalid_event', eventId: event.id});
        },
      }, catalog));
      await adapter.initialize();
      Object.assign(learning, adapter, adapter.getState());
      t.after(adapter.subscribe(() => Object.assign(learning, adapter.getState())));
      review = await openReview({learning, navigate});
      find(review.render(), node => node.props.children === 'Карточка удалена — ответ не сохранён');
      find(review.render(), node => Array.isArray(node.props.children) && node.props.children.join('') === '2 / 2');
      find(review.render(), node => node.type === TypedAnswer);
      assert.deepEqual(JSON.parse(storage.get(reviewCheckpointKey(learning.accountScope!))!).outbox.prepared, []);
      assert.equal(posts.length, rejection === 'local validation' ? 0 : 2);
      assert.equal(new Set(posts).size, posts.length);
      review.close();
    });
  }
});

test('Review discards old and malformed checkpoints and starts from the due queue', async t => {
  const {learning, navigate, record, storage, writes, lookups} = driver(t);
  record('endingReview', {cardId: endings[0].id, answer: endings[0].answers[0]}, -7);
  const checkpointKey = reviewCheckpointKey(learning.accountScope!);
  const old = {
    startedAt: Date.now(), index: 1, keys: [`ending:${endings[0].id}`], previousKeys: [],
    feedback: true, revealed: true, eventIds: ['legacy-answer'],
  };
  for (const checkpoint of [old, {...old, v: 2, shownWordIds: [], prepared: [null]}]) {
    storage.set(checkpointKey, JSON.stringify(checkpoint));
    const review = await openReview({learning, navigate});
    find(review.render(), node => node.type === TypedAnswer);
    review.close();
  }
  assert.deepEqual(lookups, []);
  assert.deepEqual(writes, []);
});

test('Review loads at most four candidate chapters concurrently', async t => {
  const now = Date.parse('2026-12-05T12:00:00Z');
  t.mock.timers.enable({apis: ['Date'], now});
  const testCatalog = {...catalog, studyChapters: new Map(otherChapters.map(chapter => [chapter.id, chapter]))};
  const fold = createAccumulator(testCatalog);
  for (const chapter of otherChapters) {
    const exercise = practiceForReview(chapter)!;
    fold.append(validateEvent({id: chapter.id, at: '2026-12-02T12:00:00Z', type: 'study',
      payload: {chapterId: chapter.id, action: 'attempt', exerciseId: exercise.id, answer: exercise.answers[0]},
    }, testCatalog, fold.snapshot));
  }
  const fetchBundle = globalThis.fetch;
  t.after(() => { globalThis.fetch = fetchBundle; });
  let active = 0;
  let peak = 0;
  globalThis.fetch = async (...args) => {
    if (!otherChapters.some(chapter => String(args[0]) === `/content/${chapter.id}`)) return fetchBundle(...args);
    peak = Math.max(peak, ++active);
    try {
      await flush();
      return await fetchBundle(...args);
    } finally {
      active--;
    }
  };
  const loaded = await loadReviewQueueData(fold.snapshot, now, null);
  assert.equal(loaded.chapters.size, otherChapters.length);
  assert.equal(peak, 4);
});
