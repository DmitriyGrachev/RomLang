import assert from 'node:assert/strict';
import {register} from 'node:module';
import test from 'node:test';
import {createElement} from 'react';
import {renderToString} from 'react-dom/server';
import type {Learning} from '../app/components/useLearning';
import {deepChapters} from '../lib/course/deep.ts';
import {emptySnapshot} from '../lib/course/records.ts';

register('./fixtures/ds-jsx-loader.mjs', import.meta.url);
register('./fixtures/lesson-jsx-loader.mjs', import.meta.url);
const {default: LessonFlow, LessonRun} = await import('../app/screens/LessonFlow.tsx');
const chapter = deepChapters[0];

test('LessonFlow renders its loading shell and the loaded run renders the first card', () => {
  const learning: Learning = {
    accountScope: null, snapshot: emptySnapshot(), status: 'saved', error: '', hasPending: false,
    recoveryWarning: '', conflicts: [], send: () => { throw new Error('Rendering must never send events'); },
    whenQueued: async () => true, retry: async () => {}, restore: async () => {},
    receipts: async () => [], exportProgress: async () => ({events: [], conflicts: [], partial: false, partialReason: ''}),
    exportConflicts: () => {},
  };
  const loading = renderToString(createElement(LessonFlow, {chapterId: chapter.id, learning, navigate: () => {}}));
  assert.ok(loading.includes('Загружаем главу…'));
  const bundle = {chapter, sources: {}, visuals: [], coverage: {}};
  const lesson = renderToString(createElement(LessonRun, {bundle, learning, onClose: () => {}}));
  assert.ok(lesson.includes('A0 · Глава'));
  assert.ok(lesson.includes('Выйти из урока'));
  assert.ok(lesson.includes(chapter.sections[0].title));
  assert.ok(lesson.includes('Полное объяснение'));
  assert.ok(lesson.includes('Дальше'));
  assert.equal(lesson.match(/aria-label="Послушать"/g)?.length, 2);
});
