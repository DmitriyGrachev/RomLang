import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {register} from 'node:module';
import test from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {deepChapters} from '../lib/course/deep.ts';
import type {PathChapter, PathSection} from '../lib/course/view-data/path.ts';
import {mount} from './fixtures/lesson-hook-harness.mjs';

register('./fixtures/jsx-loader.mjs', import.meta.url, {data: {lessonInteractions: true}});
const {LessonReading, ReadingDialog, ChapterReading} = await import('../app/screens/lesson-reading.tsx');
const {focusReadingSection, ReadingContents} = await import('../app/screens/lesson-article.tsx');
// Run PathReading with the same hook harness as useModal, without changing the shared loader.
const hooks = new URL('./fixtures/lesson-hook-harness.mjs', import.meta.url);
register('data:text/javascript,' + encodeURIComponent(`
  export function resolve(name, context, next) {
    if (name === 'react' && context.parentURL?.endsWith('/screens/PathPage.tsx')) {
      return next('${hooks.href}', context);
    }
    return next(name, context);
  }
`), import.meta.url);
const {withReading, PathReading} = await import('../app/screens/PathPage.tsx');
const {RomanianMap} = await import('../app/screens/ReferencePage.tsx');
const {GrammarSource} = await import('../app/screens/reference-text.tsx');

test('Оглавление ведёт к уникальным разделам, таблицам и примерам с озвучкой', () => {
  const chapter = deepChapters.find(item => item.forms.length && item.examples.length)!;
  const reader = LessonReading({chapter, visuals: [], sources: {}, onClose() {}});
  assert.equal(reader.type, ReadingDialog);
  const html = renderToStaticMarkup(reader.props.children);
  const links = [...html.matchAll(/aria-controls="(textbook-[^"]+)"/g)].map(match => match[1]);
  const ids = [...html.matchAll(/id="(textbook-[^"]+)"/g)].map(match => match[1]);
  assert.doesNotMatch(html, /href="#textbook-/);
  assert.deepEqual(links, ids);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.includes('textbook-forms'));
  assert.ok(ids.includes('textbook-examples'));
  assert.match(html, /Послушать/);
  assert.match(html, /<table>/);
});

test('Ctrl+клик по оглавлению переводит фокус внутри текущего диалога', t => {
  const focus = t.mock.fn();
  const scrollIntoView = t.mock.fn();
  const dialog = {querySelectorAll: () => [{id: 'textbook-examples', focus, scrollIntoView}]};
  const contents = ReadingContents({items: [{key: 'examples', title: 'Примеры'}]});
  const button = contents.props.children[1].props.children[0].props.children;
  assert.equal(button.type, 'button');
  button.props.onClick({ctrlKey: true, currentTarget: {closest: (selector: string) => {
    assert.equal(selector, 'dialog');
    return dialog;
  }}});
  assert.equal(focus.mock.callCount(), 1);
  assert.equal(scrollIntoView.mock.callCount(), 1);
});

test('Из поиска открывается нужный раздел по ID без запуска урока', () => {
  const request = ChapterReading({id: 'G.A2.09~textbook-formation', navigate: assert.fail, onClose() {}});
  assert.equal(request.props.id, 'G.A2.09');
  assert.equal(request.props.sectionKey, 'textbook-formation');
  const focus = test.mock.fn();
  const scrollIntoView = test.mock.fn();
  const root = {querySelectorAll: () => [{id: 'textbook-formation', focus, scrollIntoView}]} as unknown as HTMLElement;
  for (const key of ['formation', request.props.sectionKey, 'unknown']) focusReadingSection(root, key);
  assert.equal(focus.mock.callCount(), 2);
  assert.equal(scrollIntoView.mock.callCount(), 2);
});

test('Enter не передаётся уроку, Escape закрывает только чтение и возвращает фокус', t => {
  const opener = {isConnected: true, focus: t.mock.fn()};
  const previous = Object.getOwnPropertyDescriptors(globalThis);
  Object.assign(globalThis, {document: {activeElement: opener}, HTMLElement: Object});
  t.after(() => {
    for (const key of ['document', 'HTMLElement']) {
      if (previous[key]) Object.defineProperty(globalThis, key, previous[key]);
      else Reflect.deleteProperty(globalThis, key);
    }
  });
  const reader = mount();
  const onClose = t.mock.fn();
  const dialog = reader.render(ReadingDialog, {title: 'Глава', onClose, children: null});
  const native = {
    open: false,
    showModal() { this.open = true; },
    close() { this.open = false; },
  };
  dialog.props.ref.current = native;
  reader.commit();
  assert.ok(native.open);
  const event = {key: 'Enter', stopPropagation: t.mock.fn(), preventDefault: t.mock.fn()};
  dialog.props.onKeyDown(event);
  assert.equal(event.stopPropagation.mock.callCount(), 1);
  assert.equal(onClose.mock.callCount(), 0);
  assert.match(renderToStaticMarkup(dialog.props.children), /Вернуться к заданию/);
  dialog.props.onCancel(event);
  assert.equal(event.stopPropagation.mock.callCount(), 2);
  assert.equal(event.preventDefault.mock.callCount(), 1);
  assert.equal(onClose.mock.callCount(), 1);
  reader.unmount();
  assert.equal(native.open, false);
  assert.equal(opener.focus.mock.callCount(), 1);
});

