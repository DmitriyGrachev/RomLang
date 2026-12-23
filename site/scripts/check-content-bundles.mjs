import assert from 'node:assert/strict';
import {isDeepStrictEqual} from 'node:util';
import {createHash} from 'node:crypto';
import {mkdtempSync, readFileSync, readdirSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {brotliCompressSync} from 'node:zlib';
import topicIndex from '../lib/course/topic-index.json' with {type: 'json'};
import {phraseMap, phraseRecall} from '../lib/course/phrase-catalog.ts';
import {phraseCards} from './build-phrase-cards.mjs';
import {academyUnits} from '../lib/course/academy.ts';
import {catalog, lifeUnits, modules, wordMap} from '../lib/course/data.ts';
import d0 from '../content/dialogues/A0.json' with {type: 'json'};
import d1 from '../content/dialogues/A1.json' with {type: 'json'};
import d2 from '../content/dialogues/A2.json' with {type: 'json'};
import d3 from '../content/dialogues/B1.json' with {type: 'json'};
import d4 from '../content/dialogues/B2.json' with {type: 'json'};
import dt from '../content/dialogues/topics.json' with {type: 'json'};
import extraPractice from '../content/extra-practice.json' with {type: 'json'};
import topics from '../content/topics.json' with {type: 'json'};
import wordSets from '../content/word-sets.json' with {type: 'json'};
import wordSetIndex from '../lib/course/word-set-index.json' with {type: 'json'};
import editions from '../content/deep/editions.json' with {type: 'json'};
import {isOptionalChapter, pathOrder, pathPrerequisites} from '../lib/course/learner-path.ts';
import {deepSources} from '../lib/course/deep.ts';
import {writingAssignment} from '../lib/course/deep-writing.ts';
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

function answerKey(item) {
  if (!item || item === 'published') return item;
  const {answers, kind, caseSensitive, punctuationSensitive, acceptMissingMarks} = item;
  return {answers, kind, caseSensitive, punctuationSensitive, acceptMissingMarks};
}

function verifyPath(items, index) {
  const route = items.get('route.json');
  const today = items.get('today.json');
  assert.deepStrictEqual(today.chapters.map(({id, level, order, strand, legacyLessonIds, academyIds, sectionId}) =>
    ({id, level, order, strand, legacyLessonIds, academyIds, sectionId})), route.chapters);
  for (const key of ['academy', 'life', 'sections']) assert.deepStrictEqual(today[key], route[key], key);
  const ordered = pathOrder([...catalog.studyChapters.values()]);
  const first = catalog.studyChapters.has('G.A0.09') ? 'G.A0.09' : 'G.A1.25';
  assert.equal(ordered[0].id, first);
  assert.deepStrictEqual(index.deep.map(({id, order, prerequisites}) => [id, order, prerequisites]),
    ordered.map((chapter, i) => [chapter.id, i + 1, pathPrerequisites(chapter, first)]));
  for (const chapter of today.chapters) {
    const source = catalog.studyChapters.get(chapter.id);
    assert.deepEqual(chapter.exercises, serialized(source.exercises.map(({id, objectiveId, familyId, mode, practiceRevision, sinceSchedulePolicy}) =>
      ({id, objectiveId, familyId, mode, practiceRevision, sinceSchedulePolicy}))));
  }
  const expected = ordered.map(({id, level, strand, legacyLessonIds, academyIds}, index) => {
    const sameLevel = modules.filter(module => module.level === level);
    const scores = sameLevel.map(module => module.lessons.filter(lesson => legacyLessonIds.includes(lesson.id)).length);
    const sectionId = level === 'A0' ? `A0:${encodeURIComponent(strand)}` : sameLevel[scores.indexOf(Math.max(...scores))]?.id;
    return {id, level, order: index + 1, strand, legacyLessonIds, academyIds, sectionId};
  });
  assert.deepStrictEqual(route.chapters, expected, 'Chapter fields and primary sections differ from the course');
  assert.deepStrictEqual(route.academy, academyUnits.map(unit => ({id: unit.id, writingId: unit.writing.id})));
  assert.deepStrictEqual(route.life, lifeUnits.map(({id, level, anchorLessonId}) => ({
    id, level, anchorLessonId, sectionId: modules.find(module => module.lessons.some(lesson => lesson.id === anchorLessonId))?.id,
  })));
  const a0 = expected.filter(chapter => chapter.level === 'A0');
  const sections = [
    ...[...new Map(a0.map(({id, sectionId, strand}) => [sectionId, isOptionalChapter(id) ? 'Звуки и письмо — подробно' : strand]))].map(([id, title]) =>
      ({id, title, level: 'A0', order: a0.find(chapter => chapter.sectionId === id).order})),
    ...modules.map(({id, title, level, checkpoint_id}, index) => ({id, title, level, order: index + 1, checkpointId: checkpoint_id})),
  ].map(section => ({
    ...section,
    chapterIds: expected.filter(chapter => chapter.sectionId === section.id).map(({id}) => id),
    situationIds: route.life.filter(unit => unit.sectionId === section.id).map(({id}) => id),
  })).filter(section => section.checkpointId || section.chapterIds.length || section.situationIds.length);
  assert.deepStrictEqual(route.sections, serialized(sections), 'Sections must preserve course order, checkpoints and situations');
  assert(route.sections.every(section => !/\s/.test(section.id)), 'Section IDs must work in HTML ID references');
}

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
    } else if (group === 'phrases') {
      assertId('A0');
      assert.deepEqual(bundle.recall, [...phraseRecall.values()]);
      if (catalog.studyChapters.has('G.A0.09')) {
        assert.deepEqual(phraseCards([...catalog.studyChapters.values()], [...phraseMap.values()]), bundle.words);
      }
      for (const word of bundle.words) record('word', word.id, word, path);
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
  expected('word', [...catalog.wordIds].map(id => [id, wordMap.get(id) ?? phraseMap.get(id)]));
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
  assert.deepStrictEqual(items.get('dialogues/all.json'), [...d0, ...d1, ...d2, ...d3, ...d4, ...dt]);
  assert.deepStrictEqual(items.get('extra-practice/all.json'), extraPractice);
  assert.deepStrictEqual(topicIndex, topics.map(({id, title, after, dialogue, words}) =>
    ({id, title, after, dialogue, words})), 'Update topic-index.json');
  for (const {id, cards} of topics) {
    assert.ok(cards, id);
    assert.deepStrictEqual(items.get('topics/' + id + '.json'), cards, id);
  }
  assert.deepStrictEqual(wordSetIndex, wordSets.map(({id, title, words}) =>
    ({id, title, words: Object.keys(words)})), 'Update word-set-index.json');
  const pictures = items.get('sets/pictures.json');
  for (const {id, words} of wordSets) {
    const cards = items.get('sets/' + id + '.json');
    assert.deepStrictEqual(Object.keys(cards), Object.keys(words), id);
    for (const [word, picture] of Object.entries(words)) {
      assert.equal(cards[word].picture, picture, word);
      assert.equal(pictures[word], picture, word);
    }
  }
  verifyMembership(items, index.fragmentOwners.exerciseBundles);
  verifyPath(items, index);
  const bundled = {exercises: {}, productive: {}, listening: {}};
  for (const {chapter, editions: part} of items.values()) {
    if (!part || !chapter) continue;
    const gradingIndex = {};
    for (const [id, entry] of Object.entries(part.exercises)) {
      const latest = chapter.exercises.find(item => item.id === id);
      assert(latest, id);
      if (entry.before14) {
        assert(Object.keys(entry.before14).every(key => ['answers', 'prompt', 'hint', 'explanation'].includes(key)), id);
        assert((entry.before14.answers ?? []).every(answer => latest.answers.includes(answer)), id);
      }
      // Every older edition is compared with the last text before rules 14.
      const exercise = {...latest, ...entry.before14};
      if (entry.before10 || id === 'G.A1.24.practice.04') {
        assert.equal(id, 'G.A1.24.practice.04');
        assert.deepEqual(entry.before10, {kind: 'gap', answers: ['apoi', 'după aceea', 'pe urmă']}, id);
        assert.deepEqual(serialized(answerKey(exercise)), {
          ...entry.before10, answers: [...entry.before10.answers, 'după care'],
        }, id);
      }
      let compatibleDrafts;
      if (entry.before9) {
        assert.equal(chapter.level, 'A1', id);
        const fields = ['explanation', 'hint', 'prompt'];
        if ('translation' in entry.before9) {
          assert(['G.A1.10.control.vorba-cu-sora', 'G.A1.19.retention.a279'].includes(id), id);
          assert(entry.before9.translation.trim() && exercise.translation.trim(), id);
          assert.notEqual(entry.before9.translation, exercise.translation, id);
          fields.push('translation');
        }
        assert.deepEqual(Object.keys(entry.before9).sort(), fields, id);
      }
      if (entry.before11) {
        assert(/^G\.A2\.(02|03|08|13|14|26|27|31|33|35)$/.test(chapter.id), id);
        assert.deepEqual(Object.keys(entry.before11).sort(), ['explanation', 'hint'], id);
        assert.notDeepEqual(entry.before11, {hint: exercise.hint, explanation: exercise.explanation}, id);
      }
      if (entry.before13) {
        assert(!entry.before9 && !entry.before10 && !entry.before11, id);
        assert.equal(entry.before13.kind, exercise.kind, id);
        assert(entry.before13.answers.every(answer => exercise.answers.includes(answer)), id);
      }
      if (entry.before9) {
        const {context, translation, choices} = exercise;
        const earlier = serialized({...(entry.before10 ?? answerKey(exercise)), context, translation, choices, ...entry.before9});
        const compatible = ['published', 'base', 'before7'].filter(key =>
          isDeepStrictEqual(entry[key] === 'published' ? entry.published : entry[key], earlier));
        if (compatible.length) compatibleDrafts = compatible;
      }
      gradingIndex[id] = {
        published: answerKey(entry.published), base: answerKey(entry.base), before7: answerKey(entry.before7),
        before9: entry.before9 && true,
        before10: entry.before10,
        before11: entry.before11 && true,
        before13: answerKey(entry.before13),
        before14: entry.before14 && (entry.before14.answers ? {answers: entry.before14.answers} : {}),
        compatibleDrafts,
      };
    }
    for (const [id, entry] of Object.entries(part.productive)) {
      assert(id.startsWith(chapter.id + '.'), id);
      if (chapter.level === 'A1' || chapter.level === 'A2') {
        const current = id.endsWith('.speaking') ? chapter.speaking
          : writingAssignment(chapter, id.endsWith('.transfer') ? 'transfer' : 'main');
        assert(entry.base && !entry.changedAt, id);
        assert.equal(entry.edition, entry.previous ? 3 : 2, id);
        const old = entry.previous ?? (entry.base === 'published' ? entry.published : entry.base);
        assert.notDeepEqual(old, current, id);
        if (entry.previous || (id.includes('.writing.') && !entry.published)) {
          const rubric = old.rubric.map((row, i) => ({...row, label: current.rubric[i].label}));
          assert.deepEqual({...old, prompt: current.prompt, rubric}, current, id);
        }
      }
      gradingIndex[id] = {edition: entry.edition, changedAt: entry.changedAt, published: entry.published && true};
    }
    // The full old transcripts stay out of student bundles. Only the prior
    // answer keys and whether the recording changed belong in grading data.
    for (const scenario of ['main','transfer']) {
      const id = chapter.id + '.listen.' + scenario;
      const archive = editions.listening[id];
      if (!archive) continue;
      const script = scenario === 'main' ? chapter.listening.script : chapter.listening.transferScript;
      gradingIndex[id] = {
        edition: 2, sameScript: archive.script === script || undefined,
        previousQuestions: archive.questions.map(({answers, frames}) => ({answers, frames})),
      };
      bundled.listening[id] = archive;
    }
    assert.deepEqual(serialized(gradingIndex), chapter.editionIndex);
    Object.assign(bundled.exercises, part.exercises);
    Object.assign(bundled.productive, part.productive);
  }
  assert.ok(bundled.exercises['G.A1.24.practice.04']?.before10);
  assert.deepEqual(bundled, editions);
  assert.deepStrictEqual(
    items.get('today.json').chapters.map(({id, examples}) => [id, examples]),
    pathOrder([...catalog.studyChapters.values()]).map(chapter => [
      chapter.id, chapter.examples.slice(0, 1).map(({ro, ru}) => ({ro, ru})),
    ]),
    'Today must include each selectable chapter’s first Romanian/Russian example',
  );
  // Grading/replay equivalence of the compact catalog lives in tests/server-catalog.test.ts.
  const serverOutput = new URL('../.generated/server/grading-catalog.json', import.meta.url);
  assert(!files.has('grading-catalog.json'), 'Public content includes the server grading catalog');
  const serverBytes = readFileSync(serverOutput, 'utf8');
  for (const [id, chapter] of JSON.parse(serverBytes).studyChapters) {
    assert.deepStrictEqual(chapter.editionIndex, catalog.studyChapters.get(id).editionIndex, id);
    const keys = new Map(chapter.exercises.map(item => [item.id, answerKey(item)]));
    for (const item of catalog.studyChapters.get(id).exercises) {
      assert.deepStrictEqual(keys.get(item.id), answerKey(item), item.id);
    }
  }
  assert.equal(serverBytes, JSON.stringify(gradingCatalog()) + '\n',
    'Generated server grading catalog differs from its source projection');
  console.log(`Verified ${files.size} files, SHA-256, deterministic output and server catalog bytes.`);
  console.log(`Server grading SHA-256: ${createHash('sha256').update(serverBytes).digest('hex')}`);
  for (const key of ['route.json', 'today.json']) {
    console.log(`${key}: ${brotliCompressSync(files.get(index.bundlePaths[key])).length} bytes Brotli`);
  }
} finally {
  rmSync(temporary, {recursive: true, force: true});
}
