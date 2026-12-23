import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {deepChapters} from '../lib/course/deep.ts';
import type {DeepExercise} from '../lib/course/deep-types.ts';
import {exercisePresentation, lessonPresentation, lessonQuestion} from '../lib/course/exercise-presentation.ts';
import {lessonDetail, lessonReason} from '../lib/course/lesson-display.ts';
import {plainAsk, plainTask} from '../lib/course/plain-task.ts';

const items = deepChapters.flatMap(chapter => chapter.exercises);
const byId = new Map(items.map(item => [item.id, item]));
const task = (id: string) => {
  const item = byId.get(id);
  assert.ok(item, id);
  return plainTask(item);
};
const quoted = /«(?:[^«»]|«[^«»]*»)*»/gu;
const screenText = (item: DeepExercise) => [item.prompt, item.context ?? ''].join('\n');

test('a repeated template becomes the meaning and one short request', () => {
  assert.equal(task('G.A2.01.practice.o1.1').prompt, '«Ана отправляет сообщение.» Впиши пропущенное.\nAna ___ un mesaj.');
  assert.equal(task('G.A2.01.practice.o1.2').prompt,
    '«Соседи получают посылку.» Заполни пропуск и напиши фразу целиком.\nVecinii ___ un colet.');
  assert.equal(task('G.A2.01.practice.o1.3').prompt,
    '«Я читаю адрес.» Исправь румынское слово в кавычках и напиши фразу целиком.\nEu «citește» adresa.');
  assert.match(task('G.A2.04.practice.o1.4').prompt, /^Цель: «маркировать имя»\. Придумай две свои короткие фразы/u);
});

test('a condition of one particular task stays next to the meaning', () => {
  assert.equal(task('G.A2.04.practice.o2.2').prompt,
    '«Кого ты ждёшь?» Спроси нейтрально, без выбора из заранее названной группы людей. '
    + 'Заполни пропуск и напиши фразу целиком.\n___ aștepți?');
  assert.equal(task('G.A2.10.retention.lectura-aplicata').prompt.split('\n')[0],
    '«Мы читали меню, когда пришла Мария.» Глагол a citi. Впиши пропущенное.');
  // One request to write is enough.
  assert.equal(task('G.A2.04.retention.lectura-aplicata').prompt.split('\n')[0],
    '«Матей приглашает Ирину в театр.» Впиши дополнение с именем Irina.');
});

test('short prompts preserve the lesson rule, original examples and the person in the task', () => {
  const name = task('G.A2.01.practice.o2.2');
  assert.match(name.context ?? '', /Имя отвечает на вопрос «кого/u);
  assert.doesNotMatch(name.context ?? '', /вещи|артиклем/u);
  assert.match(task('G.A2.01.practice.o2.1').context ?? '', /артиклем/u);
  for (const id of ['G.A2.04.practice.o2.4', 'G.B1.02.practice.o1.4']) {
    assert.match(task(id).prompt, /две свои короткие фразы.*Во второй поменяй что-то одно.*понадобилась другая форма/u);
  }
});

test('a question in Russian does not end with a blank', () => {
  assert.equal(task('G.A0.09.o1.recovery').prompt, 'Hotel Central • Mircea • Ora 7. Как сказать «Доброе утро, Мирча»?');
  // Here the blank belongs to the Romanian line.
  assert.match(task('G.A2.04.practice.o2.2').prompt, /\n___ aștepți\?$/u);
  assert.deepEqual(items.map(plainTask).filter(({prompt}) => /[а-яё»]\?\s+_{2,}\s*$/iu.test(prompt)).map(({id}) => id), []);
});

test('notes about the way a task was written are hidden, vocabulary support is kept', () => {
  assert.equal(task('G.A2.04.practice.o1.1').context, undefined);
  assert.equal(task('G.A2.01.practice.o1.2').context, 'Нужен глагол a primi.');
  assert.equal(task('G.A2.14.practice.o2.1').context, 'Нужно слово bilet (единственное число).');
});

test('no task shows the old templates', () => {
  const template = new RegExp([
    'Первый шаг:', 'Отложенное извлечение', 'Постройте полное сообщение', 'Новый адресат и предмет', 'по рамке и точному',
    'Проверьте соответствие формы', 'Редактор изменил выделенную', 'без подсказки из разобранного примера', 'Новая задача:',
    'пропущенн(?:ый фрагмент|ую группу|ую часть)(?=[.:])', 'грамматический фрагмент', 'лексическая опора', 'предмет-вещь',
    'все данные слова и знаки:', '[Вв]ыделенный фрагмент к указанному', 'фрагмент для указанного смысла',
  ].join('|'), 'u');
  const left = items.filter(item => template.test(screenText(plainTask(item)))).map(item => item.id);
  assert.deepEqual(left, []);
});

