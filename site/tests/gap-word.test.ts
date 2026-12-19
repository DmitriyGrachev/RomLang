import assert from 'node:assert/strict';
import test from 'node:test';
import {gapWord} from '../lib/course/gap-word.ts';

test('a fragment gap becomes the whole word', () => {
  assert.equal(gapWord('Вставьте только пропущенный фрагмент: bun___ Перевод: добрая', 'ă'), 'bună');
  assert.equal(gapWord('Вставьте только пропущенный фрагмент: Rom___nia Перевод: Румыния', 'â'), 'România');
  assert.equal(gapWord('Вставьте только пропущенный фрагмент: ___n Перевод: в', 'î'), 'în');
});

test('whole-word gaps, several gaps and long answers are left alone', () => {
  assert.equal(gapWord('Eu ___ student.', 'sunt'), undefined);
  assert.equal(gapWord('bun___ și Rom___nia', 'ă'), undefined);
  assert.equal(gapWord('bun___', 'ă și â'), undefined);
  assert.equal(gapWord('Без пропуска', 'ă'), undefined);
});

test('clitic hyphens stay inside the word', () => {
  assert.equal(gapWord('Completați: ___-am văzut', 'l'), 'l-am');
});

test('Для полного ответа на экране и в озвучке остаётся исходное слово без пометки о вставке', () => {
  for (const [prompt, answer] of [
    ['От подписи «небо» осталось «__r». Напишите слово целиком с начальным /tʃ/ перед e.', 'cer'],
    ['В описи обуви пропало начало слова «ботинки» — «___te». Восстановите слово целиком.', 'ghete'],
  ]) {
    assert.equal(gapWord(prompt, answer), undefined);
  }
  assert.equal(gapWord('Вставьте только пропущенный фрагмент: ___r', 'ce'), 'cer');
  assert.equal(gapWord('Вставьте только пропущенный фрагмент: ___te', 'ghe'), 'ghete');
  assert.equal(gapWord('__r', 'cer'), undefined);
  assert.equal(gapWord('___te', 'ghete'), undefined);
  assert.equal(gapWord('Rom___nia', 'România'), undefined);
  assert.equal(gapWord('Вставьте только пропущенный фрагмент: ___i', 'fi'), 'fii');
});
