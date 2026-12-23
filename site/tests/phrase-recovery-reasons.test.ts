import assert from 'node:assert/strict';
import test from 'node:test';
import recovery from '../content/deep/recovery.json' with {type: 'json'};
import help from '../content/deep/recovery-help.json' with {type: 'json'};
import {deepChapters} from '../lib/course/deep.ts';
import {gradeDeepAnswer} from '../lib/course/deep-grading.ts';
import {explanationIssues, maskExplanation, tokens} from '../scripts/explanations-metrics.mjs';

const phrases = deepChapters
  .filter(chapter => chapter.profile === 'phrase' && /^G\.A0\.(09|1\d|20)$/.test(chapter.id))
  .flatMap(chapter => chapter.exercises);
const reserves = phrases.filter(item => item.recovery);

test('вопросительные T5 принимают ответы без конечного знака в уроке и в резерве', () => {
  const questions = phrases.filter(item =>
    item.template === 'T5' && item.answers.some(answer => answer.endsWith('?')));
  assert.equal(questions.filter(item => !item.recovery).length, 22);
  assert.equal(questions.filter(item => item.recovery).length, 6);
  for (const item of questions) {
    for (const answer of item.answers) {
      if (!answer.endsWith('?')) continue;
      const bare = answer.slice(0, -1);
      const plain = bare.normalize('NFD').replace(/\p{M}/gu, '');
      const expected = gradeDeepAnswer(answer, item);
      assert.equal(expected.status, 'correct', item.id);
      for (const input of [bare, plain, bare + '.', bare + '!']) {
        assert.deepEqual(gradeDeepAnswer(input, item), expected, item.id + ' ' + input);
      }
    }
  }
});

test('свободный конечный знак не меняет слова и внутреннюю пунктуацию', () => {
  const price = reserves.find(item => item.id === 'G.A0.12.o1.recovery')!;
  assert.deepEqual(gradeDeepAnswer('Cat costa laptele', price),
    {status: 'correct', canonical: 'Cât costă laptele?'});
  assert.equal(gradeDeepAnswer('Cât costă cafeaua?', price).status, 'incorrect');
  assert.equal(gradeDeepAnswer('Cât? costă laptele', price).status, 'incorrect');
});

test('у каждого из 24 резервов есть свой короткий разбор с примером из ответа', () => {
  assert.equal(reserves.length, 24);
  const reasons = new Set<string>();
  for (const item of reserves) {
    assert.deepEqual(explanationIssues(item, true), [], item.id);
    assert.notEqual(item.explanation, item.prompt.replace('___', item.answers[0]), item.id);
    assert.match(item.explanation, /[а-яё]/iu, item.id);
    const example = new Set(tokens(item.explanation));
    assert.ok(item.answers.flatMap(tokens).some(word => word.length > 2 && example.has(word)), item.id);
    const reason = maskExplanation(item);
    assert.ok(!reasons.has(reason), item.id);
    reasons.add(reason);
  }
});

test('вне профиля фраз сохраняются прежние ключи и разборы, другой знак вместо вопроса остаётся ошибкой', () => {
  const source: Record<string, string[]> = recovery;
  let questions = 0;
  for (const chapter of deepChapters) {
    if (chapter.profile === 'phrase') continue;
    for (const [index, template] of source[chapter.id].entries()) {
      const id = chapter.id + '.o' + (index + 1) + '.recovery';
      const item = chapter.exercises.find(item => item.id === id);
      assert.ok(item, id);
      const [slot, key] = template.match(/\[([^\]]+)\]/u)!;
      const answers = key.split('|');
      assert.deepEqual(item.answers, answers, item.id);
      const why = (help as Record<string, {why?: string}>)[id.replace('.recovery', '')]?.why;
      assert.equal(item.explanation, why ?? template.replace(slot, answers[0]), item.id);
      const question = answers.every(answer => answer.endsWith('?'));
      assert.equal(item.punctuationSensitive, question, item.id);
      if (question) {
        questions++;
        const words = answers[0].slice(0, -1);
        assert.equal(gradeDeepAnswer(words, item).status, 'correct', item.id);
        assert.equal(gradeDeepAnswer(words + '.', item).status, 'incorrect', item.id);
      }
    }
  }
  assert.ok(questions > 0);
});
