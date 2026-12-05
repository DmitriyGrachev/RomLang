import assert from 'node:assert/strict';
import test from 'node:test';
import {lessonStepCounter, speakablePrompt} from '../lib/course/lesson-chrome.ts';

test('step counter shows the current position or nothing', () => {
  assert.equal(lessonStepCounter(4, 1), '2 из 4');
  assert.equal(lessonStepCounter(1, 0), '1 из 1');
  assert.equal(lessonStepCounter(4, undefined), undefined);
  assert.equal(lessonStepCounter(0, 0), undefined);
  assert.equal(lessonStepCounter(3, 3), undefined);
});

test('speakable prompt skips fragmented, glossed and wrong-Romanian prompts', () => {
  assert.equal(speakablePrompt('Словарь: carte — «книга», o carte — «книга / одна книга». Выберите.'), undefined);
  assert.equal(speakablePrompt('Образец: «Eu sunt aici.» — «Я здесь». В записи «Eu aici.» пропущен глагол.'), undefined);
  assert.equal(speakablePrompt('Ana citește. Кто читает? Выберите имя.'), 'Ana citește.');
  assert.equal(speakablePrompt('Запишите строку: Sunt nu Ana.', 'edit'), undefined);
  assert.equal(speakablePrompt('Объясните различие: da / măr', 'explain'), undefined);
});

test('speakable prompt keeps Romanian and skips blanks', () => {
  assert.equal(speakablePrompt('Переведите: Bună ziua, ce faci?'), 'Bună ziua, ce faci?');
  assert.equal(speakablePrompt('Выберите верный вариант'), undefined);
  assert.equal(speakablePrompt('Вставьте глагол: Eu ___ student'), undefined);
  assert.equal(speakablePrompt('Что значит «Mulțumesc»'), 'Mulțumesc');
});
