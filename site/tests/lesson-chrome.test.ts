import assert from 'node:assert/strict';
import test from 'node:test';
import {lessonStepCounter, speakablePrompt} from '../lib/course/lesson-chrome.ts';

test('step counter shows the current position or nothing', () => {
  assert.equal(lessonStepCounter(['done', 'current', 'pending', 'theory']), '2 из 4');
  assert.equal(lessonStepCounter(['ok', 'bad']), undefined);
  assert.equal(lessonStepCounter([]), undefined);
});

test('speakable prompt keeps Romanian and skips blanks', () => {
  assert.equal(speakablePrompt('Переведите: Bună ziua, ce faci?'), 'Bună ziua, ce faci?');
  assert.equal(speakablePrompt('Выберите верный вариант'), undefined);
  assert.equal(speakablePrompt('Вставьте глагол: Eu ___ student'), undefined);
  assert.equal(speakablePrompt('Что значит «Mulțumesc»'), 'Mulțumesc');
});
