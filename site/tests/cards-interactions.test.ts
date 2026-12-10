import assert from 'node:assert/strict';
import {register} from 'node:module';
import test from 'node:test';
import {setImmediate} from 'node:timers/promises';
import {Children, isValidElement, type ReactElement, type ReactNode} from 'react';
import type {Learning} from '../app/components/useLearning';
import {cardsCheckpointKey, newCardsRoute} from '../lib/course/cards.ts';
import {emptySnapshot} from '../lib/course/records.ts';
import {mount} from './fixtures/lesson-hook-harness.mjs';

register('./fixtures/jsx-loader.mjs', import.meta.url, {data: {lessonInteractions: true, cardsInteractions: true}});
const {default: CardsView} = await import('../app/components/CardsView.tsx');

type Element = ReactElement<{
  children?: ReactNode; htmlFor?: string; id?: string;
  onClick?: () => void; onChange?: (event: { target: { value: string } }) => void;
}>;
function elements(tree: ReactNode): Element[] {
  return Children.toArray(tree).flatMap(node => isValidElement<Element['props']>(node)
    ? [node, ...elements(node.props.children)] : []);
}

function click(tree: ReactNode, label: string | RegExp) {
  const control = elements(tree).find(node => {
    if (node.type !== 'button') return false;
    const text = Children.toArray(node.props.children).filter(child => typeof child !== 'object').join('');
    return typeof label === 'string' ? text === label : label.test(text);
  });
  assert(control?.props.onClick, String(label));
  control.props.onClick();
}

test('switching from new words to saved written recall resumes that round after reload', async t => {
  const storage = new Map<string, string>();
  const globals = {
    window: new EventTarget(),
    document: new EventTarget(),
    sessionStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    },
  };
  const restorations = Object.entries(globals).map(([name, value]) => {
    const previous = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, {configurable: true, value});
    return () => previous ? Object.defineProperty(globalThis, name, previous) : Reflect.deleteProperty(globalThis, name);
  });
  const accountScope = 'cards-account';
  const snapshot = emptySnapshot();
  snapshot.savedWords = ['A1.d001', 'A1.d002'];
  const learning = {
    accountScope, snapshot, status: 'saved', whenQueued: async () => true, receipts: async () => [],
  } as unknown as Learning;
  let id: string | undefined;

  function openCards() {
    const account = mount();
    let activeRoute: string | null = null;
    let recovery = mount();
    let workspace = mount();
    const unmount = () => { workspace.unmount(); recovery.unmount(); };
    const render = () => {
      const owner = CardsView({id, learning, navigate: (page, next) => {
        assert.equal(page, 'cards');
        id = next;
      }});
      const route = account.render(owner.type, owner.props);
      if (route.key !== activeRoute) {
        unmount();
        activeRoute = route.key;
        recovery = mount();
        workspace = mount();
      }
      const node = recovery.render(route.type, route.props);
      recovery.commit();
      if (typeof node.type !== 'function') return node;
      const tree = workspace.render(node.type, node.props);
      workspace.commit();
      return tree;
    };
    return {render, unmount, ready: async () => {
      render();
      await setImmediate();
      return render();
    }};
  }

  let screen = openCards();
  t.after(() => { screen.unmount(); restorations.forEach(restore => restore()); });
  click(await screen.ready(), 'Новые слова');
  assert.equal(id, newCardsRoute);
  click(await screen.ready(), 'Сохранённые');
  assert.equal(id, 'saved');

  const setup = await screen.ready();
  for (const label of ['Уровень', 'Тема / модуль']) {
    const node = elements(setup).find(element => element.type === 'label' &&
      Children.toArray(element.props.children)[0] === label);
    assert(node?.props.htmlFor);
    assert.equal(elements(node.props.children).find(element => element.type === 'select')?.props.id, node.props.htmlFor);
  }
  click(setup, 'RU → RO · письменная проверка');
  assert.equal(id, 'saved~recall');
  click(await screen.ready(), /^Начать · /);
  assert(elements(screen.render()).some(node => node.props.id === 'cards-answer'));
  await setImmediate();
  const raw = storage.get(cardsCheckpointKey(accountScope, 'saved~recall'));
  assert(raw);
  assert.equal(JSON.parse(raw).filters.mode, 'recall');

  screen.unmount();
  screen = openCards();
  const resumed = await screen.ready();
  assert(elements(resumed).some(node => node.props.id === 'cards-answer'));
  assert(elements(resumed).some(node => typeof node.props.children === 'string' &&
    node.props.children.startsWith('Продолжаем сохранённый подход.')));
});
