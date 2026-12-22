import assert from 'node:assert/strict';
import { register } from 'node:module';
import test, { type TestContext } from 'node:test';
import { setImmediate } from 'node:timers/promises';
import { Children, isValidElement, type ElementType, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Learning } from '../app/components/useLearning';
import { revalidateIndex } from '../lib/course/content-client.ts';
import type { WordEntry } from '../lib/course/types.ts';
import { mount } from './fixtures/lesson-hook-harness.mjs';

register('./fixtures/jsx-loader.mjs', import.meta.url, { data: { lessonInteractions: true } });
const { default: DictionaryPage } = await import('../app/screens/DictionaryPage.tsx');
const { Button } = await import('../app/ds/Button.tsx');
const { DrawerPanel } = await import('../app/ds/DrawerPanel.tsx');
const { SayButton } = await import('../app/ds/SayButton.tsx');
const dictionaryPaths = Object.fromEntries(['A1', 'A2', 'B1', 'B2'].map(level => [
  `dict/${level}.json`, `dict/${level}.json`,
]));

type Props = {
  children?: ReactNode;
  open?: boolean;
  closeLabel?: string;
  label?: string;
  value?: string;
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
  examples: [{ ro: 'Merg la școală.', ru: 'Иду в школу.' }], lessonId: 'B1.lesson1', moduleId: 'B1.module1',
};
const words = [first, ...Array.from({ length: 100 }, (_, index) => ({
  ...first, id: `B1.w${index + 2}`, word: 'birou', ru: 'офис',
  moduleId: index === 0 ? 'B1.ACA.01' : first.moduleId,
}))];

function mountDictionary(t: TestContext) {
  const originalDocument = Object.getOwnPropertyDescriptor(globalThis, 'document');
  Object.defineProperty(globalThis, 'document', { configurable: true, value: new EventTarget() });
  const screen = mount();
  t.after(() => {
    screen.unmount();
    if (originalDocument) Object.defineProperty(globalThis, 'document', originalDocument);
    else Reflect.deleteProperty(globalThis, 'document');
  });
  return screen;
}

function button(tree: ReactNode, label: string) {
  const node = elements(tree, Button).find(element => element.props.children === label);
  assert(node?.props.onClick, label);
  return node.props.onClick;
}

function detail(tree: ReactNode) {
  const drawer = elements(tree, DrawerPanel)[0];
  assert.equal(drawer.props.open, true);
  const component = Children.only(drawer.props.children) as ReactElement<object, (props: object) => ReactNode>;
  return component.type(component.props);
}

