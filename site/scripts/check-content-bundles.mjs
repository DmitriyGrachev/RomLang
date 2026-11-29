import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync, readFileSync, readdirSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {catalog, modules, wordMap} from '../lib/course/data.ts';
import {coverageLink} from '../lib/course/coverage-material.ts';
import {deepSources} from '../lib/course/deep.ts';
import {endingCards} from '../lib/course/ending-cards.ts';
import {buildContentBundles, gradingCatalog, hashContent} from './build-content-bundles.mjs';

function readBundles(directory, prefix = '') {
  const files = new Map();
  for (const entry of readdirSync(directory, {withFileTypes: true})) {
    const path = join(directory, entry.name);
    const name = prefix + entry.name;
    if (entry.isDirectory()) {
      for (const [key, bytes] of readBundles(path, name + '/')) files.set(key, bytes);
    } else {
      files.set(name, readFileSync(path, 'utf8'));
    }
  }
  return files;
}

function verifyHash(files) {
  const {contentHash, ...metadata} = JSON.parse(files.get('index.json'));
  assert.match(contentHash, /^[a-f0-9]{64}$/);
  assert.equal(files.get('index.json'), JSON.stringify({...metadata, contentHash}) + '\n');
  const hashed = new Map(files);
  const items = new Map();
  const indexedFiles = new Set();
  for (const [key, path] of Object.entries(metadata.bundlePaths)) {
    const bytes = files.get(path);
    assert(bytes !== undefined, `Missing bundle ${path}`);
    assert.equal(path, `${createHash('sha256').update(bytes).digest('hex')}/${key}`);
    indexedFiles.add(path);
    items.set(key, JSON.parse(bytes));
  }
  for (const path of files.keys()) {
    assert(!path.includes('/') || indexedFiles.has(path), `Unindexed bundle ${path}`);
  }
  hashed.set('index.json', JSON.stringify(metadata) + '\n');
  assert.equal(hashContent(hashed), contentHash, 'Content hash differs from the files on disk');
  return items;
}

const serialized = value => JSON.parse(JSON.stringify(value));

