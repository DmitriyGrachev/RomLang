import assert from 'node:assert/strict';
import test from 'node:test';
import { createGlossaryMatcher } from '../lib/course/glossary-match.ts';
import { createAccumulator, reduceEvents, validateEvent, type GradingCatalog } from '../lib/course/record-engine.ts';
import type { LearningEvent } from '../lib/course/types.ts';
import { exposeTapWord, personalFirst, saveTapWord, tapCardId, tapGroups, tapPanelPosition, tapSegments } from '../lib/course/word-tap.ts';

const matcher = createGlossaryMatcher([
  { word: 'doriți', ru: 'желаете', note: 'Doriți o pungă?' },
  { word: 'pungă', ru: 'пакет', note: '' },
  { word: 's-a', ru: 'часть фразы', note: '' },
], {
  words: [{ word: 'azi', ru: 'сегодня', note: '', scope: 'G.A1.01', source: 'test' }],
  phrases: [{ word: 'Doriți o pungă?', ru: 'Вам пакет?', note: '', source: 'test' }],
});
const word = tapSegments(matcher, 'Doriți o pungă?', 'G.A1.01')[4].word!;
const catalog: GradingCatalog = {
  exercises: new Map(), lessonIds: new Set(), wordIds: new Set(['w1', 'w2']),
  missions: new Map(), lessonExercises: new Map(), endingCards: new Map(), transferPrompt: () => undefined,
};
function session() {
  const { snapshot, append } = createAccumulator(catalog);
  function send(type: LearningEvent['type'], payload: LearningEvent['payload']) {
    const event = { type, payload, at: '2026-01-01T10:00:00.000Z', id: 'tap.' + snapshot.events.length };
    append(validateEvent(event, catalog, snapshot));
  }
  return { snapshot, send };
}

test('mask covers answer variants, hyphenated parts, notes and examples without altering visible text', () => {
  const text = 'Скажи: Doriți o pungă? S-a întors. Azi!';
  const parts = tapSegments(matcher, text, 'G.A1.01', ['O PUNGA', 'a']);
  assert.equal(parts.map(part => part.text).join(''), text);
  assert.deepEqual(parts.filter(part => part.word).map(part => part.text), ['Doriți', 'Azi']);
  const help = parts.find(part => part.word)!.word!;
  assert.doesNotMatch(help.note, /pungă/u);
  assert.equal(help.draft.example, '');
  assert.equal(word.draft.ro, 'pungă');
  assert.equal(word.exampleRu, 'Вам пакет?');
});

test('dictionary saves only once and a second lookup cannot remove a word or create a card', () => {
  const { snapshot, send } = session();
  const words = ['w1', 'w2'].map(id => ({ id, word: 'Pungă', ru: 'пакет', examples: [] }));
  const id = tapCardId(word.draft, words, snapshot);
  assert.equal(id, 'w1');
  exposeTapWord(id!, send);
  saveTapWord(word, id, snapshot, send);
  saveTapWord(word, id, snapshot, send);
  assert.deepEqual(snapshot.savedWords, ['w1']);
  assert.deepEqual(snapshot.events.map(event => event.type), ['wordExposure', 'wordExposure', 'word']);
  assert.equal(snapshot.wordContexts.w1.ru, 'Вам пакет?');
  assert.equal(tapCardId(word.draft, [...words].reverse(), snapshot), id);
  assert.deepEqual(reduceEvents(snapshot.events, catalog).savedWords, ['w1']);
});

