import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import path from 'node:path';
import test from 'node:test';
import {wordMap} from '../lib/course/data.ts';
import {mergeLexicon, type LexEntry} from '../lib/course/lexicon.ts';
import {createAccumulator, validateEvent, type Catalog} from '../lib/course/records.ts';
import type {WordEntry} from '../lib/course/types.ts';

const card = (id: string, word: string, extra: Partial<WordEntry> = {}): WordEntry => ({
  id, word, stress: '', ru: 'город', en: '', pos: 'слово / выражение', forms: '',
  examples: [{ro: 'Este un oraș.', ru: 'Это город.'}], productive: 'Este un oraș.', lessonId: 'ACA.A1.01', moduleId: 'A1.ACA.01', ...extra,
});

const oras: LexEntry = {
  id: 'T.1', lemma: 'oraș', stress: 'oráș', ru: 'город', pos: 'noun', level: 'A1', theme: 'city-transport',
  noun: {gender: 'n', plural: 'orașe', definite: 'orașul'}, example: {ro: 'București este un oraș mare.', ru: 'Бухарест — большой город.'},
};
const casa: LexEntry = {
  id: 'LX.A0.0001', lemma: 'casă', stress: 'cásă', ru: 'дом', pos: 'noun', level: 'A0', theme: 'home',
  noun: {gender: 'f', plural: 'case', definite: 'casa'}, example: {ro: 'Casa mea este mică.', ru: 'Мой дом маленький.'},
};

const siteRoot = path.resolve(import.meta.dirname, '..');
const lexiconDir = path.join(siteRoot, 'content', 'lexicon');
const runValidator = (...args: string[]) => spawnSync(process.execPath, ['--experimental-strip-types', 'scripts/validate-lexicon.mjs', ...args], {cwd: siteRoot, encoding: 'utf8'});

test('alsoIds gives the same enrichment to every card of the lemma and keeps their identity', () => {
  const first = card('T.1', 'oraș');
  const second = card('T.2', 'oraș', {lessonId: 'ACA.A1.02', moduleId: 'A1.ACA.02', ru: 'город (второй)'});
  const third = card('T.3', 'oraș', {stress: 'o-RAȘ'});
  const other = card('T.4', 'carte');
  const merged = mergeLexicon([first, second, third, other], [{...oras, alsoIds: ['T.2', 'T.3']}]);
  assert.equal(merged.length, 4);
  assert.equal(merged[0].stress, 'oráș');
  assert.equal(merged[1].stress, 'oráș');
  assert.equal(merged[1].pos, 'существительное');
  assert.equal(merged[1].forms, 'ср. р.; мн. ч. orașe; с артиклем orașul');
  assert.equal(merged[1].ru, 'город (второй)');
  assert.equal(merged[1].lessonId, 'ACA.A1.02');
  assert.equal(merged[1].moduleId, 'A1.ACA.02');
  assert.equal(merged[2].stress, 'o-RAȘ', 'an existing stress is kept on an alsoIds card too');
  assert.equal(merged[2].pos, 'существительное');
  assert.deepEqual(merged[3], other, 'cards outside the entry are untouched');
  assert.deepEqual(merged.map(word => word.word), ['oraș', 'oraș', 'oraș', 'carte']);
  assert.equal(second.stress, '', 'the input dictionary is not mutated');
});

test('alsoIds with unknown, repeated or LX ids make the merge throw', () => {
  const cards = [card('T.1', 'oraș'), card('T.2', 'oraș')];
  assert.throws(() => mergeLexicon(cards, [{...oras, alsoIds: ['T.404']}]), /unknown card T\.404/);
  assert.throws(() => mergeLexicon(cards, [{...oras, alsoIds: ['T.1']}]), /Duplicate lexicon id T\.1/);
  assert.throws(() => mergeLexicon(cards, [{...oras, alsoIds: ['T.2']}, {...oras, id: 'T.2'}]), /Duplicate lexicon id T\.2/);
  assert.throws(() => mergeLexicon(cards, [{...casa, alsoIds: ['T.1']}]), /cannot have alsoIds/);
});

test('check:lexicon rejects broken alsoIds in a cards-NN batch file', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'lexicon-also-'));
  try {
    cpSync(lexiconDir, dir, {recursive: true});
    const committed = JSON.parse(readFileSync(path.join(lexiconDir, 'cards-01.json'), 'utf8')) as LexEntry[];
    const withAlso = committed.find(entry => entry.alsoIds?.length);
    assert.ok(withAlso, 'cards-01.json has at least one entry with alsoIds');
    const taken = withAlso.alsoIds![0];
    const base = {...withAlso, alsoIds: undefined};
    writeFileSync(path.join(dir, 'cards-02.json'), JSON.stringify([
      {...base, id: 'ACA.A1.01.w7', lemma: 'oraș', stress: 'oráș', pos: 'noun', noun: {gender: 'n', plural: 'orașe', definite: 'orașul'}, example: {ro: 'Orașul este mare.', ru: 'Город большой.'}, alsoIds: ['A1.nu-exista', 'A1.d006', 'ACA.A1.01.w7']},
      {...base, id: 'ACA.A1.01.w8', lemma: base.lemma, alsoIds: [taken]},
    ]));
    const result = runValidator('--dir', dir);
    assert.notEqual(result.status, 0);
    const output = result.stdout + result.stderr;
    for (const expected of [/alsoIds A1\.nu-exista does not exist/, /alsoIds A1\.d006: card word «profesor» has a different lemma/, /alsoIds repeats the entry id/, /already appears in another entry/]) {
      assert.match(output, expected);
    }
  } finally {
    rmSync(dir, {recursive: true, force: true});
  }
});

test('the committed cards-NN batches parse, ids never repeat and every id is a card', () => {
  const ids = new Set<string>();
  for (let n = 1; n <= 8; n += 1) {
    const entries = JSON.parse(readFileSync(path.join(lexiconDir, `cards-0${n}.json`), 'utf8')) as LexEntry[];
    assert.ok(Array.isArray(entries));
    for (const entry of entries) {
      for (const id of [entry.id, ...(entry.alsoIds ?? [])]) {
        assert.ok(!ids.has(id), `${id} appears twice`);
        ids.add(id);
        assert.ok(wordMap.has(id), `${id} is a card`);
      }
    }
  }
});

test('old history replays to the same snapshot with alsoIds enrichment of several cards', () => {
  const before = [card('T.1', 'oraș'), card('T.2', 'oraș', {lessonId: 'ACA.A1.02'})];
  const after = mergeLexicon(before, [{...oras, alsoIds: ['T.2']}]);
  const run = (words: WordEntry[]) => {
    const catalog = {
      exercises: new Map(), lessonIds: new Set<string>(), wordIds: new Set(words.map(word => word.id)),
      missions: new Map(), lessonExercises: new Map(), studyChapters: new Map(),
      wordRecall: new Map(words.map(word => [word.id, {wordId: word.id, prompt: word.ru, answers: [word.word], note: ''}])),
    } satisfies Catalog;
    const {snapshot, append} = createAccumulator(catalog);
    ['T.1', 'T.2', 'T.2'].forEach((wordId, index) => {
      append(validateEvent({id: `e.${index}`, type: 'wordReview', at: `2026-02-0${index + 1}T10:00:00.000Z`, payload: {wordId, mode: 'recall', answer: 'oraș'}}, catalog, snapshot));
    });
    return JSON.parse(JSON.stringify(snapshot));
  };
  assert.deepEqual(run(after), run(before));
  assert.deepEqual(after.map(word => word.id), before.map(word => word.id));
});
