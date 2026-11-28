import test from 'node:test';
import assert from 'node:assert/strict';
import {exercisePresentation, exerciseRuleTable} from '../lib/course/exercise-presentation.ts';
import type {DeepChapter} from '../lib/course/deep-types.ts';
import {deepChapters} from '../lib/course/deep.ts';

test('standard single-fragment prompt keeps its visible translation and creates an attached gap', () => {
  const value = exercisePresentation({kind: 'gap', prompt: 'Вставьте только пропущенный фрагмент: bun___ Перевод: добрая; в приветствии «привет»'});
  assert.equal(value.instruction, 'Вставьте только пропущенный фрагмент');
  assert.equal(value.task, 'bun___');
  assert.equal(value.translation, 'добрая; в приветствии «привет»');
  assert.deepEqual(value.gap, {before: 'bun', after: '', fragment: true});
  assert.equal(value.input, 'short');
});

test('whole-sentence reconstruction preserves every condition and requires a multiline answer', () => {
  const conditions = 'Постройте полное сообщение. Восстановите полную румынскую фразу по рамке и точному русскому значению. Сохраните все данные слова и знаки: «Соседи получают посылку.».';
  const context = 'Ограниченная лексическая опора: a primi. Синонимы здесь не требуются.';
  const value = exercisePresentation({kind: 'transform', prompt: `${conditions}\nVecinii ___ un colet.`, context});
  assert.equal(value.conditions, conditions);
  assert.equal(value.context, context);
  assert.equal(value.task, 'Vecinii ___ un colet.');
  assert.equal(value.input, 'long');
  assert.equal(value.gap, undefined);
});

test('unrecognized mixed-language prompts remain intact instead of losing examples or conditions', () => {
  const prompt = 'Образец: «Ana este aici.» — «Ана здесь». В нём пропущен глагол: Ana ___ aici. Выпишите только пропущенное слово из образца.';
  const value = exercisePresentation({kind: 'gap', prompt});
  assert.equal(value.conditions, prompt);
  assert.equal(value.task, '');
  assert.equal(value.gap, undefined);
});

test('several gaps remain visible and do not become one misleading inline input', () => {
  const value = exercisePresentation({kind: 'gap', prompt: 'Вставьте две формы по порядку.', context: 'Eu ___, iar tu ___.'});
  assert.equal(value.task, 'Eu ___, iar tu ___.');
  assert.equal(value.input, 'short');
  assert.equal(value.gap, undefined);
});

test('an explicitly requested replacement uses a short field, a complete corrected line does not', () => {
  const replacement = exercisePresentation({kind: 'edit', prompt: 'Приведите выделенный фрагмент к указанному смыслу и конструкции. Ответ — только замена: Nu știm «că dacă» efectul se menține.'});
  assert.equal(replacement.input, 'short');
  assert.equal(replacement.task, 'Nu știm «că dacă» efectul se menține.');
  const full = exercisePresentation({kind: 'edit', prompt: 'Исправьте указанную ошибку; запишите всю правильную строку: doi pom'});
  assert.equal(full.input, 'long');
});

test('recognition separates a Romanian sentence while keeping the complete Russian question', () => {
  const value = exercisePresentation({kind: 'choice', prompt: 'Ana citește un mesaj. Кто читает сообщение? Выберите имя.'});
  assert.equal(value.task, 'Ana citește un mesaj.');
  assert.equal(value.conditions, 'Кто читает сообщение? Выберите имя.');
  assert.equal(value.input, 'choice');
});

test('translations with additional lines and punctuation are preserved completely', () => {
  const translation = 'Вы здесь?\nСохраните вопросительный знак; фраза относится к одному собеседнику.';
  const value = exercisePresentation({kind: 'gap', prompt: `Вставьте фрагмент: Tu ___ aici? Перевод: ${translation}`});
  assert.equal(value.translation, translation);
  assert.equal(value.task, 'Tu ___ aici?');
});

test('rule panel selects a relevant authored table rather than producing a new paradigm', () => {
  const unrelated = {title: 'a lucra', headers: ['Лицо', 'Форма'], rows: [['eu', 'lucrez']], note: ''};
  const relevant = {title: 'a citi', headers: ['Лицо', 'Форма'], rows: [['tu', 'citești']], note: ''};
  const chapter = {forms: [unrelated, relevant], objectives: []} as unknown as DeepChapter;
  assert.equal(exerciseRuleTable(chapter, {prompt: 'Впишите форму a citi', hint: 'Выберите лицо.', objectiveId: 'o1'}), relevant);
  assert.equal(exerciseRuleTable({...chapter, forms: []}, {prompt: 'Задание', hint: '', objectiveId: 'o1'}), undefined);
});

test('all authored course tasks retain every content word when separated for presentation', () => {
  const counts = (text: string) => {
    const result = new Map<string, number>();
    for (const token of text.toLocaleLowerCase('ro').match(/[\p{L}\p{N}_]+/gu) ?? []) result.set(token, (result.get(token) ?? 0) + 1);
    return result;
  };
  for (const chapter of deepChapters) for (const item of chapter.exercises) {
    const shown = exercisePresentation(item);
    const original = counts((item.prompt + ' ' + (item.context ?? '')).replace(/Перевод\s*:/gu, ''));
    const displayed = counts([shown.instruction, shown.conditions, shown.task, shown.context, shown.translation].join(' '));
    for (const [word, count] of original) assert.ok((displayed.get(word) ?? 0) >= count, `${item.id} lost ${word}`);
  }
});
