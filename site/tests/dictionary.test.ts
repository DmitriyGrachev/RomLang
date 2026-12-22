import assert from 'node:assert/strict';
import test from 'node:test';
import type { Snapshot, WordEntry } from '../lib/course/types.ts';
import {
  collectDictionaryRows, dictionaryDeadlines, dictionaryDueLabel, dictionaryFacets, filterDictionaryRows,
} from '../lib/course/view-data/dictionary.ts';

const word: WordEntry = {
  id: 'B1.w1', word: 'Învățăm și cântăm', ru: 'Учимся и поём', en: 'We learn and sing',
  stress: '', pos: '', forms: '', examples: [], productive: 'În fiecare zi',
  lessonId: 'B1.lesson1', moduleId: 'B1.module1',
};
const customCards = {
  'custom.live': { id: 'custom.live', ro: 'acasă', ru: 'дома', example: 'Sunt acasă.', deleted: false },
  'custom.deleted': { id: 'custom.deleted', ro: 'mâine', ru: 'завтра', example: '', deleted: true },
};
const now = Date.parse('2026-03-28T21:59:00Z');
const review = (due: string) => ({ due, lastAt: due, attempts: 1, streak: 1 });
const rows = collectDictionaryRows([word], customCards);
const snapshot: Pick<Snapshot, 'savedWords' | 'wordReviews' | 'wordAttempts'> = {
  savedWords: ['custom.live'],
  wordAttempts: {},
  wordReviews: { [word.id + ':recall']: review('2026-03-28T20:00:00Z') },
};

test('dictionary search folds Romanian accents, cedillas and case across RO, RU, EN and productive phrases', () => {
  for (const query of ['INVATAM SI CANTAM', 'ÎNVĂŢĂM ŞI CÂNTĂM', 'УЧИМСЯ И ПОЕМ', 'LEARN AND SING', 'in fiecare zi']) {
    assert.deepEqual(filterDictionaryRows(rows, snapshot, { query, filter: 'all' }, now).map(row => row.id), [word.id], query);
  }
});

test('dictionary filters combine search, bookmarks, custom cards, due reviews and module scope', () => {
  const ids = (filter: 'all' | 'saved' | 'custom' | 'due', query = '', moduleId?: string) =>
    filterDictionaryRows(rows, snapshot, { query, filter, moduleId }, now).map(row => row.id);
  assert.deepEqual(ids('all'), [word.id, 'custom.live']);
  assert.deepEqual(ids('saved', 'ACASA'), ['custom.live']);
  assert.deepEqual(ids('saved', 'cântăm'), []);
  assert.deepEqual(ids('custom'), ['custom.live']);
  assert.deepEqual(ids('due'), [word.id]);
  assert.deepEqual(ids('all', '', word.moduleId), [word.id]);
  const future = { ...snapshot, wordReviews: { [word.id + ':recall']: review('2026-03-28T21:59:01Z') } };
  assert.deepEqual(filterDictionaryRows(rows, future, { query: '', filter: 'due' }, now), []);
});

test('dictionary includes active custom cards with their examples and excludes deleted cards', () => {
  assert.deepEqual(rows.filter(row => row.custom), [{
    id: 'custom.live', word: 'acasă', ru: 'дома', examples: [{ ro: 'Sunt acasă.', ru: '' }], custom: true,
  }]);
});

test('dictionary counts a cross-shard A0 word by its level and combines theme with search and bookmarks', () => {
  const catalog = collectDictionaryRows([
    { ...word, id: 'LX.A0.0001', word: 'casă', level: 'A0', moduleId: 'A1.LX.home', theme: 'home' },
    { ...word, id: 'LX.A1.0001', word: 'casă', level: 'A1', moduleId: 'A1.LX.home', theme: 'home' },
    { ...word, id: 'LX.A0.0002', word: 'casă', level: 'A0', moduleId: 'A1.LX.family', theme: 'family' },
    { ...word, id: 'LX.A0.0003', word: 'casă', level: 'A0', moduleId: 'A1.LX.home', theme: 'home' },
  ], {});
  const filtered = filterDictionaryRows(catalog, {
    ...snapshot, savedWords: catalog.slice(0, 3).map(row => row.id),
  }, { query: 'CASA', filter: 'saved' }, now);
  const facets = dictionaryFacets(filtered, 'A0', 'home');
  assert.deepEqual(facets.matches.map(row => row.id), ['LX.A0.0001']);
  assert.deepEqual([...facets.levels], [['A0', 1], ['A1', 1]]);
  assert.deepEqual([...facets.themes], [['home', 1], ['family', 1]]);
});

test('dictionary labels nearest deadlines using Bucharest days across midnight and DST', () => {
  const label = (due: string) => dictionaryDueLabel(Date.parse(due), now);
  assert.equal(dictionaryDueLabel(dictionaryDeadlines(word.id, { wordReviews: {}, wordAttempts: {} }).earliest, now), '—');
  assert.equal(label('2026-03-28T21:59:00Z'), 'сейчас');
  assert.equal(label('2026-03-28T22:00:00Z'), 'завтра');
  assert.equal(label('2026-03-29T21:00:00Z'), 'через 2 дн.');
  assert.match(label('2026-04-12T21:00:00Z'), /13 апр\. 2026/);
  assert.match(dictionaryDueLabel(now + 1000, now), /28 мар\. 2026/);

  const recognition = '2026-04-12T21:00:00Z';
  const recall = '2026-03-28T22:00:00Z';
  const due = (streak: number) => dictionaryDeadlines(word.id, { wordAttempts: {}, wordReviews: {
    [word.id + ':recognition']: { ...review(recognition), lastAt: '2026-03-27T10:00:00Z', streak },
    [word.id + ':recall']: { ...review(recall), lastAt: recall, streak: 0 },
  } });
  // Only the direction that comes next has a date: first the translation, then writing.
  assert.deepEqual(due(1), { recognition: Date.parse(recognition), recall: Infinity, earliest: Date.parse(recognition) });
  assert.match(dictionaryDueLabel(due(1).earliest, now), /13 апр\. 2026/);
  assert.deepEqual(due(2), { recognition: Infinity, recall: Date.parse(recall), earliest: Date.parse(recall) });
  assert.equal(dictionaryDueLabel(due(2).earliest, now), 'завтра');
  assert.equal(dictionaryDeadlines(word.id, snapshot).earliest, Date.parse(snapshot.wordReviews[word.id + ':recall'].due));
});
