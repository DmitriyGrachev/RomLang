import assert from 'node:assert/strict';
import test from 'node:test';
import type {ContentIndex, TodayProjection} from '../lib/course/content-client.ts';
import {catalog, dictionary, wordMap, wordRecallMap} from '../lib/course/data.ts';
import {DEEP_VERSION} from '../lib/course/deep-grading.ts';
import {importEvents} from '../lib/course/learning-io.ts';
import {resumeEnvelope} from '../lib/course/learning-state.ts';
import {MemoryLearningStore} from '../lib/course/learning-store.ts';
import {getStateV2, postEventsV2} from '../lib/course/learning-sync-v2.ts';
import {serverCatalog} from '../lib/course/server-catalog.ts';
import type {LearningEvent} from '../lib/course/types.ts';
import {phraseMap} from '../lib/course/phrase-catalog.ts';
import {createAccumulator, emptySnapshot, validateEvent} from '../lib/course/records.ts';
import {DAY_MS} from '../lib/course/review-schedules.ts';
import {deferWordBundle, reviewQueueData, restoreReviewPortion} from '../lib/course/view-data/review.ts';
import {generate} from '../scripts/bench-event-log.mjs';

const id = 'phrase.A0.09.01';
const start = Date.parse('2026-10-24T12:00:00Z');
const at = (day: number) => new Date(start + day * DAY_MS).toISOString();
const chapters = ['G.A0.09', 'G.A0.13'].map(id => ({
  id, objectives: [], phraseIds: ['phrase.A0.09.01'],
  exercises: ['a', 'b'].map(key => ({id: id + '.' + key, mode: 'practice'})),
}));
const projection = {chapters, wordIds: [id]} as unknown as TodayProjection;
const index = {lessonExercises: {}, fragmentOwners: {exerciseBundles: {}}} as unknown as ContentIndex;

test('Два направления через сутки после первой полной практики, без дублей и фиктивных попыток', () => {
  const {snapshot, append} = createAccumulator(catalog);
  const queue = (now: number) => reviewQueueData({projection, index, snapshot, now, chapters: new Map()});
  function attempt(chapterId: string, key: string, day: number) {
    snapshot.study.push({chapterId, chapterVersion: DEEP_VERSION, exerciseId: chapterId + '.' + key,
      at: at(day), id: String(snapshot.study.length), mode: 'practice', action: 'attempt',
      skill: 'listening', assisted: false});
  }
  attempt('G.A0.13', 'b', 0);
  assert.equal(queue(start).nextDue, Infinity);
  attempt('G.A0.13', 'a', -1);
  attempt('G.A0.13', 'b', 0.5);
  attempt('G.A0.09', 'a', 0.25);
  attempt('G.A0.09', 'b', 0.5);
  const before = queue(start + DAY_MS - 1);
  assert.equal(before.nextDue, start + DAY_MS);
  assert.equal(before.totalDue, 0);
  assert.equal(queue(start + DAY_MS).breakdown.word, 2);
  assert.deepEqual(snapshot.wordReviews, {});
  for (const [day, step] of [[1, 1], [2, 3], [5, 7], [12, 14], [26, 30]]) {
    append(validateEvent({type: 'wordReview', id: 'check.' + day, at: at(day),
      payload: {wordId: id, mode: 'recognition', recalled: true}}, catalog, snapshot));
    const data = queue(Date.parse(at(day)));
    assert.deepEqual(data.items.map(item => item.key), ['word:' + id + ':recall']);
    assert.equal(data.nextDue, Date.parse(at(day + step)));
  }
});

test('Фразы не меняют старые колоды и не открываются по одному импортированному ответу', () => {
  assert.deepEqual([...wordMap.keys()], dictionary.map(word => word.id));
  assert.equal(wordRecallMap.size, dictionary.length);
  for (const key of phraseMap.keys()) {
    assert(!wordMap.has(key) && !wordRecallMap.has(key));
    assert(catalog.wordIds.has(key) && catalog.wordRecall.has(key));
  }
  const snapshot = emptySnapshot();
  snapshot.wordReviews[id + ':recall'] = {due: at(0), lastAt: at(-1), attempts: 1, streak: 1};
  const data = reviewQueueData({projection, index, snapshot, now: start, chapters: new Map()});
  assert.equal(data.totalDue, 0);
  assert.equal(data.nextDue, Infinity);
});

