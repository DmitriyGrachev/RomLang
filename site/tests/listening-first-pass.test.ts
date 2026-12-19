import assert from 'node:assert/strict';
import {register} from 'node:module';
import test from 'node:test';
import {renderToStaticMarkup} from 'react-dom/server';
import {Children, isValidElement, type ReactElement, type ReactNode} from 'react';
import {deepChapterMap} from '../lib/course/deep.ts';
import {mount} from './fixtures/lesson-hook-harness.mjs';

register('./fixtures/jsx-loader.mjs', import.meta.url, {data:{lessonInteractions:true}});
const {ListeningStudio, RomanianAudio} = await import('../app/components/StudyStudio.tsx');

type Element = ReactElement<{
  children?:ReactNode;
  value?:string;
  disabled?:boolean;
  onChange?:(e:{target:{value:string}}) => void;
  onClick?:() => Promise<void>;
  onComplete?:() => void;
  text?:string;
  title?:string;
  onSubmit?:(e:{preventDefault:() => void}) => void;
}>;
function elements(tree: ReactNode): Element[] {
  return Children.toArray(tree).flatMap(node => isValidElement<Element['props']>(node)
    ? [node, ...elements(node.props.children)] : []);
}

test('gist precedes details and lecture feedback belongs only to the current attempt', async t => {
  const chapter = deepChapterMap.get('G.B1.27')!;
  const lecture = {prompt:'Составь конспект', keywords:['cuvânt'], outline:['Prima idee']};
  const questions = chapter.listening.questions.map((q,i) => ({
    ...q, focus:i ? 'detail' as const : 'gist' as const, prompt:'Вопрос '+i, answers:['cheie'+i],
    evidence:['citat'+i], explanation:'Объяснение '+i,
  }));
  const listening = {...chapter.listening, lecture, questions, transferQuestions:questions};
  deepChapterMap.set(chapter.id, {...chapter, listening});
  t.after(() => { deepChapterMap.set(chapter.id, chapter); });
  const renderer = mount();
  t.after(() => renderer.unmount());
  const events:unknown[] = [];
  let id = chapter.id;
  const learning = {
    snapshot:{study:[{id:'old', chapterId:id, action:'listening', score:4, total:4}]},
    send(kind:string, payload:unknown) {
      events.push({kind,payload});
      return {id:'new'};
    },
    whenQueued:async () => true,
  };
  const render = () => elements(renderer.render(ListeningStudio, {id, learning, navigate:()=>{}}));
  const inputs = () => render().filter(e => e.type === 'input');
  const notes = () => render().find(e => e.type === 'textarea');
  const visible = (text:string) => render().some(e => e.props.children === text);
  const play = () => render().find(e => e.type === RomanianAudio)!.props.onComplete!();
  const submit = () => render().find(e => e.type === 'form')!.props.onSubmit!({preventDefault() {}});
  const click = (label:string) => render().find(e => e.type === 'button' && e.props.children === label)!.props.onClick!();
  const hidden = () => {
    for (const text of ['cheie0', 'citat0', 'Объяснение 0', 'cuvânt', 'Prima idee', listening.script]) {
      assert.equal(visible(text), false, text);
    }
  };
  const neutral = (step: 1 | 2) => {
    assert.equal(visible(lecture.prompt), false);
    assert.equal(visible(listening.title), false);
    const header = render().find(e => e.props.title === 'На слух');
    assert.ok(header);
    const html = renderToStaticMarkup(header);
    assert.ok(html.includes(`B1.27 · Шаг ${step} из 2`));
    assert.match(html, /<h1>На слух<\/h1>/);
  };
  neutral(1);
  notes()!.props.onChange!({target:{value:'private'}});
  inputs()[0].props.onChange!({target:{value:'A'}});
  submit();
  assert.equal(inputs().length, 1);
  inputs()[0].props.onChange!({target:{value:'  '}});
  await click('Первый контекст');
  assert.equal(notes()!.props.value, 'private');
  play();
  inputs()[0].props.onChange!({target:{value:'A'.repeat(1001)}});
  submit();
  assert.equal(inputs().length, 1);
  inputs()[0].props.onChange!({target:{value:'  '}});
  submit();
  assert.equal(inputs().length, 1);
  inputs()[0].props.onChange!({target:{value:'A'}});
  assert.equal(visible('Вопрос 1'), false);
  hidden();
  submit();
  assert.equal(inputs().length, questions.length);
  assert.equal(inputs()[0].props.value, 'A');
  assert.ok(inputs()[0].props.disabled);
  neutral(2);
  assert.equal(events.length, 0);
  hidden();
  inputs().slice(1).forEach(input => input.props.onChange!({target:{value:'B'}}));
  submit();
  assert.deepEqual(events, [{kind:'study', payload:{
    chapterId:id, action:'listening', scenario:'main', assisted:false,
    answers:questions.map((_,i) => i ? 'B' : 'A'),
  }}]);
  assert.equal(notes()!.props.value, 'private');
  for (const text of ['cheie0', 'citat0', 'Объяснение 0', 'cuvânt', 'Prima idee']) assert.ok(visible(text), text);
  assert.ok(visible(lecture.prompt));
  assert.ok(visible(listening.title));
  assert.equal(visible(listening.script), false);
  const pending = click('Открыть расшифровку и отметить помощь');
  id = 'G.B1.28';
  render(); // React retries the render when the chapter changes.
  await pending;
  hidden();
  assert.equal(visible(deepChapterMap.get(id)!.listening.script), false);
  assert.equal(inputs()[0].props.value, '');
  id = chapter.id;
  render();
  assert.equal(notes()!.props.value, '');
  notes()!.props.onChange!({target:{value:'new notes'}});
  await click('Новый контекст');
  assert.equal(notes(), undefined);
  neutral(1);
  assert.equal(inputs().length, 1);
  hidden();
  assert.doesNotMatch(render().find(e => e.type === RomanianAudio)!.props.text!, /^\p{Lu}[\p{L}-]+:/mu);
  await click('Работать с помощью по тексту вместо аудио');
  assert.ok(visible(listening.transferScript));
  inputs()[0].props.onChange!({target:{value:'A'}});
  submit();
  assert.equal(inputs().length, questions.length);
  inputs().slice(1).forEach(input => input.props.onChange!({target:{value:'B'}}));
  submit();
  assert.equal((events.at(-1) as {payload:{assisted:boolean}}).payload.assisted, true);
  await click('Первый контекст');
  assert.equal(notes()!.props.value, '');
});
