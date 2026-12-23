import assert from 'node:assert/strict';
import test from 'node:test';
import {GRADING_RULES} from '../lib/course/grading-rules.ts';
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
import {createAccumulator, emptySnapshot, reduceEvents, validateEvent} from '../lib/course/records.ts';
import {DAY_MS, studyDayStart} from '../lib/course/review-schedules.ts';
import {bucharestDay} from '../lib/course/daily-event.ts';
import {
  deferWordBundle, newReviewCheckpoint, phraseAudioExposure, phraseSolutionExposure,
  preparePhraseReveal, prepareReviewAnswer, reviewQueueData, restoreReviewPortion,
  reviewSaveBase, settleReviewCheckpoint, withReviewWrites,
} from '../lib/course/view-data/review.ts';
import {generate} from '../scripts/bench-event-log.mjs';

const id = 'phrase.A0.09.01';
const start = Date.parse('2026-10-24T12:00:00Z');
const at = (day: number) => new Date(start + day * DAY_MS).toISOString();
/** Cards come due at the start of the study day. */
const dayStart = (day: number) => studyDayStart(bucharestDay(at(day))!);
const chapters = ['G.A0.09', 'G.A0.13'].map(id => ({
  id, objectives: [], phraseIds: ['phrase.A0.09.01'],
  exercises: ['a', 'b'].map(key => ({id: id + '.' + key, mode: 'practice'})),
}));
const projection = {chapters, wordIds: [id]} as unknown as TodayProjection;
const index = {lessonExercises: {}, fragmentOwners: {exerciseBundles: {}}} as unknown as ContentIndex;

