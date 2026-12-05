import assert from 'node:assert/strict';
import test from 'node:test';
import {
  altitudeShare, chapterProgressShare, constellation, greetingFor, planSegments, wordsOfDay,
} from '../lib/course/view-data/today-visuals.ts';

// Bucharest is UTC+2 in winter and UTC+3 in summer.
test('the greeting follows the Bucharest hour, with boundaries at 05:00, 12:00 and 18:00', () => {
  const at = (iso: string) => greetingFor(new Date(iso)).ro;
  assert.equal(at('2026-12-06T02:59:00Z'), 'Bună seara'); // 04:59
  assert.equal(at('2026-12-06T03:00:00Z'), 'Bună dimineața'); // 05:00
  assert.equal(at('2026-12-06T09:59:00Z'), 'Bună dimineața'); // 11:59
  assert.equal(at('2026-12-06T10:00:00Z'), 'Bună ziua'); // 12:00
  assert.equal(at('2026-12-06T15:59:00Z'), 'Bună ziua'); // 17:59
  assert.equal(at('2026-12-06T16:00:00Z'), 'Bună seara'); // 18:00
  assert.equal(at('2026-12-06T22:00:00Z'), 'Bună seara'); // 00:00
  assert.equal(at('2026-07-06T02:00:00Z'), 'Bună dimineața'); // 05:00 in summer time
  assert.equal(at('2026-07-06T01:59:00Z'), 'Bună seara'); // 04:59 in summer time
});

test('the greeting carries a Russian gloss', () => {
  assert.deepEqual(greetingFor(new Date('2026-12-06T03:00:00Z')), { ro: 'Bună dimineața', ru: 'Доброе утро' });
  assert.equal(greetingFor(new Date('2026-12-06T10:00:00Z')).ru, 'Добрый день');
  assert.equal(greetingFor(new Date('2026-12-06T16:00:00Z')).ru, 'Добрый вечер');
});

test('chapter progress counts the theory and each practice exercise', () => {
  assert.equal(chapterProgressShare({ theoryRead: false, practiceAnswered: 0, practiceTotal: 9 }), 0);
  assert.equal(chapterProgressShare({ theoryRead: true, practiceAnswered: 4, practiceTotal: 9 }), 0.5);
  assert.equal(chapterProgressShare({ theoryRead: true, practiceAnswered: 12, practiceTotal: 9 }), 1);
  assert.equal(chapterProgressShare({ theoryRead: false, practiceAnswered: 0, practiceTotal: 0 }), 0);
});

test('plan segments are proportional to minutes and mark the first unfinished item as current', () => {
  const segments = planSegments([
    { minutes: 2, done: true }, { minutes: 6, done: false }, { minutes: 2, done: false },
  ]);
  assert.deepEqual(segments.map(segment => segment.state), ['done', 'current', 'pending']);
  assert.deepEqual(segments.map(segment => segment.share), [0.2, 0.6, 0.2]);
  assert.ok(Math.abs(segments.reduce((sum, segment) => sum + segment.share, 0) - 1) < 1e-9);
});

test('a plan item without an estimate still gets a visible segment, and an empty plan gives none', () => {
  const [unknown, known] = planSegments([{ minutes: 0, done: false }, { minutes: 3, done: false }]);
  assert.equal(unknown.share, 0.25);
  assert.equal(known.share, 0.75);
  assert.deepEqual(planSegments([]), []);
  assert.deepEqual(planSegments([{ minutes: 5, done: true }]).map(segment => segment.state), ['done']);
});

test('the constellation links only adjacent days with practice', () => {
  const days = [true, true, false, true, true, true, false].map((active, index) => ({
    date: `2026-12-0${index + 1}`, active, current: index === 4,
  }));
  const { stars, links } = constellation(days);
  assert.equal(stars.length, 7);
  assert.deepEqual(links.map(link => [link.from, link.to]), [
    ['2026-12-01', '2026-12-02'], ['2026-12-04', '2026-12-05'], ['2026-12-05', '2026-12-06'],
  ]);
  assert.equal(stars[4].current, true);
  assert.ok(stars.every((star, index) => index === 0 || star.x > stars[index - 1].x));
  assert.deepEqual(constellation(days.map(day => ({ ...day, active: false }))).links, []);
});

test('the altitude is the honest share of consolidated chapters', () => {
  assert.equal(altitudeShare(0, 120), 0);
  assert.equal(altitudeShare(30, 120), 0.25);
  assert.equal(altitudeShare(500, 120), 1);
  assert.equal(altitudeShare(5, 0), 0);
});

test('words of the day are deterministic by date and skip incomplete entries', () => {
  const vocabulary = [
    { ro: 'pâine', ru: 'хлеб' }, { ro: 'apă', ru: 'вода' }, { ro: '', ru: 'пусто' },
    { ro: 'lapte', ru: '' }, { ro: 'casă', ru: 'дом' }, { ro: 'apă', ru: 'вода (повтор)' },
  ];
  const first = wordsOfDay(vocabulary, '2026-12-06');
  assert.deepEqual(wordsOfDay(vocabulary, '2026-12-06'), first);
  assert.equal(first.length, 2);
  assert.notEqual(first[0].ro, first[1].ro);
  assert.ok(first.every(word => ['pâine', 'apă', 'casă'].includes(word.ro)));
  const seen = new Set(Array.from({ length: 30 }, (_, day) => wordsOfDay(vocabulary, `2026-12-${String(day + 1).padStart(2, '0')}`)[0].ro));
  assert.ok(seen.size > 1, 'the pick changes from day to day');
});

test('words of the day cope with short, empty and missing vocabulary', () => {
  assert.deepEqual(wordsOfDay(undefined, '2026-12-06'), []);
  assert.deepEqual(wordsOfDay([], '2026-12-06'), []);
  assert.deepEqual(wordsOfDay([{ ro: 'apă', ru: 'вода' }], '2026-12-06'), [{ ro: 'apă', ru: 'вода' }]);
});

test('words of the day prefer short entries over whole sentences', () => {
  const vocabulary = [
    { ro: 'Când am ajuns, trenul plecase.', ru: 'Когда мы приехали, поезд ушёл.' },
    { ro: 'apă', ru: 'вода' },
    { ro: 'Apă', ru: 'вода' },
    { ro: 'pâine', ru: 'хлеб' },
  ];
  for (const date of ['2026-12-01', '2026-12-02', '2026-12-03']) {
    const words = wordsOfDay(vocabulary, date);
    assert.equal(words.length, 2);
    assert.ok(words.every(word => !word.ro.includes(',')));
  }
  assert.equal(wordsOfDay([{ ro: 'Nu terminasem raportul când ai sunat.', ru: 'x' }], '2026-12-01').length, 1);
});
