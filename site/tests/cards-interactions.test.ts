import assert from 'node:assert/strict';
import {register} from 'node:module';
import test from 'node:test';
import {setImmediate} from 'node:timers/promises';
import {Children, isValidElement, type ReactElement, type ReactNode} from 'react';
import type {Learning} from '../app/components/useLearning';
import {cardsCheckpointKey, collectCards, createCardsCheckpoint, initialCardFilters, newCardsRoute} from '../lib/course/cards.ts';
import {emptySnapshot} from '../lib/course/records.ts';
import {mount} from './fixtures/lesson-hook-harness.mjs';

register('./fixtures/jsx-loader.mjs', import.meta.url, {data: {lessonInteractions: true, cardsInteractions: true}});
const {default: CardsView} = await import('../app/components/CardsView.tsx');

const {default: LexiconUsage} = await import('../app/components/LexiconUsage.tsx');

type Element = ReactElement<{
  children?: ReactNode; htmlFor?: string; id?: string;
  className?: string; value?: string; open?: boolean;
  onClick?: () => void; onChange?: (event: { target: { value: string } }) => void;
  onToggle?: (event: { currentTarget: { open: boolean } }) => void;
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
      removeItem: (key: string) => storage.delete(key),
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
  snapshot.customCards['custom.old'] = {id: 'custom.old', ro: 'ibric', ru: 'турка', example: '', deleted: false};
  const defaultKey = cardsCheckpointKey(accountScope);
  const legacy = createCardsCheckpoint(accountScope, '', initialCardFilters('custom~recall'),
    collectCards([], snapshot.customCards), Date.now());
  storage.set(defaultKey, JSON.stringify(legacy));
  const learning = {
    send: (type: string, payload: Record<string, unknown>) => ({
      type, id: 'check-reveal', at: new Date().toISOString(),
      payload: {...payload, source: 'checked', result: {correct:false, canonical:'nume'}},
    }),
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
  const defaults = await screen.ready();
  assert.equal(id, undefined);
  assert(!elements(defaults).some(node => node.props.id === 'cards-answer'));
  assert.equal(storage.has(defaultKey), false);
  assert.equal(storage.has(cardsCheckpointKey(accountScope, 'custom~recall')), true);
  click(defaults, 'Новые слова');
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
  click(setup, '+ Своя карточка');
  const editor = () => elements(screen.render()).find(node => node.props.className === 'cards-editor');
  const word = () => elements(editor()?.props.children).find(node => node.type === 'input');
  word()?.props.onChange?.({target: {value: 'scrisoare'}});
  const editorTranslation = elements(editor()?.props.children).filter(node => node.type === 'input')[1];
  assert(editorTranslation?.props.onChange);
  editorTranslation.props.onChange({target: {value: 'черновик'}});
  const importer = () => elements(screen.render()).find(node => node.props.className === 'cards-import');
  const csv = 'ro,ru\nfelinar,фонарь у дома';
  const importBox = importer();
  assert(importBox?.props.onToggle);
  importBox.props.onToggle({currentTarget: {open: true}});
  const input = elements(importer()?.props.children).find(node => node.type === 'textarea');
  assert(input?.props.onChange);
  input.props.onChange({target: {value: csv}});
  click(importer(), 'Проверить и показать предпросмотр');
  click(screen.render(), 'RU → RO · письменная проверка');
  assert.equal(id, 'saved~recall');
  const recallSetup = await screen.ready();
  const draftFields = elements(editor()?.props.children).filter(node => node.type === 'input');
  assert.deepEqual(draftFields.map(node => node.props.value), ['scrisoare', 'черновик']);
  const preview = importer();
  assert.equal(preview?.props.open, true);
  assert.equal(elements(preview?.props.children).find(node => node.type === 'textarea')?.props.value, csv);
  assert(elements(preview?.props.children).some(node => node.props.className === 'cards-import-preview'));
  click(recallSetup, /^Начать · /);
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
  assert.equal(elements(resumed).some(node => node.type === LexiconUsage), false);
  click(resumed, 'Показать ответ');
  assert.equal(elements(screen.render()).some(node => node.type === LexiconUsage), true);
});
