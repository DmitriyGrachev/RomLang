import assert from 'node:assert/strict';
import {test} from 'node:test';
import {gradeDeepAnswer} from '../lib/course/deep-engine.ts';
import {deepExerciseMap} from '../lib/course/deep.ts';

const cases = [
  ['01.practice.12', 'Ana', 'ana'],
  ['01.control.01', 'Maria', 'maria'],
  ['02.control.03', 'Ștefan', 'ștefan'],
  ['02.retention.lectura-aplicata', 'Ț', 'ț'],
  ['03.control.05', 'România', 'românia'],
  ['07.practice.09', 'ca', 'CA'],
  ['07.practice.10', 'fea', 'FEA'],
  ['07.practice.11', 'București', 'bucurești'],
  ['07.practice.12', 'mesc', 'MESC'],
  ['07.practice.16', 'mesc', 'MESC'],
  ['07.control.02', 'fea', 'FEA'],
  ['07.retention.lectura-aplicata', 'fea', 'FEA'],
] as const;

for (const [suffix, expectedText, wrongCase] of cases) {
  const id = `G.A0.${suffix}`;
  test(`${id} checks the capitalization required by the prompt`, () => {
    const exercise = deepExerciseMap.get(id);
    assert.ok(exercise);
    assert.equal(exercise.caseSensitive, true);
    assert.ok(exercise.answers.length);

    for (const answer of exercise.answers) {
      assert.equal(gradeDeepAnswer(answer, exercise).status, 'correct', answer);

      const withWrongCase = answer.replace(expectedText, wrongCase);
      assert.notEqual(withWrongCase, answer, `Expected "(expectedText)" in "${answer}"`);
      assert.equal(gradeDeepAnswer(withWrongCase, exercise).status, 'incorrect', withWrongCase);

      const withoutMarks = answer.normalize('NFD').replace(/\p{M}/gu, '');
      if (withoutMarks !== answer) {
        assert.equal(gradeDeepAnswer(withoutMarks, exercise).status, 'spelling', withoutMarks);
      }
    }
  });
}
