import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pairSecondsLeft, pairSteps } from '../lib/course/exam-pair-practice.ts';

test('Карточки разделены передачей устройства, до вопроса A таймер не идёт', () => {
  const steps = pairSteps('partner');
  assert.match(steps[0].prompt, /12 мест/);
  assert.doesNotMatch(steps[0].prompt, /10 человек/);
  assert.doesNotMatch(steps[1].prompt, /12 мест|10 человек/);
  assert.match(steps[2].prompt, /10 человек/);
  assert.doesNotMatch(steps[2].prompt, /12 мест/);
  assert.equal(steps.findIndex(step => step.timed), 3);
  assert.ok(steps.slice(3).every(step => step.timed));
  assert.equal(steps[4].line, undefined);
});

test('При имитации ответ B появляется после вопроса, без второй карточки', () => {
  const steps = pairSteps('solo');
  assert.equal(steps.findIndex(step => step.timed), 1);
  assert.equal(steps.findIndex(step => step.line), 2);
  assert.match(steps[2].line!, /Suntem zece/);
  assert.ok(!steps.some(step => step.title.includes('Карточка B')));
});

for (const mode of ['solo', 'partner'] as const) {
  test(`${mode} · изменение только после предложения A, затем согласование`, () => {
    const steps = pairSteps(mode);
    const proposal = steps.findIndex(step => step.title === 'Предложение A');
    assert.ok(proposal > 0);
    assert.doesNotMatch(JSON.stringify(steps.slice(0, proposal + 1)), /patru colegi|abia la patru/);
    assert.match(steps[proposal + 1].line!, /patru colegi.*abia la patru/);
    assert.equal(steps[proposal + 2].title, 'Согласование');
  });
}

test('Четыре минуты от старта с учётом задержки обновления', () => {
  assert.equal(pairSecondsLeft(500, 500), 240);
  assert.equal(pairSecondsLeft(500, 240499), 1);
  assert.equal(pairSecondsLeft(500, 240500), 0);
  assert.equal(pairSecondsLeft(500, 300000), 0);
});
