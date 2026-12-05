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
import { createContentClient } from '../lib/course/content-client.ts';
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
const [index, route, shard] = await Promise.all([client.loadIndex(), client.loadRoute(), client.loadSearch('textbook')]);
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

type Element = ReactElement<{
  children?: ReactNode; type?: string; onClick?: () => void; onFocus?: () => void;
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
  assert(!calls.includes(textbook));
  elements(beforeFocus).find(node => node.props.type === 'search')!.props.onFocus!();
  assert.match(renderToStaticMarkup(focused.render(ReferencePage, { navigate })), /Загружаем поиск/);
  focused.commit();
  await setImmediate();
  assert.equal(calls.filter(path => path === textbook).length, 1);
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
  const resultList = elements(loaded).find(node => node.props['aria-label'] === 'Результаты поиска')!;
  elements(resultList).find(node => node.props.onClick)!.props.onClick!();
  assert.deepEqual(destinations.pop(), ['learn', 'G.A2.09~textbook-formation']);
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