test('Два направления на следующий день после первой полной практики, без дублей и фиктивных попыток', () => {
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
  attempt('G.A0.13', 'b', 0.3);
  attempt('G.A0.09', 'a', 0.2);
  attempt('G.A0.09', 'b', 0.3);
  const before = queue(dayStart(1) - 1);
  assert.equal(before.nextDue, dayStart(1));
  assert.equal(before.totalDue, 0);
  assert.equal(queue(dayStart(1)).totalDue, 1);
  // Two cards of one phrase never share a study day: listening goes first, writing waits for the next day.
  assert.deepEqual(queue(start + DAY_MS).dueItems.map(item => item.key), ['word:' + id + ':recognition']);
  assert.deepEqual(snapshot.wordReviews, {});
  for (const [day, step] of [[1, 1], [3, 3], [6, 7], [13, 14], [27, 30]]) {
    const check = (mode: string, day: number, answer: object) => {
      assert.deepEqual(queue(Date.parse(at(day))).items.map(item => item.key), ['word:' + id + ':' + mode]);
      append(validateEvent({type: 'wordReview', id: 'check.' + day, at: at(day),
        payload: {wordId: id, mode, ...answer}}, catalog, snapshot));
      assert.equal(queue(Date.parse(at(day))).totalDue, 0);
      assert.equal(Date.parse(snapshot.wordReviews[id + ':' + mode].due), dayStart(day + step));
    };
    check('recognition', day, {recalled: true});
    check('recall', day + 1, {answer: 'Bună ziua!'});
  }
  assert.equal(queue(Date.parse(at(28))).nextDue, dayStart(57));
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
  const boundary = dayStart(1);
  for (const now of [start, boundary - 1]) {
    assert.equal(queue(now).totalDue, 0);
    assert.equal(queue(now).nextDue, boundary);
  }
  const due = queue(boundary);
  assert.equal(due.nextDue, Infinity);
  assert.deepEqual(due.dueItems.map(item => item.key), ['word:' + id + ':recognition']);
  assert.ok(due.dueItems.every(item => Date.parse(item.due) === boundary && item.overdueDays === 0));
  assert.equal(snapshot.wordReviews[id + ':recall'].due, at(-5));
  const heard = snapshot.wordReviews[id + ':recognition'] = {due: at(2), lastAt: at(1), attempts: 1, streak: 1};
  const writing = queue(start + 2 * DAY_MS).dueItems;
  assert.deepEqual(writing.map(item => [item.key, Date.parse(item.due)]), [['word:' + id + ':recall', boundary]]);
  snapshot.wordReviews[id + ':recall'].due = at(3);
  assert.deepEqual(queue(start + 2 * DAY_MS).items.map(item => item.key), ['word:' + id + ':recognition']);
  heard.due = at(8);
  assert.equal(queue(start + 2 * DAY_MS).nextDue, Date.parse(at(3)));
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
    {id: 'answer', at: at(0.3), type: 'wordReview', payload: {wordId: id, mode: 'recall', answer: 'Bună ziua!'}},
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

const recognition = {kind: 'word', mode: 'recognition', refId: id} as const;
const recall = {...recognition, mode: 'recall'} as const;

test('Быстрая самооценка после подтверждения перевода сохраняет ответ и не дублирует его', () => {
  const key = 'word:' + id + ':recognition';
  const portion = {keys: [key], index: 0, previousKeys: [], startedAt: start, updatedAt: start,
    pendingIds: [], feedback: [], shownWordIds: []};
  const {outbox} = newReviewCheckpoint();
  const {writes} = preparePhraseReveal(recognition, 'skip', false, false, outbox, portion, emptySnapshot(), start)!;
  const shown = {...newReviewCheckpoint(), ...withReviewWrites(outbox, portion, key, writes, start, false)};
  const exposure = writes[0];
  const saved = settleReviewCheckpoint(shown, new Map([[exposure.id, exposure]]), new Set());
  const rendered = shown.portion;
  const base = reviewSaveBase(rendered, saved.portion, rendered);
  assert.ok(base);
  const answer = prepareReviewAnswer(recognition, '', false, true, emptySnapshot(), start);
  const updated = withReviewWrites(saved.outbox, base, key, [answer], start, false);
  assert.deepEqual(updated.portion.feedback, [{key, event: exposure}]);
  assert.deepEqual(updated.portion.pendingIds, [answer.id]);
  assert.deepEqual(updated.outbox.prepared, [{key, event: answer}]);
  assert.equal(reviewSaveBase(rendered, updated.portion, rendered), undefined);
  const confirmed = settleReviewCheckpoint({...saved, ...updated}, new Map([[answer.id, answer]]), new Set());
  assert.equal(reviewSaveBase(rendered, confirmed.portion, rendered), undefined);
  const rejected = settleReviewCheckpoint(shown, new Map(), new Set([exposure.id]));
  assert.equal(reviewSaveBase(rendered, rejected.portion, rendered), undefined);
  assert.equal(reviewSaveBase(rendered, {...saved.portion!, draft: 'другая версия'}, rendered), undefined);
  assert.equal(reviewSaveBase(rendered, rendered, portion), portion);
});

function compareAt(time: number) {
  const {outbox} = newReviewCheckpoint();
  const portion = {keys: ['word:' + id + ':recognition'], index: 0, previousKeys: [], startedAt: time,
    updatedAt: time, pendingIds: [], feedback: [], shownWordIds: []};
  const audio = {...phraseAudioExposure(id), at: new Date(time).toISOString()};
  const reveal = preparePhraseReveal(recognition, 'compare', true, false, outbox, portion, emptySnapshot(), time)!;
  const {lockedAt, id: revealId} = reveal.translation!;
  assert.equal(lockedAt, time);
  const answer = prepareReviewAnswer(recognition, '', true, false, emptySnapshot(), time, revealId);
  assert.equal(answer.payload.assisted, false);
  return {audio, show: reveal.writes[0], answer};
}

test('V2 проверяет устаревшую самооценку на момент сравнения, исключая только собственное раскрытие', async () => {
  const grading = serverCatalog();
  // Help lasts until the start of the next study day.
  const yesterday = dayStart(0) - start;
  for (const delta of [yesterday - 1, yesterday, -60_000, 0, 1]) {
    const store = new MemoryLearningStore();
    const send = (events: LearningEvent[]) =>
      postEventsV2(store, 'race', grading, {events, baseRevision: 0}, at(2));
    const foreign = compareAt(start + delta);
    const own = compareAt(start);
    await send([foreign.audio, foreign.show]);
    await send([own.audio, own.show]);
    // A newer reveal from a third device must not hide an earlier one or help retroactively.
    await send([compareAt(start + 60_000).show]);
    const assisted = delta <= 0 && delta >= yesterday;
    const before = (await getStateV2(store, 'race', grading)).envelope;
    assert.equal(resumeEnvelope(catalog, before).validate(own.answer).payload.assisted, assisted);
    const receipt = await send([own.answer]);
    assert.equal(receipt.accepted[0].payload.assisted, assisted, String(delta));
    assert.equal((await send([own.audio, own.show, own.answer])).accepted.length, 0);
    const after = (await getStateV2(store, 'race', grading)).envelope.state;
    assert.equal(after.wordAttempts[id].length, 1);
    assert.equal(after.wordReviews[id + ':recognition'].streak, assisted ? 0 : 1);
  }
});

test('V2 защищает RU → RO после звука, показа текста и решения, даже при обратном порядке доставки', async () => {
  const grading = serverCatalog();
  const {audio, show} = compareAt(start);
  const first = prepareReviewAnswer(recall, 'Bună ziua!', undefined, false, emptySnapshot(), start);
  const solution = phraseSolutionExposure(first);
  for (const exposure of [audio, show, solution]) {
    const store = new MemoryLearningStore();
    const send = (events: LearningEvent[]) =>
      postEventsV2(store, 'recall', grading, {events, baseRevision: 0}, at(2));
    await send([exposure, compareAt(start + 2 * DAY_MS).show]);
    if (exposure === solution) {
      const saved = (await send([first])).accepted[0];
      assert.equal(saved.payload.assisted, false);
      assert.equal(saved.payload.rules, GRADING_RULES);
    }
    const tomorrow = dayStart(1) - start;
    for (const delta of [0, tomorrow - 1, tomorrow]) {
      const stale = prepareReviewAnswer(recall, 'Bună ziua!', undefined, false, emptySnapshot(), start + delta);
      const receipt = (await send([stale])).accepted[0];
      assert.equal(receipt.payload.assisted, delta < tomorrow);
      assert.equal((await send([stale])).accepted.length, 0);
    }
    const {state} = (await getStateV2(store, 'recall', grading)).envelope;
    assert.deepEqual(state.wordAttempts[id].slice(-3).map(attempt => attempt.assisted), [true, true, false]);
  }
});

test('V2 учитывает более раннюю подсказку в хвосте общего пакета двух вкладок в обоих направлениях', async () => {
  const grading = serverCatalog();
  const store = new MemoryLearningStore();
  const own = compareAt(start);
  const earlier = compareAt(start - 60_000);
  const typed = prepareReviewAnswer(recall, 'Bună ziua!', undefined, false, emptySnapshot(), start);
  for (const [user, events] of [
    ['listen', [own.show, own.answer, earlier.show]],
    ['type', [typed, phraseSolutionExposure(typed), earlier.audio]],
    ['independent', [typed, phraseSolutionExposure(typed)]],
  ] as const) {
    const result = await postEventsV2(store, user, grading, {events: [...events], baseRevision: 0}, at(2));
    const assisted = user !== 'independent';
    assert.equal(result.accepted.find(event => event.type === 'wordReview')?.payload.assisted, assisted);
    const {state} = (await getStateV2(store, user, grading)).envelope;
    assert.equal(state.wordAttempts[id][0].assisted, assisted);
  }
});

test('Импорт учитывает помощь в обоих направлениях независимо от порядка событий в пакете', async () => {
  const grading = serverCatalog();
  const own = compareAt(start);
  const earlier = compareAt(start - 60_000);
  const typed = prepareReviewAnswer(recall, 'Bună ziua!', undefined, false, emptySnapshot(), start);
  const solution = phraseSolutionExposure(typed);
  for (const [mode, pair, exposure, assisted] of [
    ['recall', [typed, solution], earlier.show, true],
    ['recall', [typed, solution], earlier.audio, true],
    ['recognition', [own.show, own.answer], earlier.show, true],
    ['recognition', [own.show, own.answer], earlier.audio, false],
    ['recall', [typed, solution], compareAt(start + 1).show, false],
  ] as const) {
    for (const events of [[...pair, exposure], [exposure, ...pair]]) {
      const store = new MemoryLearningStore();
      assert.deepEqual(await importEvents(store, 'batch', grading, events, at(2)), {accepted: 3, skipped: 0});
      const {state} = (await getStateV2(store, 'batch', grading)).envelope;
      assert.equal(state.wordAttempts[id][0].assisted, assisted, mode);
      assert.equal(state.wordReviews[id + ':' + mode].streak, assisted ? 0 : 1, mode);
    }
  }
});

test('Импорт более ранней подсказки с дублем уже принятого ответа сохраняет его оценку', async () => {
  const grading = serverCatalog();
  const store = new MemoryLearningStore();
  const {show, answer} = compareAt(start);
  await importEvents(store, 'saved', grading, [show, answer], at(1));
  const events = [answer, compareAt(start - 60_000).show];
  assert.deepEqual(await importEvents(store, 'saved', grading, events, at(2)), {accepted: 1, skipped: 1});
  const {state} = (await getStateV2(store, 'saved', grading)).envelope;
  assert.deepEqual(state.wordAttempts[id].map(attempt => attempt.assisted), [false]);
  assert.equal(state.wordReviews[id + ':recognition'].streak, 1);
});

test('V2 и импорт считают срок по учебным дням, даже если на следующий день ученик пришёл раньше', async () => {
  const grading = serverCatalog();
  const store = new MemoryLearningStore();
  for (const day of [0, 1]) {
    const {audio, show, answer} = compareAt(start + day * 20 * 3_600_000);
    const events = [audio, show, answer];
    assert.equal((await importEvents(store, 'import', grading, events, at(2))).accepted, 3);
    await postEventsV2(store, 'live', grading, {events, baseRevision: day * 3}, at(2));
  }
  for (const user of ['live', 'import']) {
    const {state} = (await getStateV2(store, user, grading)).envelope;
    const review = state.wordReviews[id + ':recognition'];
    assert.equal(review.streak, 2);
    assert.equal(Date.parse(review.due), dayStart(4));
  }
});

test('Старое слово сохраняет направление показа, записанную оценку и прежнюю серию при воспроизведении', () => {
  const wordId = 'A1.d001';
  const shown: LearningEvent = {id: 'legacy.show', at: at(0), type: 'wordExposure', payload: {wordId, mode: 'recognition'}};
  const checked: LearningEvent = {id: 'legacy.check', at: at(0), type: 'wordReview', payload: {
    wordId, mode: 'recall', answer: 'старый вариант', assisted: false, rules: 6,
    result: {correct: true, spelling: false, canonical: 'старый эталон'},
  }};
  const restored = reduceEvents([shown, checked], catalog);
  assert.deepEqual(restored.wordExposures, {[wordId + ':recognition']: start});
  assert.equal(restored.wordReviews[wordId + ':recall'].streak, 1);
  assert.equal(restored.wordAttempts[wordId][0].canonical, 'старый эталон');
  assert.equal(validateEvent(checked, catalog, restored).payload.assisted, false);
});

test('Возврат пропускает факультатив и не подставляет его черновик в следующую карточку', () => {
  const key = 'word:' + id + ':recognition';
  const restored = restoreReviewPortion({keys: ['objective:G.A0.08.o1', key], index: 0, draft: 'старый',
    previousKeys: [], startedAt: start, updatedAt: start, pendingIds: [], feedback: [], shownWordIds: []}, []);
  assert.deepEqual(restored.keys, [key]);
  assert.equal(restored.draft, undefined);
});
