import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {reduceEvents} from '../lib/course/records.ts';
import {catalog} from '../lib/course/data.ts';
import {lessonWordIds, wordAliases} from '../lib/course/lesson-words.ts';
import lessonWords from '../lib/course/lesson-word-index.json' with {type: 'json'};
import {planSkips, skipPlanStep} from '../lib/course/reading-place.ts';
import {scheduleWordPractice} from '../lib/course/word-memory.ts';
import {wordTurns} from '../lib/course/word-schedules.ts';
import {
  answerCard, nextWordSet, startedWords, wordSetAnswer, wordSetFinishedToday, wordSetRound, wordSets, wordSetStages,
  wordSetTotal, wordsMetToday, type WordSet,
} from '../lib/course/word-sets.ts';
import type {LearningEvent, Snapshot} from '../lib/course/types.ts';
import {navPage} from '../app/shell/routing.ts';
import {pictureError, validateWordSets} from '../scripts/validate-word-sets.mjs';

const at = '2026-12-23T10:00:00.000Z';
const now = Date.parse(at);
const [first, second] = wordSets;

function profile(answers: Record<string, string> = {}): Snapshot {
  const snapshot = {savedWords: [], wordReviews: {}, wordAttempts: {}, customCards: {}} as unknown as Snapshot;
  for (const [id, time] of Object.entries(answers)) {
    snapshot.wordReviews[id + ':recognition'] = scheduleWordPractice(undefined, true, true, time, true);
  }
  return snapshot;
}
const all = (set: WordSet, time = at) => Object.fromEntries(set.words.map(id => [id, time]));

test('Word sets: about 1200 words, every one can be reviewed and written', () => {
  assert.ok(wordSets.length >= 100);
  assert.ok(wordSetTotal >= 1200);
  assert.equal(new Set(wordSets.flatMap(set => set.words)).size, wordSetTotal);
  for (const id of wordSets.flatMap(set => set.words)) {
    assert.ok(catalog.wordIds.has(id), id);
    assert.ok(catalog.wordRecall?.get(id)?.answers.length, id);
  }
  const stages = wordSetStages();
  assert.equal(stages[0].from, 1);
  assert.equal(stages.at(-1)!.to, wordSetTotal);
  assert.deepEqual(stages.flatMap(stage => stage.sets), wordSets);
  assert.ok(stages.every((stage, i) => !i || stage.from === stages[i - 1].to + 1));
});

test('Word sets: a card marked «Ещё учу» returns after three others, a known one leaves', () => {
  assert.deepEqual(answerCard(['a', 'b', 'c', 'd', 'e'], false), ['b', 'c', 'd', 'a', 'e']);
  assert.deepEqual(answerCard(['a', 'b'], false), ['b', 'a']);
  assert.deepEqual(answerCard(['a'], false), ['a']);
  assert.deepEqual(answerCard(['a', 'b'], true), ['b']);
  assert.deepEqual(answerCard(['a'], true), []);
  assert.deepEqual(answerCard([], false), []);
});

test('Word sets: a word answered under another dictionary card counts as started', () => {
  const id = wordSets.flatMap(set => set.words).find(word => wordAliases(word).length > 1)!;
  const set = wordSets.find(item => item.words.includes(id))!;
  const other = wordAliases(id).find(item => item !== id)!;
  const snapshot = profile({[other]: at});
  assert.deepEqual(startedWords(snapshot, set), [id]);
  assert.equal(wordSetRound(snapshot, set).includes(id), false);
  assert.equal(wordSetAnswer(snapshot, id, false, false, now)?.wordId, other, 'Repeats stay on the card with the history');
  assert.equal(wordSetAnswer(profile(), id, false, false, now)?.wordId, id);
});

test('Word sets: the next set, the finished one and going through a set again', () => {
  assert.equal(nextWordSet(profile())?.id, first.id);
  assert.deepEqual(wordSetRound(profile(), first), first.words);
  const done = profile(all(first));
  assert.equal(nextWordSet(done)?.id, second.id);
  assert.deepEqual(wordSetRound(done, first), first.words);
  assert.equal(wordSetFinishedToday(done, now)?.id, first.id);
  assert.equal(wordSetFinishedToday(done, now + 86_400_000), undefined);
  const yesterday = profile(all(first, '2026-12-22T10:00:00.000Z'));
  assert.equal(wordSetFinishedToday(yesterday, now), undefined);
  assert.equal(nextWordSet(profile(Object.assign({}, ...wordSets.map(set => all(set))))), undefined);
});

