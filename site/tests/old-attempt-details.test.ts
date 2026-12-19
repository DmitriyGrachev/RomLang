import assert from 'node:assert/strict';
import test from 'node:test';
import {answerNote, attemptAlternatives, authoredNotes} from '../lib/course/answer-notes/index.ts';
import {deepChapterMap} from '../lib/course/deep.ts';
import {DEEP_VERSION} from '../lib/course/deep-grading.ts';
import type {StudyEvidence} from '../lib/course/deep-types.ts';
import {GRADING_RULES} from '../lib/course/grading-rules.ts';
import {
  recordStudySessionAttempt, restoreStudySession, startStudySession, studySessionStep,
} from '../lib/course/study-session-core.ts';

const chapter = deepChapterMap.get('G.A1.24')!;
const item = chapter.exercises.find(exercise => exercise.id === 'G.A1.24.practice.04')!;
const receipt: StudyEvidence = {
  id: 'attempt', action: 'attempt', chapterId: chapter.id, exerciseId: item.id,
  at: '2026-12-19T12:00:00Z', skill: 'grammar', mode: 'practice', assisted: false,
  chapterVersion: DEEP_VERSION, rules: 9, answer: 'după care', canonical: 'apoi', status: 'incorrect',
};

test('a resumed rules 9 error keeps its grade and alternatives after the round key was updated', () => {
  const scope = 'a'.repeat(64);
  const chapters = [{...chapter, exercises: [item]}];
  const route = {source: chapter.id, id: chapter.id + '~5', size: 5} as const;
  const round = startStudySession(route, [], scope, {chapters})!;
  const evidence = {...receipt, at: round.createdAt};
  const saved = recordStudySessionAttempt(round, evidence, chapters);
  const restored = restoreStudySession(saved, scope, [evidence], {chapters});
  assert.ok(restored);
  const feedback = studySessionStep(restored)?.feedback;
  assert.ok(feedback);
  assert.equal(feedback.status, 'incorrect');
  assert.equal(feedback.answer, 'după care');
  assert.deepEqual(attemptAlternatives(chapter, item, feedback.canonical, evidence), ['după aceea', 'pe urmă']);
});

test('alternatives follow the receipt edition and omit the displayed canonical answer', () => {
  for (const rules of [7, 8, 9, 10, GRADING_RULES]) {
    const saved = {...receipt, rules, answer: 'altceva'};
    const expected = ['după aceea', 'pe urmă'];
    if (rules >= 10) expected.push('după care');
    assert.deepEqual(attemptAlternatives(chapter, item, 'apoi', saved), expected);
  }
  assert.deepEqual(attemptAlternatives(chapter, item, 'apoi', {...receipt, rules: undefined}), []);
  assert.deepEqual(attemptAlternatives(chapter, item, 'apoi', {...receipt, exerciseId: 'other'}), []);
  assert.deepEqual(attemptAlternatives(chapter, item, 'apoi'), []);
});

test('rules 10 retain all six authored A2 explanations after the wording change', () => {
  const checked = new Set<string>();
  for (const [exerciseId, answer, canonical, kind, message] of authoredNotes) {
    if (!exerciseId.startsWith('G.A2.')) continue;
    const owner = deepChapterMap.get(exerciseId.split('.').slice(0, 3).join('.'))!;
    const entry = owner.editionIndex?.[exerciseId];
    if (!entry || !('before11' in entry) || !entry.before11) continue;
    const exercise = owner.exercises.find(value => value.id === exerciseId)!;
    const saved = {...receipt, chapterId: owner.id, exerciseId, answer, canonical, rules: 10};
    assert.deepEqual(answerNote(owner, exercise, saved), {source: 'author', kind, message}, exerciseId);
    assert.equal(answerNote(owner, exercise, {...saved, status: 'correct'}), undefined);
    assert.equal(answerNote(owner, exercise, {...saved, rules: GRADING_RULES + 1}), undefined);
    checked.add(exerciseId);
  }
  assert.ok(checked.has('G.A2.08.practice.o2.1'));
  assert.equal(checked.size, 6);
});
