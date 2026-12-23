import assert from 'node:assert/strict';
import test from 'node:test';
import {createAccumulator, emptySnapshot, validateEvent, type GradingCatalog} from '../lib/course/record-engine.ts';
import {newWordSchedules, savedWordsPerDay} from '../lib/course/phrase-schedules.ts';
import {wordSource} from '../lib/course/review-queue.ts';
import type {LearningEvent, Snapshot} from '../lib/course/types.ts';
import {wordAliases} from '../lib/course/lesson-words.ts';
import {wordTurn} from '../lib/course/word-schedules.ts';
import {collectCards, filterCards} from '../lib/course/cards.ts';
import {dictionaryDeadlines} from '../lib/course/view-data/dictionary.ts';

const ids = Array.from({length: 12}, (_, index) => 'saved' + index);
const catalog = {wordIds: new Set(ids)};
const day = 86_400_000;
const start = Date.parse('2026-01-10T17:00:00.000Z');
const iso = (at: number) => new Date(at).toISOString();
/** The start of a Bucharest study day, counted from the day of `start`. */
const midnight = (days: number) => Date.parse('2026-01-09T22:00:00.000Z') + days * day;
/** An evening answer rests for eight hours, so the next day opens at three in the morning. */
const nextMorning = start + 8 * 3_600_000;
const history = (wordReviews: Snapshot['wordReviews']) => ({wordReviews, wordAttempts: {}});
const keys = (snapshot: Snapshot, now: number) => wordSource.items(snapshot, now, catalog).map(item => item.key);

function learner() {
  const grading = {
    exercises: new Map(), lessonIds: new Set(), missions: new Map(), lessonExercises: new Map(), endingCards: new Map(),
    transferPrompt: () => undefined, wordIds: catalog.wordIds,
    wordRecall: new Map(ids.map(id => [id, {answers: ['cuvânt']}])),
  } as unknown as GradingCatalog;
  const {snapshot, append} = createAccumulator(grading, []);
  let count = 0;
  function send(type: LearningEvent['type'], at: number, payload: LearningEvent['payload']) {
    const event = validateEvent({id: 'e' + ++count, type, at: iso(at), payload}, grading, snapshot);
    append(event);
    return event;
  }
  return {
    snapshot, send,
    recognize: (id: string, at: number, recalled = true) => {
      const event = send('wordReview', at, {wordId: id, mode: 'recognition', recalled});
      send('wordExposure', at + 1, {wordId: id, mode: 'recall'});
      return event;
    },
    write: (id: string, at: number, answer = 'cuvânt') => {
      const event = send('wordReview', at, {wordId: id, mode: 'recall', answer});
      send('wordExposure', at + 1, {wordId: id, mode: 'recall'});
      return event;
    },
  };
}

test('a saved word enters review the day after its translation was shown', () => {
  const {snapshot, send} = learner();
  send('wordExposure', start, {wordId: 'saved0', mode: 'recognition'});
  send('wordExposure', start, {wordId: 'saved0', mode: 'recall'});
  send('word', start, {wordId: 'saved0', saved: true});
  assert.deepEqual(keys(snapshot, nextMorning - 1), []);
  assert.equal(newWordSchedules(snapshot, catalog, start).nextDue, nextMorning);
  assert.equal(newWordSchedules(snapshot, catalog, nextMorning - 1).nextDue, nextMorning);
  assert.deepEqual(keys(snapshot, nextMorning), ['word:saved0:recognition']);
  const [preview] = newWordSchedules(snapshot, catalog, start, true).items;
  assert.equal(preview.due, iso(nextMorning));
  send('word', start + day, {wordId: 'saved0', saved: false});
  assert.deepEqual(keys(snapshot, start + day), []);
});

test('the first answer about a saved word is independent and starts the usual intervals', () => {
  const {snapshot, send, recognize} = learner();
  send('wordExposure', start, {wordId: 'saved0', mode: 'recognition'});
  send('word', start, {wordId: 'saved0', saved: true});
  assert.equal(recognize('saved0', start + day).payload.assisted, false);
  assert.deepEqual(keys(snapshot, start + day), []);
  assert.deepEqual(keys(snapshot, start + 2 * day), ['word:saved0:recognition']);
});

