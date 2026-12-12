import assert from 'node:assert/strict';
import {register} from 'node:module';
import test from 'node:test';
import {Children, createElement, isValidElement, type ReactElement, type ReactNode} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {deepChapterMap} from '../lib/course/deep.ts';
import {writingAssignment} from '../lib/course/deep-writing.ts';
import {speakingTurn} from '../lib/course/speaking-turn.ts';
import {pageHref} from '../app/shell/routing.ts';
import {mount} from './fixtures/lesson-hook-harness.mjs';

register('./fixtures/jsx-loader.mjs', import.meta.url, {data: {lessonInteractions: true}});
const {SpeakingStudio} = await import('../app/components/StudyStudio.tsx');
const {LessonArticle} = await import('../app/screens/lesson-article.tsx');

test('lesson links open the intended writing scenario or staged dialogue', () => {
  for (const id of ['G.B1.02', 'G.B2.04', 'G.B2.20', 'G.B2.23']) {
    const chapter = deepChapterMap.get(id)!;
    const href = id === 'G.B1.02' || id === 'G.B2.04'
      ? pageHref('portfolio', id+'~transfer') : pageHref('speaking', id);
    const html = renderToStaticMarkup(createElement(LessonArticle, {chapter, sources: {}, visuals: []}));
    assert.ok(html.includes(href.replaceAll('&', '&amp;')), id);
    if (chapter.speaking.reply) assert.ok(!html.includes(chapter.speaking.reply.text));
  }
});

type Element = ReactElement<{
  children?: ReactNode;
  disabled?: boolean;
  onClick?: () => void;
  onChange?: (e: {target: {value: string}}) => void;
}>;
function elements(tree: ReactNode): Element[] {
  return Children.toArray(tree).flatMap(node => isValidElement<Element['props']>(node)
    ? [node, ...elements(node.props.children)] : []);
}

test('only a staged speaking task with an opening can reveal the other side', () => {
  const task = deepChapterMap.get('G.B2.23')!.speaking;
  assert.equal(speakingTurn(task, '  … ', true).phase, 'opening');
  assert.equal(speakingTurn(task, 'Pot livra joi.', false).phase, 'opening');
  assert.equal(speakingTurn(task, 'Pot livra joi.', true).phase, 'response');
  assert.equal(speakingTurn(deepChapterMap.get('G.A1.19')!.speaking, '', false).phase, 'single');
});

for (const [id, opening, response] of [
  ['G.B2.20', 'În curte ar fi loc și pentru vecinii de la etaj.', 'Am putea începe mai devreme.'],
  ['G.B2.23', 'Vă ofer șase machete miercuri. Ce vă trebuie mai întâi?', 'Vă trimit copertele marți la prânz.'],
]) {
  test(id + ' hides the reply and follow-ups until the learner commits the opening', () => {
    const task = deepChapterMap.get(id)!.speaking;
    const reply = task.reply!;
    const renderer = mount();
    const events: unknown[] = [];
    const render = () => renderer.render(SpeakingStudio, {
      id, navigate: () => {},
      learning: {snapshot: {study: []}, send: (_type: string, payload: unknown) => events.push(payload)},
    });
    const button = (label: string) => elements(render()).find(e => e.type === 'button' && e.props.children === label)!;
    const write = (value: string) => elements(render()).find(e => e.type === 'textarea')!.props.onChange!({target: {value}});
    const hidden = () => {
      const html = renderToStaticMarkup(render());
      assert.ok(!html.includes(reply.text));
      assert.ok(!html.includes(reply.prompt));
      assert.ok(!html.includes(task.followUps[0]));
      assert.doesNotMatch(html, /отметить практику/i);
    };
    hidden();
    write('   ');
    assert.equal(button(reply.button).props.disabled, true);
    write(opening);
    hidden();
    assert.equal(button(reply.button).props.disabled, false);
    button(reply.button).props.onClick!();
    const html = renderToStaticMarkup(render());
    for (const text of [opening, reply.text, reply.prompt]) assert.ok(html.includes(text), text);
    assert.deepEqual(events, []);
    const save = 'Я ответил вслух · отметить практику';
    const parts = [opening, response];
    if (task.secondReply) {
      assert.ok(!html.includes(task.secondReply.text));
      write(response);
      button(task.secondReply.button).props.onClick!();
      assert.ok(renderToStaticMarkup(render()).includes(task.secondReply.text));
      parts.push('Putem vota și prin mesaje.');
    }
    assert.ok(renderToStaticMarkup(render()).includes(task.followUps[0]));
    assert.equal(button(save).props.disabled, true);
    button(save).props.onClick!();
    assert.deepEqual(events, []);
    write(parts.at(-1)!);
    button(save).props.onClick!();
    assert.deepEqual(events, [{chapterId: id, action: 'speaking', scenario: 'main', answer: parts.join('\n\n')}]);
    renderer.unmount();
  });
}

test('B2.19 gives a new article and a separate, ungraded model with textual evidence', () => {
  const chapter = deepChapterMap.get('G.B2.19')!;
  const article = chapter.articleCheck!;
  const text = article.paragraphs.join(' ');
  const words = text.split(/\s+/).length;
  assert.ok(words >= 250 && words <= 350);
  const evidence = article.model.match(/„([^”]+)”/)![1];
  assert.ok(text.includes(evidence));
  assert.ok(article.explanation.includes('Niciodată n-am avut atâția participanți'));
  const html = renderToStaticMarkup(createElement(LessonArticle, {chapter, sources: {}, visuals: []}));
  assert.ok(html.includes(article.title));
  for (const question of article.questions) assert.ok(html.includes(question));
  assert.ok(html.includes('<details><summary>Сверить с образцом · самопроверка без оценки</summary>'));
  assert.ok(html.includes(article.model));
});

test('the two original stories have their own writing material, plan, length and criteria', () => {
  for (const id of ['G.B1.02', 'G.B2.04']) {
    const chapter = deepChapterMap.get(id)!;
    const task = writingAssignment(chapter, 'transfer');
    assert.ok(chapter.writing.transferLabel);
    assert.equal(task.sources.length, 1);
    assert.equal(task.sources[0].author, 'Redacția cursului');
    assert.notDeepEqual(task.plan, chapter.writing.plan);
    assert.notDeepEqual(task.rubric, chapter.writing.rubric);
    assert.deepEqual(task.rubric.map(r=>r.key), ['task','organisation','range','accuracy']);
    assert.deepEqual(task.targetWords, chapter.writing.transferTargetWords);
    if (id === 'G.B1.02') {
      assert.equal(task.sources[0].text, 'Am pus încă o farfurie pe masă. De data asta, bunicul a rămas la cină.');
      assert.match(task.prompt, /без изменений/);
    } else {
      assert.match(task.prompt, /doar de la titlu.*final deschis/);
      assert.match(task.sources[0].text!, /ceasul din muzeu/);
    }
  }
});
