import test from 'node:test';
import assert from 'node:assert/strict';
import * as matcher from '../lib/course/romanian-glossary.ts';
import {tapSegments} from '../lib/course/word-tap.ts';
import {deepChapterMap, deepChapters} from '../lib/course/deep.ts';
import {searchWorkbook, workbookRows} from '../lib/course/view-data/workbook.ts';
import {bookLevels, workbookLevel, workbookChapters, workbookCount} from '../lib/course/workbook-index.ts';
import {
  bookPlace, checkWorkbook, joinPlace, loadWorkbook, newRound, plainPhrase, saveBookPlace, workbookMistakes, workbookNames, workbookOptions, workbookTiles,
  type BookPlace,
} from '../lib/course/workbook.ts';
import {chapterRows, pathCaption, pathGroups, type PathChapter} from '../lib/course/view-data/path.ts';

const byLevel = await Promise.all(bookLevels.map(loadWorkbook));
const lessons = byLevel.flat();
const tasks = lessons.flatMap(lesson => lesson.tasks);
const find = (id: string) => tasks.find(task => task.id === id)!;

test('all workbook lessons can be reached from their level and their own chapter', () => {
  assert.deepEqual(bookLevels.map(workbookCount), [20, 26, 35, 35, 40]);
  assert.equal(lessons.length, 156);
  assert.deepEqual(lessons.map(l => l.chapter), deepChapters.map(c => c.id));
  assert.equal(new Set(lessons.map(l => l.id)).size, workbookChapters.size);
  assert.equal(workbookLevel('bogus'), undefined);
  assert.equal(workbookLevel('wb-a0-09'), undefined);
  assert.equal(workbookLevel(), 'A0');
  for (const level of bookLevels) assert.equal(workbookLevel(level), level);
  for (const lesson of lessons) {
    const source = deepChapterMap.get(lesson.chapter);
    assert.ok(source, lesson.id);
    assert.equal(source.level, lesson.level);
    assert.equal(workbookLevel(lesson.id), lesson.level);
    assert.equal(workbookChapters.get(lesson.chapter), lesson.id);
    const rows = chapterRows({id: lesson.chapter, legacyLessonIds: [], academyIds: []} as unknown as PathChapter,
      {lessons: [], academy: []});
    assert.deepEqual(rows.filter(row => row.key === 'workbook').map(row => row.actions[0].id), [lesson.id]);
    assert.ok(lesson.rule.trim() && lesson.title.trim() && lesson.topic.trim());
    assert.equal(lesson.examples.length, 2);
    for (const line of lesson.examples) assert.ok(line.ro && line.ru);
    const {cue, translation, ask, sample, meaning} = lesson.talk;
    assert.ok(cue && translation && ask && sample && meaning);
    assert.equal(lesson.tasks.length, lesson.level === 'A0' ? 6 : /^wb-[ab]\d-\d\d$/.test(lesson.id) ? 8 : 10);
    if (/^wb-[ab]\d-\d\d$/.test(lesson.id)) {
      for (const kind of ['choice', 'gap', 'listen', 'order']) {
        const single = lesson.level === 'A0' && (kind === 'gap' || kind === 'order');
        assert.equal(lesson.tasks.filter(t => t.kind === kind).length, single ? 1 : 2, lesson.id + ' ' + kind);
      }
    }
    assert.deepEqual(new Set(lesson.tasks.map(t => t.kind)), new Set(['order', 'choice', 'gap', 'listen']));
    assert.doesNotMatch(JSON.stringify(lesson), /[şŞţŢ]/u);
  }
});

test('both routes keep the path titles, order, original numbering and optional reading lessons', () => {
  for (const level of byLevel) {
    for (const route of ['fast', 'full'] as const) {
      const expected = pathGroups(deepChapters.filter(c => c.level === level[0].level), route);
      const rows = workbookRows(level, route);
      assert.deepEqual(rows.map(row => row.lesson.chapter),
        [...expected.main, ...expected.later, ...expected.sounds].map(chapter => chapter.id));
      for (const [i, row] of rows.entries()) {
        const chapter = deepChapterMap.get(row.lesson.chapter)!;
        assert.equal(row.title, pathCaption(chapter).title);
        if (chapter.profile === 'phrase') assert.equal(row.title, chapter.title);
        assert.equal(row.number, i + 1);
        assert.deepEqual(searchWorkbook(rows, String(i + 1)), [row]);
        assert.ok(searchWorkbook(rows, row.title).includes(row));
      }
    }
  }
  const rows = workbookRows(byLevel[0], 'fast');
  assert.equal(searchWorkbook(rows, 'кассе')[0].lesson.chapter, 'G.A0.11');
  assert.equal(searchWorkbook(rows, '  G.A0.11 ')[0].lesson.id, 'wb-a0-11');
  assert.deepEqual(searchWorkbook(rows, '12345'), []);
  assert.equal(searchWorkbook(rows, 'nu iau punga am o sacosa')[0].lesson.id, 'wb-a0-11');
  assert.equal(searchWorkbook(rows, 'Doriti si o punga cum platiti')[0].lesson.id, 'wb-a0-11');
  assert.equal(searchWorkbook(rows, 'Вам ещё пакет')[0].lesson.id, 'wb-a0-11');
  assert.equal(searchWorkbook(rows, '  '), rows);
});