test('five saved words a day, the rest keep their order for the next days', () => {
  const {snapshot, send, recognize} = learner();
  for (const id of ids) send('word', start, {wordId: id, saved: true});
  const shown = (now: number) => wordSource.items(snapshot, now, catalog).map(item => item.refId);
  assert.deepEqual(shown(start), ids.slice(0, savedWordsPerDay));
  recognize('saved0', start);
  recognize('saved1', start);
  assert.deepEqual(shown(start + 60_000), ids.slice(2, 5));
  // The two answers used today's places, so nothing is pulled in from tomorrow.
  const midnight = Date.parse('2026-01-10T22:00:00.000Z');
  assert.equal(newWordSchedules(snapshot, catalog, start + 60_000).nextDue, midnight);
  assert.deepEqual(shown(midnight), ids.slice(2, 7));
  const preview = newWordSchedules(snapshot, catalog, start + 60_000, true).items;
  assert.deepEqual(preview.map(item => item.id), ids.slice(2));
  assert.deepEqual(preview.slice(3).map(item => item.due), [
    ...Array(5).fill(iso(midnight)), ...Array(2).fill(iso(midnight + day)),
  ]);
});

test('words saved before translations were recorded are not pushed back by newer ones', () => {
  const {snapshot, send, recognize} = learner();
  const [fresh, old] = [ids.slice(0, 5), ids.slice(5)];
  for (const id of old) send('word', start - 10 * day, {wordId: id, saved: true});
  for (const id of fresh) {
    send('wordExposure', start - 2 * day, {wordId: id, mode: 'recognition'});
    send('word', start - 2 * day, {wordId: id, saved: true});
  }
  const shown = (now: number) => wordSource.items(snapshot, now, catalog).map(item => item.refId);
  assert.deepEqual(shown(start), old.slice(0, savedWordsPerDay));
  for (const id of old.slice(0, savedWordsPerDay)) recognize(id, start);
  const next = newWordSchedules(snapshot, catalog, start + day - 60_000).items.map(item => item.id);
  assert.deepEqual(next, [...old.slice(savedWordsPerDay), ...fresh].slice(0, savedWordsPerDay));
});

test('own cards are reviewed while they exist, unknown words and course phrases are left to their lessons', () => {
  const snapshot = emptySnapshot();
  snapshot.savedWords = ['custom.a', 'custom.deleted', 'unknown', 'phrase.A0.1', 'saved0'];
  snapshot.customCards = {
    'custom.a': {id: 'custom.a', ro: 'merg', ru: 'иду', example: '', deleted: false},
    'custom.deleted': {id: 'custom.deleted', ro: 'vin', ru: 'вино', example: '', deleted: true},
  };
  const known = {wordIds: new Set([...ids, 'phrase.A0.1'])};
  assert.deepEqual(wordSource.items(snapshot, start, known).map(item => item.key),
    ['word:custom.a:recognition', 'word:saved0:recognition']);
});

test('the third card of a word asks to write it, without a hint from the other direction', () => {
  const {snapshot, recognize, write} = learner();
  recognize('saved0', start);
  recognize('saved0', start + day);
  assert.deepEqual(keys(snapshot, midnight(4) - 1), []);
  assert.deepEqual(keys(snapshot, midnight(4)), ['word:saved0:recall']);
  assert.equal(wordSource.items(snapshot, start + 4 * day, catalog)[0].estSeconds, 15);

  let on = 4;
  // Recognition has already covered the steps of 1 and 3 days.
  for (const days of [7, 14, 30]) {
    // Every time an hour earlier than the last one: the card is ready anyway.
    const at = start + on * day - days * 600_000;
    assert.deepEqual(keys(snapshot, at), ['word:saved0:recall']);
    assert.equal(write('saved0', at).payload.assisted, false);
    on += days;
    assert.deepEqual(keys(snapshot, midnight(on) - 1), []);
    assert.deepEqual(keys(snapshot, midnight(on)), ['word:saved0:recall']);
  }
  assert.equal(snapshot.wordReviews['saved0:recall'].streak, 3);
});

test('a wrong written answer returns the same day as writing', () => {
  const {snapshot, recognize, write} = learner();
  recognize('saved0', start);
  recognize('saved0', start + day);
  const at = start + 4 * day;
  write('saved0', at, 'altceva');
  assert.deepEqual(keys(snapshot, at + 1), ['word:saved0:recall']);
  assert.equal(write('saved0', at + 60_000).payload.assisted, true);
  assert.deepEqual(keys(snapshot, at + 60_000), []);
  let on = 5;
  assert.deepEqual(keys(snapshot, at + 59_999 + 8 * 3_600_000), []);
  assert.deepEqual(keys(snapshot, at + 60_000 + 8 * 3_600_000), ['word:saved0:recall']);
  for (const days of [3, 7, 14]) {
    const next = start + on * day;
    assert.deepEqual(keys(snapshot, next), ['word:saved0:recall']);
    assert.equal(write('saved0', next).payload.assisted, false);
    on += days;
    assert.deepEqual(keys(snapshot, midnight(on) - 1), []);
    assert.deepEqual(keys(snapshot, midnight(on)), ['word:saved0:recall']);
  }
});

