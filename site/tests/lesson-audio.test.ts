import assert from 'node:assert/strict';
import {register} from 'node:module';
import {after, test} from 'node:test';
import {setImmediate as nextTurn} from 'node:timers/promises';
import {isValidElement, type ReactElement, type ReactNode} from 'react';
import {mount} from './fixtures/lesson-hook-harness.mjs';
import type {Learning} from '../app/components/useLearning';
import {deepChapterMap, deepChapters} from '../lib/course/deep.ts';
import {DEEP_VERSION} from '../lib/course/deep-grading.ts';
import {retentionAccess} from '../lib/course/deep-progress.ts';
import type {DeepChapter, DeepExercise, StudyEvidence} from '../lib/course/deep-types.ts';
import {ActiveStudySession} from '../lib/course/active-study-session.ts';
import {emptySnapshot} from '../lib/course/records.ts';
import {learnerEditions} from '../lib/course/learner-draft-keys.ts';
import {emptyLessonDraft, emptyLessonSession, lessonCheckpointKey, lessonStorageKey, readArchivedLessonDrafts, saveLessonSession} from '../lib/course/lesson-session.ts';
import type {LearningEvent} from '../lib/course/types.ts';

register('./fixtures/jsx-loader.mjs', import.meta.url, {data: {lessonInteractions: true}});
const hooks = new URL('./fixtures/lesson-hook-harness.mjs', import.meta.url).href;
const catalog = `export const loadIndex = async () => ({deep: ['G.A0.09','G.A0.20','G.A0.01','G.A1.01']
  .map((id,i)=>({id, title:id, order:i+1}))});
  export const loadToday = async () => ({chapters: (await loadIndex()).deep
    .map(c=>({...c, objectives: [], exercises: []}))});`;
const loader = `
  export function resolve(name, context, next) {
    if (name === 'react' && context.parentURL?.endsWith('/screens/lesson-audio.tsx'))
      return next('${hooks}', context);
    if (name.endsWith('/content-client.ts') && context.parentURL?.endsWith('/screens/LessonFlow.tsx')) {
      const client = new URL(name,context.parentURL);
      return next('data:text/javascript,' + encodeURIComponent("export * from '" + client + "'; ${catalog.replaceAll('\n', ' ')}"), context);
    }
    return next(name, context);
  }`;
register('data:text/javascript,' + encodeURIComponent(loader));
const {LessonAudio, audioChoiceLanguage, savedMarksNote} = await import('../app/screens/lesson-audio.tsx');
const {LessonRun} = await import('../app/screens/LessonFlow.tsx');
const {DeepPracticeView} = await import('../app/components/DeepCourse.tsx');
const {default: LearningSession} = await import('../app/components/LearningSession.tsx');
const {SayButton} = await import('../app/ds/SayButton.tsx');
const {TypedAnswer} = await import('../app/ds/TypedAnswer.tsx');

const chapterId = 'G.A0.99';
const objectiveId = chapterId + '.o1';
const text = 'Mulțumesc, Dan!';
const plain = 'Multumesc, Dan!';
const dictation: DeepExercise = {
  id: chapterId + '.control.03', mode: 'control', familyId: 'thanks', objectiveId, template: 'T6',
  prompt: 'Запиши услышанный ответ.', audio: text, kind: 'transform', answers: [text], acceptMissingMarks: true,
  hint: 'Послушай ещё раз.', explanation: 'Обращение отделяется запятой.',
};
const choice: DeepExercise = {...dictation, mode: 'practice', id: chapterId + '.practice.01', template: 'T1',
  familyId: 'morning', kind: 'choice', audio: 'Bună dimineața!', prompt: 'Что слышишь?',
  choices: ['Доброе утро!', 'Добрый вечер!'], answers: ['Доброе утро!']};
const written: DeepExercise = {...dictation, id: chapterId + '.control.04', familyId: 'hello',
  template: 'T5', audio: undefined, prompt: 'Поздоровайся.', answers: ['Bună!']};
