import assert from 'node:assert/strict';
import test from 'node:test';
import {register} from 'node:module';
import {renderToStaticMarkup} from 'react-dom/server';
import {tableRowSpeech} from '../lib/course/brief-speech.ts';
import {publishedCoverage} from '../lib/course/coverage-material.ts';
import {deepChapters} from '../lib/course/deep.ts';
import type {BriefScreen} from '../lib/course/deep-types.ts';
import {buildLessonSteps, isVisibleLessonStep} from '../lib/course/lesson-steps.ts';
import {retiredIds} from '../lib/course/retired-ids.ts';
import {lessonReason} from '../lib/course/lesson-display.ts';
import {BANNED, briefIssues} from '../scripts/validate-brief.mjs';
import {words} from '../scripts/explanations-metrics.mjs';

const article = deepChapters.find(chapter => chapter.id === 'G.A1.06')!;
const issues = (brief: BriefScreen[]): string[] => {
  const chapter = {...article, brief};
  return briefIssues(chapter, buildLessonSteps(chapter, [], publishedCoverage).filter(isVisibleLessonStep), retiredIds);
};
const change = (index: number, patch: Partial<BriefScreen>) =>
  article.brief!.map((screen, position) => position === index ? {...screen, ...patch} : screen);

test('all live A1 tasks have brief feedback and show the reason in full', () => {
  let total = 0;
  const chapters = deepChapters.filter(chapter => chapter.level === 'A1');
  assert.equal(chapters.length, 26);
  for (const chapter of chapters) {
    assert.ok(chapter.brief?.length, chapter.id);
    for (const item of chapter.exercises) {
      if (retiredIds.has(item.id) || item.id.endsWith('.recovery')) continue;
      total++;
      const hint = words(item.hint ?? '');
      const explanation = words(item.explanation);
      assert.ok(hint > 0 && hint <= 12, item.id);
      assert.ok(explanation >= 6 && explanation <= 20, item.id);
      for (const [pattern] of BANNED) {
        assert.ok(pattern instanceof RegExp);
        for (const text of [item.prompt, item.hint ?? '', item.explanation]) {
          assert.doesNotMatch(text, pattern, item.id);
        }
      }
      if (item.kind === 'explain') continue;
      const canonical = item.answers[0];
      assert.equal(lessonReason(item, canonical, canonical, 'correct'), item.explanation, item.id);
    }
  }
  assert.equal(total, 751);
});

test('short theory keeps every lesson checkpoint position', () => {
  const ready = deepChapters.filter(chapter => chapter.brief);
  assert.ok(ready.length);
  for (const chapter of ready) {
    const {brief, ...long} = chapter;
    const ids = (value: typeof chapter) => buildLessonSteps(value, [], publishedCoverage).map(step => step.id);
    assert.deepEqual(ids(chapter), ids(long), chapter.id);
    const shown = buildLessonSteps(chapter, [], publishedCoverage).filter(isVisibleLessonStep)
      .flatMap(step => step.kind === 'theory' ? step.brief ?? [] : []);
    assert.deepEqual(shown, brief, chapter.id + ' shows each screen once and in order');
  }
});