test('an early right answer does not bring the next written card closer', () => {
  const {snapshot, recognize, write} = learner();
  recognize('saved0', start);
  recognize('saved0', start + day);
  write('saved0', start + 4 * day);
  write('saved0', start + 11 * day);
  const due = () => Date.parse(wordTurn('saved0', snapshot)!.due);
  assert.equal(due(), midnight(25));
  assert.equal(write('saved0', start + 13 * day).payload.assisted, false);
  assert.equal(due(), midnight(25));
});

test('the due deck shows the same cards as the review queue', () => {
  const {snapshot, recognize, write} = learner();
  const words = ids.map(id => ({id, word: id, ru: 'слово', forms: '', examples: [], moduleId: 'A1.1'}));
  const cards = collectCards(words, {});
  const deck = (mode: 'recognition' | 'recall', now: number) =>
    filterCards(cards, snapshot, {deck: 'due', level: 'all', topic: 'all', query: '', mode}, now).map(({id}) => `word:${id}:${mode}`);
  for (const id of ['saved0', 'saved1']) {
    recognize(id, start);
    recognize(id, start + day);
  }
  recognize('saved2', start + 2 * day);
  write('saved1', start + 4 * day);
  for (const now of [4, 5, 12, 60].map(days => start + days * day)) {
    assert.deepEqual([...deck('recognition', now), ...deck('recall', now)].sort(), keys(snapshot, now).sort());
  }
  assert.deepEqual(deck('recognition', start + 60 * day), ['word:saved2:recognition']);
});

test('a forgotten word goes back to recognition until it is known again', () => {
  const {snapshot, recognize, write} = learner();
  recognize('saved0', start);
  recognize('saved0', start + day);
  write('saved0', start + 4 * day, 'altceva');
  recognize('saved0', start + 6 * day, false);
  assert.deepEqual(keys(snapshot, start + 6 * day), ['word:saved0:recognition']);
});

test('after recognition catches up, an older written card waits until the shown translation stops helping', () => {
  const {snapshot, recognize, write} = learner();
  write('saved0', start, 'altceva');
  recognize('saved0', start);
  assert.deepEqual(keys(snapshot, start + day), ['word:saved0:recognition']);
  recognize('saved0', start + day);
  assert.deepEqual(keys(snapshot, nextMorning + day - 1), []);
  assert.deepEqual(keys(snapshot, nextMorning + day), ['word:saved0:recall']);
  assert.equal(write('saved0', nextMorning + day + 1).payload.assisted, false);
});

test('two right written answers make the recognition card unnecessary', () => {
  const state = (streak: number, at: number) => ({due: iso(at + day), streak, lastAt: iso(at), attempts: streak});
  const reviews = {'saved0:recall': state(2, start), 'saved0:recognition': state(0, start - day)};
  assert.equal(wordTurn('saved0', history(reviews))?.mode, 'recall');
});

test('own cards and a word written under a linked card stay on recognition', () => {
  const state = {due: iso(start), streak: 3, lastAt: iso(start - 7 * day), attempts: 3};
  assert.equal(wordTurn('custom.a', history({'custom.a:recognition': state}))?.mode, 'recognition');
  const [first, second] = wordAliases('A1.d2094');
  assert.equal(wordTurn(first, history({[first + ':recognition']: state}))?.mode, 'recall');
  assert.equal(wordTurn(first, history({[first + ':recognition']: state, [second + ':recall']: state}))?.mode, 'recognition');
});

test('the dictionary shows a date only for the direction that comes next', () => {
  const state = {due: iso(start), streak: 2, lastAt: iso(start - 3 * day), attempts: 2};
  assert.deepEqual(dictionaryDeadlines('saved0', history({'saved0:recognition': state})),
    {recognition: Infinity, recall: start, earliest: start});
  assert.deepEqual(dictionaryDeadlines('saved0', history({'saved0:recognition': {...state, streak: 1}})),
    {recognition: start, recall: Infinity, earliest: start});
});