const delayed: DeepExercise = {...dictation, id: chapterId + '.retention.01', mode: 'retention', familyId: 'later'};
const chapter: DeepChapter = {...deepChapters[0], id: chapterId, profile: undefined, editionIndex: undefined,
  sections: [{...deepChapters[0].sections[0], body: ['Короткое правило.']}], forms: [], examples: [],
  objectives: [{id: objectiveId, skill: 'listening', label: 'Реплики'}], exercises: [choice, dictation, written, delayed]};
// Only this test process sees the synthetic chapter used by the two catalog-backed screens.
deepChapters.push(chapter);
deepChapterMap.set(chapterId, chapter);
after(() => { deepChapters.pop(); deepChapterMap.delete(chapterId); });

type Node = ReactElement<Record<string, unknown>>;
function nodes(tree: ReactNode): Node[] {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  return isValidElement<Record<string, unknown>>(tree) ? [tree, ...nodes(tree.props.children as ReactNode)] : [];
}
function find(tree: ReactNode, predicate: (node: Node) => boolean) {
  const match = nodes(tree).find(predicate);
  assert.ok(match, String(predicate));
  return match.props;
}
function click(tree: ReactNode, label: string) {
  const props = find(tree, node => !!node.props.onClick && (node.props.children === label
    || Array.isArray(node.props.children) && node.props.children[0] === label));
  assert.ok(!props.disabled);
  return (props.onClick as () => unknown)();
}
function submit(tree: ReactNode) {
  (find(tree, n => n.type === 'form').onSubmit as (event: unknown) => void)({preventDefault() {}});
}
function typeAnswer(tree: ReactNode, value: string) {
  const field = find(tree, n => n.type === 'textarea' || n.type === 'input');
  (field.onChange as (event: unknown) => void)({target: {value}});
}
function player(render: () => ReactNode) {
  const screen = mount();
  const view = () => screen.render(LessonAudio, find(render(), n => n.type === LessonAudio));
  const controls = () => find(view(), n => n.type === SayButton);
  return {
    fail() { (controls().onFallback as (message: string) => void)('Нет голоса'); },
    play() { (controls().onComplete as () => void)(); },
    defer() { click(view(), 'Отложить'); },
    reveal() { return click(view(), 'Показать текст с помощью'); },
    visible() { return nodes(view()).some(n => n.props.lang === 'ro' && n.props.children === text); },
  };
}

function fixture(history: StudyEvidence[] = []) {
  const storage = new Map<string, string>();
  Object.defineProperty(globalThis, 'requestAnimationFrame', {configurable: true, value: () => 0});
  Object.defineProperty(globalThis, 'window', {configurable: true, value: {
    sessionStorage: {getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value), removeItem: (key: string) => storage.delete(key)},
    setInterval() {}, clearInterval() {}, addEventListener() {}, removeEventListener() {},
  }});
  const sent: LearningEvent[] = [];
  function sendPrepared(event: LearningEvent) {
    const exercise = chapter.exercises.find(item => item.id === event.payload.exerciseId);
    if (exercise) event.payload = {...event.payload, status: 'correct', canonical: exercise.answers[0],
      chapterVersion: DEEP_VERSION, mode: exercise.mode, familyId: exercise.familyId, objectiveId};
    sent.push(event);
    return event;
  }
  const learning: Learning = {
    accountScope: 'a'.repeat(64), snapshot: {...emptySnapshot(), study: history}, status: 'saved', conflicts: [], hasPending: false,
    hasSnapshot: true, error: '', recoveryWarning: '', retry: async () => {}, restore: async () => {},
    receipts: async () => [], lookupReceipts: async () => ({events: [], queuedEventIds: new Set<string>()}),
    exportProgress: async () => ({events: [], conflicts: [], partial: false, partialReason: ''}),
    exportConflicts: () => {},
    sendPrepared, whenQueued: async () => true,
    send(type, payload) { return sendPrepared({id: 'sent-' + sent.length, type, at: new Date().toISOString(), payload}); },
  };
  const navigate = test.mock.fn();
  const memory = new ActiveStudySession();
  const publish = () => {
    learning.snapshot = {...learning.snapshot, study: [...history, ...sent.map(event => ({
      chapterVersion: DEEP_VERSION, ...event.payload, at: event.at, id: event.id,
    } as StudyEvidence))]};
  };
  function open(id: string, short = false, sessionMemory = memory) {
    const screen = mount();
    const route = short ? LearningSession({id, learning, sessionMemory, navigate})
      : DeepPracticeView({id, learning, navigate});
    const render = () => {
      const tree = screen.render(route.type, route.props);
      screen.commit();
      return tree;
    };
    return {render, unmount: screen.unmount};
  }
  function lesson(data = chapter) {
    const screen = mount();
    const bundle = {chapter: data, sources: {}, visuals: [], coverage: {}};
    const render = () => {
      const tree = screen.render(LessonRun, {bundle, learning, navigate, onClose() {}});
      screen.commit();
      return tree;
    };
    return {render, unmount: screen.unmount, bundle};
  }
  return {learning, sent, publish, open, lesson, navigate, memory};
}

