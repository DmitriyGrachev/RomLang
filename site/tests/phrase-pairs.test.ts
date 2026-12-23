import assert from 'node:assert/strict';
import test from 'node:test';
import type {ContentIndex, TodayProjection} from '../lib/course/content-client.ts';
import {bucharestDay} from '../lib/course/daily-event.ts';
import {catalog} from '../lib/course/data.ts';
import {DEEP_VERSION} from '../lib/course/deep-grading.ts';
import {phraseMap, phraseRecall} from '../lib/course/phrase-catalog.ts';
import {createAccumulator, validateEvent} from '../lib/course/records.ts';
import {DAY_MS, SPACED_STEPS_DAYS, studyDayStart} from '../lib/course/review-schedules.ts';
import type {LearningEvent, WordReviewMode} from '../lib/course/types.ts';
import {
  newReviewCheckpoint, phraseAudioExposure, phraseSolutionExposure, preparePhraseReveal, prepareReviewAnswer,
  reviewQueueData, reviewTarget,
} from '../lib/course/view-data/review.ts';

const index = {lessonExercises: {}, fragmentOwners: {exerciseBundles: {}}} as unknown as ContentIndex;
const hour = 3_600_000;
const iso = (time: number) => new Date(time).toISOString();
const dayStart = (time: number) => studyDayStart(bucharestDay(time)!);

/** Phrases of one finished lesson. Every answer goes through the same steps as on the review screen. */
function review(phraseIds: string[], lessonAt: number) {
  const chapter = {id: 'G.A0.09', objectives: [], phraseIds, exercises: [{id: 'G.A0.09.a', mode: 'practice'}]};
  const projection = {chapters: [chapter], wordIds: phraseIds} as unknown as TodayProjection;
  const {snapshot, append} = createAccumulator(catalog);
  snapshot.study.push({
    chapterId: chapter.id, chapterVersion: DEEP_VERSION, exerciseId: chapter.exercises[0].id, at: iso(lessonAt),
    id: 'lesson', mode: 'practice', action: 'attempt', skill: 'listening', assisted: false,
  });
  const put = (event: LearningEvent) => append(validateEvent(event, catalog, snapshot));

  function queue(now: number) {
    const data = reviewQueueData({projection, index, snapshot, now, chapters: new Map()});
    const ids = data.dueItems.map(item => item.refId);
    assert.equal(new Set(ids).size, ids.length, 'one card per phrase at ' + iso(now));
    assert.equal(data.breakdown.word, ids.length);
    assert.equal(data.totalDue, ids.length);
    assert.equal(data.minutes * 60, data.items.reduce((sum, item) => sum + item.estSeconds, 0));
    return data;
  }

  function answer(key: string, now: number, correct = true) {
    const target = reviewTarget(key);
    assert(target?.kind === 'word');
    if (target.mode === 'recognition') {
      const {outbox} = newReviewCheckpoint();
      const portion = {keys: [key], index: 0, previousKeys: [], startedAt: now, updatedAt: now,
        pendingIds: [], feedback: [], shownWordIds: []};
      put({...phraseAudioExposure(target.refId), at: iso(now)});
      const {writes, translation} = preparePhraseReveal(target, 'compare', true, false, outbox, portion, snapshot, now)!;
      writes.forEach(put);
      const locked = translation?.lockedAt !== undefined;
      put(prepareReviewAnswer(target, '', correct, !locked, snapshot, now, locked ? translation?.id : undefined));
    } else {
      const text = correct ? phraseRecall.get(target.refId)!.answers[0] : 'greșit';
      const event = prepareReviewAnswer(target, text, undefined, false, snapshot, now);
      put(event);
      put(phraseSolutionExposure(event));
    }
    return snapshot.wordAttempts[target.refId].at(-1)!;
  }

  const state = (id: string, mode: WordReviewMode) => snapshot.wordReviews[id + ':' + mode];
  return {snapshot, queue, answer, state};
}

const id = 'phrase.A0.09.01';
const listening = 'word:' + id + ':recognition';
const writing = 'word:' + id + ':recall';
const keys = (data: ReturnType<ReturnType<typeof review>['queue']>) => data.items.map(item => item.key);