test('a longer or reordered translation finds its card, another meaning of the same spelling does not', () => {
  const {snapshot} = session();
  const find = (shown: string, card: string) =>
    tapCardId({ro: 'stație', ru: shown, example: ''}, [{id: 'w1', word: 'stație', ru: card, examples: []}], snapshot);
  for (const [shown, card] of [
    ['остановка; станция; остановка общественного транспорта', 'остановка; станция'],
    ['вниз; внизу', 'внизу; вниз'],
    ['двенадцать (мужской род)', 'двенадцать'],
    ['спасибо!', 'спасибо'],
    ['рецепт', 'рецепт (врачебный или кулинарный)'],
  ]) assert.equal(find(shown, card), 'w1', shown);
  for (const [shown, card] of [
    ['болят; тоска', 'тоска'],
    ['тоска', 'болят; тоска'],
    ['я прихожу; они приходят; вино', 'вино'],
    ['мы; новые', 'мы'],
    ['май', 'ещё; больше'],
  ]) assert.equal(find(shown, card), undefined, shown);
});

test('custom card belongs to the current profile, can be reused and survives replay', () => {
  const { snapshot, send } = session();
  const other = session();
  saveTapWord(word, undefined, snapshot, send);
  const id = tapCardId(word.draft, [], snapshot);
  assert.ok(id?.startsWith('custom.'));
  assert.equal(tapCardId(word.draft, [], other.snapshot), undefined);
  assert.deepEqual(other.snapshot.events, []);
  saveTapWord(word, id, snapshot, send);
  assert.deepEqual(snapshot.events.map(event => event.type), ['customCard', 'wordExposure', 'wordExposure', 'word']);
  const replay = reduceEvents(snapshot.events, catalog);
  assert.deepEqual(replay.savedWords, [id]);
  assert.equal(replay.customCards[id!].ro, 'pungă');
  send('customCard', { action: 'delete', cardId: id });
  assert.equal(tapCardId(word.draft, [], snapshot), undefined);
});

test('saved and learned IDs overlap without duplicating rows or losing the catalog order', () => {
  const rows = ['a', 'b', 'c', 'd'].map(id => ({ id }));
  const ids = new Set(['c', 'b', 'c', 'missing']);
  assert.deepEqual(personalFirst(rows, ids).map(row => row.id), ['b', 'c', 'a', 'd']);
  assert.equal(rows[0].id, 'a');
});

test('translation stays inside a narrow, offset viewport and moves above a low trigger', () => {
  const bounds = { left: 48, top: 28, right: 272, bottom: 368 };
  const panel = { width: 224, height: 144 };
  assert.deepEqual(tapPanelPosition({ left: 250, top: 310, bottom: 340 }, panel, bounds),
    { left: 48, top: 156 });
  assert.deepEqual(tapPanelPosition({ left: 25, top: 30, bottom: 50 }, panel, bounds),
    { left: 48, top: 60 });
  assert.deepEqual(tapPanelPosition({ left: 250, top: 175, bottom: 200 }, { ...panel, height: 340 }, bounds),
    { left: 48, top: 28 });
});

test('dictionary glosses may include explanations and linked lesson cards take priority', () => {
  const {snapshot} = session();
  const words = [
    {id: 'A1.d016', word: 'aici', ru: 'здесь; сюда в подходящем контексте', examples: []},
    {id: 'A1.d052', word: 'timp', ru: 'время; временной ресурс', examples: []},
    ...['A1.d109', 'A1.d2094'].map(id => ({id, word: 'ușă', ru: 'дверь', lexiconId: 'door', examples: []})),
  ];
  const lookup = (ro: string, ru: string) => tapCardId({ro, ru, example: ''}, words, snapshot);
  assert.equal(lookup('aici', 'здесь'), 'A1.d016');
  assert.equal(lookup('timp', 'время'), 'A1.d052');
  assert.equal(lookup('uşă', 'дверь'), 'A1.d2094');
  snapshot.savedWords.push('A1.d109');
  assert.equal(lookup('ușă', 'дверь'), 'A1.d109');
  assert.equal(lookup('usa', 'дверь'), undefined);
});