test('dictionary filters modules and lexical themes and keeps pagination, search and bookmarks working', async t => {
  const requests: string[] = [];
  const screen = mountDictionary(t);
  t.mock.method(globalThis, 'fetch', (path: string) => {
    requests.push(path);
    if (path === '/content/index.json') return Promise.resolve(Response.json({
      contentHash: 'dictionary-menu',
      fragmentOwners: { words: { [first.id]: 'B1' } },
      modules: [{ id: first.moduleId, title: 'Школа' }],
      academy: [{ id: 'ACA.B1.01', level: 'B1', title: 'Работа' }],
      bundlePaths: { 'today.json': 'today.json', ...dictionaryPaths },
    }));
    if (path === '/content/today.json') return Promise.resolve(Response.json({
      chapters: [{
        id: 'B1.chapter1', level: 'B1', order: 0, objectives: [], exercises: [],
        legacyLessonIds: [first.lessonId], academyIds: [],
      }],
    }));
    if (path === '/content/dict/B1.json') return Promise.resolve(Response.json({
      words: [...words, { ...first, id: 'B1.w102', word: 'port', level: 'A1' }], recall: [],
    }));
    if (path === '/content/dict/A1.json') return Promise.resolve(Response.json({
      words: [
        { ...first, id: 'LX.A0.0001', word: 'casă', ru: 'дом', level: 'A0', theme: 'home', moduleId: 'A1.LX.home' },
        { ...first, id: 'LX.A0.0002', word: 'tenis', ru: 'теннис', level: 'A0', theme: 'leisure-sport', moduleId: 'A1.LX.leisure-sport' },
        { ...first, id: 'LX.A1.0001', word: 'alergare', ru: 'бег', level: 'A1', theme: 'leisure-sport', moduleId: 'A1.LX.leisure-sport' },
      ],
      recall: [],
    }));
    if (path === '/content/dict/A2.json') return Promise.resolve(Response.json({
      words: [{
        ...first, id: 'A2.d2058', word: 'pleacă', stress: 'PLEA-că', level: 'A2', moduleId: 'A2.1',
        lexLemma: 'pleca', lexGrammar: 'plecá · I спр. · eu plec, el pleacă · прич. plecat',
      }],
      recall: [],
    }));
    if (path.startsWith('/content/dict/')) return Promise.resolve(Response.json({ words: [], recall: [] }));
    assert.fail(`Unexpected request: ${path}`);
  });
  const events: unknown[] = [];
  const review = { due: '2026-03-28T20:00:00Z', lastAt: '2026-03-27T20:00:00Z', streak: 1 };
  const snapshot = {
    study: [], savedWords: [] as string[], customCards: {}, notes: {}, wordAttempts: {},
    wordReviews: { [first.id + ':recognition']: { ...review, attempts: 8 }, [first.id + ':recall']: { ...review, attempts: 3 } },
  };
  const learning = {
    snapshot,
    send(type: string, payload: { wordId: string; saved: boolean }) {
      events.push({ type, payload });
      if (type === 'word') snapshot.savedWords = payload.saved ? [payload.wordId] : [];
    },
  } as unknown as Learning;
  const navigation: unknown[][] = [];
  const render = (): ReactNode => screen.render(DictionaryPage, {
    learning, navigate: (...args: unknown[]) => navigation.push(args),
  });
  render();
  screen.commit();
  await setImmediate();
  render();
  screen.commit();
  await setImmediate();
  assert.deepEqual(new Set(requests), new Set([
    '/content/index.json', '/content/today.json', ...Object.keys(dictionaryPaths).map(path => '/content/' + path),
  ]));
  assert.equal(elements(render(), 'select')[0].props.value, 'all');
  assert(!elements(elements(render(), 'select')[2].props.children, 'option').some(option =>
    option.props.value === 'A1.LX.home'));
  elements(render(), 'select')[0].props.onChange!({ target: { value: 'B1' } });
  assert.equal(elements(render(), 'tbody').flatMap(node => elements(node.props.children, 'tr')).length, 100);
  button(render(), 'Показать ещё')();
  assert.equal(elements(render(), 'tbody').flatMap(node => elements(node.props.children, 'tr')).length, 101);
  const topic = elements(render(), 'select')[2];
  assert.deepEqual(elements(topic.props.children, 'option').map(node => node.props.children),
    ['Все разделы', 'B1.module1 · Школа', 'B1.ACA.01 · Работа']);
  topic.props.onChange!({ target: { value: 'B1.ACA.01' } });
  assert.deepEqual(elements(render(), SayButton).map(node => node.props.label), ['Послушать: birou']);
  elements(render(), 'select')[2].props.onChange!({ target: { value: '' } });

  elements(render(), 'input')[0].props.onChange!({ target: { value: 'SCOALA' } });
  const rows = elements(render(), 'tbody').flatMap(node => elements(node.props.children, 'tr'));
  assert.equal(rows.length, 1);
  assert.equal(elements(render(), DrawerPanel)[0].props.open, false);
  rows[0].props.onClick!();
  assert.equal(elements(render(), DrawerPanel)[0].props.closeLabel, 'Закрыть');
  assert.deepEqual(elements(detail(render()), SayButton).map(node => node.props.label),
    ['Послушать: Școală', 'Послушать: Merg la școală.']);
  const deadlines = elements(detail(render()), 'dd').map(node => Children.toArray(node.props.children).join(''));
  assert.match(deadlines[0], /28 мар\. 2026.*Попыток: 8/);
  // Writing waits until the word is recognized twice.
  assert.match(deadlines[1], /^— · Попыток: 3/);
  button(detail(render()), 'Сохранить в повторение')();
  button(detail(render()), 'Убрать')();
  assert.deepEqual(events, [
    { type: 'wordExposure', payload: { wordId: first.id, mode: 'recognition' } },
    { type: 'wordExposure', payload: { wordId: first.id, mode: 'recall' } },
    { type: 'word', payload: { wordId: first.id, saved: true } },
    { type: 'word', payload: { wordId: first.id, saved: false } },
  ]);
  button(detail(render()), 'Открыть главу')();
  button(render(), 'Свои карточки и импорт')();
  assert.deepEqual(navigation, [['learn', 'B1.chapter1'], ['cards']]);

  elements(render(), 'select')[0].props.onChange!({ target: { value: 'A2' } });
  render();
  screen.commit();
  await setImmediate();
  assert.equal(requests.filter(path => path.includes('/dict/')).length, 4);
  assert.equal(elements(render(), 'table').length, 0);

  elements(render(), 'input')[0].props.onChange!({ target: { value: 'pleaca' } });
  const inflectedRow = elements(render(), 'tbody').flatMap(node => elements(node.props.children, 'tr'))[0];
  inflectedRow.props.onClick!();
  const inflectedMarkup = renderToStaticMarkup(detail(render()));
  assert.match(inflectedMarkup, /PLEA-că/);
  assert.match(inflectedMarkup, /Словарная форма: (?:<!-- -->)?plecá/);

  elements(render(), 'input')[0].props.onChange!({ target: { value: 'CASA' } });
  elements(render(), 'select')[0].props.onChange!({ target: { value: 'A0' } });
  elements(render(), 'select')[1].props.onChange!({ target: { value: 'home' } });
  assert.deepEqual(elements(render(), SayButton).map(node => node.props.label), ['Послушать: casă']);
  elements(render(), 'select')[0].props.onChange!({ target: { value: 'A1' } });
  assert.equal(elements(render(), 'table').length, 0);

  const moduleScreen = mount();
  const renderModule = () => moduleScreen.render(DictionaryPage, {
    learning, navigate: () => {}, initialId: first.moduleId,
  });
  try {
    renderModule();
    moduleScreen.commit();
    await setImmediate();
    const [level, , moduleFilter] = elements(renderModule(), 'select');
    assert.equal(level.props.value, 'all');
    assert.equal(moduleFilter.props.value, first.moduleId);
    assert(elements(level.props.children, 'option').some(option =>
      Children.toArray(option.props.children).join('') === 'A1 (1)'));
    level.props.onChange!({ target: { value: 'A1' } });
    assert.equal(elements(renderModule(), 'select')[2].props.value, first.moduleId);
    assert.deepEqual(elements(renderModule(), SayButton).map(node => node.props.label), ['Послушать: port']);
  } finally {
    moduleScreen.unmount();
  }

  const lexiconScreen = mount();
  const renderLexicon = () => lexiconScreen.render(DictionaryPage, {
    learning, navigate: () => {}, initialId: 'A1.LX.leisure-sport',
  });
  try {
    renderLexicon();
    lexiconScreen.commit();
    await setImmediate();
    const linked = renderLexicon();
    assert.deepEqual(elements(linked, SayButton).map(node => node.props.label),
      ['Послушать: tenis', 'Послушать: alergare']);
    assert(elements(linked, 'span').some(node =>
      Children.toArray(node.props.children).join('') === 'Подборка · Досуг и спорт'));
    const [level, , moduleFilter] = elements(linked, 'select');
    assert(!elements(moduleFilter.props.children, 'option').some(option =>
      option.props.value === 'A1.LX.leisure-sport'));
    level.props.onChange!({ target: { value: 'A0' } });
    assert.deepEqual(elements(renderLexicon(), SayButton).map(node => node.props.label), ['Послушать: tenis']);
    button(renderLexicon(), 'Сбросить подборку')();
    assert.deepEqual(elements(renderLexicon(), SayButton).map(node => node.props.label),
      ['Послушать: casă', 'Послушать: tenis']);
  } finally {
    lexiconScreen.unmount();
  }
});

