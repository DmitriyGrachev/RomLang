import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {dictionary, wordMap, wordRecallMap} from '../lib/course/data.ts';
import {grade} from '../lib/course/engine.ts';
import {checkAcircumflex, checkAcutePlacement, checkStress} from '../scripts/validate-lexicon.mjs';
import {cardWord, formatLexiconGrammar, lexLemmaKey, lexiconForms, lexiconToWordEntry, mergeLexicon, type LexEntry} from '../lib/course/lexicon.ts';
import {lookupLexiconGrammar} from '../lib/course/word-lookup.ts';
import {createAccumulator, validateEvent, type Catalog} from '../lib/course/records.ts';
import type {LearningEvent, WordEntry} from '../lib/course/types.ts';

const card = (id: string, word: string, extra: Partial<WordEntry> = {}): WordEntry => ({
  id, word, stress: '', ru: 'город', en: '', pos: 'слово / выражение', forms: '',
  examples: [{ro: 'Este un oraș.', ru: 'Это город.'}], productive: 'Este un oraș.', lessonId: 'ACA.A1.01', moduleId: 'A1.ACA.01', ...extra,
});

const oras: LexEntry = {
  id: 'T.1', lemma: 'oraș', stress: 'oráș', ru: 'город; городок', pos: 'noun', level: 'A1', theme: 'city-transport',
  noun: {gender: 'n', plural: 'orașe', definite: 'orașul'}, example: {ro: 'București este un oraș mare.', ru: 'Бухарест — большой город.'},
};
const casa: LexEntry = {
  id: 'LX.A0.0001', lemma: 'casă', stress: 'cásă', ru: 'дом', pos: 'noun', level: 'A0', theme: 'home',
  noun: {gender: 'f', plural: 'case', definite: 'casa'}, example: {ro: 'Casa mea este mică.', ru: 'Мой дом маленький.'},
  chapterIds: ['G.A0.02'],
};
const verb: LexEntry = {
  id: 'LX.A1.0001', lemma: 'desena', stress: 'desená', ru: 'рисовать', pos: 'verb', level: 'A1', theme: 'leisure-sport',
  verb: {conjugation: 'I', eu: 'desenez', el: 'desenează', participle: 'desenat'}, example: {ro: 'Desenez o casă.', ru: 'Я рисую дом.'},
};

test('enrichment fills only empty stress, pos and forms and keeps identity fields', () => {
  const existing = card('T.1', 'oraș');
  const [merged] = mergeLexicon([existing], [oras]);
  assert.equal(merged.id, 'T.1');
  assert.equal(merged.word, 'oraș');
  assert.equal(merged.ru, 'город');
  assert.deepEqual(merged.examples, existing.examples);
  assert.equal(merged.lessonId, 'ACA.A1.01');
  assert.equal(merged.moduleId, 'A1.ACA.01');
  assert.equal(merged.stress, 'oráș');
  assert.equal(merged.pos, 'существительное');
  assert.equal(merged.forms, 'ср. р.; мн. ч. orașe; с артиклем orașul');
  assert.equal(existing.stress, '', 'the input dictionary is not mutated');
});

test('enrichment never overwrites fields that already have a value', () => {
  const existing = card('T.1', 'oraș', {stress: 'o-RAȘ', pos: 'существительное, мужской род', forms: 'un oraș / două orașe; orașul'});
  const [merged] = mergeLexicon([existing], [oras]);
  assert.deepEqual(merged, {
    ...existing, level: 'A1', theme: 'city-transport', lexGrammar: 'oráș · ср. р. · мн. ч. orașe',
    lexLemma: 'oraș', lexiconId: 'T.1',
  });
});

test('new LX entries are appended after the existing cards', () => {
  const merged = mergeLexicon([card('T.1', 'oraș')], [casa, verb]);
  assert.deepEqual(merged.map(word => word.id), ['T.1', 'LX.A0.0001', 'LX.A1.0001']);
  assert.equal(merged[1].word, 'casă');
});

test('bad ids make the merge throw', () => {
  assert.throws(() => mergeLexicon([card('LX.A0.0001', 'casă')], [casa]), /already exists/);
  assert.throws(() => mergeLexicon([card('T.1', 'oraș')], [{...oras, id: 'T.404'}]), /unknown card/);
  assert.throws(() => mergeLexicon([], [casa, casa]), /Duplicate lexicon id/);
});

