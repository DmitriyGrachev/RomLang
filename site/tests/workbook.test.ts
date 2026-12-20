import test from 'node:test';
import assert from 'node:assert/strict';
import * as matcher from '../lib/course/romanian-glossary.ts';
import {tapSegments} from '../lib/course/word-tap.ts';
import {deepChapterMap} from '../lib/course/deep.ts';
import {workbookChapters, workbookCount} from '../lib/course/workbook-index.ts';
import {
  bookLessons, bookLevels, bookPlace, checkWorkbook, newRound, saveBookPlace, workbook, workbookOptions, workbookWords,
  type BookPlace,
} from '../lib/course/workbook.ts';
import {chapterRows, type PathChapter} from '../lib/course/view-data/path.ts';

const lessons = bookLevels.flatMap(bookLessons);
const tasks = lessons.flatMap(lesson => lesson.tasks);
const find = (id: string) => tasks.find(task => task.id === id)!;

test('all workbook lessons can be reached from their level and their own chapter', () => {
  assert.deepEqual(bookLevels.map(workbookCount), [4, 3, 3, 4, 4]);
  assert.equal(lessons.length, 18);
  assert.deepEqual(new Set(lessons), new Set(workbook));
  assert.equal(new Set(lessons.map(l => l.id)).size, workbookChapters.size);
  assert.deepEqual(bookLessons('bogus'), []);
  for (const lesson of lessons) {
    const source = deepChapterMap.get(lesson.chapter);
    assert.ok(source, lesson.id);
    assert.equal(source.level, lesson.level);
    assert.equal(workbookChapters.get(lesson.chapter), lesson.id);
    const rows = chapterRows({id: lesson.chapter, legacyLessonIds: [], academyIds: []} as unknown as PathChapter,
      {lessons: [], academy: []});
    assert.deepEqual(rows.filter(row => row.key === 'workbook').map(row => row.actions[0].id), [lesson.id]);
    assert.ok(lesson.rule.trim() && lesson.title.trim() && lesson.topic.trim());
    assert.equal(lesson.examples.length, 2);
    for (const line of lesson.examples) assert.ok(line.ro && line.ru);
    const {cue, translation, ask, sample, meaning} = lesson.talk;
    assert.ok(cue && translation && ask && sample && meaning);
    assert.equal(lesson.tasks.length, lesson.level === 'A0' ? 6 : 10);
    assert.deepEqual(new Set(lesson.tasks.map(t => t.kind)), new Set(['order', 'choice', 'gap', 'listen']));
    assert.doesNotMatch(JSON.stringify(lesson), /[şŞţŢ]/u);
  }
});

test('each exercise has an original phrase, a reachable key and feedback', () => {
  assert.equal(tasks.length, 164);
  assert.equal(new Set(tasks.map(t => t.ro)).size, tasks.length);
  assert.equal(new Set(tasks.map(t => t.id)).size, tasks.length);
  for (const task of tasks) {
    assert.ok(task.ask && task.ru && task.ro && task.why && task.objectiveId, task.id);
    assert.match(task.ru, /[а-яё]/iu, task.id);
    assert.doesNotMatch(task.ro, /[а-яё_]/iu, task.id);
    assert.equal(task.mode, 'practice');
    assert.equal(checkWorkbook(task, ''), 'bad');
    const options = workbookOptions(task, 1);
    assert.deepEqual(workbookOptions(task, 1), options);
    if ('text' in task) {
      assert.equal(task.text.split('___').length, 2);
      assert.equal(task.text.replace('___', task.answers[0]), task.ro, task.id);
    }
    if (task.kind === 'order') {
      assert.equal(task.tiles.join(' '), task.ro, task.id);
      for (const key of [task.ro, ...(task.alternatives ?? [])]) {
        assert.equal(checkWorkbook(task, key), 'ok');
        assert.equal(checkWorkbook(task, key, true), 'help');
      }
      for (let round = 1; round <= 10; round++) {
        const tiles = workbookOptions(task, round);
        assert.equal(checkWorkbook(task, tiles.join(' ')), 'bad', task.id);
        assert.deepEqual(tiles.sort(), [...task.tiles].sort());
      }
    } else if (task.kind === 'gap') {
      assert.deepEqual(options, []);
      for (const key of task.answers) {
        assert.equal(checkWorkbook(task, key), 'ok');
        assert.equal(checkWorkbook(task, key, true), 'help');
        assert.equal(checkWorkbook(task, '  ' + key.toLocaleUpperCase('ro') + '.  '), 'ok');
      }
    } else {
      assert.equal(new Set(options).size, 3);
      assert.equal(options.length, 3);
      assert.deepEqual(options.filter(word => checkWorkbook(task, word) === 'ok'), task.answers);
      assert.equal(task.answers.length, 1);
      assert.equal(checkWorkbook(task, task.answers[0], true), 'help');
    }
  }
});