test('Чтение в Пути сохраняет урок и отдельную строку текстов', () => {
  const chapter = {id: 'G.A1.01'} as PathChapter;
  const rows = ['lesson', 'reading'].map(key => ({key, title: key, actions: []}));
  const section: PathSection = {id: 'first', optional: false, level: 'A1', title: '', entries: [{chapter, rows}], end: []};
  const result = withReading(section).entries[0].rows;
  assert.deepEqual(result.map(row => row.key), ['lesson', 'explanation', 'reading']);
  assert.deepEqual(result[1].actions, [{title: 'Читать объяснение', page: 'reading', id: chapter.id}]);
  assert.equal(rows.length, 2);
});

test('Карта показывает перевод, звук и главу, ссылка на источник содержит примечание', () => {
  const topic = {title: 'Знакомство', body: ['Приветствие'], examples: [{ro: 'Salut!', ru: 'Привет!'}], chapterId: 'G.A1.01'};
  const html = renderToStaticMarkup(createElement(RomanianMap, {topics: [topic], read: assert.fail}));
  assert.match(html, /Послушать/);
  assert.match(html, /Привет!/);
  assert.match(html, /<button type="button" aria-controls="textbook-map-0"/);
  assert.doesNotMatch(html, /href="#textbook-/);
  assert.match(html, /Читать главу A1.01/);
  const source = {url: 'https://example.org/', title: 'Грамматика', note: 'Глава 2'};
  const link = renderToStaticMarkup(createElement(GrammarSource, {source}));
  assert.match(link, /href="https:\/\/example.org\/"/);
  assert.match(link, /Глава 2/);
});

test('Путь сохраняет диалог при отказе импорта и заново загружает модуль по кнопке', async t => {
  const view = mount();
  t.after(() => view.unmount());
  const readingModule = await import('../app/screens/lesson-reading.tsx');
  let calls = 0;
  const props = {
    id: 'G.A1.01', chapterTitles: new Map(), navigate: assert.fail, onClose: t.mock.fn(),
    load: async () => {
      if (++calls === 1) throw new TypeError('offline');
      return readingModule;
    },
  };
  const render = () => view.render(PathReading, props);
  assert.match(renderToStaticMarkup(render()), /Открываем объяснение/);
  view.commit();
  await Promise.resolve();
  const failed = render();
  assert.match(renderToStaticMarkup(failed), /role="alert".*Не удалось открыть объяснение/);
  const [back, error] = failed.props.children;
  assert.equal(back.props.onClick, props.onClose);
  error.props.children[1].props.onClick();
  assert.match(renderToStaticMarkup(render()), /Открываем объяснение/);
  view.commit();
  await Promise.resolve();
  const loaded = render();
  assert.equal(calls, 2);
  assert.equal(loaded.type, ChapterReading);
  assert.equal(loaded.props.id, props.id);
  assert.equal(loaded.props.onClose, props.onClose);
});

test('Встроенный обзор доступен сразу и использует контрастные цвета обеих тем', async () => {
  const {default: Guide} = await import('../app/components/GrammarSystemGuide.tsx');
  const html = renderToStaticMarkup(createElement(Guide, {embedded: true, navigate: assert.fail}));
  assert.match(html, /<article class="grammar-system">/);
  assert.match(html, /class="grammar-build-steps"/);
  assert.match(html, /role="region" aria-label="Род и форма слова" tabindex="0"/i);
  const css = readFileSync(new URL('../app/screens/lesson-reading.css', import.meta.url), 'utf8');
  assert.match(css, /\.rl-ds\.rl-reading \.grammar-system \{\s*color: var\(--rl-ds-ink\);\s*background: var\(--rl-ds-bg\)/);
  const tokens = readFileSync(new URL('../app/ds/tokens.css', import.meta.url), 'utf8');
  function luminance(hex: string) {
    const values = hex.match(/../g)!.map(pair => parseInt(pair, 16) / 255)
      .map(n => n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4);
    return .2126 * values[0] + .7152 * values[1] + .0722 * values[2];
  }
  const themes = tokens.split('}').filter(block => block.includes('--rl-ds-bg:'));
  assert.ok(themes.length >= 2);
  for (const theme of themes) {
    const colors = new Map([...theme.matchAll(/--rl-ds-([\w-]+):\s*#([\da-f]{6});/gi)]
      .map(([, name, hex]) => [name, luminance(hex)]));
    for (const fg of ['ink', 'ink-2', 'blue']) {
      for (const bg of ['bg', 'surface', ...(fg === 'ink' ? ['blue-soft'] : [])]) {
        const a = colors.get(fg)!, b = colors.get(bg)!;
        assert.ok((Math.max(a, b) + .05) / (Math.min(a, b) + .05) >= 4.5, fg + '/' + bg);
      }
    }
  }
});
