import assert from 'node:assert/strict';
import test from 'node:test';
import {publishedCoverage} from '../lib/course/coverage-material.ts';
import {deepChapters} from '../lib/course/deep.ts';
import type {BriefScreen} from '../lib/course/deep-types.ts';
import {buildLessonSteps, isVisibleLessonStep} from '../lib/course/lesson-steps.ts';
import {retiredIds} from '../lib/course/retired-ids.ts';
import {briefIssues} from '../scripts/validate-brief.mjs';

const article = deepChapters.find(chapter => chapter.id === 'G.A1.06')!;
const issues = (brief: BriefScreen[]): string[] => {
  const chapter = {...article, brief};
  return briefIssues(chapter, buildLessonSteps(chapter, [], publishedCoverage).filter(isVisibleLessonStep), retiredIds);
};
const change = (index: number, patch: Partial<BriefScreen>) =>
  article.brief!.map((screen, position) => position === index ? {...screen, ...patch} : screen);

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
});