test('Обе карточки фразы при верных ответах проходят шаги 1, 3, 7, 14 и 30 дней', () => {
  const start = Date.parse('2026-05-10T09:00:00Z');
  const {queue, answer, state} = review([id], start);
  const steps = {recognition: [] as number[], recall: [] as number[]};
  const order: string[] = [];
  for (let day = 1; day <= 62; day++) {
    const now = start + day * DAY_MS;
    for (const item of queue(now).items) {
      const {mode, assisted, correct} = answer(item.key, now);
      assert.equal(assisted, false, `${mode}, day ${day}`);
      assert.equal(correct, true);
      steps[mode].push((Date.parse(state(id, mode).due) - dayStart(now)) / DAY_MS);
      order.push(mode);
    }
    assert.deepEqual(keys(queue(now)), [], 'the other card waits for another day');
  }
  assert.deepEqual(steps.recognition.slice(0, 5), [...SPACED_STEPS_DAYS]);
  assert.deepEqual(steps.recall.slice(0, 5), [...SPACED_STEPS_DAYS]);
  assert.ok(state(id, 'recognition').streak >= 5 && state(id, 'recall').streak >= 5);
  assert.ok(order.every((mode, step) => mode === (step % 2 ? 'recall' : 'recognition')), order.join(' '));
});

test('За учебный день открывается одна карточка фразы, и обе приходят по очереди даже при ошибках', () => {
  const ids = [...phraseMap.keys()].slice(0, 12);
  const lessonAt = Date.parse('2026-08-31T15:00:00Z');
  const {queue, answer, snapshot} = review(ids, lessonAt);
  let seed = 11;
  const random = () => (seed = (seed * 1_103_515_245 + 12_345) % 2_147_483_648) / 2_147_483_648;
  const modeOfDay = new Map<string, WordReviewMode>();
  let previous = 0;
  let longestWait = 0;
  // Two visits a day at uneven hours, through the end of summer time on October 25.
  for (let day = 1; day <= 70; day++) {
    for (const base of [6, 17]) {
      let now = Math.max(previous, lessonAt - 15 * hour + day * DAY_MS + base * hour + Math.floor(random() * 3 * hour));
      const seen = new Set<string>();
      for (;;) {
        const item = queue(now).dueItems.find(item => !seen.has(item.key));
        if (!item) break;
        seen.add(item.key);
        longestWait = Math.max(longestWait, now - Date.parse(item.due));
        const {mode} = answer(item.key, now, random() > 0.25);
        const slot = item.refId + bucharestDay(now);
        assert.equal(modeOfDay.get(slot) ?? mode, mode, 'both cards on one day: ' + slot);
        modeOfDay.set(slot, mode);
        now += item.estSeconds * 1000;
      }
      previous = now;
    }
  }
  assert.ok(longestWait < 4 * DAY_MS, `waited ${longestWait / DAY_MS} days`);
  for (const phrase of ids) {
    const attempts = snapshot.wordAttempts[phrase];
    for (const mode of ['recognition', 'recall']) {
      const own = attempts.filter(attempt => attempt.mode === mode);
      assert.ok(own.length > 5, phrase + ' ' + mode);
      // Only a retry of the same card on the same day may count as helped.
      for (const [i, attempt] of own.entries()) {
        if (attempt.assisted) assert.ok(Date.parse(attempt.at) - Date.parse(own[i - 1].at) < DAY_MS, phrase + ' ' + attempt.at);
      }
    }
  }
});

