import test from 'node:test';
import assert from 'node:assert/strict';
import {reduceEvents} from '../lib/course/records.ts';
import type {Catalog} from '../lib/course/records.ts';
import type {LearningEvent} from '../lib/course/types.ts';
import {wordReviewKey} from '../lib/course/word-memory.ts';

// Replaying confirmed history must not re-grade answers: a later change to the
// grader (e.g. omitsRomanianMarks) would otherwise rewrite old grades and due dates.

const catalog: Catalog = {
  exercises: new Map(),
  lessonIds: new Set(),
  wordIds: new Set(),
  missions: new Map(),
  lessonExercises: new Map(),
  wordRecall: new Map(),
};
const cardId = 'custom.flag';
const createdAt = '2026-10-25T12:00:00.000Z';
const reviewedAt = '2026-10-26T12:00:00.000Z';

const card: LearningEvent = {
  id: 'card',
  type: 'customCard',
  at: createdAt,
  payload: {action: 'upsert', cardId, ro: '🙂 țară', ru: 'страна', example: ''},
};

function recall(payload: Record<string, unknown>): LearningEvent {
  return {id: 'review', type: 'wordReview', at: reviewedAt, payload: {wordId: cardId, mode: 'recall', answer: '🙂 tara', assisted: false, ...payload}};
}

test('replay keeps the stored grade of a custom-card recall', () => {
  // Stored by an older grader that treated this answer as plainly wrong.
  const stored = {correct: false, spelling: false, canonical: '🙂 țară'};
  const snapshot = reduceEvents([card, recall({result: stored})], catalog);

  const attempt = snapshot.wordAttempts[cardId].at(-1)!;
  assert.equal(attempt.correct, false);
  assert.equal(attempt.spelling, false);

  const review = snapshot.wordReviews[wordReviewKey(cardId, 'recall')];
  assert.equal(review.streak, 0);
  assert.equal(review.due, reviewedAt);
});

test('replay still grades legacy recall events that have no stored result', () => {
  const snapshot = reduceEvents([card, recall({})], catalog);

  const attempt = snapshot.wordAttempts[cardId].at(-1)!;
  // Current policy: omitted marks are reported as a spelling issue.
  assert.equal(attempt.spelling, true);
  assert.equal(attempt.canonical, '🙂 țară');
});
