import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import test from 'node:test';
import type {ContentIndex, TodayProjection} from '../lib/course/content-client.ts';
import type {StudyEvidence} from '../lib/course/deep-types.ts';
import {DEEP_VERSION} from '../lib/course/deep-grading.ts';
import {emptySnapshot} from '../lib/course/record-engine.ts';
import {scheduleWordPractice} from '../lib/course/word-memory.ts';

const ids = Array.from({length: 16}, (_, index) => 'w' + index);
const catalog = {wordIds: new Set(ids)};
const fixtures = new Map([
  ['./lesson-members.json', {a: ['a1', 'explanation'], b: ['b1'], c: ['old', 'extra', 'latest'],
    '$2': ['extra'], '$3': ['latest'], '$aliases': ['w0 alternative']}],
  ['./lesson-word-index.json', {a: [...ids.slice(0, 8), 'w0'], b: ['w1', 'missing', ...ids.slice(8)], c: ['w0']}],
]);
// Keep the queue tests independent of the current selection of lesson words.
const hooks = registerHooks({
  resolve(specifier, context, next) {
    const data = context.parentURL?.endsWith('/lesson-words.ts') && fixtures.get(specifier);
    if (!data) return next(specifier, context);
    return {url: 'data:application/json,' + encodeURIComponent(JSON.stringify(data)), shortCircuit: true};
  },
});
const {lessonCompletions, lessonWordIds, completedLesson, learnedWordIds} = await import('../lib/course/lesson-words.ts');
hooks.deregister();
const {newWordSchedules} = await import('../lib/course/phrase-schedules.ts');
const {wordSource, reviewWordIds} = await import('../lib/course/review-queue.ts');

const at = '2026-03-29T20:59:59.999Z';
const now = Date.parse(at) + 1;
function attempt(exerciseId: string, patch: Partial<StudyEvidence> = {}): StudyEvidence {
  return {
    id: exerciseId, exerciseId, chapterId: 'a', chapterVersion: DEEP_VERSION, at,
    action: 'attempt', mode: 'practice', assisted: false, skill: 'grammar', ...patch,
  };
}

function history() {
  const snapshot = emptySnapshot();
  snapshot.study = [attempt('a1'), attempt('explanation'), attempt('b1', {chapterId: 'b'})];
  return snapshot;
}

test('main practice needs every member including explanations, independent of grade', () => {
  const snapshot = emptySnapshot();
  snapshot.study = [attempt('a1'), attempt('a1'), ...[
    {mode: 'control'}, {mode: 'retention'}, {chapterVersion: 'old'}, {chapterId: 'b'},
    {at: 'invalid'}, {action: 'help'}, {studyIntent: 'review'}, {intent: 'training'},
  ].map(patch => attempt('explanation', patch as Partial<StudyEvidence>))];
  assert.equal(completedLesson(snapshot, 'a'), false);
  assert.equal(completedLesson(snapshot, 'constructor'), false);
  assert.deepEqual(lessonWordIds('toString'), []);
  snapshot.study.push(attempt('explanation', {assisted: true, status: 'pending'}));
  assert.equal(completedLesson(snapshot, 'a'), true);
  assert.deepEqual(learnedWordIds(snapshot), ids.slice(0, 8));
});

test('first completion, local midnight after both clock changes, no mutation', () => {
  for (const midnight of ['2026-03-29T21:00:00Z', '2026-10-25T22:00:00Z']) {
    const start = Date.parse(midnight);
    const snapshot = emptySnapshot();
    snapshot.study = [attempt('a1', {at: midnight}), ...['a1', 'explanation'].map(id =>
      attempt(id, {at: new Date(start - 1).toISOString()}))];
    const before = structuredClone(snapshot);
    assert.deepEqual(newWordSchedules(snapshot, catalog, start - 1), {items: [], nextDue: start});
    assert.equal(wordSource.items(snapshot, start, catalog).length, 8);
    assert.deepEqual(snapshot, before);
  }
});

test('ten unique new cards across reloads, retries and skipped days', () => {
  const snapshot = history();
  const due = () => wordSource.items(snapshot, now, catalog);
  assert.deepEqual(reviewWordIds(due()), ids.slice(0, 10));
  const today = new Date(now).toISOString();
  for (const wordId of ids.slice(0, 10)) {
    const correct = wordId !== 'w0';
    snapshot.wordAttempts[wordId] = [{wordId, mode: 'recognition', at: today, correct,
      spelling: false, canonical: '', answer: '', assisted: false, source: 'self'}];
    snapshot.wordReviews[wordId + ':recognition'] = scheduleWordPractice(undefined, correct, false, today);
  }
  assert.deepEqual(reviewWordIds(due()), ['w0']);
  const tomorrow = now + 86_400_000;
  assert.equal(newWordSchedules(snapshot, catalog, now).nextDue, tomorrow);
  assert.deepEqual(newWordSchedules(snapshot, catalog, tomorrow).items.map(x => x.id), ids.slice(10));
  assert.equal(newWordSchedules(history(), catalog, tomorrow + 86_400_000).items.length, 10);
});

