import assert from 'node:assert/strict';
import test from 'node:test';
import type {DeepChapter, DeepExercise, StudyEvidence} from '../lib/course/deep-types.ts';
import {
  attemptReview, importAnswerKey, previousEditionNote, previousExercise, previousExerciseText, type ChapterEditions,
} from '../lib/course/editions.ts';
import {readPracticeDraft} from '../lib/course/practice-draft.ts';
import {restoreStudySession, sessionArchiveIds, startStudySession} from '../lib/course/study-session-core.ts';

const chapterId = 'G.A1.99';
const id = chapterId + '.practice.01';
const item: DeepExercise = {
  id, objectiveId: chapterId + '.o1', familyId: 'hello', mode: 'practice', kind: 'gap',
  prompt: 'Поздоровайся.', hint: 'Уже утро.', explanation: 'Утром скажи Bună dimineața.',
  answers: ['Bună dimineața!'],
};
const before9 = {prompt: 'Поздоровайтесь утром.', hint: 'Вспомните приветствие.', explanation: 'Старый разбор.'};
const editions: ChapterEditions = {exercises: {[id]: {before9}}, productive: {}};
const chapter = {
  id: chapterId, level: 'A1', objectives: [{id: item.objectiveId, skill: 'grammar', label: 'Приветствие'}],
  exercises: [item], editionIndex: {[id]: {before9: true}},
} as DeepChapter;

for (const rules of [7, 8]) {
  test(`rules ${rules} review uses old wording and stored grade while practice keeps the live key and draft`, () => {
    const receipt = {rules, answer: item.answers[0], status: 'incorrect', canonical: 'stored'} as StudyEvidence;
    const review = attemptReview(item, receipt, editions);
    assert.deepEqual(review.exercise, {...item, ...before9});
    assert.deepEqual(review.result, {status: 'incorrect', canonical: 'stored'});
    assert.equal(review.note, previousEditionNote);
    assert.equal(previousExerciseText(chapter, id, rules), true);
    assert.equal(previousExercise(chapter, id, rules), false);
    assert.equal(importAnswerKey(chapter, item, rules), item);
    assert.equal(previousExerciseText(chapter, id, 9), false);
    assert.equal(attemptReview(item, {...receipt, rules: 9}, editions).exercise, item);

    const draft = readPracticeDraft(null, chapterId, chapter, 'practice', []);
    const sessionStorage = {getItem: () => JSON.stringify({...draft, answer: 'Bun', rules})};
    Object.defineProperty(globalThis, 'window', {configurable: true, value: {sessionStorage}});
    try {
      const restored = readPracticeDraft('test', chapterId, chapter, 'practice', []);
      assert.equal(restored.answer, 'Bun');
      assert.equal(restored.droppedDraft, undefined);
    } finally {
      Reflect.deleteProperty(globalThis, 'window');
    }
  });
}

test('an added answer preserves old practice drafts and combines rule 9 keys with earlier wording', () => {
  const before10 = {kind: item.kind, answers: item.answers};
  const expanded = {...item, answers: [...item.answers, 'Bună!']};
  const owner = {...chapter, exercises: [expanded], editionIndex: {[id]: {before9: true as const, before10}}};
  const archive = {exercises: {[id]: {before9, before10}}, productive: {}};
  const draft = readPracticeDraft(null, chapterId, chapter, 'practice', []);
  for (const rules of [7, 8, 9]) {
    const receipt = {rules, answer: 'Bună!', status: 'incorrect'} as StudyEvidence;
    const review = attemptReview(expanded, receipt, archive);
    assert.deepEqual(review.exercise, rules === 9 ? item : {...item, ...before9});
    assert.equal(review.result.status, 'incorrect');
    assert.equal(previousExerciseText(owner, id, rules), true);
    assert.equal(importAnswerKey(owner, expanded, rules), before10);
    const sessionStorage = {getItem: () => JSON.stringify({...draft, answer: 'Bun', rules})};
    Object.defineProperty(globalThis, 'window', {configurable: true, value: {sessionStorage}});
    try {
      assert.equal(readPracticeDraft('test', chapterId, owner, 'practice', []).answer, 'Bun');
    } finally {
      Reflect.deleteProperty(globalThis, 'window');
    }
  }
  assert.equal(importAnswerKey(owner, expanded, 10), expanded);
  assert.equal(previousExerciseText(owner, id, 10), false);
});

test('only an archived translation overrides the current translation in a rules 7 or 8 review', () => {
  const task = {...item, id: 'G.A1.10.control.vorba-cu-sora', translation: 'Новый перевод.'};
  const archive = (wording: typeof before9 & {translation?: string}) => ({
    exercises: {[task.id]: {before9: wording}}, productive: {},
  });
  const updated = archive({...before9, translation: 'Прежний перевод.'});
  for (const rules of [7, 8]) {
    const receipt = {rules, status: 'incorrect'} as StudyEvidence;
    assert.equal(attemptReview(task, receipt, updated).exercise.translation, 'Прежний перевод.');
    assert.equal(attemptReview(task, receipt, archive(before9)).exercise.translation, task.translation);
    assert.equal(attemptReview(task, {...receipt, rules: 9}, updated).exercise, task);
  }
});

test('a short session resumes only on an exact match to the live or pre-9 A1 bank', () => {
  const scope = 'a'.repeat(64);
  const route = {source: chapterId, id: chapterId + '~5', size: 5} as const;
  const earlier = {...chapter, exercises: [{...item, ...before9}]};
  const start = (owner: DeepChapter) => startStudySession(route, [], scope, {chapters: [owner]})!;
  const saved = {...start(earlier), draft: 'Bun'};
  const chapters = [chapter];
  const archive = new Map([[chapterId, editions]]);
  const storage = {getItem: () => JSON.stringify(saved)};
  assert.deepEqual(sessionArchiveIds(storage, scope, chapters), [chapterId]);
  assert.equal(restoreStudySession(saved, scope, [], {chapters}), null);
  const restored = restoreStudySession(saved, scope, [], {chapters, archive});
  assert.ok(restored);
  assert.equal(restored.draft, 'Bun');
  assert.equal(restored.contentKey, start(chapter).contentKey);
  assert.deepEqual(sessionArchiveIds({getItem: () => JSON.stringify(restored)}, scope, chapters), []);
  const changed = {...chapter, exercises: [{...item, answers: ['Bună!']}]};
  assert.equal(restoreStudySession(saved, scope, [], {chapters: [changed], archive}), null);
  assert.equal(restoreStudySession({...saved, contentKey: 'invalid'}, scope, [], {chapters, archive}), null);
});