test('Word sets: a shown translation is a hint, a remembered one is not', () => {
  const [id] = first.words;
  assert.deepEqual(wordSetAnswer(profile(), id, true, false, now), {wordId: id, mode: 'recognition', recalled: true, assisted: true});
  assert.deepEqual(wordSetAnswer(profile(), id, true, true, now), {wordId: id, mode: 'recognition', recalled: true, assisted: false});
  assert.deepEqual(wordSetAnswer(profile(), id, false, true, now), {wordId: id, mode: 'recognition', recalled: false, assisted: true});
});

test('Word sets: going through a set again keeps an earned interval', () => {
  const [id] = first.words;
  const snapshot = profile();
  snapshot.wordReviews[id + ':recognition'] = {...scheduleWordPractice(undefined, true, false, at, true), streak: 1};
  assert.equal(wordSetAnswer(snapshot, id, true, false, now), undefined);
  assert.equal(wordSetAnswer(snapshot, id, false, false, now)?.recalled, false);
  assert.equal(wordSetAnswer(snapshot, id, true, true, now)?.assisted, false);
});

test('Word sets: a translation shown a minute ago is still a hint', () => {
  const [id] = first.words;
  const answered = (correct: boolean, assisted: boolean, time = at) => {
    const snapshot = profile();
    snapshot.wordAttempts[id] = [{mode: 'recognition', correct, assisted, at: time}] as unknown as typeof snapshot.wordAttempts[string];
    snapshot.wordReviews[id + ':recognition'] = scheduleWordPractice(undefined, correct, assisted, time, true);
    return snapshot;
  };
  assert.equal(wordSetAnswer(answered(false, true), id, true, true, now)?.assisted, true, 'After «Ещё учу»');
  assert.equal(wordSetAnswer(answered(false, false), id, true, true, now)?.assisted, true, 'After a mistake in review');
  assert.equal(wordSetAnswer(answered(false, true, '2026-12-20T10:00:00.000Z'), id, true, true, now)?.assisted, false);
});

test('Word sets: a word that is already written keeps its writing date', () => {
  const [id] = first.words;
  const snapshot = profile();
  const known = {...scheduleWordPractice(undefined, true, false, '2026-12-01T10:00:00.000Z', true), streak: 2};
  snapshot.wordReviews[id + ':recognition'] = known;
  assert.equal(wordSetAnswer(snapshot, id, true, true, now), undefined);
  assert.equal(wordSetAnswer(snapshot, id, false, false, now)?.mode, 'recognition', 'Nothing was written yet');
  snapshot.wordReviews[id + ':recall'] = {...known, due: '2027-01-20T22:00:00.000Z'};
  assert.equal(wordSetAnswer(snapshot, id, true, true, now), undefined);
  assert.deepEqual(wordSetAnswer(snapshot, id, false, false, now), {wordId: id, mode: 'recall', answer: '', assisted: true});
});

test('Word sets: a set finished over two days is done today, words of lessons and saved words are repetitions', () => {
  const attempt = (time: string) => [{mode: 'recognition', correct: true, assisted: true, at: time}] as unknown as ReturnType<typeof profile>['wordAttempts'][string];
  const snapshot = profile();
  first.words.forEach((id, i) => { snapshot.wordAttempts[id] = attempt(i < 7 ? '2026-12-22T10:00:00.000Z' : at); });
  const met = wordsMetToday(snapshot, now, new Map());
  assert.deepEqual([...met].sort(), first.words.slice(7).sort());
  assert.equal(wordSetFinishedToday(snapshot, now), undefined, 'The last words could have come from review');
  assert.equal(wordSetFinishedToday(snapshot, now, met)?.id, first.id);
  snapshot.savedWords = [first.words[7]];
  assert.equal(wordsMetToday(snapshot, now, new Map()).has(first.words[7]), false);
  const lesson = Object.keys(lessonWords).find(key => lessonWordIds(key).includes(first.words[8]));
  if (lesson) {
    assert.equal(wordsMetToday(snapshot, now, new Map([[lesson, now - 86_400_000]])).has(first.words[8]), false);
    assert.equal(wordsMetToday(snapshot, now, new Map([[lesson, now]])).has(first.words[8]), true);
  }
});