test('lexiconToWordEntry builds the card shape and the grammar line', () => {
  assert.deepEqual(lexiconToWordEntry(casa), {
    id: 'LX.A0.0001', word: 'casă', stress: 'cásă', ru: 'дом', en: '', pos: 'существительное',
    forms: 'ж. р.; мн. ч. case; с артиклем casa', examples: [casa.example], productive: 'Casa mea este mică.',
    lessonId: 'G.A0.02', moduleId: 'A1.LX.home', level: 'A0', theme: 'home',
    lexGrammar: 'cásă · ж. р. · мн. ч. case', lexLemma: 'casă', lexiconId: 'LX.A0.0001',
  });
  assert.equal(lexiconToWordEntry(verb).lessonId, 'LX');
  assert.equal(lexiconForms(verb), 'I спр.; eu desenez, el desenează; причастие desenat');
  const reflexive: LexEntry = {...verb, verb: {...verb.verb!, reflexive: 'se'}};
  assert.equal(lexiconForms(reflexive), 'I спр.; eu mă desenez, el se desenează; причастие desenat');
  const adj: LexEntry = {...verb, pos: 'adj', verb: undefined, adj: {f: 'frumoasă', mpl: 'frumoși', fpl: 'frumoase'}};
  assert.equal(lexiconForms(adj), 'ж. р. frumoasă; мн. ч. frumoși, frumoase');
  assert.equal(lexiconForms({...adj, adj: {invariable: true}}), 'не изменяется');
  assert.equal(lexiconForms({...casa, pos: 'prep', noun: undefined}), '');
});

test('compact grammar covers stress, number, irregular person availability and adjective forms', () => {
  assert.equal(formatLexiconGrammar(casa), 'cásă · ж. р. · мн. ч. case');
  assert.equal(formatLexiconGrammar({
    ...casa, noun: { ...casa.noun!, plural: '', uncountable: true },
  }), 'cásă · ж. р. · нет мн. ч.');
  assert.equal(formatLexiconGrammar({
    ...verb, verb: { ...verb.verb!, reflexive: 'și' },
  }), 'desená · I спр. · și · eu îmi desenez, el își desenează · прич. desenat');
  assert.equal(formatLexiconGrammar({
    ...verb, stress: 'plouá', verb: { conjugation: 'I', eu: '', el: 'plouă', participle: 'plouat', impersonal: true },
  }), 'plouá · I спр. · только 3 л. · plouă · прич. plouat');
  assert.equal(formatLexiconGrammar({
    ...verb, stress: 'întâmplá',
    verb: { conjugation: 'I', eu: '', el: 'întâmplă', participle: 'întâmplat', impersonal: true, reflexive: 'se' },
  }), 'întâmplá · I спр. · se · только 3 л. · se întâmplă · прич. întâmplat');
  const adj = { ...verb, stress: 'frumós', verb: undefined, pos: 'adj' } as const;
  assert.equal(formatLexiconGrammar({ ...adj, adj: { f: 'frumoasă', mpl: 'frumoși', fpl: 'frumoase' } }),
    'frumós · ж. р. frumoasă, м. мн. frumoși, ж. мн. frumoase');
  assert.equal(formatLexiconGrammar({ ...adj, adj: { invariable: true } }), 'frumós · неизм.');
});

test('lesson grammar uses the explicit lemma of an inflected form and avoids ambiguous matches', () => {
  const entry = { word: 'casa', lemma: 'casă', ru: 'дом с артиклем', note: '' };
  const word = lexiconToWordEntry(casa);
  assert.equal(lookupLexiconGrammar(entry, [word]), word.lexGrammar);
  const homograph = { ...word, ru: 'свадьба', lexGrammar: 'другая форма' };
  assert.equal(lookupLexiconGrammar(entry, [word, homograph]), undefined);
  assert.equal(lookupLexiconGrammar({ ...entry, ru: 'дом' }, [word, homograph]), word.lexGrammar);
  const inflected = wordMap.get('ACA.A1.15.w6')!;
  assert.equal(inflected.word, 'închid');
  assert.equal(lookupLexiconGrammar({ word: 'închide', ru: 'закрывать', note: '' }, [inflected]),
    'închíde · III спр. · eu închid, el închide · прич. închis');
});

