import assert from 'node:assert/strict';
import test from 'node:test';
import {register} from 'node:module';
import {isValidElement, type ReactElement, type ReactNode} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {mount} from './fixtures/lesson-hook-harness.mjs';
import type {DeepChapter, DeepExercise, StudyEvidence} from '../lib/course/deep-types.ts';
import {DEEP_VERSION} from '../lib/course/deep-grading.ts';
import {lessonQuestion} from '../lib/course/exercise-presentation.ts';
import {lessonNext, lessonSpeech} from '../lib/course/lesson-display.ts';
import {buildLessonSteps, type Presentation} from '../lib/course/lesson-steps.ts';
import {emptyLessonDraft, emptyLessonSession, lessonStorageKey, readLessonSession,
  saveLessonSession} from '../lib/course/lesson-session.ts';

register('./fixtures/jsx-loader.mjs', import.meta.url, {data: {lessonInteractions: true}});
const {LessonRun} = await import('../app/screens/LessonFlow.tsx');
const {LessonControls, LessonPrompt} = await import('../app/screens/lesson-help.tsx');
const {LessonAudio} = await import('../app/screens/lesson-audio.tsx');
const {ChoiceOptions} = await import('../app/ds/ChoiceOptions.tsx');
const {WordBank} = await import('../app/ds/WordBank.tsx');
const {TypedAnswer} = await import('../app/ds/TypedAnswer.tsx');

const id = 'G.A1.03.practice.01';
const item: DeepExercise = {
  id, objectiveId: 'o', familyId: 'f', mode: 'practice', kind: 'gap',
  prompt: 'Напиши только местоимение во множественном числе.\n___ suntem aici.',
  answers: ['Noi'], hint: 'Кто здесь?', explanation: 'Noi значит «мы».',
};
const second = {...item, id: id + 'b', prompt: 'Собери фразу.', answers: ['Noi suntem aici.']};
const chapter = {
  id: 'G.A1.03', level: 'A1', title: 'Урок', prerequisites: [],
  exercises: [item, second], objectives: [], forms: [], examples: [],
  sections: [{key: 'usage', title: 'Мы', body: ['Пример.']}],
} as unknown as DeepChapter;
const presentation: Record<string, Presentation> = {
  [id]: {as: 'listen', options: ['Noi', 'Eu', 'Tu'], say: 'Noi suntem aici.', ask: 'Послушай и выбери.'},
  [second.id]: {as: 'tiles', tokens: ['Noi', 'suntem', 'aici.'], extra: ['sunt']},
};
const bundle = {chapter, coverage: {}, visuals: [], sources: {}, presentation};
const steps = buildLessonSteps(chapter, [], {}, 0, presentation);
const key = lessonStorageKey(null, chapter.id, bundle);

test('display changes keep the queue, identity, A0 options and authored conditions', () => {
  const {presentation: overlay, ...old} = bundle;
  assert.equal(lessonStorageKey(null, chapter.id, old), key);
  assert.notEqual(lessonStorageKey(null, chapter.id, {...bundle, sources: {different: true}}), key);
  assert.deepEqual(steps.map(s => s.id), buildLessonSteps(chapter, []).map(s => s.id));
  assert.ok(steps[1].kind === 'practice' && steps[1].exercise === item);
  const a0 = {...chapter, level: 'A0' as const, exercises: [{...item, choices: ['noi', 'voi']}]};
  assert.deepEqual(buildLessonSteps(a0, [], {}, 0, overlay), buildLessonSteps(a0, []));
  assert.match(lessonQuestion(item, overlay[id].ask), /Послушай.*только местоимение во множественном числе/u);
  assert.equal(lessonSpeech(item, 'Noi'), 'Noi suntem aici.');
  assert.equal(lessonNext(chapter).page, 'talk');
  assert.equal(lessonNext({...chapter, id: 'G.B2.40', level: 'B2'}, 'G.B2.32').page, 'talk');
  assert.equal(lessonNext({...chapter, id: 'G.A0.01', level: 'A0'}, 'G.A0.02').id, 'G.A0.02');
});

