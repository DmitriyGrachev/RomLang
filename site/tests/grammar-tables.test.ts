import assert from 'node:assert/strict';
import { register } from 'node:module';
import test from 'node:test';
import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { lessonChapterId, navPage, pageHref, readLocation } from '../app/shell/routing.ts';
import { deepChapterMap } from '../lib/course/deep.ts';
import { grammarEntry, grammarSections, searchGrammar } from '../lib/course/grammar-tables/catalog.ts';
import { mount } from './fixtures/lesson-hook-harness.mjs';

register('./fixtures/jsx-loader.mjs', import.meta.url, { data: { lessonInteractions: true } });
const { default: GrammarTablesPage } = await import('../app/screens/GrammarTablesPage.tsx');
const { default: ReferencePage } = await import('../app/screens/ReferencePage.tsx');
const articles = grammarSections.flatMap(group => group.articles);

test('every grammar entry has readable tables and an existing article with practice', () => {
  assert.equal(grammarSections.length, 8);
  assert(grammarSections.every(group => group.articles.length));
  assert.equal(new Set(articles.map(item => item.id)).size, articles.length);
  for (const article of articles) {
    const { id, chapterId, title, summary, keywords, tables, example } = article;
    assert.match(id, /^[a-z]+(?:-[a-z0-9]+)+$/);
    assert.equal(grammarEntry(id)?.article, article);
    assert(title.trim() && summary.trim() && keywords.length && example.ro.trim() && example.ru.trim(), id);
    assert.doesNotMatch(JSON.stringify(article), /[ŞşŢţ]/u, id);
    assert(tables.length, id);
    for (const table of tables) {
      assert(table.caption.trim() && table.columns.length >= 2 && table.columns.length <= 4, id);
      assert(table.rows.length && table.columns.every(label => label.trim()), id);
      for (const row of table.rows) {
        assert.equal(row.length, table.columns.length, id);
        assert(row.every(cell => cell.trim()), id);
      }
    }
    const chapter = deepChapterMap.get(chapterId);
    assert(chapter?.sections.some(section => section.key === 'meaning'), id);
    assert(chapter?.exercises.some(item => item.mode === 'practice'), id);
  }
});

test('grammar search covers forms, chapters and terms with accents or plain text', () => {
  const ids = (query: string) => searchGrammar(query).map(result => result.article.id);
  for (const [query, expected] of [
    ['sunteti', 'verbs-fi'], ['mănâncă', 'verbs-da-sta-manca'],
    ['de douazeci de ori', 'numbers-repetition'], ['prezumtiv', 'moods-prezumtiv'],
    ['mai mult ca perfect', 'moods-mai-mult-ca-perfect'], ['G.A2.29', 'numbers-ordinals'],
  ]) assert(ids(query).includes(expected), query);
  assert.equal(ids('suntem')[0], 'verbs-fi');
  assert.equal(ids('să')[0], 'moods-conjunctiv-prezent');
  assert(ids('артикль')[0].startsWith('nouns-'));
  assert.deepEqual(ids('mi-ai'), ['pronouns-perfect']);
  assert.deepEqual(ids('mi l-a dat'), ['pronouns-pairs-perfect', 'spelling-past-pronouns']);
  assert.deepEqual(ids('mi l-a dat'), ids('mi l‑a dat'));
  assert(!ids('mi-a dat-o').includes('pronouns-pairs-imperative'));
  assert.deepEqual(ids('SUNTEŢI'), ids('sunteți'));
  assert.deepEqual(ids('sunteti'), ids('sunteți'));
  assert.deepEqual(ids('   '), articles.map(item => item.id));
  assert.deepEqual(ids('неизвестныйзапрос'), []);
  assert(!ids('un').includes('verbs-fi'));
  for (const group of grammarSections) {
    assert.deepEqual(searchGrammar('', group.title).map(result => result.article), group.articles);
  }
});

type Element = ReactElement<{
  href?: string;
  children?: ReactNode;
  onClick?: (event: { button: number; ctrlKey?: boolean; preventDefault: () => void }) => void;
  onChange?: (event: { target: { value: string } }) => void;
}>;

function elements(tree: ReactNode): Element[] {
  return Children.toArray(tree).flatMap(node => isValidElement<Element['props']>(node)
    ? [node, ...elements(node.props.children)] : []);
}