test('the course dictionary contains the lexicon overlay without touching old identities', () => {
  const enriched = wordMap.get('ACA.A1.01.w7')!;
  assert.equal(enriched.word, 'oraș');
  assert.equal(enriched.ru, 'город');
  assert.equal(enriched.stress, 'oráș');
  assert.equal(enriched.lessonId, 'ACA.A1.01');
  assert.equal(wordMap.get('LX.A0.0001')?.word, 'casă');
  assert.equal(new Set(dictionary.map(word => word.id)).size, dictionary.length);
  assert.equal(wordMap.get('A1.d006')?.word, 'profesor');
});

test('an event history replays to the same snapshot before and after the lexicon merge', () => {
  const before = [card('T.1', 'oraș'), card('T.2', 'carte', {stress: 'CAR-te'})];
  const after = mergeLexicon(before, [oras, casa]);
  const catalogFor = (words: WordEntry[]) => ({
    exercises: new Map(), lessonIds: new Set<string>(), wordIds: new Set(words.map(word => word.id)),
    missions: new Map(), lessonExercises: new Map(), studyChapters: new Map(),
    wordRecall: new Map(words.map(word => [word.id, {wordId: word.id, prompt: word.ru, answers: [word.word], note: ''}])),
  }) satisfies Catalog;
  const replay = (words: WordEntry[]) => {
    const catalog = catalogFor(words);
    const {snapshot, append} = createAccumulator(catalog);
    const history: Array<[LearningEvent['type'], string, LearningEvent['payload']]> = [
      ['wordReview', '2026-01-01T10:00:00.000Z', {wordId: 'T.1', mode: 'recognition', recalled: true}],
      ['wordReview', '2026-01-02T10:00:00.000Z', {wordId: 'T.1', mode: 'recall', answer: 'oraș'}],
      ['wordReview', '2026-01-03T10:00:00.000Z', {wordId: 'T.2', mode: 'recall', answer: 'carte'}],
      ['wordReview', '2026-01-04T10:00:00.000Z', {wordId: 'T.1', mode: 'recall', answer: 'orasul'}],
    ];
    history.forEach(([type, at, payload], index) => {
      append(validateEvent({id: `event.${index}`, type, at, payload}, catalog, snapshot));
    });
    return JSON.parse(JSON.stringify(snapshot));
  };
  assert.deepEqual(replay(after), replay(before));
  assert.equal(after.length, before.length + 1);
});

const siteRoot = path.resolve(import.meta.dirname, '..');
const runValidator = (...args: string[]) => spawnSync(process.execPath, ['--experimental-strip-types', 'scripts/validate-lexicon.mjs', ...args], {cwd: siteRoot, encoding: 'utf8'});

test('check:lexicon passes on the committed lexicon files', () => {
  const result = runValidator();
  assert.equal(result.status, 0, result.stdout + result.stderr);
  assert.match(result.stdout, /lexicon check passed/);
  assert.match(result.stdout, /unique lemmas \(cards \+ lexicon\): \d+ single words, \d+ expressions/);
});

test('check:lexicon fails on a broken lexicon directory', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'lexicon-bad-'));
  try {
    cpSync(path.join(siteRoot, 'content', 'lexicon'), dir, {recursive: true});
    const file = path.join(dir, 'A1.json');
    const data = JSON.parse(readFileSync(file, 'utf8'));
    const good = data.entries.find((entry: LexEntry) => entry.id === 'LX.A1.0003');
    data.entries.push(
      {...good, id: 'LX.A1.0003'},
      {...good, id: 'LX.A1.0004', lemma: 'şcoală', stress: 'şcoálă', pos: 'noun', noun: {gender: 'f', plural: 'școli', definite: 'școala'}, example: {ro: 'Merg la școală.', ru: 'Я иду в школу.'}},
      {...good, id: 'A1.nu-exista', lemma: 'altceva', stress: 'altcévá'},
      {...good, id: 'LX.A1.0005', lemma: 'sînt', stress: 'sînt', example: {ro: 'Eu sînt aici.', ru: 'Я здесь.'}},
      {...good, id: 'LX.A1.0006', lemma: 'mare', stress: 'mare', pos: 'adv', theme: 'nope', example: {ro: 'Nimic aici.', ru: 'Ничего.'}},
    );
    writeFileSync(file, JSON.stringify(data, null, 2));
    const result = runValidator('--dir', dir);
    assert.notEqual(result.status, 0);
    const output = result.stdout + result.stderr;
    for (const expected of [/duplicate id/, /cedilla/, /does not exist in the current dictionary/, /sunt\/suntem/, /closed list/, /exactly one acute/, /does not contain the lemma/]) {
      assert.match(output, expected);
    }
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});

