import test from 'node:test';
import assert from 'node:assert/strict';
import help from '../content/deep/recovery-help.json' with {type: 'json'};
import {deepChapters} from '../lib/course/deep.ts';

const texts: Record<string, {hint: string; why?: string}> = help;
const objectives = deepChapters.flatMap(chapter => chapter.objectives.map(objective => ({chapter, objective})));

test('every repeated check has a real hint instead of the teacher\'s goal label', () => {
  for (const {chapter, objective} of objectives) {
    const task = chapter.exercises.find(item => item.id === `${objective.id}.recovery`);
    if (!task) continue;
    assert.ok(task.hint, task.id);
    assert.notEqual(task.hint, objective.label, task.id);
  }
});

test('hints do not contain the answer', () => {
  for (const {chapter, objective} of objectives) {
    const task = chapter.exercises.find(item => item.id === `${objective.id}.recovery`);
    // Одна буква и цифры могут встретиться в подсказке случайно.
    for (const answer of task?.answers.filter(item => item.length > 2) ?? []) {
      const literal = answer.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
      assert.doesNotMatch(task!.hint, new RegExp(`(?<!\\p{L})${literal}(?!\\p{L})`, 'iu'), task!.id);
    }
  }
});

test('help texts belong to existing objectives and use comma-below letters', () => {
  const known = new Set(objectives.map(({objective}) => objective.id));
  for (const [id, text] of Object.entries(texts)) {
    assert.ok(known.has(id), id);
    assert.doesNotMatch(text.hint + (text.why ?? ''), /[şţ]/u, id);
  }
});