test('reference opens a searchable list, preserves filters on return and handles stale IDs', t => {
  const destinations: [string, string | undefined][] = [];
  const navigate = (page: string, id?: string) => destinations.push([page, id]);
  const home = mount();
  const view = mount();
  t.after(() => { home.unmount(); view.unmount(); });
  const click = { button: 0, preventDefault: t.mock.fn() };
  const top = elements(home.render(ReferencePage, { navigate })).find(el => el.props.href === '?page=grammar-tables');
  assert(top);
  top.props.onClick!({ ...click, ctrlKey: true });
  assert.equal(click.preventDefault.mock.callCount(), 0);
  top.props.onClick!(click);
  assert.equal(click.preventDefault.mock.callCount(), 1);
  assert.deepEqual(destinations.pop(), ['grammar-tables', undefined]);
  assert.equal(navPage('grammar-tables'), 'reference');
  const render = (id?: string) => view.render(GrammarTablesPage, { navigate, id });
  const initial = elements(render());
  assert.equal(initial.filter(el => el.props.href?.includes('grammar-tables&id=')).length, articles.length);
  const input = initial.find(el => el.type === 'input')!;
  const select = initial.find(el => el.type === 'select')!;
  input.props.onChange!({ target: { value: 'suntem' } });
  select.props.onChange!({ target: { value: 'Числительные' } });
  assert.match(renderToStaticMarkup(render()), /Совпадений нет/);
  select.props.onChange!({ target: { value: '' } });
  const list = render();
  const link = elements(list).find(node => node.props.href === '?page=grammar-tables&id=verbs-fi')!;
  link.props.onClick!(click);
  assert.deepEqual(destinations.pop(), ['grammar-tables', 'verbs-fi']);
  const detail = render('verbs-fi');
  assert.match(renderToStaticMarkup(detail), /К результатам/);
  elements(detail).find(el => el.props.href === '?page=grammar-tables')!.props.onClick!(click);
  assert.deepEqual(destinations.pop(), ['grammar-tables', undefined]);
  assert.equal(renderToStaticMarkup(render()), renderToStaticMarkup(list));
  elements(list).find(node => node.props.children === 'Сбросить')!.props.onClick!(click);
  assert.doesNotMatch(renderToStaticMarkup(render()), /Сбросить/);
  assert.match(renderToStaticMarkup(render('missing')), /Такой статьи нет/);
});

test('returning from practice restores the query and section after the screen unmounts', t => {
  const history = {
    state: { from: { page: 'reference' } },
    replaceState(value: { from: { page: string } }) { this.state = value; },
  };
  Object.defineProperty(globalThis, 'window', { configurable: true, value: { history } });
  t.after(() => { Reflect.deleteProperty(globalThis, 'window'); });
  const navigate = t.mock.fn();
  const view = mount();
  const list = () => view.render(GrammarTablesPage, { navigate });
  elements(list()).find(el => el.type === 'input')!.props.onChange!({ target: { value: 'sunteti' } });
  elements(list()).find(el => el.type === 'select')!.props.onChange!({ target: { value: 'Глаголы и спряжения' } });
  const before = renderToStaticMarkup(list());
  const click = { button: 0, preventDefault() {} };
  elements(list()).find(el => el.props.href?.endsWith('id=verbs-fi'))!.props.onClick!(click);
  history.state = { from: { page: 'grammar-tables' } };
  const detail = view.render(GrammarTablesPage, { id: 'verbs-fi', navigate });
  const article = elements(detail).find(el => typeof el.type === 'function')!;
  const rendered = view.render(article.type, article.props);
  elements(rendered).find(el => el.props.href?.includes('deep-practice'))!.props.onClick!(click);
  assert.deepEqual(navigate.mock.calls.at(-1)?.arguments, ['deep-practice', 'G.A1.01']);
  assert.equal(history.state.from.page, 'grammar-tables');
  view.unmount();
  const restored = mount();
  t.after(() => restored.unmount());
  assert.match(renderToStaticMarkup(restored.render(GrammarTablesPage, { navigate, id: 'verbs-fi' })), /К результатам/);
  assert.equal(renderToStaticMarkup(restored.render(GrammarTablesPage, { navigate })), before);
});

test('every rendered table has headings, a translation, a textbook link and a practice link', t => {
  const screen = mount();
  t.after(() => screen.unmount());
  for (const article of articles) {
    const { id, chapterId } = article;
    const loc = readLocation(pageHref('grammar-tables', id));
    const tree = screen.render(GrammarTablesPage, { id: loc.id, navigate: assert.fail });
    const markup = renderToStaticMarkup(tree);
    const full = chapterId + '~textbook-meaning';
    assert.equal(lessonChapterId(full), undefined);
    assert(markup.includes(pageHref('learn', full).replace('&', '&amp;')), id);
    assert(markup.includes(pageHref('deep-practice', chapterId).replace('&', '&amp;')), id);
    assert.equal(markup.match(/<caption>/g)?.length, article.tables.length, id);
    assert.equal(markup.match(/scope="row"/g)?.length, article.tables.flatMap(table => table.rows).length, id);
    assert.equal(markup.match(/scope="col"/g)?.length, article.tables.flatMap(table => table.columns).length, id);
    assert.match(markup, /lang="ro"/, id);
    assert(markup.includes(article.example.ru), id);
  }
});
