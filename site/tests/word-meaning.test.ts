import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {normalizeRomanianWord} from '../lib/course/glossary-match.ts';
import {createGlossaryMatcher} from '../lib/course/glossary-match.ts';
import {lookupRomanianWord, romanianGlossary, romanianTextSegments} from '../lib/course/romanian-glossary.ts';
import {shownMeaning, shownNote} from '../lib/course/word-meaning.ts';
import {tapSegments} from '../lib/course/word-tap.ts';

type Dialogue = {id: string; chapterId?: string; lines: {ro: string; ru: string}[]};
const dialogues: Dialogue[] = ['A0', 'A1', 'A2', 'topics'].flatMap(name =>
  JSON.parse(readFileSync(new URL(`../content/dialogues/${name}.json`, import.meta.url), 'utf8')));
const spoken = dialogues.flatMap(({id, chapterId, lines}) => lines.flatMap(line =>
  romanianTextSegments(line.ro, {chapterId}).filter(({text}) => /\p{L}/u.test(text)).map(word => ({...word, id, line: line.ro}))));

test('a repeated meaning is printed once and different meanings stay', () => {
  assert.equal(shownMeaning('где; куда — по контексту / где; куда (по глаголу) / где / где, куда'), 'где; куда — по контексту');
  assert.equal(shownMeaning('болит: Mă doare mâna — у меня болит рука / болит'), 'болит: Mă doare mâna — у меня болит рука');
  assert.equal(shownMeaning('я прихожу; они приходят; вино'), 'я прихожу; они приходят; вино');
  assert.equal(shownMeaning('нашёл/нашла'), 'нашёл/нашла');
  assert.equal(shownMeaning('вас (одного / многих; вежливо) / вас'), 'вас (одного / многих; вежливо)');
  assert.equal(shownMeaning('день'), 'день');
});

test('notes about the dictionary itself are hidden', () => {
  assert.equal(shownNote('Значение из учебного словаря курса. У слова могут быть другие значения в другом контексте.'), '');
  assert.equal(shownNote('Это форма словарного слова «a mânca». Здесь дано значение основы; лицо, число, время или падеж '
    + 'определяются по предложению. В словаре: mănânc, mănânci.'), 'В словаре: mănânc, mănânci.');
  assert.equal(shownNote('Женский род: o pernă.'), 'Женский род: o pernă.');
});

test('every word of the A0–A2 conversations has its own translation', () => {
  assert.ok(spoken.length > 4000);
  const letters = new Set(['n', 'b']);
  const missing = spoken.filter(({text, entry}) => !entry && !letters.has(text.toLowerCase()));
  assert.deepEqual(missing.map(({id, text}) => id + ' ' + text), []);
  // «tine» is not «ține»: without its own entry a word would borrow the translation of a lookalike.
  const borrowed = spoken.filter(({text, entry}) => entry && normalizeRomanianWord(entry.word) !== normalizeRomanianWord(text));
  assert.deepEqual(borrowed.map(({id, text, entry}) => `${id} ${text} → ${entry!.word}`), []);
});

test('the pop-up explains the words that used to be wrong', () => {
  const meanings = {
    uite: /^смотри; вот$/, tine: /^тебя/, mine: /^меня/, schimb: /меняю/, perfect: /^отлично/, roșii: /красные; помидоры/,
    data: /раз/, dată: /раз/, drept: /^прямо/, dor: /болят; тоска/, tricoul: /^футболка$/, fel: /способ/, hai: /^давай/,
    sa: /^его; её$/, par: /^кажутся/, suna: /^звонить/, dansul: /^танец$/, să: /^чтобы/,
  };
  for (const [word, meaning] of Object.entries(meanings)) {
    for (const chapterId of [undefined, 'G.A0.12', 'G.A2.13']) {
      const entry = lookupRomanianWord(word, chapterId);
      assert.equal(entry?.word, word);
      assert.match(entry.ru, meaning, word);
    }
  }
});

test('a tapped word shows a short meaning without service text', () => {
  const index = JSON.parse(readFileSync(new URL('../content/course-language-index.json', import.meta.url), 'utf8'));
  const matcher = createGlossaryMatcher(romanianGlossary, index);
  const words = dialogues.flatMap(({chapterId, lines}) => lines.flatMap(line =>
    tapSegments(matcher, line.ro, chapterId ?? '').flatMap(({word}) => word ?? [])));
  assert.ok(words.length > 4000);
  for (const {meaning, note, draft} of words) {
    assert.ok(meaning.length <= 170, draft.ro + ': ' + meaning);
    assert.doesNotMatch(meaning + note, /учебного словаря|значение основы|Значение основы/u, draft.ro);
  }
  const form = tapSegments(matcher, 'La opt mâncăm.', 'G.A0.12').find(({text}) => text === 'mâncăm')!.word!;
  assert.equal(form.meaning, 'Форма слова «a mânca» — есть; принимать пищу');
  assert.match(form.note, /^В словаре: /u);
});
