import assert from 'node:assert/strict';
import test from 'node:test';
import {deepExerciseMap} from '../lib/course/deep.ts';
import {exercisePresentation} from '../lib/course/exercise-presentation.ts';

test('В короткой практике A0 диктант и ответ собеседнику не требуют преобразовывать пример', () => {
  const item = deepExerciseMap.get('G.A0.16.practice.06')!;
  const shown = exercisePresentation(item);
  assert.equal(shown.instruction, 'Запиши на слух');
  assert.match(shown.conditions, /Запиши ответ гостя/);
  for (const task of deepExerciseMap.values()) {
    if (task.template) assert.notEqual(exercisePresentation(task).instruction, 'Преобразуй пример', task.id);
  }
  assert.equal(exercisePresentation({kind: 'transform', prompt: 'Измени форму.'}).instruction, 'Преобразуй пример');
});

function assertIntactPrompt(id: string) {
  const item = deepExerciseMap.get(id);
  assert.ok(item, id);
  const shown = exercisePresentation(item);
  // LessonFlow renders the original prompt only when there is no separate task.
  assert.equal(shown.task, '', id);
  assert.equal(shown.conditions, item.prompt, id);
}

for (const id of [
  'G.A0.12.practice.08',
  'G.A0.13.practice.05',
  'G.A0.14.practice.03',
  'G.A0.14.practice.08',
]) {
  test(`${id} keeps the whole price label or quotation before the instruction`, () => {
    assertIntactPrompt(id);
  });
}

test('phrase checks and recovery keep the situation and the following line together', () => {
  for (const id of [
    'G.A0.14.o1.recovery',
    'G.A0.17.control.02',
    'G.A0.17.retention.01',
    'G.A0.17.o1.recovery',
    'G.A0.17.o2.recovery',
    'G.A0.18.control.02',
    'G.A0.18.retention.01',
    'G.A0.18.o1.recovery',
  ]) assertIntactPrompt(id);
});

test('a complete phrase followed directly by a Russian instruction still separates', () => {
  const item = deepExerciseMap.get('G.A0.12.practice.03')!;
  const shown = exercisePresentation(item);
  assert.equal(shown.task, 'Apă minerală — 2 lei.');
  assert.equal(shown.instruction, 'Назови цену');
});
