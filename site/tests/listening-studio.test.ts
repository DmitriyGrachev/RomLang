import assert from 'node:assert/strict';
import {register} from 'node:module';
import test from 'node:test';
import {Children, isValidElement, type ReactElement, type ReactNode} from 'react';
import {deepChapterMap} from '../lib/course/deep.ts';
import {withGradingData} from '../lib/course/records.ts';
import {contactSync} from './fixtures/contact-sync.ts';
import {mount} from './fixtures/lesson-hook-harness.mjs';

register('./fixtures/jsx-loader.mjs', import.meta.url, {data:{lessonInteractions:true}});
const {ListeningStudio, RomanianAudio} = await import('../app/components/StudyStudio.tsx');
const catalog = withGradingData({
  studyChapters:deepChapterMap, exercises:new Map(), lessonIds:new Set<string>(),
  wordIds:new Set<string>(), missions:new Map(), lessonExercises:new Map(),
});
const id = 'G.B2.01';
const chapter = deepChapterMap.get(id)!;
type Element = ReactElement<{
  children?:ReactNode;
  onChange?:(e:{target:{value:string}}) => void;
  onClick?:() => Promise<void>;
  onComplete?:() => void;
  onSubmit?:(e:{preventDefault:() => void}) => void;
}>;
function elements(tree: ReactNode): Element[] {
  return Children.toArray(tree).flatMap(node => isValidElement<Element['props']>(node)
    ? [node, ...elements(node.props.children)] : []);
}

test('Позднее завершение повтора не засчитывается в новой попытке того же сценария', t => {
  const renderer = mount();
  t.after(() => renderer.unmount());
  const assisted: boolean[] = [];
  const learning = {
    snapshot: {study: []},
    send(_kind: string, payload: {assisted: boolean}) {
      assisted.push(payload.assisted);
      return {id: String(assisted.length)};
    },
  };
  const render = () => elements(renderer.render(ListeningStudio, {id, learning, navigate: () => {}}));
  const player = () => render().find(e => e.type === RomanianAudio)!;
  const click = (text: string) => render().find(e => e.type === 'button' && e.props.children === text)!.props.onClick!();
  const submit = () => {
    render().filter(e => e.type === 'input').forEach(input => input.props.onChange!({target: {value: 'A'}}));
    render().find(e => e.type === 'form')!.props.onSubmit!({preventDefault() {}});
  };
  player().props.onComplete!();
  submit();
  const repeat = player();
  click('Попробовать ещё раз');
  assert.notEqual(player().key, repeat.key);
  repeat.props.onComplete!();
  submit();
  assert.deepEqual(assisted, [false, true]);
  const previous = player();
  click('Новый контекст');
  click('Первый контекст');
  assert.notEqual(player().key, previous.key);
  previous.props.onComplete!();
  submit();
  assert.deepEqual(assisted, [false, true, true]);
});

test('ListeningStudio waits for the correct transcript receipt and distinguishes a later disclosure', async () => {
  const sync = await contactSync(catalog).client(Date.UTC(2026, 0, 1, 10));
  const renderer = mount();
  let queued = false;
  const render = () => elements(renderer.render(ListeningStudio, {
    id, learning:{...sync, ...sync.getState(), whenQueued:async () => queued && await sync.whenQueued()},
    navigate:() => {},
  }));
  const button = (label:string) => render().find(e => e.type === 'button' && e.props.children === label)!.props.onClick!();
  const open = () => button('Открыть расшифровку и отметить помощь');
  const visible = (text:string) => render().some(e => e.props.children === text);
  render().find(e => e.type === RomanianAudio)!.props.onComplete!();
  render().filter(e => e.type === 'input').forEach((input, i) => {
    input.props.onChange!({target:{value:chapter.listening.questions[i].answers[0]}});
  });
  render().find(e => e.type === 'form')!.props.onSubmit!({preventDefault() {}});
  await sync.retry();
  await open();
  assert.equal(visible(chapter.listening.script), false);
  assert.equal(visible('Не удалось сохранить показ расшифровки. Попробуй ещё раз.'), true);
  queued = true;
  await open();
  assert.equal(visible(chapter.listening.script), true);
  assert.equal(visible('Показ расшифровки после ответа не меняет результат этой попытки.'), true);
  await button('Первый контекст');
  assert.equal(visible(chapter.listening.script), true);
  await button('Попробовать ещё раз');
  const pending = open();
  await button('Новый контекст');
  await pending;
  assert.equal(visible(chapter.listening.transferScript), false);
  await sync.retry();
  renderer.unmount();
});