test('Word sets: a word kept in another form is linked with it, a word with another meaning is not', () => {
  assert.deepEqual(wordAliases('LX.A1.7266'), wordAliases('A2.d2024'), 'mașină, mașina');
  assert.ok(wordAliases('A2.d2024').includes('LX.A1.7266'));
  assert.equal(wordAliases('LX.A1.7264').includes('ACA.B1.03.w10'), false, 'a vedea, a se vedea');
  assert.equal(wordAliases('A1.d2010').includes('B1.d086'), false, 'dată, date');
});

test('Word sets: answers go to the journal and the words come to review tomorrow', () => {
  const [id, missed] = first.words;
  const events = [wordSetAnswer(profile(), id, true, false, now)!, wordSetAnswer(profile(), missed, false, false, now)!]
    .map((payload, i) => ({id: 'e' + i, type: 'wordReview', at, payload: {...payload, rules: 13}}) as unknown as LearningEvent);
  const snapshot = reduceEvents(events, catalog);
  const turns = new Map(wordTurns(snapshot, catalog.wordIds).map(turn => [turn.id, turn]));
  assert.equal(turns.get(id)?.mode, 'recognition');
  assert.equal(turns.get(id)?.due, '2026-12-23T22:00:00.000Z', 'Midnight in Bucharest');
  assert.equal(turns.get(missed)?.due, at, 'A missed word is due at once');
});

test('Word sets: putting a set off lasts one day', () => {
  const values = new Map<string, string>();
  const store = {getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => void values.set(key, value)};
  skipPlanStep('u', 'G.A1.02', store, null);
  skipPlanStep('u', 'WS.2026-12-22', store, null);
  skipPlanStep('u', 'WS.2026-12-23', store, null);
  assert.deepEqual([...planSkips('u', store, null)], ['G.A1.02', 'WS.2026-12-23']);
});

test('Word sets: pictures must be visible on Windows', () => {
  assert.equal(pictureError('🍎'), undefined);
  assert.equal(pictureError('1️⃣2️⃣'), undefined);
  assert.equal(pictureError('👨‍👩‍👧‍👦👈'), undefined);
  for (const picture of ['', 'A', '🇷🇴', '🫳', '🍎🍎🍎', '🍎 🍎', undefined]) assert.ok(pictureError(picture), String(picture));
});

test('Word sets: the validator finds repeats, unknown words and equal translations', () => {
  const word = (id: string, ru: string) => ({id, word: 'cuvânt', ru, examples: [{ro: 'Un cuvânt.', ru: 'Слово.'}]});
  const dictionary = new Map(Array.from({length: 11}, (_, i) => ['w' + i, word('w' + i, 'слово ' + String.fromCharCode(1072 + i))]));
  const words = Object.fromEntries([...dictionary.keys()].map(id => [id, '🍎']));
  const check = (sets: unknown) => validateWordSets(sets, dictionary).join('\n');
  assert.equal(check([{id: 'WS.001', title: 'Набор', words}]), '');
  assert.match(check([{id: 'WS.002', title: 'Набор', words}]), /нужен ID WS\.001/);
  assert.match(check([{id: 'WS.001', title: 'Набор', words: {...words, x: '🍎'}}]), /нет в словаре/);
  assert.match(check([{id: 'WS.001', title: 'Раз', words}, {id: 'WS.002', title: 'Два', words}]), /слово уже есть в наборе WS\.001/);
  dictionary.set('w1', word('w1', 'слово а'));
  assert.match(check([{id: 'WS.001', title: 'Набор', words}]), /перевод как у/);
});

test('Word sets: the page belongs to the dictionary and asks a guest to sign in first', () => {
  assert.equal(navPage('sets'), 'dictionary');
  const screen = readFileSync(new URL('../app/screens/WordSets.tsx', import.meta.url), 'utf8');
  assert.match(screen.split('if (!learning.hasSnapshot)')[0], /chatGPTSignInPath\('\/' \+ pageHref\('sets', id\)\)/);
});