test('old lesson links and the keys used by saved bookmarks remain stable', () => {
  const legacy = lessons.filter(l => !/^wb-[ab]\d-\d\d$/.test(l.id));
  assert.deepEqual(legacy.map(l => l.id).sort(), [
    'wb-hello', 'wb-again', 'wb-cafe', 'wb-meet', 'wb01', 'wb02', 'wb-shop', 'wb03', 'wb04', 'wb-trip',
    'wb05', 'wb06', 'wb07', 'wb-register', 'wb08', 'wb09', 'wb10', 'wb-deal',
  ].sort());
  assert.equal(legacy.flatMap(l => l.tasks).length, 164);
  for (const lesson of legacy) {
    const stored = {...newRound(), round: 2, marks: ['ok', 'warn']};
    const store = {
      getItem: (key: string) => key === 'romlang-workbook-v1:user:' + lesson.id ? JSON.stringify(stored) : null,
      setItem: () => assert.fail('opening a bookmark must not overwrite it'),
    };
    assert.deepEqual(bookPlace(store, 'user', lesson), stored);
    assert.deepEqual(lesson.tasks.map(t => t.id), lesson.tasks.map((_, i) => lesson.id + '.practice.' + (i + 1)));
  }
});

// The tiles may include punctuation and multi-word groups. A plausible
// alternative is useful only when the learner can actually produce it.
function canArrange(tiles: string[], answer: string): boolean {
  if (tiles.length === 1) return tiles[0] === answer;
  return tiles.some((tile, i) => answer.startsWith(tile + ' ') &&
    canArrange(tiles.filter((_, n) => n !== i), answer.slice(tile.length + 1)));
}

test('each exercise has an original phrase, a reachable key and feedback', () => {
  assert.equal(tasks.length, 1236);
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
        assert.ok(canArrange(workbookTiles(task), plainPhrase(key)), task.id + ' ' + key);
        assert.equal(checkWorkbook(task, key), 'ok');
        assert.equal(checkWorkbook(task, plainPhrase(key)), 'ok');
        assert.equal(checkWorkbook(task, key, true), 'help');
      }
      for (let round = 1; round <= 10; round++) {
        const tiles = workbookOptions(task, round);
        assert.equal(checkWorkbook(task, tiles.join(' ')), 'bad', task.id);
        assert.deepEqual(tiles.sort(), workbookTiles(task).sort());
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
    const glossary = lesson.words;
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
  const context = lessons.find(l => l.id === 'wb-cafe')!.words;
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

test('tiles do not show where the phrase starts and ends', () => {
  const order = tasks.filter(task => task.kind === 'order');
  assert.equal(order.length, 292);
  // Names are the only words that also have a capital letter inside a sentence.
  const inside = new Set(tasks.flatMap(({ro}) => [...ro.matchAll(/(?<![.!?„”"] ?)\s(\p{Lu}\p{Ll}+)/gu)].map(match => match[1])));
  for (const task of order) {
    const tiles = workbookTiles(task);
    const word = /^\p{L}+/u.exec(task.ro)![0];
    assert.equal(workbookNames.has(word), /^\p{Lu}/u.test(tiles[0]), task.id);
    if (inside.has(word)) assert.ok(workbookNames.has(word), task.id + ' ' + word);
    assert.doesNotMatch(tiles.at(-1)!, /[.!?…]$/u, task.id);
    assert.equal(new Set([task.ro, ...task.alternatives ?? []]).size, 1 + (task.alternatives?.length ?? 0), task.id);
    for (const key of task.alternatives ?? []) assert.equal(/[.!?]+$/.exec(key)![0], /[.!?]+$/.exec(task.ro)![0], key);
  }
  const water = find('wb-a0-19.practice.3');
  assert.equal(checkWorkbook(water, 'în bucătărie nu avem apă rece'), 'ok');
  assert.equal(checkWorkbook(water, 'apă rece în bucătărie nu avem'), 'bad');
});

test('the journal continues a lesson on another device and never erases marks of this browser', () => {
  const lesson = lessons.find(item => item.id === 'wb-hello')!;
  const at = '2026-12-22T10:00:00.000Z';
  const empty = newRound();
  assert.equal(joinPlace(empty, undefined, lesson), empty);
  const record = {round: 1, marks: {1: 'ok', 2: 'bad'} as const, done: false, at};
  assert.deepEqual(joinPlace(empty, record, lesson), {...empty, marks: ['ok', 'bad']});
  const local: BookPlace = {...empty, marks: ['ok', 'ok', 'warn']};
  assert.deepEqual(joinPlace(local, record, lesson).marks, ['ok', 'bad', 'warn']);
  assert.deepEqual(joinPlace(empty, {...record, marks: {2: 'ok'}}, lesson).marks, []);
  const marks = Object.fromEntries(lesson.tasks.map((_, i) => [i + 1, 'ok' as const]));
  const done = joinPlace(empty, {...record, marks, done: true, completedAt: at}, lesson);
  assert.ok(done.done && done.completed && done.marks.length === lesson.tasks.length);
  // A new round started here is ahead of the journal; one started elsewhere is ahead of this browser.
  const next = newRound(done);
  assert.deepEqual(joinPlace({...next, completed: false}, {...record, completedAt: at}, lesson), next);
  assert.deepEqual(joinPlace(done, {...record, round: 2, marks: {}}, lesson), next);
});

test('the list of mistakes keeps the round each mark belongs to', () => {
  const [first, second] = lessons;
  const place = (marks: BookPlace['marks'], round = 1): BookPlace => ({...newRound(), round, marks});
  assert.deepEqual(workbookMistakes([
    {lesson: first, place: place(['ok', 'bad', 'warn', 'help'])}, {lesson: second, place: place(['bad'], 3)},
  ]), [{lesson: first, index: 1, round: 1}, {lesson: first, index: 3, round: 1}, {lesson: second, index: 0, round: 3}]);
});
