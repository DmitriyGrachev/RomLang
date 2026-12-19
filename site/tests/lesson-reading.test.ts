import assert from 'node:assert/strict';
import {register} from 'node:module';
import test from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {deepChapters} from '../lib/course/deep.ts';
import type {PathChapter, PathSection} from '../lib/course/view-data/path.ts';
import {mount} from './fixtures/lesson-hook-harness.mjs';

register('./fixtures/jsx-loader.mjs', import.meta.url, {data: {lessonInteractions: true}});
const {LessonReading, ReadingDialog, ChapterReading} = await import('../app/screens/lesson-reading.tsx');
const {focusReadingSection} = await import('../app/screens/lesson-article.tsx');
const {withReading} = await import('../app/screens/PathPage.tsx');
const {RomanianMap} = await import('../app/screens/ReferencePage.tsx');
const {GrammarSource} = await import('../app/screens/reference-text.tsx');

test('Оглавление ведёт к уникальным разделам, таблицам и примерам с озвучкой', () => {
  const chapter = deepChapters.find(item => item.forms.length && item.examples.length)!;
  const reader = LessonReading({chapter, visuals: [], sources: {}, onClose() {}});
  assert.equal(reader.type, ReadingDialog);
  const html = renderToStaticMarkup(reader.props.children);
  const links = [...html.matchAll(/href="#(textbook-[^"]+)"/g)].map(match => match[1]);
  const ids = [...html.matchAll(/id="(textbook-[^"]+)"/g)].map(match => match[1]);
  assert.deepEqual(links, ids);
  assert.equal(new Set(ids).size, ids.length);
  assert.ok(ids.includes('textbook-forms'));
  assert.ok(ids.includes('textbook-examples'));
  assert.match(html, /Послушать/);
  assert.match(html, /<table>/);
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
  const section: PathSection = {id: 'first', level: 'A1', title: '', entries: [{chapter, rows}], end: []};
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
  assert.match(html, /Читать главу A1.01/);
  const source = {url: 'https://example.org/', title: 'Грамматика', note: 'Глава 2'};
  const link = renderToStaticMarkup(createElement(GrammarSource, {source}));
  assert.match(link, /href="https:\/\/example.org\/"/);
  assert.match(link, /Глава 2/);
});
