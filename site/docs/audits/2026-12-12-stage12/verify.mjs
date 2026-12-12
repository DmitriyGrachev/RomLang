// Run from site after npm run build. All requests read files from that build.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {createContentClient} from '../../../lib/course/content-client.ts';
import {deepChapters, deepChapterMap, deepExerciseMap, studyLevels} from '../../../lib/course/deep.ts';
import {dictionary, lessonMap} from '../../../lib/course/data.ts';
import {serverCatalog} from '../../../lib/course/server-catalog.ts';
import {buildLessonSteps} from '../../../lib/course/lesson-steps.ts';
import {gradeDeepAnswer} from '../../../lib/course/deep-grading.ts';
import {hashContent} from '../../../scripts/build-content-bundles.mjs';

const read = file => readFileSync('dist/client/content/' + file);
const {contentHash, ...index} = JSON.parse(read('index.json'));
const files = new Map([['index.json', JSON.stringify(index) + '\n']]);
for (const [logical, path] of Object.entries(index.bundlePaths)) {
  assert.match(path, /^[a-f0-9]{64}\/(?:[\p{L}\d_-]+\/)?[\p{L}\d_.-]+\.json$/u);
  const bytes = read(path);
  const digest = createHash('sha256').update(bytes).digest('hex');
  assert.equal(path, digest + '/' + logical);
  files.set(path, bytes.toString('utf8'));
}
assert.equal(hashContent(files), contentHash);
const requests = new Set();
const client = createContentClient(async path => {
  assert.ok(path.startsWith('/content/'), path);
  assert.ok(!requests.has(path), 'unexpected duplicate request ' + path);
  requests.add(path);
  const key = path.slice('/content/'.length);
  assert.ok(files.has(key), key);
  return new Response(read(key), {headers: {'Content-Type': 'application/json'}});
});
const [manifest, route, today] = await Promise.all([client.loadIndex(), client.loadRoute(), client.loadToday()]);
assert.equal(manifest.contentHash, contentHash);
const ids = items => items.map(item => item.id);
const ordered = ids(deepChapters);
assert.deepEqual(ids(manifest.deep), ordered);
assert.deepEqual(ids(route.chapters), ordered);
assert.deepEqual(ids(today.chapters), ordered);
assert.deepEqual(route.sections.flatMap(section => section.chapterIds).sort(), [...ordered].sort());

