import assert from 'node:assert/strict';
import test from 'node:test';
import {register} from 'node:module';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import {wordMap, wordRecallMap} from '../lib/course/data.ts';
import {collectCards} from '../lib/course/cards.ts';
import {lookupRomanianWord} from '../lib/course/romanian-glossary.ts';
import {findLexiconEntry} from '../lib/course/lexicon-data.ts';
import {validateLexicon} from '../scripts/validate-lexicon.mjs';

register('./fixtures/jsx-loader.mjs', import.meta.url, {data: {lessonInteractions: true}});
const {default: LexiconUsage} = await import('../app/components/LexiconUsage.tsx');

function renderUsage(id: string, context?: string) {
  const word = wordMap.get(id)!;
  return renderToStaticMarkup(createElement(LexiconUsage, {
    word, context,
  }));
}

test('usage adds the reviewed meaning, note and example without replacing a saved context', () => {
  const word = wordMap.get('ACA.A2.02.w5')!;
  const entry = findLexiconEntry(word.lexiconId!)!;
  assert.match(word.examples[0].ro, /bunicii/);
  assert.match(word.lexGrammar!, /мн. ч. bunici$/);
  for (const html of [renderUsage(word.id), renderUsage(word.id, 'Merg la bunica mea.')]) {
    assert.ok(html.includes(entry.example.ro));
    assert.ok(html.includes(entry.example.ru));
    assert.ok(html.includes(entry.note!));
  }
  assert.equal(renderUsage(word.id, entry.example.ro).includes(entry.example.ro), false);
  assert.match(renderUsage('ACA.B2.15.w7'), /увеличиваться/);
  for (const id of ['A1.d050', 'A1.d2019']) {
    const card = wordMap.get(id)!;
    const pair = findLexiconEntry(card.lexiconId!)!.example;
    assert.equal(card.examples[1].ro, pair.ro);
    assert.ok(!renderUsage(id).includes(pair.ro));
    assert.ok(!renderUsage(id, pair.ro).includes(pair.ro));
    assert.ok(renderUsage(id, card.examples[0].ro).includes(pair.ro));
    assert.ok(renderUsage(id, 'alt context').includes(pair.ru));
  }
  assert.equal(renderToStaticMarkup(createElement(LexiconUsage, {
    word: undefined,
  })), '');
});

test('each sense uses the grammar of the actual card, with unchanged recall keys', () => {
  for (const [id, pattern] of [
    ['A2.d050', /începuturi/], ['A2.d2077', /прич\. început/],
    ['B1.d2033', /ср\. р\. · мн\. ч\. indicatoare/], ['B2.d2085', /м\. р\. · мн\. ч\. indicatori/],
    ['A2.d2026', /el se aprinde/], ['B2.d2099', /íntrigă/],
  ] as const) {
    const word = wordMap.get(id)!;
    assert.match(word.lexGrammar!, pattern, id);
    assert.match(renderUsage(id, 'alt context'), pattern, id);
    assert.ok(wordRecallMap.get(id)!.answers.includes(word.word), id);
  }
  for (const id of ['ACA.B2.02.w1', 'ACA.B1.09.w3', 'ACA.B1.15.w10']) {
    const word = wordMap.get(id)!;
    assert.equal(word.pos, 'наречие');
    assert.doesNotMatch(word.lexGrammar!, /ж\. р\./);
    assert.match(renderUsage(id), /Наречие не меняется/);
  }
});

test('a card surface keeps its own stress and does not redefine the lemma in the glossary', () => {
  const [form, base] = collectCards([wordMap.get('A2.d2100')!, wordMap.get('A2.d016')!], {});
  assert.equal(form.formStress, 'pre-DĂ');
  assert.equal(base.formStress, undefined);
  assert.match(renderUsage(form.id, 'alt context'), /predá/);
  const verb = lookupRomanianWord('preda', 'G.B2.23')!;
  assert.equal(verb.lemma, 'a preda');
  assert.match(verb.note, /сдать текст/);
  assert.equal(lookupRomanianWord('predă')?.ru, 'преподаёт');
  assert.equal(lookupRomanianWord('începe', 'A2.41')?.ru, 'начинать; начинаться');
  assert.equal(lookupRomanianWord('ieftin', 'A2.35')?.ru, 'дешёвый; недорогой');
});

