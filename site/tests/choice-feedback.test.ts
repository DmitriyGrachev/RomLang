import {test} from 'node:test';
import assert from 'node:assert/strict';
import {choiceFeedback} from '../lib/course/choice-feedback.ts';
import {gradeDeepAnswer} from '../lib/course/deep-engine.ts';

test('a selection before submission or after advancing never reveals correctness', () => {
  assert.deepEqual(choiceFeedback(true), {state: 'selected'});
  assert.deepEqual(choiceFeedback(false), {state: 'idle'});
  assert.deepEqual(choiceFeedback(true, 'pending'), {state: 'selected'});
});

test('the wrong selection and every accepted alternative have unambiguous feedback', () => {
  const exercise = {answers: ['Ana', 'Ana Maria'], kind: 'choice' as const};
  const states = ['Ana', 'citește', 'Ana Maria', 'carte'].map(choice =>
    choiceFeedback(choice === 'citește', gradeDeepAnswer(choice, exercise).status));
  assert.deepEqual(states, [
    {state: 'correct', label: 'Правильный ответ'},
    {state: 'incorrect', label: 'Ваш ответ — неверно'},
    {state: 'correct', label: 'Правильный ответ'},
    {state: 'idle'},
  ]);
  assert.deepEqual(choiceFeedback(true, 'correct'), {state: 'correct', label: 'Ваш ответ — верно'});
  assert.deepEqual(choiceFeedback(true, 'spelling'), {state: 'spelling', label: 'Ваш ответ — проверьте написание'});
  assert.equal(choiceFeedback(false, 'spelling').state, 'idle');
});
