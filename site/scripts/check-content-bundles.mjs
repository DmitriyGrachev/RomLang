import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtempSync, readFileSync, readdirSync, rmSync} from 'node:fs';
import {register} from 'node:module';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {catalog, modules, wordMap} from '../lib/course/data.ts';
import {coverageLink} from '../lib/course/coverage-material.ts';
import {deepSources} from '../lib/course/deep.ts';
import {endingCards} from '../lib/course/ending-cards.ts';
import {grade} from '../lib/course/engine.ts';
import * as original from '../lib/course/records.ts';
import {generate} from './bench-event-log.mjs';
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

async function rebuildGrader(data) {
  const {endingCards, transferPrompts, ...catalogFields} = data;
  const sets = ['lessonIds', 'wordIds', 'checkpointIds'];
  const rebuilt = Object.fromEntries(Object.entries(catalogFields).map(([key, value]) => [
    key, key === 'examProfile' ? value : sets.includes(key) ? new Set(value) : new Map(value),
  ]));

  // Exercise the real validator and reducer with both of their static lookups replaced.
  const suffix = '?from-grading-catalog';
  const overrides = new Map([
    ['ending-cards.ts', `export const endingCards = ${JSON.stringify(endingCards)};`],
    ['coverage-material.ts', `const prompts = new Map(${JSON.stringify(transferPrompts)});
      export const coverageLink = id => ({transferPrompt: prompts.get(id)});`],
  ]);
  const loader = `
    let suffix, overrides, scoped;
    export function initialize(data) {
      ({suffix, overrides} = data);
      scoped = new Set(['ending-practice.ts', 'deep-engine.ts', ...overrides.keys()]);
    }
    const basename = url => new URL(url).pathname.split('/').at(-1);
    export async function resolve(specifier, context, next) {
      const resolved = await next(specifier, context);
      if (context.parentURL?.endsWith(suffix) && scoped.has(basename(resolved.url))) {
        return {...resolved, url: resolved.url + suffix};
      }
      return resolved;
    }
    export function load(url, context, next) {
      const source = url.endsWith(suffix) && overrides.get(basename(url));
      return source ? {format: 'module', source, shortCircuit: true} : next(url, context);
    }
  `;
  register('data:text/javascript,' + encodeURIComponent(loader), {
    parentURL: import.meta.url, data: {suffix, overrides},
  });
  return {rebuilt, records: await import('../lib/course/records.ts' + suffix)};
}

function supplementalEvents(add) {
  const wordId = catalog.wordIds.values().next().value;
  const chapter = catalog.studyChapters.values().next().value;
  const lessonId = catalog.lessonExercises.keys().next().value;
  const exerciseId = catalog.lessonExercises.get(lessonId)[0];
  add('assist', {key: lessonId});
  for (const exerciseId of catalog.lessonExercises.get(lessonId)) {
    add('attempt', {exerciseId, answer: catalog.exercises.get(exerciseId).answers[0]});
  }
  add('cursor', {lessonId, index: 1});
  add('production', {lessonId, text: 'Am mers la piață.', criteria: [0]});
  add('finish', {lessonId});
  add('report', {exerciseId, text: 'Sample'});
  add('word', {wordId, saved: true});
  add('note', {wordId, text: 'Sample'});
  add('wordExposure', {wordId, mode: 'recall'});
  add('wordReview', {wordId, mode: 'recall', answer: catalog.wordRecall.get(wordId).answers[0]});
  add('checkpointExposure', {exerciseId: catalog.checkpointIds.values().next().value});
  for (const [missionId, mission] of catalog.missions) {
    for (const [variant, {nodes}] of mission.variants.entries()) {
      const choices = [];
      let node = nodes[0];
      while (node) {
        assert(choices.length < 20, `Cyclic first-choice path for ${missionId}`);
        choices.push(0);
        const next = node.options[0].next;
        node = next === 'done' ? undefined : nodes.find(candidate => candidate.id === next);
      }
      add('mission', {missionId, variant, choices});
    }
    add('realLife', {missionId, text: 'Am mers la piață.'});
  }
  for (const paper of catalog.examPapers.values()) {
    add('exam', {
      action: 'start', sessionId: `check-${paper.id}-${paper.version}`,
      paperId: paper.id, paperVersion: paper.version, mode: 'learning',
    });
  }
  for (const {id: chapterId, objectives} of catalog.studyChapters.values()) {
    for (const {id: objectiveId} of objectives) {
      if (coverageLink(objectiveId).transferPrompt) {
        add('study', {chapterId, objectiveId, action: 'review', answer: 'Am mers la piață.'});
      }
    }
  }
  for (const scenario of ['main', 'transfer']) {
    const questions = scenario === 'main' ? chapter.listening.questions : chapter.listening.transferQuestions;
    add('study', {
      chapterId: chapter.id, action: 'listening', scenario, answers: questions.map(item => item.answers[0]),
    });
    for (const action of ['writing', 'speaking']) {
      const targetId = add('study', {chapterId: chapter.id, action, scenario, answer: 'Am mers la piață.'});
      const task = chapter[action];
      const rubric = action === 'writing' && scenario === 'transfer' ? task.transferRubric ?? task.rubric : task.rubric;
      const scores = Object.fromEntries(rubric.map(({key}) => [key, 2]));
      add('study', {
        chapterId: chapter.id, action: 'feedback', targetId, evaluation: {source: 'self', scores, comment: ''},
      });
    }
  }
}