test('reflexive cards keep the pronoun in the gloss and in the actual paradigm', () => {
  for (const id of ['A2.d2011', 'A2.d004', 'B1.d015', 'ACA.A2.01.w1', 'ACA.B1.02.w5', 'ACA.B1.11.w11']) {
    const word = wordMap.get(id)!;
    assert.match(word.lexLemma!, /^a se /, id);
    assert.match(word.lexGrammar!, /eu mă .+, el se /, id);
    assert.ok(renderUsage(id).includes(word.lexLemma!), id);
  }
  for (const id of ['A2.d047', 'A2.d048', 'ACA.B1.20.w8']) {
    assert.doesNotMatch(wordMap.get(id)!.lexGrammar!, /eu mă |el se /, id);
  }
});

test('reflexive headings translate only the reflexive sense and explain the other use separately', () => {
  const cases = [
    ['A1.d2032', 'trezi', 'просыпаться'], ['A2.d002', 'trezi', 'просыпаться'],
    ['A1.d2033', 'culca', 'ложиться спать'], ['A2.d003', 'îmbrăca', 'одеваться'],
    ['A2.d2026', 'aprinde', 'загораться'], ['ACA.A2.05.w5', 'opri', 'останавливаться'],
    ['ACA.B1.01.w9', 'stinge', 'гаснуть'], ['ACA.B1.03.w10', 'vedea', 'встречаться, видеться'],
    ['ACA.B1.16.w5', 'conecta', 'подключаться, входить в систему'],
    ['ACA.B2.02.w8', 'întrerupe', 'прерываться, прерваться'],
  ];
  for (const [id, verb, translation] of cases) {
    const word = wordMap.get(id)!;
    assert.equal(word.lexLemma, 'a se ' + verb);
    for (const html of [renderUsage(id), renderUsage(id, 'alt context')]) {
      const heading = html.match(/<span lang="ro">a se [^<]+<\/span> — ([^<]+)<\/p>/u);
      assert.equal(heading?.[1] ?? word.ru, translation, id);
      assert.equal(Boolean(heading), translation !== word.ru, id);
      assert.ok(html.includes('A ' + verb + ' '), id);
    }
  }
});

test('legacy reading and vocabulary notes agree with the intended sense', () => {
  assert.equal(lookupRomanianWord('Recepționera', 'B2.31')?.ru, 'сотрудница стойки регистрации');
  assert.match(lookupRomanianWord('recepționist', 'B2.31')!.ru, /отправлений/);
  for (const scope of ['B1.46', undefined]) {
    assert.doesNotMatch(lookupRomanianWord('risipă', scope)!.ru, /отходы/);
  }
  const fear = wordMap.get('A2.d025')!;
  for (const text of [fear.forms, fear.lexGrammar!]) assert.match(text, /только ед\. ч\./);
});

test('the validator checks extra senses and disallows orphaned links', () => {
  const entry = findLexiconEntry('B1.d2033')!;
  const files = [{name: 'cards-06.json', data: [{...entry, cardSenses: {
    'B2.d2085': {pos: 'noun', ru: 'показатель', example: {ro: 'Un indicator', ru: 'Один показатель'}},
    'unknown': {pos: 'adv', ru: 'поздно', example: {ro: 'Târziu', ru: 'Поздно'}},
  }}]}];
  const {errors} = validateLexicon({files, chapterIds: undefined, baseDictionary: [entry.id, ...entry.alsoIds!].map(id => wordMap.get(id)!)});
  assert.match(errors.join('\n'), /B2.d2085: noun needs/);
  assert.match(errors.join('\n'), /unlinked sense unknown/);
});