test('T1 определяет язык вариантов по кириллице и учитывает явный флаг', () => {
  assert.equal(audioChoiceLanguage(choice), 'ru');
  assert.equal(audioChoiceLanguage({...choice, choicesInRomanian: true}), 'ro');
  assert.equal(audioChoiceLanguage({...choice, choices: ['Da', 'Nu']}), 'ro');
  assert.equal(audioChoiceLanguage({...choice, choicesInRomanian: false}), 'ru');
});

test('письменная проверка A0 показывает замечание только при зачёте ответа без запятой', () => {
  const item = deepChapterMap.get('G.A0.09')!.exercises.find(e => e.id === 'G.A0.09.practice.10')!;
  const receipt = {exerciseId: item.id, status: 'correct' as const, answer: 'La revedere Dan!', canonical: 'La revedere, Dan!'};
  assert.equal(savedMarksNote(item, {...receipt, rules: 9})!.props.children, 'Пропущена запятая.');
  assert.equal(savedMarksNote(item, {...receipt, status: 'incorrect', rules: 8}), null);
});

test('замечание о диакритике следует сохранённой паре при изменённом ключе', () => {
  const pair = {status: 'correct' as const, answer: plain, canonical: text};
  assert.match(savedMarksNote(written, pair)!.props.children, /диакритика/);
  assert.equal(savedMarksNote(dictation, {...pair, canonical: undefined}), null);
  assert.equal(savedMarksNote(dictation, {...pair, answer: text}), null);
  assert.equal(savedMarksNote(dictation, {...pair, status: 'incorrect'}), null);
});

test('контроль T6 ждёт очередь при каждом раскрытии, не показывает текст при отказе и допускает повтор', async () => {
  const {learning, sent, open, publish} = fixture();
  const {render} = open(chapterId + '~control');
  const audio = player(render);
  typeAnswer(render(), plain);
  submit(render());
  assert.equal(sent.length, 0);
  let resolve!: (ok: boolean) => void;
  learning.whenQueued = () => new Promise(ok => { resolve = ok; });
  const first = audio.reveal();
  assert.equal(audio.visible(), false);
  resolve(false);
  await first;
  assert.equal(audio.visible(), false);
  find(render(), n => n.props.role === 'alert');
  learning.whenQueued = async () => true;
  await click(render(), 'Показать подсказку');
  await audio.reveal();
  assert.ok(audio.visible());
  assert.deepEqual(sent.map(e => e.payload.action), ['help','help','help']);
  submit(render());
  assert.equal(sent.length, 3);
  audio.play();
  submit(render());
  assert.equal(sent.at(-1)?.payload.assisted, true);
  publish();
  find(render(), n => String(n.props.children).includes('пропущена диакритика'));
});