test('homonyms never get the exposure or context of a different sense', () => {
  const cases = [
    ['ba', 'наоборот', 'то… то…', 'Ba da!'],
    ['înot', 'я плаваю', 'плавание', 'Eu înot.'],
    ['drept', 'прямо; в качестве', 'в качестве', 'Mergeți drept.'],
    ['fie', 'чтобы был', 'либо, или', 'Trebuie să fie.'],
    ['roșii', 'красные; помидоры', 'помидоры', 'Îmi plac trandafirii roșii.'],
    ['mie', 'мне', 'тысяча', 'Și mie.'],
    ['dor', 'болят; тоска', 'тоска', 'Mă dor genunchii.'],
    ['vină', 'чтобы пришёл', 'вина', 'Poate să vină.'],
    ['nouă', 'нам', 'девять', 'Și nouă ne e dor.'],
    ['fiu', 'чтобы я был', 'сын', 'Vreau să fiu medic.'],
    ['dată', 'раз', 'дата', 'E prima dată.'],
  ];
  for (const [ro, ru, wrong, example] of cases) {
    const {snapshot, send} = session();
    const words = [{id: 'w1', word: ro, ru: wrong, examples: []}];
    const tapped = {...word, draft: {ro, ru, example}, meaning: ru, exampleRu: ''};
    const lookup = () => tapCardId(tapped.draft, words, snapshot);
    send('word', {wordId: 'w1', saved: true});
    assert.equal(lookup(), undefined, ro);
    saveTapWord(tapped, lookup(), snapshot, send);
    const id = lookup()!;
    assert.ok(id.startsWith('custom.'), ro);
    saveTapWord(tapped, id, snapshot, send);
    saveTapWord(tapped, undefined, snapshot, send);
    const replay = reduceEvents(snapshot.events, catalog);
    assert.deepEqual(replay.savedWords, ['w1', id]);
    assert.deepEqual(Object.keys(replay.customCards), [id]);
    assert.equal(replay.customCards[id].ru, ru);
    assert.equal(replay.customCards[id].example, example);
    assert.equal(replay.wordContexts[id].ro, example);
    assert.deepEqual(Object.keys(replay.wordExposures).sort(), [id + ':recall', id + ':recognition']);
  }
});

test('a saved alias cannot displace the matching translation', () => {
  const {snapshot} = session();
  const words = [
    {id: 'A1.d109', word: 'dor', ru: 'тоска', lexiconId: 'dor', examples: []},
    {id: 'A1.d2094', word: 'dor', ru: 'болят', lexiconId: 'dor', examples: []},
  ];
  snapshot.savedWords.push('A1.d109');
  assert.equal(tapCardId({ro: 'dor', ru: 'болят', example: ''}, words, snapshot), 'A1.d2094');
});

test('personal cards keep the displayed translation and the original example', () => {
  const glossary = createGlossaryMatcher([{word: 'pungă', ru: 'пакет / пакет', note: ''}], {words: [], phrases: []});
  const tapped = tapSegments(glossary, 'O pungă?', '').find(part => part.word)!.word!;
  const {snapshot, send} = session();
  saveTapWord(tapped, undefined, snapshot, send);
  const card = snapshot.customCards[snapshot.savedWords[0]];
  assert.equal(card.ru, tapped.meaning);
  assert.equal(card.example, 'O pungă?');
});

test('punctuation stays on the line of its word and the visible text does not change', () => {
  const help = {} as NonNullable<Parameters<typeof tapGroups>[0][number]['word']>;
  const segments = [
    {text: 'Spune: „'}, {text: 'Bună', word: help}, {text: ' '}, {text: 'ziua', word: help}, {text: '!” ('},
    {text: 'azi', word: help}, {text: '). '}, {text: 'Da', word: help}, {text: ' — nu.'},
  ];
  const groups = tapGroups(segments);
  assert.equal(groups.map(({before, text, after}) => before + text + after).join(''), segments.map(({text}) => text).join(''));
  assert.deepEqual(groups.filter(({word: found}) => found).map(({before, text, after}) => [before, text, after]),
    [['„', 'Bună', ''], ['', 'ziua', '!”'], ['(', 'azi', ').'], ['', 'Da', '']]);
  assert.deepEqual(tapGroups([]), []);
});