test('a linked B2 word opens while A1 loads and stays open through independent retries', async t => {
  const screen = mountDictionary(t);
  const word = { ...first, id: 'ACA.B2.01.w1', lessonId: 'ACA.B2.01', moduleId: 'B2.ACA.01' };
  const requests: string[] = [];
  let todayRequests = 0;
  let a1Requests = 0;
  let finishA1!: (response: Response) => void;
  const pendingA1 = new Promise<Response>(resolve => { finishA1 = resolve; });
  t.mock.method(globalThis, 'fetch', async (path: string) => {
    requests.push(path);
    if (path === '/content/index.json') return Response.json({
      contentHash: 'dictionary-deep-link',
      bundlePaths: {
        'today.json': 'test/today.json',
        ...Object.fromEntries(Object.keys(dictionaryPaths).map(path => [path, 'test/' + path])),
      },
      fragmentOwners: { words: { [word.id]: 'B2' } },
      modules: [], academy: [],
    });
    if (path === '/content/test/today.json') {
      if (++todayRequests === 1) return new Response(null, { status: 503 });
      return Response.json({ chapters: [
        { id: 'A1.chapter1', level: 'A1', order: 0, objectives: [], exercises: [], legacyLessonIds: [], academyIds: [] },
        { id: 'B2.chapter1', level: 'B2', order: 1, objectives: [], exercises: [], legacyLessonIds: [], academyIds: [word.lessonId] },
      ] });
    }
    if (path === '/content/test/dict/B2.json') return Response.json({ words: [word], recall: [] });
    if (path === '/content/test/dict/A1.json' && ++a1Requests === 1) return pendingA1;
    if (path.startsWith('/content/test/dict/')) return Response.json({ words: [], recall: [] });
    assert.fail(`Unexpected request: ${path}`);
  });
  await revalidateIndex('dictionary-menu');
  const snapshot = { study: [], savedWords: [], customCards: {}, notes: {}, wordReviews: {}, wordAttempts: {} };
  const learning = { snapshot } as unknown as Learning;
  const navigation: unknown[][] = [];
  const render = (): ReactNode => screen.render(DictionaryPage, {
    initialId: word.id, learning, navigate: (...args: unknown[]) => navigation.push(args),
  });
  async function commit() {
    render();
    screen.commit();
    await setImmediate();
  }
  await commit();
  await commit();
  assert.equal(elements(render(), 'table').length, 1);
  assert.equal(elements(render(), DrawerPanel)[0].props.open, true);
  finishA1(new Response(null, { status: 503 }));
  await setImmediate();
  button(render(), 'Повторить загрузку')();
  button(detail(render()), 'Повторить загрузку данных главы')();
  assert.equal(elements(render(), 'table').length, 1);
  assert.equal(elements(render(), DrawerPanel)[0].props.open, true);
  await commit();
  button(detail(render()), 'Открыть главу')();
  assert.deepEqual(navigation, [['learn', 'B2.chapter1']]);
  assert.equal(todayRequests, 2);
  assert.equal(a1Requests, 2);
  assert.equal(requests.filter(path => path.includes('/dict/')).length, 5);
  assert.equal(requests.filter(path => path.endsWith('B2.json')).length, 1);
});