test('the short theory check accepts the reference lesson and rejects each typical mistake', () => {
  const brief = article.brief!;
  assert.deepEqual(issues(brief), []);
  const rejects = (next: BriefScreen[], reason: RegExp) => assert.match(issues(next).join('\n'), reason);
  rejects(change(3, {tasks: ['practice.09']}), /practice\.10: ни один экран не учит/u);
  rejects(change(4, {tasks: [...brief[4].tasks, 'practice.01']}), /показан после задания G\.A1\.06\.practice\.01/u);
  rejects(change(0, {tasks: [...brief[0].tasks, 'practice.99']}), /нет задания practice\.99/u);
  rejects(change(1, {text: ['Определённый артикль присоединяется к концу существительного, когда слушатель уже может опознать предмет, о котором идёт речь.']}),
    /длинное предложение[\s\S]*говорящ|длинное предложение[\s\S]*какой-то \/ тот самый/u);
  rejects(change(0, {lines: undefined}), /нет ни одного румынского примера/u);
  rejects(change(0, {lines: [{ro: 'Cartea este pe masă.', ru: 'Книга на столе.'}]}), /practice\.02: готовый ответ/u);
  rejects(change(0, {lines: [{ro: 'Am un ceas şi o carte.', ru: 'У меня есть часы и книга.'}]}), /седилью/u);
  rejects(brief.slice(0, 2), /нужно 3–7/u);
  rejects(change(0, {lines: [{ro: 'Ușa este deschisă.', ru: 'Дверь открыта.'}]}), /retention\.02: готовый ответ/u);
});

test('brief checks actual speech for every example and table row', () => {
  const table = (rows: string[][]) => issues(change(1, {table: {headers: ['Род', 'Пример', 'Перевод'], rows}})).join('\n');
  assert.match(table([]), /таблица без строк/);
  assert.match(table([['мужской', 'un bilet → biletul', 'билет']]), /нельзя озвучить строку таблицы 1/);
  assert.match(table([['мужской', '-ul', 'билет']]), /нельзя озвучить строку таблицы 1/);
  assert.equal(tableRowSpeech(['мужской', 'un bilet · билет', 'biletul']), 'un bilet, biletul');
  assert.equal(tableRowSpeech(['el/ea', 'ei / ele']), 'el, ea, ei, ele');
  for (const ro of ['', 'Am ___ bilet.', 'doi pom']) {
    assert.match(issues(change(0, {lines: [{ro, ru: 'Пример.'}]})).join('\n'), /нельзя озвучить пример/);
  }
});

test('brief catches copied answers before practice, control and retention without banning forms', () => {
  const example = (index: number, ro: string) => issues(change(index, {lines: [{ro, ru: 'Пример.'}]})).join('\n');
  const cell = (ro: string) => issues(change(1, {table: {headers: ['Пример'], rows: [[ro]]}})).join('\n');
  assert.match(cell('Cartea este pe masă.'), /practice\.02: готовый ответ/);
  assert.match(example(2, 'Deschide fereastra, te rog.'), /practice\.fereastra-din-camera: готовый ответ/);
  assert.match(example(4, 'Cărțile sunt albe.'), /control\.05: готовый ответ/);
  assert.match(example(4, 'Apoi scriu cu creionul.'), /retention\.a174: готовый ответ/);
  assert.match(issues(change(3, {mistakes: [{wrong: 'Camera sunt libere.', right: 'Camerele sunt libere.', why: 'Их две.'}]}))
    .join('\n'), /retention\.03: готовый ответ/);
  assert.equal(cell('copiii'), '');
  assert.equal(example(0, 'Citesc o carte.'), '');
  assert.doesNotMatch(example(4, 'Cartea este pe masă.'), /practice\.02: готовый ответ/);
});

register('./fixtures/jsx-loader.mjs', import.meta.url, {data: {lessonInteractions: true}});
test('brief puts examples before the rule and names both variants for screen readers', async () => {
  const {LessonBrief} = await import('../app/screens/lesson-article.tsx');
  const screen = {
    ...article.brief![1], text: ['Добавь окончание.'], lines: article.brief![0].lines,
    mistakes: [{wrong: 'un biletul', right: 'un bilet', why: 'Оставь только un.'}],
  };
  const html = renderToStaticMarkup(LessonBrief({screen}));
  const rule = html.indexOf(screen.text[0]);
  for (const selector of ['rl-lesson-table', 'rl-lesson-examples']) {
    assert.ok(html.includes(selector) && html.indexOf(selector) < rule);
  }
  assert.match(html, /Ошибка: .*<s>.*<\/s>.*Правильно: /);
});