test('restore by text, including partial tiles, and keep typing even after clearing an unmatched draft', () => {
  const save = (answer: string) => saveLessonSession(null, key, {...emptyLessonSession, index: 1, drafts: {
    [id]: {...emptyLessonDraft, answer},
    [second.id]: {...emptyLessonDraft, answer: 'aici. Noi'},
  }});
  save('Noi');
  const matched = readLessonSession(null, key, steps, chapter.id)!;
  assert.ok(steps[1].kind === 'practice' && steps[1].choices?.[matched.drafts[id].selected[0]] === 'Noi');
  assert.equal(matched.drafts[second.id].selected.length, 2);
  assert.equal(matched.drafts[id].retryAssisted, undefined);
  save('N...');
  const restored = readLessonSession(null, key, steps, chapter.id)!;
  assert.equal(restored.index, 1);
  assert.equal(restored.drafts[id].answer, 'N...');
  assert.equal(restored.drafts[id].textOnly, true);
  restored.drafts[id].answer = '';
  saveLessonSession(null, key, restored);
  assert.equal(readLessonSession(null, key, steps, chapter.id)?.drafts[id].textOnly, true);
  saveLessonSession(null, key);
});

type Element = ReactElement<Record<string, unknown>>;
function nodes(tree: ReactNode): Element[] {
  if (Array.isArray(tree)) return tree.flatMap(nodes);
  if (!isValidElement<Record<string, unknown>>(tree)) return [];
  return [tree, ...nodes(tree.props.children as ReactNode)];
}

test('skip locally, submit tiles, resume the same assisted choice and reach talk', () => {
  const sent: StudyEvidence[] = [];
  const learning = {
    accountScope: null, conflicts: [], hasPending: false, status: 'saved', snapshot: {study: sent},
    send(_: string, payload: StudyEvidence) {
      const event = {...payload, chapterVersion: DEEP_VERSION, id: String(sent.length + 1),
        mode: 'practice' as const, status: 'correct' as const, assisted: !!payload.assisted};
      sent.push(event);
      learning.snapshot.study = [...sent];
      return event;
    },
  };
  let screen = mount();
  const navigate = test.mock.fn();
  const render = () => screen.render(LessonRun, {bundle, learning, navigate, onClose() {}});
  const get = (type: unknown) => nodes(render()).find(n => n.type === type)!.props;
  const click = (label: string) => (nodes(render()).find(n => n.props.children === label)!.props.onClick as () => void)();
  render().props.feedback.onAction();
  assert.ok(get(TypedAnswer));
  assert.equal(nodes(render()).some(n => n.type === LessonAudio), false);
  (get(LessonControls).onVoice as (value: boolean) => void)(true);
  assert.equal((get(LessonAudio).item as DeepExercise).audio, 'Noi suntem aici.');
  assert.deepEqual((get(LessonPrompt).tap as {mask: string[]}).mask.slice(0, 1), ['Noi']);
  const before = sent.length;
  click('Не знаю');
  assert.equal(sent.length, before);
  assert.match(renderToStaticMarkup(render().props.children), /Задание вернётся/u);
  render().props.feedback.onAction();
  const bank = get(WordBank);
  assert.ok((get(LessonPrompt).tap as {mask: string[]}).mask.includes('sunt'));
  (bank.onChange as (indices: number[]) => void)(['Noi', 'suntem', 'aici.'].map(t => (bank.tokens as string[]).indexOf(t)));
  render().props.feedback.onAction();
  assert.equal(sent.at(-1)?.answer, 'Noi suntem aici.');
  render().props.feedback.onAction();
  screen.unmount();
  screen = mount();
  assert.equal(render().props.stepKey, id);
  (get(LessonControls).onVoice as (value: boolean) => void)(true);
  const choice = get(ChoiceOptions);
  (choice.onSelect as (index: number) => void)((choice.options as string[]).indexOf('Noi'));
  render().props.feedback.onAction();
  assert.equal(sent.at(-1)?.assisted, true);
  assert.equal(sent.at(-1)?.answer, 'Noi');
  render().props.feedback.onAction();
  assert.equal(render().props.stepKey, 'summary');
  render().props.feedback.onAction();
  assert.deepEqual(navigate.mock.calls[0].arguments, ['talk', chapter.id]);
  screen.unmount();

});