test('manual schedules keep their due date and priority, one direction at a time', () => {
  const snapshot = history();
  snapshot.wordReviews['w0:recall'] = scheduleWordPractice(undefined, true, false, at);
  snapshot.wordReviews['w1:recognition'] = scheduleWordPractice(undefined, false, false, at);
  snapshot.wordReviews['w1:recall'] = scheduleWordPractice(undefined, false, false, at);
  const items = wordSource.items(snapshot, now, catalog);
  assert.equal(items.length, 11);
  assert.equal(items.some(item => item.refId === 'w0'), false);
  assert.deepEqual(items.filter(item => item.reason === 'failed-recently').map(item => item.key), ['word:w1:recognition']);
  assert.equal(reviewWordIds(items).length, 11);
});

test('Today and Review share the same IDs, count and next refresh time', async () => {
  const {reviewQueueData} = await import('../lib/course/view-data/review.ts');
  const input = {
    snapshot: history(), chapters: new Map(),
    index: {lessonExercises: {}, fragmentOwners: {exerciseBundles: {}}} as ContentIndex,
    projection: {chapters: [], wordIds: ids} as unknown as TodayProjection,
  };
  const before = reviewQueueData({...input, now: now - 1});
  assert.equal(before.nextDue, now);
  assert.equal(before.breakdown.word, 0);
  const after = reviewQueueData({...input, now});
  assert.deepEqual(reviewWordIds(after.dueItems), ids.slice(0, 10));
  assert.equal(after.breakdown.word, 10);
  assert.equal(after.nextDue, now + 86_400_000);
});

test('completion survives two extensions, a repeated import and later practice', () => {
  const snapshot = emptySnapshot();
  const old = attempt('old', {chapterId: 'c', schedulePolicy: 4, assisted: true});
  const later = new Date(now + 86_400_000).toISOString();
  snapshot.study = [old, {...old}, {...old, at: later, practiceRevision: 3}];
  assert.equal(lessonCompletions(snapshot).get('c'), Date.parse(at));
  assert.equal(newWordSchedules(snapshot, catalog, now).items[0].due, new Date(now).toISOString());
  snapshot.study = [{...old, practiceRevision: 2}];
  assert.equal(completedLesson(snapshot, 'c'), false);
  snapshot.study.push(attempt('extra', {chapterId: 'c', practiceRevision: 2, at: later}));
  assert.equal(lessonCompletions(snapshot).get('c'), Date.parse(later));
  snapshot.study[0].practiceRevision = 3;
  assert.equal(completedLesson(snapshot, 'c'), false);
});

test('one lexicon group keeps its saved identity, previous deadline and hint protection', async () => {
  const {relatedWordHelp} = await import('../lib/course/review-queue.ts');
  const snapshot = history();
  const linked = {wordIds: new Set([...ids, 'alternative'])};
  snapshot.savedWords.push('alternative');
  assert.equal(newWordSchedules(snapshot, linked, now).items[0].id, 'alternative');
  snapshot.wordExposures['w0:recognition'] = now;
  assert.ok(relatedWordHelp(snapshot, 'alternative', 'recognition', now));
  snapshot.savedWords = [];
  const state = scheduleWordPractice(undefined, true, false, at);
  snapshot.wordReviews['alternative:recall'] = state;
  assert.equal(learnedWordIds(snapshot)[0], 'alternative');
  assert.ok(!wordSource.items(snapshot, now, linked).some(item => ['alternative', 'w0'].includes(item.refId)));
  const due = wordSource.items(snapshot, Date.parse(state.due), linked);
  assert.deepEqual(due.filter(item => ['alternative', 'w0'].includes(item.refId)).map(item => item.key),
    ['word:alternative:recall']);
});

test('dictionary preview matches the queue and postpones overflow until tomorrow', () => {
  const snapshot = history();
  const preview = newWordSchedules(snapshot, catalog, now, true).items;
  assert.equal(preview.length, 16);
  assert.deepEqual(preview.filter(item => Date.parse(item.due) <= now), newWordSchedules(snapshot, catalog, now).items);
  assert.equal(Date.parse(preview[10].due), now + 86_400_000);
});

test('guest self-assessment before translation advances intervals, help never does', async () => {
  const {prepareReviewAnswer, gradeGuestReview, guestReviewSnapshot} = await import('../lib/course/view-data/review.ts');
  const target = {kind: 'word', mode: 'recognition', refId: 'w0'} as const;
  let snapshot = history();
  let time = now;
  for (const days of [1, 3, 7, 14, 30]) {
    const event = prepareReviewAnswer(target, '', true, false, snapshot, time);
    snapshot = guestReviewSnapshot(snapshot, [gradeGuestReview(event, snapshot)]);
    time += days * 86_400_000;
    assert.equal(Date.parse(snapshot.wordReviews['w0:recognition'].due), time);
  }
  for (const revealed of [true, false]) {
    if (!revealed) snapshot.wordExposures['w0:recognition'] = time;
    const event = prepareReviewAnswer(target, '', true, revealed, snapshot, time);
    assert.equal(event.payload.assisted, true);
    snapshot = guestReviewSnapshot(snapshot, [gradeGuestReview(event, snapshot)]);
    assert.equal(snapshot.wordReviews['w0:recognition'].streak, 0);
    time += 86_400_000;
  }
});
