import assert from 'node:assert/strict';
import {register} from 'node:module';
import test from 'node:test';
import {isValidElement, type ReactElement, type ReactNode} from 'react';
import type {Learning} from '../app/components/useLearning';
import {DEEP_VERSION} from '../lib/course/deep-grading.ts';
import {savePracticeDraft} from '../lib/course/practice-draft.ts';
import {deepChapterMap} from '../lib/course/deep.ts';
import {createBrowserRecovery, type RecoveryStore} from '../lib/course/recovery.ts';
import type {Catalog} from '../lib/course/records.ts';
import {createLearningSync, v1LearningAdapter, type Transport} from '../lib/course/sync.ts';
import type {LearningEvent} from '../lib/course/types.ts';
import {mount} from './fixtures/lesson-hook-harness.mjs';

register('./fixtures/jsx-loader.mjs', import.meta.url, {data: {lessonInteractions: true}});
const {DeepPracticeView} = await import('../app/components/DeepCourse.tsx');
const {SavedStudyAnswer} = await import('../app/components/SavedStudyAnswer.tsx');
const {LessonAudio} = await import('../app/screens/lesson-audio.tsx');

const chapter = deepChapterMap.get('G.A0.09')!;
const item = chapter.exercises.find(exercise => exercise.id === 'G.A0.09.control.03')!;
const help = {action: 'help', chapterId: chapter.id, targetId: item.id};
const scope = 'b'.repeat(64);
const catalog: Catalog = {
  studyChapters: deepChapterMap, exercises: new Map(), lessonIds: new Set(), wordIds: new Set(),
  missions: new Map(), lessonExercises: new Map(),
};
const unavailable: RecoveryStore = {read: () => null, write() { throw new Error('QuotaExceeded'); }};
const offline = async () => { throw new Error('offline'); };

async function connect(save: Transport['save'], recovery = unavailable, load: Transport['load'] = async () => []) {
  const sync = v1LearningAdapter(createLearningSync({load, save}, catalog, recovery));
  await sync.initialize();
  return sync;
}

function elements(tree: ReactNode): ReactElement<Record<string, unknown>>[] {
  if (Array.isArray(tree)) return tree.flatMap(elements);
  return isValidElement<Record<string, unknown>>(tree) ? [tree, ...elements(tree.props.children as ReactNode)] : [];
}

test('V1 не открывает диктант и разбор при двойном отказе, после повтора принимает подтверждение сервера', async t => {
  let online = false;
  const saved: LearningEvent[] = [];
  const sync = await connect(async batch => {
    if (!online) return offline();
    saved.push(...batch);
    return [...saved];
  }, unavailable, async () => [...saved]);
  const learning: Learning = {...sync, ...sync.getState(), accountScope: scope, exportConflicts() {}};
  const unsubscribe = sync.subscribe(() => Object.assign(learning, sync.getState()));
  const id = 'G.A0.09~control~G.A0.09.o2';
  const storage = new Map<string, string>();
  Object.defineProperty(globalThis, 'window', {configurable: true, value: {
    sessionStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key),
    },
    setInterval() {}, clearInterval() {}, addEventListener() {}, removeEventListener() {},
  }});
  t.after(() => { Reflect.deleteProperty(globalThis, 'window'); });
  savePracticeDraft(scope, id, {version: DEEP_VERSION, mode: 'control', ids: [item.id],
    index: 0, answer: item.audio!, help: true, wordHelp: false, receipt: ''});
  const route = DeepPracticeView({id, learning, navigate() {}});
  const practice = mount();
  const render = () => {
    const tree = practice.render(route.type, route.props);
    practice.commit();
    return elements(tree);
  };
  async function revealAudio() {
    const before = render();
    assert.ok(!before.some(node => node.type === LessonAudio || node.type === 'form'
      || node.props.value === item.audio || node.props.children === item.audio));
    const resume = before.find(node => node.type === 'button' && node.props.children === 'Продолжить с помощью');
    assert.ok(resume && !resume.props.disabled);
    await (resume.props.onClick as () => Promise<void>)();
    const after = render();
    const player = after.find(node => node.type === LessonAudio);
    if (!player) {
      assert.ok(after.some(node => node.props.role === 'alert'));
      assert.ok(!after.some(node => node.type === 'form' || node.props.value === item.audio));
      return false;
    }
    assert.equal(player.props.item, item);
    assert.equal(player.props.onHelp, undefined);
    assert.equal(player.props.answered, false);
    assert.equal(after.find(node => node.type === 'textarea')?.props.value, item.audio);
    return true;
  }
  const review = mount();
  const answer = () => review.render(SavedStudyAnswer, {learning, chapter, exerciseId: item.id, children: item.audio});
  async function reveal() {
    const button = elements(answer()).find(node => node.type === 'button');
    assert.ok(button && !button.props.disabled);
    await (button.props.onClick as () => Promise<void>)();
  }

  assert.equal(await revealAudio(), false);
  await reveal();
  assert.ok(elements(answer()).some(node => node.props.role === 'alert'));
  assert.equal(learning.snapshot.study.length, 2);
  assert.ok(learning.hasPending);
  online = true;
  assert.equal(await revealAudio(), true);
  await reveal();
  assert.equal(answer(), item.audio);
  assert.equal(saved.length, 4);
  assert.ok(saved.every(event => event.payload.action === 'help' && event.payload.targetId === item.id));
  practice.unmount();
  unsubscribe();
});