const server = serverCatalog();
let answers = 0, steps = 0, practice = 0, pending = 0;
const reached = new Set(), objectives = new Set(), exercises = new Set();
for (const meta of manifest.deep) {
  const bundle = await client.loadChapter(meta.id);
  const {chapter, coverage, visuals} = bundle;
  assert.equal(await client.loadChapter(meta.id), bundle);
  assert.deepEqual(chapter, JSON.parse(JSON.stringify(deepChapterMap.get(meta.id))), meta.id);
  assert.ok(visuals.length, meta.id);
  for (const id of chapter.prerequisites) assert.ok(reached.has(id), id);
  reached.add(chapter.id);
  const grader = server.studyChapters.get(chapter.id);
  assert.deepEqual(meta.objectiveIds, ids(chapter.objectives));
  assert.deepEqual(ids(grader.objectives), meta.objectiveIds);
  assert.deepEqual(ids(grader.exercises), ids(chapter.exercises));
  for (const id of meta.objectiveIds) {
    assert.ok(!objectives.has(id) && (coverage[id].transferPrompt || coverage[id].transfer === true), id);
    objectives.add(id);
    assert.equal(server.transferPrompt(id), coverage[id].transferPrompt);
  }
  const lesson = buildLessonSteps(chapter, [], coverage);
  const guided = lesson.filter(step => step.kind === 'practice');
  assert.equal(lesson[0].kind, 'theory');
  assert.deepEqual(ids(guided).sort(), ids(chapter.exercises.filter(x => x.mode === 'practice')).sort());
  steps += lesson.length;
  practice += guided.length;
  for (const [i, task] of chapter.exercises.entries()) {
    assert.ok(!exercises.has(task.id), task.id);
    exercises.add(task.id);
    assert.equal(manifest.exerciseOwner[task.id], chapter.id);
    assert.ok(meta.objectiveIds.includes(task.objectiveId));
    const key = grader.exercises[i];
    assert.equal(key.objectiveId, task.objectiveId);
    assert.equal(key.mode, task.mode);
    assert.deepEqual(key.answers, task.answers);
    if (task.kind === 'explain') {
      assert.equal(gradeDeepAnswer('O explicație.', key).status, 'pending');
      pending++;
      continue;
    }
    assert.ok(task.answers.length, task.id);
    for (const answer of task.answers) {
      const result = gradeDeepAnswer(answer, key);
      assert.equal(result.status, 'correct', task.id);
      assert.deepEqual(result, gradeDeepAnswer(answer, task));
      answers++;
    }
    assert.equal(gradeDeepAnswer('∅', key).status, 'incorrect', task.id);
  }
}
assert.deepEqual([reached.size, objectives.size, exercises.size, steps, practice], [144, 432, 4887, 3305, 2297]);
const cards = new Map();
for (const level of studyLevels.slice(1)) {
  const {words, recall} = await client.loadDictionary(level);
  for (const [i, word] of words.entries()) {
    assert.ok(!cards.has(word.id), word.id);
    cards.set(word.id, word);
    assert.deepEqual(recall[i].answers, server.wordRecall.get(word.id).answers);
  }
}
assert.equal(cards.size, dictionary.length);
for (const word of dictionary) assert.deepEqual(cards.get(word.id), JSON.parse(JSON.stringify(word)), word.id);
for (const {id} of manifest.lessons) {
  const {lesson} = await client.loadLesson(id);
  assert.equal(lesson.id, id);
  assert.deepEqual(ids(lesson.exercises), server.lessonExercises.get(id));
}

// Check original ownership and modes, irrespective of changes to wording and grading rules.
const published = file => JSON.parse(execFileSync('git', ['show', '6476988:site/content/' + file + '.json'],
  {encoding: 'utf8', maxBuffer: 32 * 1024 * 1024}));
const previous = studyLevels.flatMap(level => published('deep/' + level));
const reserves = published('deep/recovery');
let preserved = 0;
for (const chapter of previous) {
  assert.deepEqual(ids(deepChapterMap.get(chapter.id).objectives), ids(chapter.objectives));
  assert.equal(reserves[chapter.id].length, chapter.objectives.length);
  const added = chapter.objectives.map(({id}) => ({id: id + '.recovery', mode: 'retention', objectiveId: id}));
  for (const {id, mode, objectiveId} of [...chapter.exercises, ...added]) {
    assert.equal(manifest.exerciseOwner[id], chapter.id);
    assert.equal(deepExerciseMap.get(id).objectiveId, objectiveId);
    assert.equal(deepExerciseMap.get(id).mode, mode);
    preserved++;
  }
}
assert.deepEqual([previous.length, preserved], [120, 3686]);
let oldLessons = 0, oldItems = 0;
for (const level of studyLevels.slice(1)) {
  for (const file of [level, 'depth-' + level]) {
    for (const lesson of published(file).lessons) {
      assert.ok(lessonMap.has(lesson.id));
      for (const item of lesson.exercises) {
        assert.equal(manifest.exerciseOwner[item.id], lesson.id);
        oldItems++;
      }
      oldLessons++;
    }
  }
}
assert.deepEqual([oldLessons, oldItems], [192, 1920]);
assert.deepEqual([cards.size, answers, pending], [4933, 7262, 328]);
console.log({contentHash, files: files.size - 1, requests: requests.size, chapters: reached.size,
  objectives: objectives.size, exercises: exercises.size, steps, practice, answers, pending, cards: cards.size,
  originalChapters: previous.length, preserved, oldLessons, oldItems});

await import('./priority.mjs');
await import('./fresh.mjs');
await import('./restore.mjs');
