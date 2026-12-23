import assert from 'node:assert/strict';
import test from 'node:test';
import {catalog} from '../lib/course/data.ts';
import {mainPoint} from '../lib/course/lesson-display.ts';

const exercises = [...catalog.studyChapters.values()].flatMap(chapter => chapter.exercises);
const shown = (id: string) => mainPoint(exercises.find(item => item.id === id)!);

test('the short explanation never stops inside an example or its translation', () => {
  for (const item of exercises) {
    const text = mainPoint(item);
    assert.ok(item.explanation.startsWith(text), item.id);
    if (text === item.explanation) continue;
    assert.equal(text.split('«').length, text.split('»').length, item.id + ': ' + text);
    const outside = text.replace(/«[^»]*»/gu, ' ').match(/[а-яё]{3,}/giu) ?? [];
    assert.ok(outside.length >= 2, item.id + ': ' + text);
  }
});

test('the short explanation gives a reason after a Romanian sentence', () => {
  assert.equal(shown('G.A2.02.control.o3.1'), 'В Dosarul este gata. Îl trimit отправляют одну папку документов.');
  assert.equal(shown('G.A2.07.control.o1.2'),
    '«Voi vă întâlniți la bibliotecă.» — «Вы встречаетесь в библиотеке.» Для voi получаем vă întâlniți.');
});