async function verifyGrading(data) {
  const {rebuilt, records} = await rebuildGrader(data);
  for (const [id, item] of [...catalog.exercises, ...catalog.wordRecall]) {
    const candidate = rebuilt.exercises.get(id) ?? rebuilt.wordRecall.get(id);
    for (const answer of [...item.answers, '', 'nu știu', item.answers[0]?.normalize('NFD').replace(/\p{M}/gu, '') ?? '']) {
      assert.deepStrictEqual(grade(answer, candidate), grade(answer, item), `Grade for ${id}`);
    }
  }
  const rawEvents = [];
  const {events, rejections} = generate(5000, 1, raw => rawEvents.push(raw));
  assert.deepStrictEqual(rejections, {});
  assert.equal(events.length, 5000);
  const generatedCount = rawEvents.length;
  const at = '2025-12-01T15:00:00.000Z';
  supplementalEvents((type, payload) => {
    const id = `check.${rawEvents.length}`;
    rawEvents.push({id, at, type, payload});
    return id;
  });
  const full = original.createAccumulator(catalog);
  const compact = records.createAccumulator(rebuilt);
  for (const raw of rawEvents) {
    const expected = original.validateEvent(raw, catalog, full.snapshot);
    const actual = records.validateEvent(raw, rebuilt, compact.snapshot);
    assert.deepStrictEqual(actual, expected, `Validation for ${raw.type}/${raw.id}`);
    full.append(expected);
    compact.append(actual);
  }
  assert.deepStrictEqual(compact.snapshot, full.snapshot, 'Replay differs');

  // Older attempt rows might have no canonical grade, skill or tag.
  const historical = full.snapshot.events.map(event => {
    if (!['attempt', 'wordReview', 'endingReview'].includes(event.type)) return event;
    const payload = {...event.payload};
    for (const key of ['result', 'tag', 'skill']) delete payload[key];
    return {...event, payload};
  });
  assert.deepStrictEqual(records.reduceEvents(historical, rebuilt), original.reduceEvents(historical, catalog));
  return {generatedCount, supplementalCount: rawEvents.length - generatedCount};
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
  verifyMembership(verifyHash(files), index.fragmentOwners.exerciseBundles);
  const {generatedCount, supplementalCount} = await verifyGrading(JSON.parse(files.get('grading-catalog.json')));
  console.log(`Verified ${files.size} files, SHA-256 and deterministic output.`);
  console.log(`${generatedCount} benchmark events + ${supplementalCount} supplemental events, 0 grading, validation or replay differences.`);
} finally {
  rmSync(temporary, {recursive: true, force: true});
}