test('allow a second word order, keep the amount hidden and distinguish missing from incorrect letters', () => {
  const meet = find('wb-meet.practice.3');
  assert.equal(checkWorkbook(meet, 'Deci la cinci ne vedem la metrou?'), 'ok');
  assert.equal(checkWorkbook(meet, 'Deci ne vedem la cinci la metrou?'), 'ok');
  const change = find('wb-shop.practice.10');
  assert.ok(change.promptRu && !change.promptRu.includes('три'));
  const cafe = tasks.find(t => t.kind === 'gap' && t.answers[0] === 'gătește')!;
  assert.equal(checkWorkbook(cafe, 'gateste'), 'warn');
  assert.equal(checkWorkbook(cafe, 'gâtește'), 'bad');
  assert.equal(checkWorkbook(cafe, 'găteşte'), 'ok');
  assert.equal(checkWorkbook(find('wb08.practice.10'), 'vo'), 'bad');
});

test('resume by account and lesson, retain completion during replay, refuse stale writes', () => {
  const values = new Map<string, string>();
  const store = {getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => {values.set(key, value);}};
  const [lesson, other] = lessons;
  const first = bookPlace(store, 'user', lesson);
  const partial: BookPlace = {...first, marks: ['ok','bad','warn','help']};
  assert.equal(saveBookPlace(store, 'user', lesson, first, partial), 'saved');
  assert.deepEqual(bookPlace(store, 'user', lesson), partial);
  assert.deepEqual(bookPlace(store, 'user', other), first);
  assert.deepEqual(bookPlace(store, null, lesson), first);
  assert.deepEqual(bookPlace(store, 'other', lesson), first);
  const done: BookPlace = {...partial, marks: lesson.tasks.map(() => 'ok'), done: true, completed: true};
  assert.equal(saveBookPlace(store, 'user', lesson, partial, done), 'saved');
  assert.equal(saveBookPlace(store, 'user', lesson, first, partial), 'conflict');
  assert.deepEqual(bookPlace(store, 'user', lesson), done);
  const replay = newRound(done);
  assert.ok(replay.completed && !replay.done && !replay.marks.length);
  assert.equal(saveBookPlace(store, 'user', lesson, done, replay), 'saved');
  assert.deepEqual(bookPlace(store, 'user', lesson), replay);
});

test('workbook words have translations in context, with no leaks to other lessons or masked text', () => {
  for (const lesson of lessons) {
    const glossary = workbookWords[lesson.id];
    const seen = new Set<string>();
    const lines = [...lesson.examples, ...lesson.tasks].map(item => item.ro).concat(lesson.talk.sample, lesson.talk.cue);
    for (const line of lines) {
      const segments = tapSegments(matcher, line, lesson.chapter, [], glossary);
      assert.equal(segments.map(segment => segment.text).join(''), line);
      for (const {text, word} of segments) {
        if (!/^[\p{Script=Latin}\p{M}]+(?:[-’'][\p{Script=Latin}\p{M}]+)*$/u.test(text)) continue;
        seen.add(text.toLocaleLowerCase('ro'));
        assert.ok(word?.meaning && word.draft.ru, lesson.id + ' ' + text);
      }
    }
    for (const key of Object.keys(glossary)) assert.ok(seen.has(key), lesson.id + ' ' + key);
  }
  const context = workbookWords['wb-cafe'];
  const tap = (answers: string[], local?: typeof context) =>
    tapSegments(matcher, 'O limonadă.', 'G.A0.16', answers, local).find(s => s.text === 'limonadă');
  const before = tap([]);
  assert.equal(tap([], context)?.word?.draft.ru, 'лимонад');
  assert.equal(tap(['limonadă'], context)?.word, undefined);
  assert.deepEqual(tap([]), before);
});

test('invalid bookmarks, inaccessible storage and read errors cannot break a lesson or erase a prior result', () => {
  const lesson = lessons[0];
  const empty = newRound();
  let wrote = false;
  const store = {getItem: () => {throw Error('blocked');}, setItem: () => {wrote = true;}};
  assert.deepEqual(bookPlace(store, 'user', lesson), empty);
  assert.equal(saveBookPlace(store, 'user', lesson, empty, empty), 'unavailable');
  assert.equal(wrote, false);
  assert.equal(saveBookPlace(null, null, lesson, empty, empty), 'unavailable');
  for (const raw of ['{', 'null', JSON.stringify({...empty, marks: ['unexpected']}),
    JSON.stringify({...empty, marks: Array(50).fill('ok')}), JSON.stringify({...empty, done: true, completed: true})]) {
    assert.deepEqual(bookPlace({...store, getItem: () => raw}, null, lesson), empty);
  }
});