test('the wording changes neither the Romanian line, nor the meaning, nor the answer field', () => {
  // Their floor is named by the number on the lift button: tests/floor-wording.test.ts.
  const floors = ['G.A0.14.control.04', 'G.A0.14.retention.02', 'G.A0.14.o2.recovery'];
  assert.equal(items.filter(({id}) => floors.includes(id)).length, floors.length);
  for (const item of items.filter(({id}) => !floors.includes(id))) {
    const shown = plainTask(item);
    const before = exercisePresentation(item);
    const after = exercisePresentation(shown);
    for (const key of ['task', 'translation', 'input', 'gap'] as const) assert.deepEqual(after[key], before[key], item.id + ' ' + key);
    assert.deepEqual(shown.prompt.match(quoted), item.prompt.match(quoted), item.id);
    // A floor is a number, and a blank after a Russian question only repeated the answer field.
    const foreign = (text: string) => text.replace(/(этаж[а-яё]*) \d/gu, '$1').replace(/([а-яё»]\?)\s+_{2,}$/iu, '$1')
      .match(/[\p{Script=Latin}\d_][\p{Script=Latin}\p{M}\d_'’-]*/gu) ?? [];
    for (const field of ['prompt', 'context', 'hint', 'explanation'] as const) {
      assert.deepEqual(foreign(shown[field] ?? ''), foreign(item[field] ?? ''), item.id + ' ' + field);
    }
    assert.deepEqual({...shown, prompt: '', context: '', hint: '', explanation: ''},
      {...item, prompt: '', context: '', hint: '', explanation: ''}, item.id);
  }
});

test('instructions use one tone inside a task', () => {
  const polite = /(?<![а-яё])(?:впишите|вставьте|запишите|напишите|исправьте|выберите|поставьте|используйте|заполните|объясните|проверьте)(?![а-яё])/iu;
  const informal = /(?<![а-яё])(?:впиши|вставь|запиши|напиши|исправь|выбери|поставь|используй|заполни|объясни|проверь)(?![а-яё])/iu;
  const mixed = items.map(plainTask).filter(item => {
    const text = screenText(item).replace(quoted, '');
    return polite.test(text) && informal.test(text);
  }).map(item => item.id);
  assert.deepEqual(mixed, []);
});

test('a phrase to translate and a polite situation keep their form', () => {
  // The Russian sentence is the meaning of a polite Romanian line.
  assert.match(task('G.A2.29.control.02').prompt, /^У выхода поверните на вторую улицу налево\./u);
  assert.match(task('G.B2.11.retention.02').prompt, /^Перед оплатой проверьте сумму\./u);
  assert.match(task('G.A0.02.practice.06').prompt, /Перевод: Здравствуйте!$/u);
  assert.match(task('G.B1.10.retention.o1.1').prompt, /^Если у вас есть билеты, покажите их\./u);
  // «Вы» is the learner in this situation, so the request stays formal too.
  assert.match(task('G.A2.29.practice.11').prompt, /^Вы ходите за покупками .* Передайте частоту словами\./u);
});

test('the first words of feedback explain the mistake in Russian', () => {
  const reasons = items.filter(item => item.mode === 'practice' && item.kind !== 'explain').map(item => {
    const shown = plainTask(item);
    return {item: shown, reason: lessonReason(shown, 'zzz', item.answers[0], 'incorrect')};
  });
  assert.deepEqual(reasons.filter(({reason}) => !/\p{Script=Cyrillic}/u.test(reason)).map(({item}) => item.id), []);
  const opening = reasons.find(({item}) => item.id === 'G.A2.02.practice.o2.2')!;
  assert.equal(opening.reason, opening.item.explanation);
  // Nothing of a long explanation is lost: the rest opens under «Почему?».
  const long = reasons.find(({item}) => item.id === 'G.A2.04.practice.o2.1')!;
  assert.equal(long.reason, 'В Cine vine azi? неизвестный человек сам выполняет действие.');
  assert.equal(long.reason + ' ' + lessonDetail(long.item, long.reason), long.item.explanation);
});

test('word tiles need no reminder to keep the words and the marks', () => {
  assert.equal(plainAsk('Собери фразу «Ты отправил сообщение». Сохрани слова из задания и точку.'), 'Собери фразу «Ты отправил сообщение».');
  assert.equal(plainAsk('Собери «Соседи получают посылку». Заполни пропуск, сохрани все слова и точку.'),
    'Собери «Соседи получают посылку». Заполни пропуск.');
  assert.equal(plainAsk('Собери фразу «Ты получишь ответ». Начни с Tu и сохрани порядок данных слов.'),
    'Собери фразу «Ты получишь ответ». Начни с Tu.');
  // These sentences set a condition of their own.
  for (const ask of ['Собери фразу «Ты уедешь». Начни с Tu и сохрани o să.', 'Сохрани порядок слов и отдели вводные слова запятыми.',
    'Собери фразу «Завтра я уеду раньше». Исправь только выделенную часть. Сохрани будущее время.']) assert.equal(plainAsk(ask), ask);

  const overlays = ['A1', 'A2', 'B1', 'B2'].flatMap(level => Object.entries<{as: string; ask?: string}>(
    JSON.parse(readFileSync(new URL(`../content/presentation/${level}.json`, import.meta.url), 'utf8'))));
  const shortened = overlays.filter(([, {ask}]) => ask && plainAsk(ask) !== ask);
  assert.equal(shortened.length, 33);
  for (const [id, {as, ask}] of shortened) {
    const item = task(id);
    const short = plainAsk(ask!);
    const view = lessonPresentation(item, short);
    assert.equal(as, 'tiles', id);
    assert.match(view.task, /_{2,}|«[^»]+»|este două/u, id);
    assert.equal(lessonQuestion(item, short, view), short, id);
    assert.match(short, /[.?!»]$/u, id);
  }
});