test('отложенный звук не раскрывает фразы итога до возврата', () => {
  const audio = {...item, audio: 'Noi suntem aici.'};
  const data = {...bundle, chapter: {...chapter, exercises: [audio], examples: [{ro: audio.audio, ru: 'Мы здесь.'}]}};
  const learning = {
    accountScope: null, conflicts: [], hasPending: false, status: 'saved', snapshot: {study: []},
    send() { return {id: 'read'}; },
  };
  const screen = mount();
  const render = () => screen.render(LessonRun, {bundle: data, learning, onClose() {}});
  render().props.feedback.onAction();
  const control = nodes(render()).find(node => node.type === LessonAudio)!;
  (control.props.onDefer as () => void)();
  const summary = renderToStaticMarkup(render().props.children);
  assert.match(summary, /Вернуться к аудиозаданию/u);
  assert.doesNotMatch(summary, /Noi suntem aici|rl-lesson-highlights/u);
  screen.unmount();
  saveLessonSession(null, lessonStorageKey(null, chapter.id, data));
});

test('после ошибки выделяется вариант с заглавной буквы по сохранённому образцу', () => {
  const data = {...bundle, presentation: {[id]: {as: 'choice', options: ['De obicei', 'Acum']}}};
  const sent: StudyEvidence[] = [];
  const learning = {
    accountScope: null, conflicts: [], hasPending: false, status: 'saved', snapshot: {study: sent},
    send(_: string, payload: StudyEvidence) {
      const event = {...payload, chapterVersion: DEEP_VERSION, id: String(sent.length + 1),
        mode: 'practice' as const, status: 'incorrect' as const, canonical: 'de obicei'};
      sent.push(event);
      learning.snapshot.study = [...sent];
      return event;
    },
  };
  const screen = mount();
  const render = () => screen.render(LessonRun, {bundle: data, learning, onClose() {}});
  const choice = () => nodes(render()).find(n => n.type === ChoiceOptions)!.props;
  render().props.feedback.onAction();
  const options = choice().options as string[];
  (choice().onSelect as (index: number) => void)(options.indexOf('Acum'));
  render().props.feedback.onAction();
  assert.equal(choice().correctIndex, options.indexOf('De obicei'));
  screen.unmount();
  saveLessonSession(null, lessonStorageKey(null, chapter.id, data));
});

test('late voice discovery preserves typed input, word help and the linked rule', () => {
  const events: Record<string, unknown>[] = [];
  const learning = {
    accountScope: null, conflicts: [], hasPending: false, status: 'saved', snapshot: {study: []},
    send(_: string, payload: Record<string, unknown>) {
      events.push(payload);
      return {id: String(events.length)};
    },
  };
  const brief = [{title: 'Наше правило', section: 'usage', tasks: ['practice.01'], text: ['Мы здесь.']}];
  const screen = mount();
  const data = {...bundle, chapter: {...chapter, brief}};
  const render = () => screen.render(LessonRun, {bundle: data, learning, onClose() {}});
  const get = (type: unknown) => nodes(render()).find(n => n.type === type)!.props;
  render().props.feedback.onAction();
  (get(TypedAnswer).onChange as (value: string) => void)('N');
  (get(LessonControls).onVoice as (value: boolean) => void)(true);
  assert.equal(get(TypedAnswer).value, 'N');
  (get(LessonPrompt).tap as {onHelp: () => void}).onHelp();
  assert.equal(events.at(-1)?.action, 'help');
  const rule = nodes(render()).find(node => node.props.children === 'Правило')!;
  (rule.props.onClick as () => void)();
  assert.ok(nodes(render()).some(n => n.props.screen === brief[0]));
  assert.ok(nodes(render()).some(n => n.props.children === 'Полное объяснение'));
  (get(TypedAnswer).onChange as (value: string) => void)('Noi');
  render().props.feedback.onAction();
  assert.equal(events.at(-1)?.assisted, true);
  assert.equal(events.at(-1)?.answer, 'Noi');
  screen.unmount();
  saveLessonSession(null, lessonStorageKey(null, chapter.id, data));
});
