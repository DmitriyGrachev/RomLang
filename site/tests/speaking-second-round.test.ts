import assert from 'node:assert/strict';
import {register} from 'node:module';
import test from 'node:test';
import {Children, isValidElement, type ReactElement, type ReactNode} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {deepChapterMap} from '../lib/course/deep.ts';
import {mount} from './fixtures/lesson-hook-harness.mjs';

register('./fixtures/jsx-loader.mjs', import.meta.url, {data: {lessonInteractions: true}});
const {SpeakingStudio, WorkRecord} = await import('../app/components/StudyStudio.tsx');
const chapter = deepChapterMap.get('G.B2.20')!;
const task = {
  prompt: 'Твоя цель — встреча во вторник.',
  partnerCard: 'Ты свободен только утром.',
  reply: {button: 'Первое возражение', text: 'Marți nu pot veni.', prompt: 'Предложи другой день.'},
  secondReply: {button: 'Ещё довод', text: 'La prânz am cursuri.', prompt: 'Уточни время.'},
  followUps: ['Unde ne vedem?'],
  model: 'Eu aș alege alt loc.',
  rubric: [{key: 'turn', label: 'Уточнение', description: 'Названо время встречи.'}],
};

type Element = ReactElement<{
  children?: ReactNode;
  disabled?: boolean;
  onClick?: () => void;
  onSaved?: (id: string) => void;
  onActive?: (active: boolean) => void;
  onChange?: (e: {target: {value?: string; checked?: boolean}}) => void;
}>;
function elements(tree: ReactNode): Element[] {
  return Children.toArray(tree).flatMap(node => isValidElement<Element['props']>(node)
    ? [node, ...elements(node.props.children)] : []);
}

for (const scenario of ['main', 'transfer']) {
  test('two rounds, recording and explicit interaction · ' + scenario, t => {
    deepChapterMap.set(chapter.id, {...chapter, speaking: task});
    const renderer = mount();
    t.after(() => {
      renderer.unmount();
      deepChapterMap.set(chapter.id, chapter);
    });
    const events: unknown[] = [];
    const render = (id = chapter.id) => renderer.render(SpeakingStudio, {
      id, navigate: () => {},
      learning: {snapshot: {study: []}, send: (...args: unknown[]) => events.push(args)},
    });
    const html = () => renderToStaticMarkup(render());
    const button = (label: string) => elements(render()).find(e => e.type === 'button' && e.props.children === label)!.props;
    const write = (value: string) => elements(render()).find(e => e.type === 'textarea')!.props.onChange!({target: {value}});
    const save = 'Я ответил вслух · отметить практику';
    const opening = 'Propun să ne vedem marți.';
    const response = 'Atunci ce zici de joi?';
    const final = 'Joi la nouă, de acord?';
    for (const secret of [task.partnerCard, task.reply.text, task.secondReply.text, task.model]) {
      assert.ok(!html().includes(secret));
    }
    const mic = elements(render()).find(e => e.props.onActive)!.props.onActive!;
    mic(true);
    assert.ok(button('Скрыть мои данные и передать экран').disabled);
    button('Скрыть мои данные и передать экран').onClick!();
    assert.ok(html().includes(task.prompt));
    mic(false);
    button('Скрыть мои данные и передать экран').onClick!();
    assert.ok(!html().includes(task.prompt));
    button('Открыть только партнёру').onClick!();
    assert.ok(html().includes(task.partnerCard) && !html().includes(task.prompt));
    button('Скрыть карточку').onClick!();
    assert.ok(!html().includes(task.partnerCard));
    button('Вернуться к заданию ученика').onClick!();
    elements(render()).find(e => e.props.onSaved)!.props.onSaved!('audio-1');
    write(opening);
    button(task.reply.button).onClick!();
    assert.ok(html().includes(task.reply.text));
    for (const invalid of ['', '…', 'da da da', '123 456 789']) {
      write(invalid);
      assert.equal(button(task.secondReply.button).disabled, true);
    }
    write(response);
    assert.ok(!html().includes(task.secondReply.text));
    assert.equal(button(task.secondReply.button).disabled, false);
    button(task.secondReply.button).onClick!();
    assert.ok(html().includes(task.secondReply.text));
    assert.equal(button(save).disabled, true);
    button(save).onClick!();
    assert.deepEqual(events, []);
    write(final);
    if (scenario === 'transfer') {
      elements(render()).find(e => e.type === 'input')!.props.onChange!({target: {checked: true}});
    }
    assert.ok(!html().includes(task.model));
    button(save).onClick!();
    assert.deepEqual(events, [['study', {
      chapterId: chapter.id, action: 'speaking', scenario, recordingId: 'audio-1',
      answer: [opening, response, final].join('\n\n'),
    }]]);
    assert.ok(html().includes(task.model));
    render('G.B2.23');
    assert.ok(!html().includes(opening) && !html().includes(task.model));
    assert.equal(button(task.reply.button).disabled, true);
  });
}

test('history uses the cards, objections and rubric from the same archived edition', () => {
  const key = chapter.id + '.speaking';
  const renderer = mount();
  const html = renderToStaticMarkup(renderer.render(WorkRecord, {
    chapter: {...chapter, editionIndex: {[key]: {edition: 2}}},
    work: {id: 'work', action: 'speaking', skill: 'speaking', scenario: 'transfer', edition: 1, answer: 'Joi.'},
    editions: {productive: {[key]: {edition: 2, base: task}}, exercises: {}},
    learning: {snapshot: {study: [{
      id: 'feedback-1', action: 'feedback', targetId: 'work', evaluation: {source: 'self', scores: {turn: 3}},
    }]}},
  }));
  for (const text of [task.prompt, task.partnerCard, task.reply.text, task.secondReply.text,
    task.model, task.rubric[0].description, '3/4', 'Joi.']) assert.ok(html.includes(text), text);
  renderer.unmount();
});