test('Неверный ответ возвращается в тот же день, а завтра первой идёт вторая карточка', () => {
  const start = Date.parse('2026-05-10T15:00:00Z');
  const {queue, answer, state} = review([id], start);
  const now = dayStart(start) + DAY_MS + 9 * hour;
  assert.deepEqual(keys(queue(now)), [listening]);
  assert.equal(queue(now).nextDue, Infinity, 'the second card has no date before the first answer');
  answer(listening, now, false);
  const evening = now + 12 * hour;
  const morning = evening + 8 * hour;
  assert.deepEqual(keys(queue(evening)), [listening]);
  assert.equal(answer(listening, evening).assisted, true);
  assert.deepEqual(keys(queue(evening)), []);
  // The retry showed the phrase again, so the night's rest counts from it.
  assert.equal(queue(evening).nextDue, morning);
  assert.deepEqual(keys(queue(morning - 1)), []);
  const next = queue(morning);
  assert.deepEqual(keys(next), [writing]);
  assert.equal(next.items[0].due, iso(start + 8 * hour));
  assert.equal(next.items[0].overdueDays, 1);
  assert.equal(answer(writing, morning).assisted, false);
  assert.equal(state(id, 'recall').streak, 1);
});

test('Неповторённая ошибка не вытесняет вторую карточку на следующее утро', () => {
  const start = Date.parse('2026-05-10T15:00:00Z');
  const {queue, answer} = review([id], start);
  const now = dayStart(start) + DAY_MS + 22 * hour;
  answer(listening, now, false);
  // The phrase still counts as shown, and a new listening answer would postpone writing once more.
  assert.deepEqual(keys(queue(now + 7 * hour)), []);
  assert.equal(queue(now + 7 * hour).nextDue, now + 8 * hour);
  assert.deepEqual(keys(queue(now + 8 * hour)), [writing]);
});

test('Раскрытый без оценки перевод откладывает только письмо', () => {
  const start = Date.parse('2026-05-10T09:00:00Z');
  const {queue, answer, snapshot} = review([id], start);
  answer(listening, start + DAY_MS);
  const now = start + 2 * DAY_MS;
  assert.deepEqual(keys(queue(now)), [writing]);
  // Another tab opened the listening card and was closed before the self-assessment.
  const shown = {id: 'orphan', type: 'wordExposure', at: iso(now), payload: {wordId: id, mode: 'recognition'}} as const;
  const {append} = createAccumulator(catalog, [], {xpItems: [], snapshot});
  append(validateEvent(shown, catalog, snapshot));
  assert.deepEqual(keys(queue(now)), []);
  const tomorrow = dayStart(now) + DAY_MS;
  assert.equal(queue(now).nextDue, tomorrow);
  assert.deepEqual(keys(queue(tomorrow)), [writing]);
});

test('В сутках из 25 часов вторая карточка ждёт полуночи, а не 24 часа', () => {
  const lessonAt = Date.parse('2026-10-23T20:00:00Z');
  const {queue, answer} = review([id], lessonAt);
  const justAfterMidnight = Date.parse('2026-10-24T21:10:00Z');
  const lateEvening = justAfterMidnight + DAY_MS + 20 * 60_000;
  assert.equal(bucharestDay(justAfterMidnight), '2026-10-25');
  assert.equal(bucharestDay(lateEvening), '2026-10-25');
  answer(listening, justAfterMidnight);
  assert.deepEqual(keys(queue(lateEvening)), []);
  assert.equal(queue(lateEvening).nextDue, Date.parse('2026-10-25T22:00:00Z'));
  assert.deepEqual(keys(queue(Date.parse('2026-10-25T22:00:00Z'))), [writing]);
});

test('Старый снимок без ID показов не откладывает повтор собственной ошибки', () => {
  const start = Date.parse('2026-05-10T15:00:00Z');
  const {queue, snapshot} = review([id], start);
  const now = start + DAY_MS;
  const failed = {due: iso(now), lastAt: iso(now), attempts: 1, streak: 0};
  snapshot.wordReviews[id + ':recall'] = failed;
  snapshot.wordReviews[id + ':recognition'] = {...failed, due: iso(now + 5 * DAY_MS), lastAt: iso(start)};
  Object.assign(snapshot.wordExposures, {[id + ':recall']: now, [id + ':recognition']: now});
  assert.deepEqual(keys(queue(now)), [writing]);
  snapshot.wordExposures[id + ':recall'] = now + 1000;
  assert.deepEqual(keys(queue(now + 1000)), []);
  assert.deepEqual(keys(queue(now + 1000 + DAY_MS)), [writing]);
});