test('контроль переносит диктант в конец без контакта, сохраняет ввод и предлагает возврат', () => {
  const {open, sent, publish} = fixture();
  let screen = open(chapterId + '~control');
  typeAnswer(screen.render(), plain);
  const audio = player(screen.render);
  audio.fail();
  audio.defer();
  assert.equal(sent.length, 0);
  screen.render();
  screen.unmount();
  screen = open(chapterId + '~control');
  find(screen.render(), n => n.props.text === written.prompt);
  typeAnswer(screen.render(), 'Bună!');
  submit(screen.render());
  publish();
  const next = find(screen.render(), n => Array.isArray(n.props.children) && n.props.children[0] === 'Следующее задание');
  (next.onClick as () => void)();
  assert.equal(find(screen.render(), n => n.type === 'textarea').value, plain);
  const again = player(screen.render);
  again.fail();
  again.defer();
  click(screen.render(), 'Вернуться к отложенным заданиям');
  submit(screen.render());
  assert.equal(sent.length, 1);
  player(screen.render).play();
  submit(screen.render());
  assert.equal(sent[1].payload.exerciseId, dictation.id);
  assert.equal(sent[1].payload.assisted, false);
});

test('после подсказки или текста на другом устройстве контроль остаётся тренировкой', async () => {
  for (const transcript of [true, false]) {
    const first = fixture();
    const route = chapterId + '~control';
    const screen = first.open(route);
    if (transcript) await player(screen.render).reveal();
    else await click(screen.render(), 'Показать подсказку');
    first.publish();
    screen.unmount();
    const other = fixture(first.learning.snapshot.study);
    const second = other.open(route);
    find(second.render(), n => n.props.text === written.prompt);
    typeAnswer(second.render(), 'Bună!');
    submit(second.render());
    other.publish();
    click(second.render(), 'Следующее задание');
    const audio = player(second.render);
    assert.ok(!audio.visible());
    audio.play();
    typeAnswer(second.render(), plain);
    submit(second.render());
    assert.equal(other.sent.at(-1)?.payload.exerciseId, dictation.id);
    assert.equal(other.sent.at(-1)?.payload.intent, 'training');
  }
});

function oldHistory(): StudyEvidence[] {
  const common = {chapterId, chapterVersion: DEEP_VERSION, at: new Date(Date.now() - 22 * 86400000).toISOString(),
    skill: 'listening' as const, assisted: true};
  return [{...common, id: 'help-old', action: 'help', targetId: dictation.id},
    {...common, id: 'wrong', action: 'attempt', exerciseId: dictation.id, answer: 'Nu', status: 'incorrect',
      familyId: dictation.familyId, mode: 'control', objectiveId}];
}

test('отсрочка оставляет доступную проверку до успешного воспроизведения', () => {
  const prior: StudyEvidence = {...oldHistory()[1], status: 'correct', assisted: false, novel: true};
  const {open, sent, learning} = fixture([prior]);
  const route = chapterId + '~retention';
  const screen = open(route);
  const audio = player(screen.render);
  typeAnswer(screen.render(), plain);
  audio.fail();
  submit(screen.render());
  audio.defer();
  find(screen.render(), n => n.props.children === 'Продолжить позже');
  screen.unmount();
  assert.equal(sent.length, 0);
  assert.equal(retentionAccess(chapter, delayed, learning.snapshot.study, Date.now()).role, 'evidence');
  const restored = open(route);
  assert.equal(find(restored.render(), n => n.type === 'textarea').value, plain);
  submit(restored.render());
  assert.equal(sent.length, 0);
  player(restored.render).play();
  submit(restored.render());
  assert.equal(sent[0].payload.exerciseId, delayed.id);
  assert.equal(sent[0].payload.assisted, false);
});

test('короткий подход T1 сохраняет выбор без попытки и не переносит доступность звука', async () => {
  const {open, sent, memory, navigate} = fixture();
  const route = chapterId + '~5';
  const screen = open(route, true);
  click(screen.render(), 'Начать практику');
  const audio = player(screen.render);
  const options = find(screen.render(), n => !!n.props.renderChoice);
  (options.onChange as (value: string) => void)(choice.answers[0]);
  assert.equal((options.renderChoice as (value: string) => Node)(choice.answers[0]).props.lang, 'ru');
  audio.fail();
  submit(screen.render());
  audio.defer();
  await nextTurn();
  assert.equal(sent.length, 0);
  assert.equal(memory.read()?.draft, choice.answers[0]);
  assert.deepEqual(navigate.mock.calls.at(-1)?.arguments, ['today']);
  screen.unmount();
  const resumed = open(route, true, new ActiveStudySession());
  assert.equal(find(resumed.render(), n => !!n.props.renderChoice).answer, choice.answers[0]);
  submit(resumed.render());
  assert.equal(sent.length, 0);
  player(resumed.render).play();
  submit(resumed.render());
  assert.equal(sent[0].payload.assisted, false);
});

