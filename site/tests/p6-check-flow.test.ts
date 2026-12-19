import test from 'node:test';
import assert from 'node:assert/strict';
import {checkFeedback, checkMode, checkSummary} from '../lib/course/check-flow.ts';
import {DEEP_VERSION} from '../lib/course/deep-grading.ts';
import {objectiveProgress, retentionAccess} from '../lib/course/deep-progress.ts';
import {preparePracticeAttempt, readPracticeDraft, practiceSelection} from '../lib/course/practice-draft.ts';
import type {DeepChapter, DeepExercise, StudyEvidence} from '../lib/course/deep-types.ts';

const now = Date.UTC(2026, 8, 1, 10);
const chapterId = 'G.TEST.P6';
const objectiveId = chapterId + '.o1';
const exercises = (['practice', 'control', 'retention'] as const).map(mode => ({
  mode, objectiveId, id: chapterId + '.' + mode + '.01', familyId: mode,
  kind: 'transform', answers: ['bună'],
})) as DeepExercise[];
const chapter = {id: chapterId, objectives: [{id: objectiveId, label: 'Приветствие', skill: 'grammar'}],
  exercises} as DeepChapter;
const [, item] = exercises;
const event: StudyEvidence = {
  id: 'one', chapterId, chapterVersion: DEEP_VERSION, action: 'attempt', skill: 'grammar',
  mode: 'control', objectiveId, exerciseId: item.id, familyId: item.familyId, schedulePolicy: 5,
  at: new Date(now).toISOString(), novel: true, assisted: false, status: 'correct',
  answer: 'salut', canonical: 'Salut!',
};

test('P6 · доступность, срок и старые адреса', () => {
  assert.equal(checkMode(chapter, [], now), 'control');
  assert.equal(checkMode(chapter, [event], now), 'practice');
  assert.equal(checkMode(chapter, [event], now + 86400000), 'retention');
  for (const mode of ['practice', 'control', 'retention']) {
    assert.equal(checkMode(chapter, [], now, mode, objectiveId), mode);
  }
  assert.equal(practiceSelection(chapter, 'retention', [], objectiveId, now).mode, 'practice');
  assert.deepEqual(practiceSelection(chapter, 'control', [], 'unknown', now).ids, []);
});

test('P6 · помощь и знакомый пример остаются тренировкой', () => {
  const attempt = preparePracticeAttempt(chapter, item, [], now, 'evidence', 'bună', true);
  assert.equal(attempt?.intent, 'training');
  assert.equal(attempt?.assisted, true);
  assert.equal(retentionAccess(chapter, item, [event], now).role, 'training');
  const assisted = {...event, assisted: true, intent: 'training' as const};
  assert.equal(objectiveProgress(chapter, [assisted])[0].evidence.length, 0);
  assert.equal(checkMode(chapter, [assisted], now + 86400000), 'practice');
  assert.equal(preparePracticeAttempt(chapter, item, [], now, 'training', 'bună', false), undefined);
});

test('P6 · показывается только сохранённая оценка именно этого ответа', () => {
  const draft = {...readPracticeDraft(null, chapterId, chapter, 'control', [], objectiveId, now),
    receipt: event.id, answer: 'salut'};
  assert.equal(checkFeedback(item, draft, [event], chapterId, true), undefined);
  assert.equal(checkFeedback(item, {...draft, answer: 'bună'}, [event], chapterId, false), undefined);
  assert.equal(checkFeedback(item, draft, [{...event, status: undefined}], chapterId, false), undefined);
  const result = checkFeedback(item, draft, [event], chapterId, false);
  assert.equal(result?.status, 'correct');
  assert.equal(result?.canonical, 'Salut!');
});

test('P6 · итог не смешивает старые ответы, помощь и ожидающие проверки работы', () => {
  const other = {...event, id: 'old'};
  const help = {...event, id: 'help', assisted: true};
  const pending = {...event, id: 'pending', status: 'pending' as const};
  assert.deepEqual(checkSummary([event, other, help, pending], ['one','help','pending']),
    {total: 3, correct: 2, training: 1, pending: 1});
});