test('Ошибочный импорт до практики не обходит первый срок, более поздний срок сохраняется', async () => {
  const store = new MemoryLearningStore();
  const grading = serverCatalog();
  const early: LearningEvent = {id: 'early', type: 'wordReview', at: at(-5),
    payload: {wordId: id, mode: 'recall', answer: 'greșit'}};
  assert.equal((await importEvents(store, 'early', grading, [early], at(0))).accepted, 1);
  const snapshot = resumeEnvelope(catalog, (await getStateV2(store, 'early', grading)).envelope).snapshot();
  const queue = (now: number) => reviewQueueData({projection, index, snapshot, now, chapters: new Map()});
  assert.equal(queue(start).nextDue, Infinity);
  for (const exercise of chapters[0].exercises) {
    snapshot.study.push({chapterId: chapters[0].id, chapterVersion: DEEP_VERSION, exerciseId: exercise.id,
      at: at(0), id: exercise.id, action: 'attempt', mode: 'practice', skill: 'listening', assisted: false});
  }
  const boundary = start + DAY_MS;
  for (const now of [start, boundary - 1]) {
    assert.equal(queue(now).totalDue, 0);
    assert.equal(queue(now).nextDue, boundary);
  }
  const due = queue(boundary);
  assert.equal(due.nextDue, Infinity);
  assert.equal(due.totalDue, 2);
  assert.ok(due.dueItems.every(item => item.due === at(1) && item.overdueDays === 0));
  assert.equal(snapshot.wordReviews[id + ':recall'].due, at(-5));
  snapshot.wordReviews[id + ':recall'].due = at(3);
  assert.equal(queue(boundary).nextDue, Date.parse(at(3)));
  assert.deepEqual(queue(boundary).items.map(item => item.key), ['word:' + id + ':recognition']);
});

test('Фиксированная история выбирает прежние слова в том же порядке без LX и фраз', () => {
  const pool = new Set([...wordRecallMap.keys()].filter(key => !key.startsWith('LX.')));
  const ids: string[] = [];
  generate(2200, 1, (event: LearningEvent) => {
    if (event.type === 'wordReview') ids.push(String(event.payload.wordId));
  });
  assert.equal(pool.size, 1794);
  assert.deepEqual(ids.slice(0, 4), ['ACA.B2.15.w5', 'B1.d009', 'A2.d2061', 'A1.d118']);
  assert.ok(ids.every(key => pool.has(key) || key.startsWith('custom.bench.')));
});

test('Если пакет всей порции недоступен, можно открыть слово из следующей, сохранив долг по фразам', () => {
  const phraseIds = [...phraseMap.keys()].slice(0, 5);
  const word = 'A1.d001';
  const snapshot = emptySnapshot();
  const source = {...projection, wordIds: [...phraseIds, word], chapters: [
    {...projection.chapters[0], phraseIds},
  ]};
  for (const exercise of source.chapters[0].exercises) {
    snapshot.study.push({chapterId: chapters[0].id, chapterVersion: DEEP_VERSION, exerciseId: exercise.id,
      at: at(-3), id: exercise.id, action: 'attempt', mode: 'practice', skill: 'listening', assisted: false});
  }
  snapshot.wordReviews[word + ':recall'] = {due: at(0), lastAt: at(-1), attempts: 1, streak: 1};
  const queue = reviewQueueData({projection: source, index, snapshot, now: start, chapters: new Map()});
  const keys = queue.items.map(item => item.key);
  assert.equal(keys.length, 5);
  assert.ok(keys.every(key => key.startsWith('word:phrase.')));
  const owners: ContentIndex['fragmentOwners']['words'] = {[word]: 'A1'};
  for (const id of phraseIds) owners[id] = 'A0';
  const next = deferWordBundle({keys, index: 0, draft: 'черновик',
    previousKeys: [], startedAt: start, updatedAt: start, pendingIds: [], feedback: [], shownWordIds: []},
    owners, queue.dueItems, start);
  assert.deepEqual(next?.keys, ['word:' + word + ':recall']);
  assert.deepEqual(next?.previousKeys, []);
  assert.equal(next?.draft, undefined);
});

test('Сервер принимает оба направления, повторная доставка и импорт не удваивают попытки', async () => {
  const store = new MemoryLearningStore();
  const grading = serverCatalog();
  const events: LearningEvent[] = [
    {id: 'hear', at: new Date(start + 1).toISOString(), type: 'wordExposure', payload: {wordId: id, mode: 'recognition'}},
    {id: 'show', at: new Date(start + 1).toISOString(), type: 'wordExposure', payload: {wordId: id, mode: 'recall'}},
    {id: 'listen', at: at(0), type: 'wordReview', payload: {wordId: id, mode: 'recognition', recalled: true}},
    {id: 'answer', at: at(0.5), type: 'wordReview', payload: {wordId: id, mode: 'recall', answer: 'Bună ziua!'}},
  ];
  const send = () => postEventsV2(store, 'test', grading, {events, baseRevision: 0}, at(1));
  assert.equal((await send()).accepted.length, 4);
  assert.equal((await send()).accepted.length, 0);
  assert.deepEqual(await importEvents(store, 'test', grading, events, at(1)), {accepted: 0, skipped: 4});
  const restored = resumeEnvelope(catalog, (await getStateV2(store, 'test', grading)).envelope).snapshot();
  assert.equal(restored.wordAttempts[id].length, 2);
  assert.equal(restored.wordReviews[id + ':recognition'].streak, 1);
  assert.equal(restored.wordReviews[id + ':recall'].streak, 0);
});

test('Возврат пропускает факультатив и не подставляет его черновик в следующую карточку', () => {
  const key = 'word:' + id + ':recognition';
  const restored = restoreReviewPortion({keys: ['objective:G.A0.08.o1', key], index: 0, draft: 'старый',
    previousKeys: [], startedAt: start, updatedAt: start, pendingIds: [], feedback: [], shownWordIds: []}, []);
  assert.deepEqual(restored.keys, [key]);
  assert.equal(restored.draft, undefined);
});
