import assert from 'node:assert/strict';
import {mkdtempSync, readFileSync, readdirSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {catalog, wordMap} from '../lib/course/data.ts';
import {endingCards} from '../lib/course/ending-cards.ts';
import {buildContentBundles, hashContent} from './build-content-bundles.mjs';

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
  const logical = new Map();
  const items = new Map();
  for (const [path, bytes] of files) {
    if (path.startsWith(contentHash + '/')) {
      const itemPath = path.slice(contentHash.length + 1);
      items.set(itemPath, JSON.parse(bytes));
      logical.set(itemPath, bytes);
    } else {
      assert(!path.includes('/'), `Unexpected directory for ${path}`);
      logical.set(path, bytes);
    }
  }
  logical.set('index.json', JSON.stringify(metadata) + '\n');
  assert.equal(hashContent(logical), contentHash, 'Content hash differs from the files on disk');
  return items;
}

const serialized = value => JSON.parse(JSON.stringify(value));

function verifyMembership(items) {
  const seen = new Map();
  const exerciseFiles = new Map();
  const record = (kind, id, value, path) => {
    const key = kind + ':' + id;
    assert(!seen.has(key), `${key} appears in ${seen.get(key)?.path} and ${path}`);
    seen.set(key, {value, path});
  };
  for (const [path, bundle] of items) {
    const group = path.split('/')[0];
    let exercises = [];
    if (group === 'deep') {
      exercises = bundle.chapter.exercises;
    } else if (group === 'lesson') {
      exercises = [...bundle.lesson.exercises, ...(bundle.practice?.exercises ?? [])];
    } else if (group === 'academy') {
      const {unit} = bundle;
      exercises = [...unit.exercises, ...unit.checkpoint, ...unit.readings.flatMap(reading => reading.questions)];
    } else if (group === 'life') {
      exercises = bundle.exercises;
    } else if (group === 'exam') {
      if (bundle.legacy) {
        exercises = [...bundle.legacy.grammar, ...bundle.legacy.reading.flatMap(reading => reading.questions)];
      } else {
        for (const paper of bundle.editions) {
          record('paper', paper.id + '@' + paper.version, paper, path);
          assert.equal(path, `exam/${paper.id}.json`);
          for (const block of [...paper.reading, ...paper.listening, ...paper.language]) {
            for (const {id} of block.items) {
              assert(!exerciseFiles.has(id) || exerciseFiles.get(id) === path, `Exam exercise ${id} in multiple files`);
              exerciseFiles.set(id, path);
            }
          }
        }
      }
    } else if (group === 'dict') {
      for (const word of bundle.words) record('word', word.id, word, path);
    } else if (group === 'endings') {
      for (const card of bundle) record('ending', card.id, card, path);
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
  verifyMembership(verifyHash(files));
  const serverOutput = new URL('../.generated/server/grading-catalog.json', import.meta.url);
  assert.equal(readFileSync(serverOutput, 'utf8'), files.get('grading-catalog.json'),
    'Server grading catalog differs from the full bundle generation');
  console.log(`Verified ${files.size} files, SHA-256, deterministic output and server catalog bytes.`);
} finally {
  rmSync(temporary, {recursive: true, force: true});
}
