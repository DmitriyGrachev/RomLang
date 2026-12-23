import assert from 'node:assert/strict';
import {readdirSync, readFileSync} from 'node:fs';
import test from 'node:test';
import {deepChapterMap} from '../lib/course/deep.ts';
import {gradeDeepAnswer} from '../lib/course/deep-grading.ts';
import {plainChoice, plainTask} from '../lib/course/plain-task.ts';
import {lookupRomanianWord} from '../lib/course/romanian-glossary.ts';

const root = new URL('../content/', import.meta.url);
const files = (readdirSync(root, {recursive: true}) as string[]).map(name => name.replaceAll('\\', '/'))
  .filter(name => name.endsWith('.json') && !name.endsWith('editions.json'));

// Parter is called «первый» only where the Russian count is named next to it.
test('parter is the lowest floor in every translation, because etajul unu is the next one up', () => {
  let found = 0;
  const visit = (value: unknown, name: string): void => {
    if (Array.isArray(value)) return value.forEach(child => visit(child, name));
    if (!value || typeof value !== 'object') return;
    const {ro, ru} = value as {ro?: unknown; ru?: unknown};
    if (typeof ro === 'string' && typeof ru === 'string' && /(?<!\p{L})parter/iu.test(ro)) {
      found += 1;
      assert.doesNotMatch(ru, /перв[а-яё]+ этаж/iu, `${name}: ${ro} — ${ru}`);
    }
    Object.values(value).forEach(child => visit(child, name));
  };
  for (const name of files) visit(JSON.parse(readFileSync(new URL(name, root), 'utf8')), name);
  assert.ok(found > 20, String(found));
});

test('the two lessons that teach floors explain the Romanian count', () => {
  const text = (id: string) => deepChapterMap.get(id)!.sections.flatMap(({body}) => body).join('\n');
  assert.match(text('G.A0.13'), /parter, румыны не считают, поэтому etajul doi — по-нашему третий/u);
  assert.match(text('G.A0.14'), /Parter — нижний этаж, по-нашему первый, кнопка P/u);
  assert.match(text('G.A0.14'), /Кнопка 1 в лифте — la etajul unu, этаж над parter/u);
  assert.match(text('G.A0.14'), /над parter\. По-нашему второй/u);
  for (const id of ['G.A0.13', 'G.A0.14']) {
    const chapter = deepChapterMap.get(id)!;
    const displayed = [text(id), ...chapter.examples.map(example => example.ru),
      ...chapter.exercises.flatMap(item => (item.choices ?? []).map(choice => plainChoice(item.id, choice)))];
    assert.doesNotMatch(displayed.join(' '), /(?:втор|пят)[а-яё]+ этаж/iu);
  }
  assert.equal(plainChoice('G.A0.14.practice.07', 'На пятый этаж'), 'На этаж 5');
  assert.equal(lookupRomanianWord('parter', 'G.A0.14')?.ru, 'нижний этаж');
  assert.match(lookupRomanianWord('parter')!.note, /По-нашему первый/u);
});

test('dialogues and review cards use the same lift numbers as the lesson summary', () => {
  const phrases: {ro: string; ru: string}[] = JSON.parse(readFileSync(new URL('lexicon/phrases/A0.json', root), 'utf8'));
  const dialogs = JSON.parse(readFileSync(new URL('dialogues/A0.json', root), 'utf8')) as {lines: {ro: string; ru: string}[]}[];
  const rows = dialogs.flatMap(d => d.lines);
  for (const [id, ro, ru] of [
    ['G.A0.13', 'Apartamentul zece, etajul doi.', 'Квартира десять, этаж 2.'],
    ['G.A0.14', 'Locuiesc la etajul cinci.', 'Я живу на этаже 5.'],
  ]) {
    for (const source of [phrases, rows, deepChapterMap.get(id)!.examples]) {
      assert.equal(source.find(line => line.ro === ro)?.ru, ru, id);
    }
  }
});

test('the B1 neighbour who lives on the ground floor uses the same floor convention', () => {
  const audio = deepChapterMap.get('G.B1.21')!.listening;
  const question = [...audio.questions, ...audio.transferQuestions].find(q => q.prompt.includes('возражает соседка'));
  assert.ok(question);
  assert.match(question.prompt, /с нижнего этажа/u);
});

test('an A0 task names a floor by the number on the lift button', () => {
  const tasks = {
    'G.A0.14.control.04': ['«Unde locuiți?» Скажи «Я живу на этаже 2».', 'Locuiesc la etajul doi.'],
    'G.A0.14.retention.02': ['«Sunteți din bloc?» Подтверди, что ты сосед с этажа 5.', 'Da, sunt vecinul de la etajul cinci.'],
    'G.A0.14.o2.recovery': ['«La ce etaj stați?» Как сказать, что живёшь на этаже 1?', 'Locuiesc la etajul unu.'],
  };
  for (const [id, [prompt, answer]] of Object.entries(tasks)) {
    const item = deepChapterMap.get(id.slice(0, 7))!.exercises.find(exercise => exercise.id === id)!;
    assert.ok(plainTask(item).prompt.startsWith(prompt), plainTask(item).prompt);
    assert.equal(gradeDeepAnswer(answer, item).status, 'correct');
  }
  for (const chapter of [...deepChapterMap.values()].filter(({level}) => level === 'A0')) {
    for (const item of chapter.exercises) {
      const {prompt, hint, explanation} = plainTask(item);
      assert.doesNotMatch([prompt, hint, explanation].join('\n'), /(?:перв|втор|трет|четвёрт|пят)[а-яё]+ этаж/iu, item.id);
    }
  }
  const reason = (id: string) =>
    plainTask(deepChapterMap.get(id.slice(0, 7))!.exercises.find(exercise => exercise.id === id)!).explanation;
  assert.equal(reason('G.A0.14.control.03'), 'De la doi указывает, что соседка живёт на этаже 2.');
  assert.equal(reason('G.A0.13.practice.05'), 'Zece означает десять, а doi указывает этаж 2.');
  // A2.29 teaches the ordinals themselves: the lift button gives the floor, the learner says «al doilea».
  const ordinal = deepChapterMap.get('G.A2.29')!.exercises.find(({id}) => id === 'G.A2.29.practice.02')!;
  assert.match(plainTask(ordinal).prompt, /^На кнопке в лифте стоит цифра 2, там мой кабинет\./u);
});