test('оптимистичная помощь не скрывает повтор раскрытия текста в отсрочке при отказе записи', async () => {
  const prior: StudyEvidence = {...oldHistory()[1], status: 'correct', assisted: false, novel: true};
  const {learning, open, publish} = fixture([prior]);
  const screen = open(chapterId + '~retention');
  const audio = player(screen.render);
  learning.whenQueued = async () => {publish(); return false;};
  await audio.reveal();
  assert.ok(!audio.visible());
  find(screen.render(), n => n.props.role === 'alert');
  learning.whenQueued = async () => true;
  await audio.reveal();
  assert.ok(audio.visible());
});

test('разбор ошибки 22 дня спустя требует новой помощи, в том числе после подсказки и перезагрузки', async () => {
  const {open, sent, learning, publish, memory} = fixture(oldHistory());
  const access = () => retentionAccess(chapter, dictation, learning.snapshot.study, Date.now()).role;
  assert.equal(access(), 'evidence');
  let screen = open('mistakes~5', true);
  click(screen.render(), 'Начать практику');
  const audio = player(screen.render);
  typeAnswer(screen.render(), plain);
  audio.fail();
  submit(screen.render());
  audio.defer();
  assert.equal(sent.length, 0);
  assert.equal(memory.read()?.draft, plain);
  screen.unmount();
  screen = open('mistakes~5', true);
  learning.whenQueued = async () => false;
  const retry = player(screen.render);
  await retry.reveal();
  assert.ok(!retry.visible());
  learning.whenQueued = async () => true;
  click(screen.render(), 'Подсказка');
  await nextTurn();
  await retry.reveal();
  assert.ok(retry.visible());
  assert.deepEqual(sent.map(event => event.payload.targetId), Array(3).fill(dictation.id));
  publish();
  assert.equal(access(), 'training');
  screen.unmount();
  screen = open('mistakes~5', true);
  const restored = player(screen.render);
  assert.ok(!restored.visible());
  assert.ok(!nodes(screen.render()).some(n => n.props.id === 'session-hint'));
  await restored.reveal();
  assert.equal(sent.length, 4);
  restored.play();
  submit(screen.render());
  assert.equal(sent.at(-1)?.payload.assisted, true);
  publish();
  find(screen.render(), n => String(n.props.children).includes('пропущена диакритика'));
});

test('урок T1 откладывается без ответа, возвращается из итога после перезагрузки и требует звук', async () => {
  const {lesson, sent, publish} = fixture();
  let screen = lesson();
  screen.render().props.feedback.onAction();
  publish();
  const audio = player(screen.render);
  audio.fail();
  const options = find(screen.render(), n => Array.isArray(n.props.options));
  assert.equal(options.romanian, false);
  (options.onSelect as (position: number) => void)(0);
  screen.render().props.feedback.onAction();
  audio.defer();
  const info = () => find(screen.render(), n => n.props.deferred === 1);
  assert.deepEqual(info().results, {total: 0, pending: 0, firstRight: 0});
  assert.equal(sent.filter(event => ['help','attempt'].includes(String(event.payload.action))).length, 0);
  screen.unmount();
  screen = lesson();
  const back = find(screen.render(), n => Array.isArray(n.props.children) && n.props.children[0] === 'Вернуться к аудиозаданию · шаг ');
  (back.onClick as () => void)();
  assert.equal(screen.render().props.feedback.disabled, true);
  assert.equal(find(screen.render(), n => Array.isArray(n.props.options)).selectedIndex, 0);
  player(screen.render).play();
  screen.render().props.feedback.onAction();
  assert.equal(sent.at(-1)?.payload.exerciseId, choice.id);
  assert.equal(sent.at(-1)?.payload.assisted, false);
  publish();
  screen.render().props.feedback.onAction();
  find(screen.render(), n => n.props.deferred === 0);
});

