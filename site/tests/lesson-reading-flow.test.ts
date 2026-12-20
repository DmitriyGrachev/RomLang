import assert from 'node:assert/strict';
import {register} from 'node:module';
import test from 'node:test';
import {isValidElement, type ReactElement, type ReactNode} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {mount} from './fixtures/lesson-hook-harness.mjs';
import {deepChapters} from '../lib/course/deep.ts';
import {isRetiredExercise} from '../lib/course/learner-path.ts';
import {emptySnapshot} from '../lib/course/records.ts';
import type {LearningEvent} from '../lib/course/types.ts';

register('./fixtures/jsx-loader.mjs', import.meta.url, {data: {lessonInteractions: true}});
const {LessonRun} = await import('../app/screens/LessonFlow.tsx');
const {LessonReading} = await import('../app/screens/lesson-reading.tsx');
const {TypedAnswer} = await import('../app/ds/TypedAnswer.tsx');

type Node = ReactElement<Record<string, unknown>>;
function nodes(value: ReactNode): Node[] {
  if (Array.isArray(value)) return value.flatMap(nodes);
  if (!isValidElement<Record<string, unknown>>(value)) return [];
  return [value, ...nodes(value.props.children as ReactNode)];
}

test('reading a rule keeps the gap draft, records help before opening and closes only the article', () => {
  const source = deepChapters.find(entry => entry.id === 'G.A0.03')!;
  const gap = source.exercises.find(item => item.id === 'G.A0.03.practice.01')!;
  assert.ok(isRetiredExercise(gap.id));
  const exercise = {...gap, id: 'test.' + gap.id};
  const chapter = {...source, sections: [{...source.sections[0], body: ['Короткое правило.']}],
    forms: [], examples: [], exercises: [gap, exercise]};
  const events: LearningEvent['payload'][] = [];
  let offline = true;
  const learning = {
    accountScope: null, status: 'saved', snapshot: emptySnapshot(), conflicts: [], hasPending: false,
    send(_type: string, payload: LearningEvent['payload']) {
      if (offline && payload.action === 'help') throw new Error('Нет сети');
      events.push(payload);
      return {id: String(events.length)};
    },
  };
  const screen = mount();
  const render = () => screen.render(LessonRun, {
    bundle: {chapter, coverage: {}, sources: {}, visuals: []}, learning, onClose: () => assert.fail(),
  });
  const control = (type: unknown) => nodes(render()).find(node => node.type === type);
  const buttonFor = (label: string) => nodes(render()).find(node => node.props.children === label);
  const click = (label: string) => {
    const button = buttonFor(label);
    assert.ok(button, label);
    (button.props.onClick as () => void)();
  };
  render().props.feedback.onAction();
  const html = renderToStaticMarkup(render().props.children);
  assert.match(html, /lang="ro"[^>]*>d___.*Впиши только пропущенное.*· да</);
  assert.match(html, /aria-label="Твой ответ".*Подсказка/);
  (control(TypedAnswer)!.props.onChange as (value: string) => void)('a');
  click('Правило');
  assert.equal(buttonFor('Полное объяснение'), undefined);
  assert.equal(control(LessonReading), undefined);
  assert.equal(events.some(event => event.action === 'help'), false);
  assert.equal(control(TypedAnswer)?.props.value, 'a');
  offline = false;
  click('Правило');
  assert.equal(events.at(-1)?.action, 'help');
  assert.equal(events.at(-1)?.targetId, exercise.id);
  assert.equal(control(LessonReading), undefined);
  click('Полное объяснение');
  assert.equal(events.filter(event => event.action === 'help').length, 1);
  const dialog = control(LessonReading)!;
  assert.equal(dialog.props.returnLabel, 'Вернуться к заданию');
  (dialog.props.onClose as () => void)();
  assert.equal(control(LessonReading), undefined);
  assert.equal(control(TypedAnswer)?.props.value, 'a');
  render().props.feedback.onAction();
  assert.equal(events.at(-1)?.exerciseId, exercise.id);
  assert.equal(events.at(-1)?.answer, 'a');
  assert.equal(events.at(-1)?.assisted, true);
  screen.unmount();
});

test('the phrase summary waits for sync and offers the exact spoken model without a scored attempt', async () => {
  const {default: AudioRecorder} = await import('../app/components/AudioRecorder.tsx');
  const {SayButton} = await import('../app/ds/SayButton.tsx');
  const source = deepChapters.find(entry => entry.id === 'G.A0.09')!;
  assert.equal(source.profile, 'phrase');
  const model = source.speaking.model;
  assert.equal(model, 'Mulțumesc!');
  const chapter = {...source,
    sections: [{...source.sections[0], body: ['Пример.']}], forms: [],
    examples: [{ro: 'Bună ziua!', ru: 'Добрый день!', why: 'Приветствие.'}],
    exercises: source.exercises.filter(item => item.mode !== 'practice')};
  const learning = {
    accountScope: null, status: 'saving', snapshot: emptySnapshot(), conflicts: [], hasPending: true,
    send(_type: string, payload: LearningEvent['payload']) { assert.equal(payload.action, 'read'); },
  };
  const screen = mount();
  const navigate = test.mock.fn();
  const render = () => screen.render(LessonRun, {
    bundle: {chapter, coverage: {}, sources: {}, visuals: []}, learning, onClose: () => assert.fail(), navigate,
  });
  const first = renderToStaticMarkup(render().props.children);
  assert.match(first, /Bună ziua!.*Добрый день!.*Пример\./u);
  render().props.feedback.onAction();
  const pending = render();
  assert.notEqual(pending.props.feedback.actionLabel, 'Проверить себя');
  assert.notEqual(pending.props.feedback.actionLabel, 'Разговор · 2 мин');
  assert.equal(nodes(pending).some(node => node.props.children === 'Задания из тетради'), false);
  assert.equal(nodes(pending).some(node => node.props.children === 'Проверить себя' || node.type === AudioRecorder), false);
  assert.ok(nodes(pending).some(node => node.props.children === 'Следующий шаг откроется после сохранения ответов.'));
  learning.status = 'saved';
  learning.hasPending = false;
  const summary = render();
  const extra = nodes(summary).find(node => node.type === 'details' &&
    nodes(node).some(child => child.props.children === 'Ещё по теме'));
  assert.ok(extra);
  assert.ok(nodes(extra).some(node => node.type === AudioRecorder && node.props.scopeId === chapter.id));
  assert.ok(nodes(extra).some(node => node.type === SayButton && node.props.text === model));
  assert.equal(summary.props.feedback.actionLabel, 'Разговор · 2 мин');
  const check = nodes(summary).find(node => node.props.children === 'Проверить себя');
  assert.ok(check);
  (check.props.onClick as () => void)();
  assert.deepEqual(navigate.mock.calls[0].arguments, ['check', chapter.id]);
  summary.props.feedback.onAction();
  assert.deepEqual(navigate.mock.calls[1].arguments, ['talk', chapter.id]);
  const workbook = nodes(summary).find(node => node.props.children === 'Задания из тетради');
  assert.ok(workbook);
  (workbook.props.onClick as () => void)();
  assert.deepEqual(navigate.mock.calls[2].arguments, ['workbook', 'wb-hello']);
  screen.unmount();
});