test('verb cards show the infinitive marker and recall grades «a desena», not the bare lemma', () => {
  assert.equal(cardWord(verb), 'a desena');
  assert.equal(cardWord({...verb, verb: {...verb.verb!, reflexive: 'se'}}), 'a se desena');
  assert.equal(cardWord({...verb, verb: {...verb.verb!, reflexive: 'și'}}), 'a și desena');
  assert.equal(cardWord(casa), 'casă');
  const [, added] = mergeLexicon([card('T.1', 'oraș')], [verb]);
  assert.equal(added.word, 'a desena');
  const merged = mergeLexicon([card('T.1', 'oraș')], [verb])[1];
  const item = {answers: [merged.word]};
  assert.equal(grade('a desena', item).correct, true);
  assert.equal(grade('desena', item).correct, false);
  assert.equal(grade('a desena', {answers: ['desena']}).correct, false);
  assert.deepEqual(wordRecallMap.get('LX.A1.0001')?.answers, ['a desena']);
});

test('prefix exception for internal î is limited to known î roots', () => {
  assert.deepEqual(checkAcircumflex('Este neîncrederea mea.'), []);
  assert.deepEqual(checkAcircumflex('reîncepe'), []);
  assert.equal(checkAcircumflex('coîntâlnire').length, 1, 'prefix + unknown root is rejected');
  assert.equal(checkAcircumflex('romîn').length, 1);
  assert.equal(checkAcircumflex('sînt').length, 1);
  assert.equal(checkAcircumflex('România, înțeleg, a coborî, mâine').length, 0);
});

test('hyphenated lemmas need one acute per part of two or more syllables', () => {
  const problems = (lemma: string, stress: string) => {
    const errors: string[] = [];
    checkStress({lemma, stress}, (message: string) => errors.push(message));
    return errors;
  };
  assert.deepEqual(problems('termen-limită', 'térmen-límită'.normalize('NFC')), []);
  assert.deepEqual(problems('proces-verbal', 'procés-verbál'.normalize('NFC')), []);
  assert.equal(problems('termen-limită', 'térmen-limită'.normalize('NFC')).length, 1, 'second part has no acute');
  assert.equal(problems('termen-limită', 'térmén-límită'.normalize('NFC')).length, 1, 'two acutes in one part');
  assert.equal(problems('proces-verbale', 'procés-verbál'.normalize('NFC')).length, 1, 'stress must equal the lemma');
});

test('the stress acute must stand on a vowel', () => {
  assert.deepEqual(checkAcutePlacement('încét'), []);
  assert.deepEqual(checkAcutePlacement('scáun'), []);
  assert.deepEqual(checkAcutePlacement('mâ\u0301ine'), []);
  assert.deepEqual(checkAcutePlacement('ma\u0306\u0301re'), []);
  assert.equal(checkAcutePlacement('încet\u0301').length, 1);
  assert.equal(checkAcutePlacement('\u0301abc').length, 1);
});

test('uncountable nouns and impersonal verbs leave the missing form out of the grammar line', () => {
  assert.equal(lexiconForms({...casa, noun: {gender: 'n', plural: '', definite: 'numerarul', uncountable: true}}), 'ср. р.; с артиклем numerarul');
  assert.equal(lexiconForms({...verb, verb: {conjugation: 'I', eu: '', el: 'plouă', participle: 'plouat', impersonal: true}}), 'I спр.; plouă; причастие plouat');
});

test('a card word with variants is matched by its first variant', () => {
  assert.equal(lexLemmaKey('total / totală'), 'total');
});
