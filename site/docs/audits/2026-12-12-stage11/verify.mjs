// Run from site with node --experimental-strip-types after building the grading catalog.
import {execFileSync} from 'node:child_process';
import assert from 'node:assert/strict';
import {isDeepStrictEqual} from 'node:util';
import {readFileSync, writeFileSync} from 'node:fs';
import {dictionary, wordRecallMap, catalog} from '../../../lib/course/data.ts';
import {serverCatalog} from '../../../lib/course/server-catalog.ts';
import {deepChapters} from '../../../lib/course/deep.ts';
import {createGlossaryMatcher} from '../../../lib/course/glossary-match.ts';
import {romanianGlossary, visibleLanguageSupport, romanianTextSegments, findRomanianPhraseMatches} from '../../../lib/course/romanian-glossary.ts';
import {publishedCoverage} from '../../../lib/course/coverage-material.ts';
import {lexiconEntries, findLexiconEntry} from '../../../lib/course/lexicon-data.ts';
import {formatLexiconGrammar, lexiconSense, cardWord} from '../../../lib/course/lexicon.ts';
import {loadLexiconFiles, loadBaseDictionary, LEVELS} from '../../../scripts/lexicon-shared.mjs';
import {lemmaTotals} from '../../../scripts/validate-lexicon.mjs';

const base = 'e813480';
const read = file => JSON.parse(readFileSync('content/' + file + '.json', 'utf8'));
const prior = file => JSON.parse(execFileSync('git', ['show', base + ':site/content/' + file + '.json'],
  {encoding: 'utf8', maxBuffer: 24 * 1024 * 1024}));
const rows = [];
const changes = (file, id, a, b) => {
  const keys = [...new Set([...Object.keys(a), ...Object.keys(b)])]
    .filter(key => !isDeepStrictEqual(a[key], b[key]));
  if (keys.length) rows.push([file, id, b.lemma ?? b.word ?? b.ro, keys.join(', ')]);
};
const oldEntries = [];
const entries = obj => Array.isArray(obj) ? obj : obj.entries;
for (const {name, data} of loadLexiconFiles()) {
  const old = entries(prior('lexicon/' + name.slice(0, -5)));
  oldEntries.push(...old);
  const identity = list => list.map(({id, lemma, level, chapterIds}) => ({id, lemma, level, chapterIds}));
  assert.deepEqual(identity(entries(data)), identity(old), name);
  entries(data).forEach((entry, i) => changes('lexicon/' + name, entry.id, old[i], entry));
}
const countEntries = rows.length;
assert.equal(oldEntries.length, lexiconEntries.length);
const words = [], academy = [], keys = new Map(), expected = [];
for (const level of LEVELS.slice(1)) {
  for (const file of [level, 'depth-' + level]) {
    const old = prior(file), current = read(file);
    old.dictionary.forEach((card, i) => {
      const now = current.dictionary[i];
      changes(file, card.id, card, now);
      for (const field of ['stress','forms','pos','ru','examples','productive']) card[field] = now[field];
      if (card.id === 'B2.d2033') {
        assert.equal(now.en, 'postal receiving clerk');
        card.en = now.en;
      }
      words.push([card.id, card.word]);
    });
    if (file === 'depth-B2') {
      const lesson = old.lessons.find(item => item.id === 'B2.31');
      for (const id of ['B2.31.e10', 'B2.31.e11', 'B2.31.e12']) {
        const exercise = lesson.exercises.find(item => item.id === id);
        assert.match(exercise.text, /Recepționista a arătat/);
        exercise.text = exercise.text.replace('Recepționista a arătat', 'Recepționera a arătat');
      }
      const words = old.lessonTeaching.find(item => item.lessonId === 'B2.31').words;
      assert.equal(words[3].ro, 'recepționist');
      words[3].ru = 'сотрудник службы приёма отправлений (редкое слово)';
      words.splice(3, 0, {ro: 'recepționera', ru: 'сотрудница стойки регистрации'});
    }
    if (file === 'depth-B1') {
      const words = old.lessonTeaching.find(item => item.lessonId === 'B1.46').words;
      assert.equal(words[0].ro, 'risipă');
      words[0].ru = 'расточительство, напрасная трата';
    }
    assert.ok(isDeepStrictEqual(current, old), file);
  }
  const file = 'academy/' + level, old = prior(file), current = read(file);
  old.forEach((unit, n) => unit.words.forEach((card,i) => {
    const now = current[n].words[i], id = unit.id + '.w' + (i + 1);
    academy.push([id, card.ro]);
    keys.set(id, card.answers);
    changes(file, id, card, now);
    card.forms = now.forms;
    card.example = now.example;
  }));
  assert.ok(isDeepStrictEqual(current, old), file);
}
const oldMap = new Map(oldEntries.flatMap(entry =>
  [entry.id,...entry.alsoIds ?? []].map(id => [id,entry])));
