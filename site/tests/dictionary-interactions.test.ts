import assert from 'node:assert/strict';
import { register } from 'node:module';
import test from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { Children, isValidElement, type ElementType, type ReactElement, type ReactNode } from 'react';
import type { Learning } from '../app/components/useLearning';
import type { WordEntry } from '../lib/course/types.ts';
import { mount } from './fixtures/lesson-hook-harness.mjs';

register('./fixtures/jsx-loader.mjs', import.meta.url, { data: { lessonInteractions: true } });
const { default: DictionaryPage } = await import('../app/screens/DictionaryPage.tsx');
const { Button } = await import('../app/ds/Button.tsx');
const { DrawerPanel } = await import('../app/ds/DrawerPanel.tsx');

type Props = {
  children?: ReactNode;
  open?: boolean;
  onClick?: () => void;
  onChange?: (event: { target: { value: string } }) => void;
};

function elements(tree: ReactNode, type: ElementType): ReactElement<Props>[] {
  return Children.toArray(tree).flatMap(node => {
    if (!isValidElement<Props>(node)) return [];
    return [...(node.type === type ? [node] : []), ...elements(node.props.children, type)];
  });
}

const first: WordEntry = {
  id: 'B1.w1', word: 'Școală', ru: 'Школа', stress: '', en: '', forms: '', pos: '', productive: '',
  examples: [], lessonId: 'B1.lesson1', moduleId: 'B1.module1',
};
const words = [first, ...Array.from({ length: 100 }, (_, index) => ({
  ...first, id: `B1.w${index + 2}`, word: 'birou', ru: 'офис',
}))];

test('dictionary loads only the active shard, paginates, searches, opens a row and toggles the existing bookmark', async t => {
  const requests: string[] = [];
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { configurable: true, value: new EventTarget() });
  const screen = mount();
  t.after(() => {
    screen.unmount();
    if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument);
    else Reflect.deleteProperty(globalThis, 'document');
  });
  t.mock.method(globalThis, 'fetch', (path: string) => {
    requests.push(path);
    if (path === '/content/index.json') return Promise.resolve(Response.json({
      bundlePaths: { 'today.json': 'today.json', 'dict/B1.json': 'dict/B1.json', 'dict/A2.json': 'dict/A2.json' },
    }));
    if (path === '/content/today.json') return Promise.resolve(Response.json({
      chapters: [{
        id: 'B1.chapter1', level: 'B1', order: 0, objectives: [], exercises: [],
        legacyLessonIds: [first.lessonId], academyIds: [],
      }],
    }));
    if (path === '/content/dict/B1.json') return Promise.resolve(Response.json({ words, recall: [] }));
    if (path === '/content/dict/A2.json') return Promise.resolve(Response.json({ words: [], recall: [] }));
    assert.fail(`Unexpected request: ${path}`);
  });
  const events: unknown[] = [];
  const snapshot = { study: [], savedWords: [] as string[], customCards: {}, wordReviews: {}, notes: {}, wordAttempts: {} };
  const learning = {
    snapshot,
    send(type: string, payload: { wordId: string; saved: boolean }) {
      events.push({ type, payload });
      snapshot.savedWords = payload.saved ? [payload.wordId] : [];
    },
  } as unknown as Learning;
  const navigation: unknown[][] = [];
  const render = (): ReactNode => screen.render(DictionaryPage, {
    learning, navigate: (...args: unknown[]) => navigation.push(args),
  });
  const button = (tree: ReactNode, label: string) => {
    const node = elements(tree, Button).find(element => element.props.children === label);
    assert(node?.props.onClick, label);
    return node.props.onClick;
  };
  render();
  screen.commit();
  await setImmediate();
  render();
  screen.commit();
  await setImmediate();
  assert.deepEqual(requests, ['/content/index.json', '/content/today.json', '/content/dict/B1.json']);
  assert.equal(elements(render(), 'tbody').flatMap(node => elements(node.props.children, 'tr')).length, 100);
  button(render(), 'Показать ещё')();
  assert.equal(elements(render(), 'tbody').flatMap(node => elements(node.props.children, 'tr')).length, 101);

  elements(render(), 'input')[0].props.onChange!({ target: { value: 'SCOALA' } });
  const rows = elements(render(), 'tbody').flatMap(node => elements(node.props.children, 'tr'));
  assert.equal(rows.length, 1);
  assert.equal(elements(render(), DrawerPanel)[0].props.open, false);
  rows[0].props.onClick!();
  function detail() {
    const drawer = elements(render(), DrawerPanel)[0];
    assert.equal(drawer.props.open, true);
    const component = Children.only(drawer.props.children) as ReactElement<object, (props: object) => ReactNode>;
    return component.type(component.props);
  }
  button(detail(), 'Сохранить в повторение')();
  button(detail(), 'Убрать')();
  assert.deepEqual(events, [
    { type: 'word', payload: { wordId: first.id, saved: true } },
    { type: 'word', payload: { wordId: first.id, saved: false } },
  ]);
  button(detail(), 'Открыть главу')();
  button(render(), 'Свои карточки и импорт')();
  assert.deepEqual(navigation, [['learn', 'B1.chapter1'], ['cards']]);

  button(render(), 'A2')();
  render();
  screen.commit();
  await setImmediate();
  assert.deepEqual(requests.filter(path => path.includes('/dict/')), ['/content/dict/B1.json', '/content/dict/A2.json']);
});
