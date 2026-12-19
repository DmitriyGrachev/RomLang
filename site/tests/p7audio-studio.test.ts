import assert from 'node:assert/strict';
import {register} from 'node:module';
import test from 'node:test';
import {Children, isValidElement, type ReactElement, type ReactNode} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {deepChapterMap} from '../lib/course/deep.ts';
import type {Learning} from '../app/components/useLearning';
import {mount} from './fixtures/lesson-hook-harness.mjs';

register('./fixtures/jsx-loader.mjs', import.meta.url, {data: {lessonInteractions: true}});
const {ListeningStudio, RomanianAudio, SpeakingStudio, WritingPortfolio} =
  await import('../app/components/StudyStudio.tsx');

type Item = ReactElement<{
  children?: ReactNode;
  hidden?: boolean;
  disabled?: boolean;
  className?: string;
  title?: string;
  step?: number;
  value?: string;
  onClick?: () => void;
  onComplete?: () => void;
  onChange?: (event: {target: {value: string}}) => void;
  onSubmit?: (event: {preventDefault: () => void}) => void;
}>;

function visible(tree: ReactNode): Item[] {
  return Children.toArray(tree).flatMap(node =>
    isValidElement<Item['props']>(node) && !node.props.hidden
      ? [node, ...visible(node.props.children)] : []);
}

function action(items: Item[]) {
  const actions = items.filter(item => item.props.className === 'rl-studio-primary');
  assert.equal(actions.length, 1);
  return actions[0].props;
}

function session(id: string) {
  const events: unknown[] = [];
  const learning = {
    snapshot: {study: []},
    send(kind: string, payload: unknown) {
      events.push({kind, payload});
      return {id: String(events.length)};
    },
  } as unknown as Learning;
  return {props: {id, learning, navigate: () => {}}, events};
}

test('На слух — до проверки скрыты тема и текст, заметки остаются на странице', t => {
  const chapter = deepChapterMap.get('G.B1.27')!;
  const questions = chapter.listening.questions.map((q, i) =>
    ({...q, focus: i ? 'detail' as const : 'gist' as const}));
  deepChapterMap.set(chapter.id, {...chapter, listening: {...chapter.listening, questions,
    lecture: {prompt: 'Тема лекции', keywords: ['idee'], outline: ['Prima idee']}}});
  const renderer = mount();
  t.after(() => {
    deepChapterMap.set(chapter.id, chapter);
    renderer.unmount();
  });
  const {props, events} = session(chapter.id);
  const render = () => visible(renderer.render(ListeningStudio, props));
  const submit = () => render().find(node => node.type === 'form')!.props.onSubmit!({preventDefault() {}});
  const check = (step: number) => {
    assert.equal(render().find(node => node.props.title === 'На слух')?.props.step, step);
    for (const text of [chapter.listening.script, chapter.listening.title, 'Тема лекции']) {
      assert.ok(!render().some(node => node.props.children === text));
    }
  };
  check(1);
  render().find(node => node.type === 'textarea')!.props.onChange!({target: {value: 'заметка'}});
  render().find(node => node.type === RomanianAudio)!.props.onComplete!();
  render().find(node => node.type === 'input')!.props.onChange!({target: {value: 'A'}});
  submit();
  check(2);
  assert.equal(action(render()).children, 'Проверить себя');
  assert.equal(events.length, 0);
  for (const input of render().filter(node => node.type === 'input').slice(1)) {
    input.props.onChange!({target: {value: 'B'}});
  }
  submit();
  action(render());
  assert.deepEqual(events, [{kind: 'study', payload: {chapterId: chapter.id, action: 'listening',
    scenario: 'main', assisted: false, answers: questions.map((_, i) => i ? 'B' : 'A')}}]);
});