expected.push(...words, ...academy, ...lexiconEntries.filter(e=>e.id.startsWith('LX.')).map(e=>[e.id,cardWord(oldMap.get(e.id))]));
assert.deepEqual(dictionary.map(w=>[w.id,w.word]),expected);
for (const item of prior('practice-a1.1').wordRecall) keys.set(item.wordId, item.answers);
const server = serverCatalog(), relinked = [];
for (const word of dictionary) {
  const {id, lexiconId} = word;
  const answers = keys.get(id) ?? [word.word];
  for (const bank of [wordRecallMap,server.wordRecall]) assert.deepEqual(bank.get(id)?.answers, answers, id);
  if (oldMap.get(id)?.id !== lexiconId) relinked.push(id);
  if (!lexiconId) continue;
  const entry = findLexiconEntry(lexiconId);
  assert.ok(entry && (entry.id === id || entry.alsoIds?.includes(id)), id);
  const sense = lexiconSense(entry, id);
  assert.equal(word.lexGrammar, formatLexiconGrammar(sense), id);
  assert.deepEqual(word.lexExample ?? word.examples[0], sense.example, id);
  assert.equal(word.lexTranslation ?? word.ru, sense.ru, id);
  assert.equal(word.lexNote, sense.note, id);
}
assert.deepEqual(relinked, ['A2.d2077']);
const before = createGlossaryMatcher(romanianGlossary, prior('course-language-index'));
let changedGlosses = 0, practices = 0;
for (const chapter of deepChapters) {
  for (const {id, mode, prompt, context, choices} of chapter.exercises) {
    if (mode !== 'practice') continue;
    practices++;
    const texts = [prompt, context ?? '', ...choices ?? []];
    const old = before.visibleLanguageSupport(texts, chapter.id);
    const current = visibleLanguageSupport(texts, chapter.id);
    assert.deepEqual(current.words.map(w => w.surface), old.words.map(w => w.surface), id);
    let changed = !isDeepStrictEqual(old, current);
    for (const text of texts) {
      assert.deepEqual(findRomanianPhraseMatches(text, chapter.id), before.findRomanianPhraseMatches(text, chapter.id), id);
      const options = {chapterId: chapter.id};
      const segments = romanianTextSegments(text, options);
      const original = before.romanianTextSegments(text, options);
      assert.deepEqual(segments.map(s => [s.text, !!s.entry]), original.map(s => [s.text, !!s.entry]), id);
      if (!isDeepStrictEqual(segments, original)) changed = true;
    }
    if (changed) changedGlosses++;
  }
}
assert.deepEqual([practices, changedGlosses], [2297, 80]);
for (const [id,link] of Object.entries(publishedCoverage)) {
  for (const source of [catalog,server]) assert.equal(source.transferPrompt(id), link.transferPrompt, id);
}
const totals = lemmaTotals(loadBaseDictionary(), lexiconEntries);
assert.equal(totals.single, 4049);
assert.equal(totals.expressions, 250);
const report = ['# Изменённые словарные статьи и исходные карточки', '',
  'Сравнение с ' + base + '. В таблице приведены все изменённые поля верхнего уровня. Подробные решения и источники находятся в папке authors.', '',
  '| Файл | ID | Слово | Поля |','|---|---|---|---|', ...rows.map(row => '| ' + row.join(' | ') + ' |'), ''].join('\n');
const path = new URL('./changes.md', import.meta.url);
if (process.argv.includes('--write')) writeFileSync(path, report);
else assert.ok(readFileSync(path, 'utf8').replaceAll('\r\n', '\n') === report, 'changes.md is stale');
console.log({totals, entries: lexiconEntries.length, changed: countEntries, cards: dictionary.length,
  changedCards: rows.length - countEntries, relinked, notes: lexiconEntries.filter(e => e.note).length,
  senses: lexiconEntries.reduce((n, e) => n + Object.keys(e.cardSenses ?? {}).length, 0),
  goals: Object.keys(publishedCoverage).length, practices, changedGlosses});