function verifyMembership(items, exerciseBundles) {
  const seen = new Map();
  const exerciseFiles = new Map();
  const record = (kind, id, value, path) => {
    const key = kind + ':' + id;
    assert(!seen.has(key), `${key} appears in ${seen.get(key)?.path} and ${path}`);
    seen.set(key, {value, path});
  };
  for (const [path, bundle] of items) {
    const group = path.split('/')[0];
    const filenameId = path.slice(group.length + 1, -'.json'.length);
    const assertId = id => assert.equal(id, filenameId, `Bundle ID differs from filename: ${path}`);
    let exercises = [];
    if (group === 'deep') {
      assertId(bundle.chapter.id);
      assert.deepStrictEqual(Object.keys(bundle.sources), [...new Set(bundle.chapter.sourceIds)], path);
      for (const id of bundle.chapter.sourceIds) {
        assert.deepStrictEqual(bundle.sources[id], deepSources[id], `${path}: ${id}`);
      }
      exercises = bundle.chapter.exercises;
    } else if (group === 'lesson') {
      assertId(bundle.lesson.id);
      if (bundle.practice) assertId(bundle.practice.id);
      exercises = [...bundle.lesson.exercises, ...(bundle.practice?.exercises ?? [])];
    } else if (group === 'academy') {
      const {unit} = bundle;
      assertId(unit.id);
      exercises = [...unit.exercises, ...unit.checkpoint, ...unit.readings.flatMap(reading => reading.questions)];
    } else if (group === 'life') {
      assertId(bundle.id);
      exercises = bundle.exercises;
    } else if (group === 'exam') {
      if (bundle.legacy) {
        assertId('legacy-b2');
        exercises = [...bundle.legacy.grammar, ...bundle.legacy.reading.flatMap(reading => reading.questions)];
      } else {
        for (const paper of bundle.editions) {
          record('paper', paper.id + '@' + paper.version, paper, path);
          assertId(paper.id);
          for (const block of [...paper.reading, ...paper.listening, ...paper.language]) {
            for (const {id} of block.items) {
              assert(!exerciseFiles.has(id) || exerciseFiles.get(id) === path, `Exam exercise ${id} in multiple files`);
              exerciseFiles.set(id, path);
            }
          }
        }
      }
    } else if (group === 'dict') {
      for (const word of bundle.words) {
        assertId(word.moduleId.split('.')[0]);
        record('word', word.id, word, path);
      }
    } else if (group === 'endings') {
      for (const card of bundle) {
        assertId(card.group);
        record('ending', card.id, card, path);
      }
    }
    for (const exercise of exercises) record('exercise', exercise.id, exercise, path);
  }
  for (const [id, path] of exerciseFiles) {
    const other = seen.get('exercise:' + id);
    assert(!other || other.path === path, `Exercise ${id} appears in ${other?.path} and ${path}`);
  }
  const expected = (kind, entries) => {
    for (const [id, value] of entries) {
      const key = kind + ':' + id;
      const found = seen.get(key);
      assert(found, `Missing ${key}`);
      if (value !== undefined) assert.deepStrictEqual(found.value, serialized(value), key);
      seen.delete(key);
    }
  };
  assert.equal(Object.keys(exerciseBundles).length, catalog.exercises.size);
  for (const id of catalog.exercises.keys()) {
    assert.equal(exerciseBundles[id]?.join('/') + '.json', seen.get('exercise:' + id)?.path, id);
  }
  expected('exercise', catalog.exercises);
  expected('exercise', [...catalog.studyChapters.values()].flatMap(chapter =>
    chapter.exercises.map(item => [item.id, item])));
  expected('paper', catalog.examPapers);
  expected('word', [...catalog.wordIds].map(id => [id, wordMap.get(id)]));
  expected('ending', endingCards.map(card => [card.id, card]));
  assert.equal(seen.size, 0, `Unexpected content IDs: ${[...seen.keys()].slice(0, 10).join(', ')}`);
}

const temporary = mkdtempSync(join(tmpdir(), 'romlang-bundles-'));
try {
  const first = join(temporary, 'first');
  const second = join(temporary, 'second');
  buildContentBundles(first);
  buildContentBundles(second);
  const files = readBundles(first);
  assert.deepStrictEqual(files, readBundles(second), 'Generated outputs differ between runs');
  const index = JSON.parse(files.get('index.json'));
  assert.deepStrictEqual(
    index.modules.map(({id, lexical_coverage}) => [id, lexical_coverage]),
    modules.map(({id, lexical_coverage}) => [id, lexical_coverage]),
    'Module lexical coverage differs from the curriculum',
  );
  const items = verifyHash(files);
  verifyMembership(items, index.fragmentOwners.exerciseBundles);
  assert.deepStrictEqual(
    items.get('today.json').chapters.map(({id, examples}) => [id, examples]),
    [...catalog.studyChapters.values()].map(chapter => [
      chapter.id, chapter.examples.slice(0, 1).map(({ro, ru}) => ({ro, ru})),
    ]),
    'Today must include each selectable chapter’s first Romanian/Russian example',
  );
  // Grading/replay equivalence of the compact catalog lives in tests/server-catalog.test.ts.
  const serverOutput = new URL('../.generated/server/grading-catalog.json', import.meta.url);
  assert(!files.has('grading-catalog.json'), 'Public content includes the server grading catalog');
  assert.equal(readFileSync(serverOutput, 'utf8'), JSON.stringify(gradingCatalog()) + '\n',
    'Generated server grading catalog differs from its source projection');
  console.log(`Verified ${files.size} files, SHA-256, deterministic output and server catalog bytes.`);} finally {
  rmSync(temporary, {recursive: true, force: true});
}