test('На слух — записи сохраняют свои ответы, этап и помощь только в текущей главе', async t => {
  const chapter = deepChapterMap.get('G.B1.27')!;
  const questions = chapter.listening.questions.map((q, i) =>
    ({...q, focus: i ? 'detail' as const : 'gist' as const}));
  deepChapterMap.set(chapter.id, {...chapter, listening: {
    ...chapter.listening, questions, transferQuestions: questions,
  }});
  const renderer = mount();
  t.after(() => {
    deepChapterMap.set(chapter.id, chapter);
    renderer.unmount();
  });
  const {props, events} = session(chapter.id);
  props.learning.whenQueued = async () => true;
  const render = () => visible(renderer.render(ListeningStudio, props));
  const inputs = () => render().filter(node => node.type === 'input');
  const click = (label: string) => render().find(node => node.props.children === label)!.props.onClick!();
  const submit = () => render().find(node => node.type === 'form')!.props.onSubmit!({preventDefault() {}});
  const answer = (i: number, value: string) => inputs()[i].props.onChange!({target: {value}});
  const player = () => render().find(node => node.type === RomanianAudio)!.props;

  answer(0, 'Prima');
  const stale = player().onComplete!;
  click('Новый контекст');
  assert.equal(inputs()[0].props.value, '');
  answer(0, 'Alta');
  click('Первый контекст');
  stale();
  assert.equal(inputs()[0].props.value, 'Prima');
  assert.equal(action(render()).disabled, true);
  submit();
  assert.equal(inputs().length, 1);
  player().onComplete!();
  submit();
  answer(1, 'Detaliu');
  click('Новый контекст');
  assert.equal(inputs()[0].props.value, 'Alta');
  assert.equal(action(render()).disabled, true);
  assert.deepEqual(events, []);
  await click('Работать с помощью по тексту вместо аудио');
  click('Первый контекст');
  assert.equal(inputs()[0].props.disabled, true);
  assert.equal(inputs()[1].props.value, 'Detaliu');
  assert.ok(!render().some(node => node.props.children === chapter.listening.script ||
    node.props.children === chapter.listening.transferScript || node.props.children === questions[0].explanation));
  click('Новый контекст');
  player().onComplete!();
  submit();
  questions.slice(1).forEach((_, i) => answer(i + 1, 'Da'));
  submit();
  assert.deepEqual(events[1], {kind: 'study', payload: {
    chapterId: chapter.id, action: 'listening', scenario: 'transfer', assisted: true,
    answers: questions.map((_, i) => i ? 'Da' : 'Alta'),
  }});
  click('Попробовать ещё раз');
  assert.equal(inputs()[0].props.value, '');
  answer(0, 'Nou');
  click('Первый контекст');
  assert.equal(inputs()[1].props.value, 'Detaliu');
  props.id = 'G.B1.28';
  render();
  assert.equal(inputs()[0].props.value, '');
  click('Новый контекст');
  assert.equal(inputs()[0].props.value, '');
});

test('Письмо — переход к источникам сохраняет черновик и не добавляет событий', t => {
  const renderer = mount();
  t.after(() => renderer.unmount());
  const {props, events} = session('G.B2.26~main');
  const page = WritingPortfolio(props);
  const render = () => visible(renderer.render(page.type, page.props));
  assert.equal(action(render()).children, 'К ответу');
  action(render()).onClick!();
  const text = 'Știu că există și alte soluții.';
  render().find(node => node.type === 'textarea')!.props.onChange!({target: {value: text}});
  render().find(node => node.props.children === 'Источники')!.props.onClick!();
  assert.ok(!render().some(node => node.type === 'textarea'));
  action(render()).onClick!();
  assert.equal(render().find(node => node.type === 'textarea')!.props.value, text);
  action(render()).onClick!();
  assert.deepEqual(events, ['draft', 'writing'].map(name => ({kind: 'study', payload: {
    chapterId: 'G.B2.26', action: name, scenario: 'main', answer: text, assisted: false,
    ...(name === 'draft' ? {skill: 'writing'} : {}),
  }})));
});

test('Речь — у партнёра одна кнопка открытия и скрыты заметки ученика', t => {
  const chapter = [...deepChapterMap.values()].find(c => c.speaking.partnerCard && c.speaking.reply)!;
  const renderer = mount();
  t.after(() => renderer.unmount());
  const {props, events} = session(chapter.id);
  const render = () => visible(renderer.render(SpeakingStudio, props));
  action(render());
  render().find(node => node.type === 'textarea')!.props.onChange!({target: {value: 'Mesaj personal'}});
  render().find(node => node.props.children === 'Скрыть мои данные и передать экран')!.props.onClick!();
  assert.equal(action(render()).children, 'Открыть только партнёру');
  assert.ok(!render().some(node => node.type === 'textarea'));
  action(render()).onClick!();
  const html = renderToStaticMarkup(renderer.render(SpeakingStudio, props));
  assert.doesNotMatch(html, /Mesaj personal/);
  assert.equal(events.length, 0);
});
