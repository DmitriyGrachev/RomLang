import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { register } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setImmediate } from 'node:timers/promises';
import { after, test } from 'node:test';
import { Children, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { lessonChapterId } from '../app/shell/routing.ts';
import { academyUnits } from '../lib/course/academy.ts';
import { createContentClient } from '../lib/course/content-client.ts';
import { suggestedCourseSituations } from '../lib/course/course-search.ts';
import { deepChapters } from '../lib/course/deep.ts';
import { buildTextbookIndex, searchTextbook, type TextbookSearchResult } from '../lib/course/textbook.ts';
import { referenceMaterials, referenceResultId, referenceSearchIndex, searchReference } from '../lib/course/view-data/reference.ts';
import { buildContentBundles } from '../scripts/build-content-bundles.mjs';
import { mount } from './fixtures/lesson-hook-harness.mjs';

register('./fixtures/jsx-loader.mjs', import.meta.url, { data: { lessonInteractions: true } });
const { default: ReferencePage } = await import('../app/screens/ReferencePage.tsx');
const directory = mkdtempSync(join(tmpdir(), 'romlang-reference-'));
after(() => rmSync(directory, { recursive: true, force: true }));
const { bundlePaths } = buildContentBundles(directory);

function response(path: string) {
  assert.match(path, /^\/content\//);
  return new Response(readFileSync(join(directory, decodeURI(path.slice('/content/'.length)))));
}

const client = createContentClient(async path => response(path));
const [index, route, shard, situations] = await Promise.all([
  client.loadIndex(), client.loadRoute(), client.loadSearch('textbook'), client.loadSearch('situations'),
]);
const oldIndex = buildTextbookIndex(deepChapters);
const searchIndex = referenceSearchIndex(shard);

test('Reference search matches textbook ranking, snippets and anchors', () => {
  const project = ({ chapter, ...result }: Omit<TextbookSearchResult, 'chapter'> & { chapter: { id: string } }) =>
    ({ id: chapter.id, ...result });
  for (const [query, level] of [
    ['', 'all'], ['чтение', 'B1'], ['te am sunat', 'all'], ['mi-e frig', 'A1'],
    ['citești', 'all'], ['acord', 'all'], ['предлог место', 'all'], ['zzzqqq', 'all'],
    ['артикль', 'A0'], ['время', 'all'], ['согласование'.padEnd(200) + ' лишнее', 'all'],
  ] as const) {
    assert.deepEqual(searchReference(searchIndex, query, level).map(project),
      searchTextbook(oldIndex, query, level).map(project), query);
  }
  for (const result of searchReference(searchIndex, '')) {
    assert.equal(lessonChapterId(referenceResultId(result)), undefined);
    assert(result.chapter.fields.some(field => field.key === 'meaning'));
  }
});

test('Reference search folds all Romanian accents and both cedilla variants', () => {
  for (const [plain, accented] of [
    ['fara', 'fără'], ['cand', 'când'], ['in', 'în'], ['citesti', 'citești'],
    ['citesti', 'citeşti'], ['intelegeti', 'înțelegeți'], ['intelegeti', 'înţelegeţi'],
  ]) {
    const expected = searchReference(searchIndex, plain);
    assert(expected.length, plain);
    assert.deepEqual(searchReference(searchIndex, accented.toUpperCase()), expected);
  }
});

test('Reference situation shard preserves legacy housing suggestions', () => {
  for (const query of ['снять квартиру', 'închiriere']) {
    for (const [level, id] of [['all', 'ACA.A2.04'], ['A1', 'ACA.A1.05'], ['B2', undefined]] as const) {
      const actual = suggestedCourseSituations(query, level, situations.academy);
      assert.deepEqual(actual, suggestedCourseSituations(query, level, academyUnits));
      assert.deepEqual(actual.map(item => item.id), id ? [id] : []);
    }
  }
});

test('Reference maps every material to its first chapter or actual situation section', () => {
  const rows = referenceMaterials(index, { ...route, chapters: [...route.chapters].reverse() });
  for (const [page, ids, count] of [
    ['lesson', route.modules.flatMap(module => module.lessonIds), 192],
    ['academy', index.academy.map(unit => unit.id), 76],
    ['life', index.life.map(unit => unit.id), 17],
  ] as const) {
    const group = rows.filter(row => row.page === page);
    assert.equal(group.length, count);
    assert.deepEqual(new Set(group.map(row => row.id)), new Set(ids));
  }
  for (const row of rows) {
    if (row.page === 'life') {
      const { anchorLessonId } = route.life.find(unit => unit.id === row.id)!;
      const section = route.sections.find(item => item.situationIds.includes(row.id))!;
      assert.deepEqual(row.section, { id: section.id, title: section.title });
      assert.equal(index.lessons.find(lesson => lesson.id === anchorLessonId)?.moduleId, section.id);
    } else {
      const first = route.chapters.find(chapter => (row.page === 'academy'
        ? chapter.academyIds : chapter.legacyLessonIds).includes(row.id))!;
      assert.deepEqual(row.chapter, {
        id: first.id, title: index.deep.find(chapter => chapter.id === first.id)?.title, sectionId: first.sectionId,
      });
    }
  }
});

type LinkClick = { button: number; ctrlKey?: boolean; preventDefault: () => void };
type Element = ReactElement<{
  children?: ReactNode; type?: string; onClick?: (event?: LinkClick) => void; onFocus?: () => void;
  href?: string; role?: string; id?: string; title?: string; onClose?: () => void;
  retry?: () => void;
  onChange?: (event: { target: { value: string } }) => void; 'aria-label'?: string; 'aria-pressed'?: boolean;
}>;

function elements(tree: ReactNode): Element[] {
  return Children.toArray(tree).flatMap(node => {
    if (!isValidElement<Element['props']>(node)) return [];
    return [node, ...elements(node.props.children)];
  });
}

test('Reference fetches on focus or input, retries, opens a section and filters materials', async t => {
  const calls: string[] = [];
  const textbook = '/content/' + bundlePaths['search/textbook.json'];
  const situationsPath = '/content/' + bundlePaths['search/situations.json'];
  let fail = true;
  t.mock.method(globalThis, 'fetch', async (path: string) => {
    calls.push(path);
    if (path === textbook && fail) {
      fail = false;
      return new Response(null, { status: 503 });
    }
    return response(path);
  });

  const destinations: [string, string | undefined][] = [];
  const navigate = (page: string, id?: string) => destinations.push([page, id]);
  // The rejected focus request leaves the shard uncached for the input-only mount.
  const focused = mount();
  const beforeFocus = focused.render(ReferencePage, { navigate });
  focused.commit();
  await setImmediate();
  assert(!calls.includes(textbook) && !calls.includes(situationsPath));
  assert(elements(beforeFocus).find(node => node.props.role === 'status'));
  elements(beforeFocus).find(node => node.props.type === 'search')!.props.onFocus!();
  assert.match(renderToStaticMarkup(focused.render(ReferencePage, { navigate })), /Загружаем поиск/);
  focused.commit();
  await setImmediate();
  assert.equal(calls.filter(path => path === textbook).length, 1);
  assert.equal(calls.filter(path => path === situationsPath).length, 1);
  const failed = focused.render(ReferencePage, { navigate });
  assert.match(renderToStaticMarkup(failed), /Не удалось загрузить поиск/);
  assert.match(renderToStaticMarkup(failed), /Повторить загрузку/);
  focused.unmount();

  const input = mount();
  t.after(() => input.unmount());
  const render = () => input.render(ReferencePage, { navigate });
  const initial = render();
  input.commit();
  assert.equal(calls.filter(path => path === textbook).length, 1);
  fail = true;
  elements(initial).find(node => node.props.type === 'search')!.props.onChange!({ target: { value: 'te-am sunat' } });
  render();
  input.commit();
  await setImmediate();
  assert.equal(calls.filter(path => path === textbook).length, 2);
  elements(render()).find(node => node.props.retry)!.props.retry!();
  render();
  input.commit();
  await setImmediate();
  assert.equal(calls.filter(path => path === textbook).length, 3);

  const loaded = render();
  const searchHtml = renderToStaticMarkup(loaded);
  assert.match(searchHtml, /role="search" aria-label="Поиск по учебнику"/);
  assert.match(searchHtml, /aria-describedby="rl-reference-search-status"/);
  assert.match(searchHtml, /id="rl-reference-search-status" role="status" aria-atomic="true"/);
  const resultList = elements(loaded).find(node => node.props['aria-label'] === 'Результаты поиска')!;
  const chapterLink = elements(resultList).find(node => node.type === 'a')!;
  assert.equal(chapterLink.props.href, '?page=reference&id=G.A2.09%7Etextbook-formation');
  const preventDefault = t.mock.fn();
  chapterLink.props.onClick!({ button: 0, ctrlKey: true, preventDefault });
  assert.equal(preventDefault.mock.callCount(), 0);
  assert.equal(destinations.length, 0);
  chapterLink.props.onClick!({ button: 0, preventDefault });
  assert.equal(preventDefault.mock.callCount(), 1);
  assert.equal(destinations.length, 0);
  const reading = elements(render()).find(node => node.props.id === 'G.A2.09~textbook-formation');
  assert.ok(reading?.props.onClose);
  reading.props.onClose();
  assert.equal(elements(render()).find(node => node.props.onClose), undefined);
  assert.ok(elements(render()).some(node => node.props.href === chapterLink.props.href));
  const queryInput = elements(render()).find(node => node.props.type === 'search')!;
  assert.match(renderToStaticMarkup(queryInput), /value="te-am sunat"/);
  queryInput.props.onChange!({ target: { value: 'zzzqqq' } });
  assert.match(renderToStaticMarkup(render()), /Совпадений нет/);
  queryInput.props.onChange!({ target: { value: '' } });
  assert.doesNotMatch(renderToStaticMarkup(render()), /Совпадений нет|Результаты поиска/);
  await t.test('Reference shows housing suggestions at all levels and A1', () => {
    const changeQuery = elements(loaded).find(node => node.props.type === 'search')!.props.onChange!;
    const changeLevel = elements(loaded).find(node => node.type === 'select')!.props.onChange!;
    for (const query of ['снять квартиру', 'închiriere']) {
      changeQuery({ target: { value: query } });
      for (const [level, id] of [['all', 'ACA.A2.04'], ['A1', 'ACA.A1.05']] as const) {
        changeLevel({ target: { value: level } });
        const tree = render();
        const list = elements(tree).find(node => node.props['aria-label'] === 'Результаты поиска')!;
        const links = elements(list).filter(node => node.type === 'a');
        assert.equal(links[0].props.href, '?page=academy&id=' + id);
        links[0].props.onClick!({ button: 0, preventDefault });
        assert.deepEqual(destinations.pop(), ['academy', id]);
        const status = elements(tree).find(node => node.props.role === 'status')!;
        assert.match(renderToStaticMarkup(status), new RegExp(`>${links.length} результат`));
        assert.doesNotMatch(renderToStaticMarkup(tree), /Совпадений нет/);
      }
    }
  });
  const materialButtons = (tree: ReactNode) => elements(tree).filter(node => node.props['aria-label']?.startsWith('Открыть «'));
  const rows = referenceMaterials(index, route);
  assert.equal(materialButtons(loaded).length, rows.filter(row => row.level === 'A1').length);
  elements(loaded).find(node => node.props.children === 'B2' && node.props.onClick)!.props.onClick!();
  const filtered = render();
  assert.equal(elements(filtered).find(node => node.props.children === 'B2' && node.props.onClick)?.props['aria-pressed'], true);
  const b2 = rows.filter(row => row.level === 'B2');
  assert.deepEqual(materialButtons(filtered).map(node => node.props['aria-label']), b2.map(row => `Открыть «${row.title}»`));
  for (const page of ['lesson', 'academy', 'life']) {
    const rowIndex = b2.findIndex(row => row.page === page);
    materialButtons(filtered)[rowIndex].props.onClick!();
    assert.deepEqual(destinations.pop(), [page, b2[rowIndex].id]);
  }
});

test('Из Сегодня карта открывается сразу, из справочника доступны оба обзора', () => {
  const destinations: [string, string | undefined][] = [];
  const navigate = (page: string, id?: string) => destinations.push([page, id]);
  const page = mount();
  const render = () => elements(page.render(ReferencePage, {navigate}));
  for (const title of ['Карта румынского', 'Как устроена грамматика']) {
    render().find(node => node.props.children === title)!.props.onClick!();
    const dialog = render().find(node => node.props.title === title);
    assert.ok(dialog?.props.onClose);
    if (title === 'Как устроена грамматика') {
      const guide = renderToStaticMarkup(dialog.props.children);
      assert.match(guide, /<article class="grammar-system">/);
      assert.match(guide, /Поменяй участника и сравни форму/);
    }
    dialog.props.onClose();
    assert.ok(!render().some(node => node.props.onClose));
  }
  page.unmount();
  assert.equal(destinations.length, 0);
  const today = mount();
  const tree = today.render(ReferencePage, {navigate, initialId: 'romanian-map'});
  elements(tree).find(node => node.props.title === 'Карта румынского')!.props.onClose!();
  assert.deepEqual(destinations, [['reference', undefined]]);
  today.unmount();
});
