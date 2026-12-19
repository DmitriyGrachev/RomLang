import { test } from 'node:test';
import assert from 'node:assert/strict';
import { lifeStart } from '../app/screens/life-start.ts';
import { advanceBankRound, startBankRound } from '../lib/course/life.ts';
import { emptySnapshot } from '../lib/course/records.ts';
import type { Attempt } from '../lib/course/types.ts';

const ids = ['one', 'two', 'three'];
function attempt(exerciseId: string): Attempt {
  return {
    exerciseId, answer: 'Da', correct: false, spelling: false, assisted: true,
    at: '2026-01-01T10:00:00Z', tag: 'test', skill: 'test',
  };
}

test('life preparation counts answers and resumes at the first missing item in the original order', () => {
  const snapshot = emptySnapshot();
  assert.equal(lifeStart('unit', ids, snapshot, null).label, 'Начать задания');
  snapshot.attempts.three = [attempt('three')];
  snapshot.attempts.one = [attempt('one'), attempt('one')];
  const start = lifeStart('unit', ids, snapshot, '{');
  assert.equal(start.answered, 2);
  assert.equal(start.label, 'Продолжить');
  assert.equal(start.round.index, 1);
  assert.deepEqual(start.round.ids, ids);
  snapshot.attempts.two = [attempt('two')];
  assert.ok(advanceBankRound(start.round, snapshot).finished);
  assert.equal(lifeStart('unit', ids, snapshot, null).label, 'Посмотреть итог');
});

test('life repeat uses the saved baseline, including after leaving for the explanation', () => {
  const snapshot = emptySnapshot();
  for (const id of ids) snapshot.attempts[id] = [attempt(id)];
  const saved = JSON.stringify(startBankRound('unit', ids, snapshot, false));
  assert.equal(lifeStart('unit', ids, snapshot, saved).answered, 0);
  snapshot.attempts.one.push(attempt('one'));
  const start = lifeStart('unit', ids, snapshot, saved);
  assert.equal(start.round.index, 1);
  assert.equal(start.answered, 1);
  assert.equal(start.label, 'Продолжить');
  assert.equal(lifeStart('other', ids, snapshot, saved).label, 'Посмотреть итог');
  assert.equal(snapshot.attempts.one.length, 2);
});