test('V1 различает две помощи одной задаче, не теряет неподтверждённый ID и повторяет его', async () => {
  const firstPost = Promise.withResolvers<LearningEvent[]>();
  const secondPost = Promise.withResolvers<LearningEvent[]>();
  const batches: LearningEvent[][] = [];
  let confirmed: LearningEvent[] = [];
  const sync = await connect(async batch => {
    batches.push(batch);
    if (batches.length === 1) return firstPost.promise;
    if (batches.length === 2) return secondPost.promise;
    return [...confirmed, ...batch];
  }, unavailable, async () => confirmed);
  const first = sync.send('study', help);
  const firstResult = sync.whenQueued();
  const second = sync.send('study', help);
  const secondResult = sync.whenQueued();
  confirmed = [first];
  firstPost.resolve(confirmed);
  assert.equal(await firstResult, true);
  secondPost.resolve(confirmed);
  assert.equal(await secondResult, false);
  assert.ok(sync.getState().pendingEventIds?.has(second.id));
  sync.sendPrepared(second);
  assert.equal(await sync.whenQueued(), true);
  assert.deepEqual(batches.map(batch => batch.map(event => event.id)), [[first.id], [second.id], [second.id]]);
  assert.equal(sync.getState().hasPending, false);
});

test('V1 после потери ответа POST принимает тот же ID из истории без повторной отправки', async () => {
  const saved: LearningEvent[] = [];
  const blocked = {
    read() { throw new Error('Недоступная копия'); },
    write: test.mock.fn(),
  };
  const sync = await connect(async batch => {
    saved.push(...batch);
    throw new Error('Ответ потерян');
  }, blocked, async () => [...saved]);
  const event = sync.send('study', help);
  assert.equal(await sync.whenQueued(), false);
  assert.ok(sync.getState().pendingEventIds?.has(event.id));
  sync.sendPrepared(event);
  assert.equal(await sync.whenQueued(), true);
  assert.equal(sync.getState().hasPending, false);
  assert.deepEqual(saved.map(entry => entry.id), [event.id]);
  assert.equal(blocked.write.mock.callCount(), 0);
});

test('V1 принимает записанную копию до ответа сети, старая копия не подтверждает новую помощь', async () => {
  let value: string | null = null;
  let writable = true;
  const disk = createBrowserRecovery({
    getItem: () => value,
    setItem(_, data) {
      if (!writable) throw new Error('QuotaExceeded');
      value = data;
    },
  }, scope);
  const post = Promise.withResolvers<LearningEvent[]>();
  const sync = await connect(() => post.promise, disk);
  const first = sync.send('study', help);
  assert.equal(await sync.whenQueued(), true);
  writable = false;
  sync.send('study', help);
  const next = sync.whenQueued();
  post.reject(new Error('offline'));
  assert.equal(await next, false);
  const reopened = await connect(offline, disk, offline);
  assert.deepEqual(reopened.getState().snapshot.study.map(event => event.id), [first.id]);
  reopened.sendPrepared(first);
  assert.equal(await reopened.whenQueued(), true);
});

test('V1 сохраняет гостевую помощь в памяти и закрывает доступ при выходе из аккаунта', async () => {
  const signin = async () => { throw Object.assign(new Error('Войдите'), {status: 401}); };
  const guest = v1LearningAdapter(createLearningSync({load: signin, save: signin}, catalog));
  await guest.initialize();
  guest.send('study', help);
  assert.equal(await guest.whenQueued(), true);
  assert.equal(guest.getState().snapshot.study.length, 1);
  const sync = await connect(signin);
  sync.send('study', help);
  assert.equal(await sync.whenQueued(), false);
  assert.equal(sync.getState().status, 'signin');
  assert.throws(() => sync.send('study', help));
});