test('урок помнит помощь из журнала на другом устройстве даже без локального черновика', async () => {
  for (const transcript of [true, false]) {
    const {lesson, learning, publish, sent} = fixture();
    const data = {...chapter, exercises: [{...dictation, mode: 'practice' as const}]};
    let screen = lesson(data);
    screen.render().props.feedback.onAction();
    const audio = player(screen.render);
    learning.whenQueued = async () => false;
    await audio.reveal();
    assert.ok(!audio.visible());
    learning.whenQueued = async () => true;
    if (transcript) await audio.reveal();
    else await click(screen.render(), 'Подсказка');
    publish();
    screen.unmount();
    const other = fixture(learning.snapshot.study);
    screen = other.lesson(data);
    screen.render().props.feedback.onAction();
    player(screen.render).play();
    (find(screen.render(), n => n.type === TypedAnswer).onChange as (value: string) => void)(plain);
    screen.render().props.feedback.onAction();
    assert.ok(sent.some(event => event.payload.action === 'help'));
    assert.equal(other.sent.at(-1)?.payload.assisted, true);
  }
});

test('отложенный повтор требует нового прослушивания и считается исправлением только после ответа', () => {
  const {lesson, sent, publish} = fixture();
  const data = {...chapter, exercises: [choice]};
  let screen = lesson(data);
  screen.render().props.feedback.onAction();
  player(screen.render).play();
  const select = () => (find(screen.render(), n => Array.isArray(n.props.options)).onSelect as (i: number) => void)(0);
  select();
  screen.render().props.feedback.onAction();
  sent.at(-1)!.payload.status = 'incorrect';
  publish();
  const result = screen.render();
  const audioStep = nodes(result).find(n => n.type === LessonAudio);
  const question = nodes(result).find(n => n.type === 'details');
  assert.ok(audioStep && question);
  assert.notEqual(audioStep.key, question.key, 'Плеер и вопрос преподавателю должны иметь разные ключи');
  result.props.feedback.onAction();
  const players = nodes(screen.render()).filter(n => n.type === LessonAudio);
  assert.equal(players.length, 1);
  assert.notEqual(players[0].key, audioStep.key, 'Повтор требует нового плеера');
  select();
  assert.equal(screen.render().props.feedback.disabled, true);
  const audio = player(screen.render);
  audio.fail();
  audio.defer();
  const summary = () => find(screen.render(), n => !!n.props.results);
  assert.equal(summary().repairs, 0);
  assert.equal(summary().deferred, 1);
  screen.unmount();
  screen = lesson(data);
  click(screen.render(), 'Вернуться к аудиозаданию · шаг ');
  assert.equal(screen.render().props.stepKey, choice.id + ':repair');
  player(screen.render).play();
  screen.render().props.feedback.onAction();
  assert.equal(sent.at(-1)?.payload.assisted, true);
  publish();
  screen.render().props.feedback.onAction();
  assert.equal(summary().repairs, 1);
  assert.equal(summary().corrected, 1);
  assert.equal(summary().deferred, 0);
});

test('итог G.A0.20 предлагает обязательный урок и сохраняет отдельную ссылку на звуки', async () => {
  const {lesson, navigate} = fixture();
  const data = {...chapter, profile: 'phrase' as const, id: 'G.A0.20', soundChapterId: 'G.A0.01', exercises: []};
  const screen = lesson(data);
  screen.render().props.feedback.onAction();
  screen.render();
  await nextTurn();
  const summary = screen.render();
  assert.equal(summary.props.feedback.actionLabel, 'Следующий урок');
  summary.props.feedback.onAction();
  click(summary, 'Подробнее о звуках');
  assert.deepEqual(navigate.mock.calls.map(call => call.arguments), [['learn','G.A1.01'], ['learn','G.A0.01']]);
});

