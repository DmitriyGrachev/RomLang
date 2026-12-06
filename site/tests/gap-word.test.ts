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
