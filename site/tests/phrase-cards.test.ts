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
import {reviewQueueData, restoreReviewPortion} from '../lib/course/view-data/review.ts';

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

test('Сервер принимает оба направления, повторная доставка и импорт не удваивают попытки', async () => {
  const store = new MemoryLearningStore();
  const grading = serverCatalog();
  const events: LearningEvent[] = [
    {id: 'show', at: at(0), type: 'wordExposure', payload: {wordId: id, mode: 'recall'}},
    {id: 'listen', at: at(0), type: 'wordReview', payload: {wordId: id, mode: 'recognition', recalled: true}},
    {id: 'answer', at: at(0), type: 'wordReview', payload: {wordId: id, mode: 'recall', answer: 'Bună ziua!'}},
  ];
  const send = () => postEventsV2(store, 'test', grading, {events, baseRevision: 0}, at(1));
  assert.equal((await send()).accepted.length, 3);
  assert.equal((await send()).accepted.length, 0);
  assert.deepEqual(await importEvents(store, 'test', grading, events, at(1)), {accepted: 0, skipped: 3});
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