test('снятая позиция, пропущенная замена и повтор не входят в счётчик или итог, переход минует факультатив', async t => {
  const {lesson, learning, navigate} = fixture();
  const retired = {...choice, id: 'G.A0.01.practice.02', prompt: 'Снятый вопрос'};
  const replacement = {...choice, id: 'extra', practiceRevision: 2, sinceSchedulePolicy: 5};
  const data = {...chapter, id: 'G.A0.20', exercises: [retired, choice, replacement]};
  const screen = lesson(data);
  const receipt = (id: string, action: StudyEvidence['action'], exerciseId?: string): StudyEvidence => ({
    id, action, chapterId: data.id, exerciseId, at: new Date().toISOString(), chapterVersion: DEEP_VERSION,
    mode: 'practice', assisted: false, status: 'correct', novel: true, skill: 'listening', canonical: choice.answers[0],
  });
  learning.snapshot.study = [receipt('read', 'read'), receipt('r', 'attempt', retired.id),
    receipt('live', 'attempt', choice.id), receipt('repair', 'attempt', retired.id)];
  // Only an authenticated predecessor plus receipts for its entire series
  // can skip a replacement. A stored list of skipped IDs is not evidence.
  const key = lessonStorageKey(learning.accountScope, data.id, screen.bundle);
  const [, , hash, length] = JSON.parse(key.slice(key.indexOf('[')));
  assert.equal(learnerEditions.has(data.id), false);
  learnerEditions.set(data.id, ['earlier', 100, hash, length, 3]);
  t.after(() => { learnerEditions.delete(data.id); });
  const checkpoint = lessonCheckpointKey(learning.accountScope, data.id, screen.bundle);
  assert.ok(typeof checkpoint !== 'string');
  saveLessonSession(learning.accountScope, checkpoint.previous, {
    ...emptyLessonSession, index: 1, repairIds: [retired.id],
    drafts: {[retired.id]: {...emptyLessonDraft, report: 'Мой вопрос'}},
    receipts: {[retired.id]: 'r', [choice.id]: 'live', [retired.id + ':repair']: 'repair'},
  });
  assert.equal(screen.render().props.counter, '2 из 2');
  click(screen.render(), 'Предыдущий шаг');
  assert.equal(screen.render().props.counter, '1 из 2');
  screen.render().props.feedback.onAction();
  assert.equal(screen.render().props.counter, '2 из 2');
  screen.render().props.feedback.onAction();
  const summary = find(screen.render(), n => !!n.props.results);
  assert.deepEqual(summary.results, {firstRight: 1, total: 1, pending: 0});
  assert.equal(summary.repairs, 0);
  assert.equal(summary.corrected, 0);
  find(screen.render(), n => n.props.text === 'Вопрос к прежнему заданию');
  assert.ok(!nodes(screen.render()).some(n => n.props.text === retired.prompt));
  click(screen.render(), 'Убрать из урока');
  await nextTurn();
  screen.render().props.feedback.onAction();
  assert.deepEqual(navigate.mock.calls.at(-1)?.arguments, ['learn', 'G.A1.01']);
});

test('последняя выведенная позиция с черновиком не блокирует выход из факультатива при повторном входе', async () => {
  const {lesson, learning, navigate} = fixture();
  const retired = {...choice, id: 'G.A0.01.practice.02'};
  const data = {...chapter, id: 'G.A0.01', exercises: [retired]};
  learning.snapshot.study = [{...oldHistory()[0], chapterId: data.id, action: 'read'}];
  const key = lessonCheckpointKey(learning.accountScope, data.id, lesson(data).bundle);
  saveLessonSession(learning.accountScope, key, {...emptyLessonSession, index: 1,
    drafts: {[retired.id]: {...emptyLessonDraft, hint: true}}});
  for (let visit = 0; visit < 2; visit++) {
    const screen = lesson(data);
    if (visit === 1) {
      // The completed checkpoint is cleared, the retired draft is archived.
      assert.equal(screen.render().props.stepKey, data.id + ':section:0');
      const {buildLessonSteps} = await import('../lib/course/lesson-steps.ts');
      const archive = readArchivedLessonDrafts(learning.accountScope, data.id, buildLessonSteps(data, [], {}));
      assert.equal(archive[retired.id].hint, true);
      screen.render().props.feedback.onAction();
    }
    assert.equal(screen.render().props.stepKey, 'summary');
    await nextTurn();
    screen.render().props.feedback.onAction();
    assert.deepEqual(navigate.mock.calls[visit].arguments, ['learn', 'G.A0.09']);
    screen.unmount();
  }
});
