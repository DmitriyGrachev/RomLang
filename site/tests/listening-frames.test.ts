import assert from 'node:assert/strict';
import test from 'node:test';
import {deepChapters} from '../lib/course/deep.ts';
import {gradeDeepAnswer} from '../lib/course/deep-grading.ts';
import {listeningAnswerKey} from '../lib/course/listening-answers.ts';

test('grammar chapters accept full listening replies without duplicating context or changing the fact', () => {
  for (const [id, group, index, reply, wrong] of [
    ['G.A2.30', 'questions', 0,
      'Fiecare dintre noi aduce un scaun.',
      'Fiecare dintre noi aduce două scaune.'],
    ['G.A2.30', 'questions', 2,
      'Niciunul dintre microfoane nu merge.',
      'Unul dintre microfoane nu merge.'],
    ['G.B1.30', 'transferQuestions', 0,
      'Ana a făcut fotografia cu podul.',
      'Ana a făcut fotografia cu gara.'],
    ['G.B1.30', 'transferQuestions', 3,
      'Te rog să îmi trimiți varianta nouă până mâine seară.',
      'Te rog să îmi trimiți varianta nouă până până mâine seară.'],
    ['G.B2.35', 'questions', 0,
      'Locuitorii insulei au trimis treizeci de mesaje.',
      'Locuitorii insulei au trimis treizeci de mesaje de mesaje.'],
    ['G.B2.35', 'transferQuestions', 1,
      'Trebuie să acopere podeaua cu folii de protecție.',
      'Trebuie să acopere mesele cu folii de protecție.'],
    ['G.B2.35', 'transferQuestions', 3,
      'Vecinii vor învăța să schimbe singuri bateriile unui radio vechi.',
      'Vecinii vor învăța să schimbe singuri bateriile radioului unui radio vechi.'],
  ] as const) {
    const chapter = deepChapters.find(c => c.id === id)!;
    const question = chapter.listening[group][index];
    const key = listeningAnswerKey(question);
    assert.equal(gradeDeepAnswer(reply, key).status, 'correct', reply);
    assert.equal(gradeDeepAnswer(wrong, key).status, 'incorrect', wrong);
    for (const short of question.answers) assert.equal(gradeDeepAnswer(short, key).status, 'correct', short);
  }
});

test('listening frames do not double a preposition when expanded with each short key', () => {
  const doubled = /(?:^|\s)(?:(spre|în|până|cu|la|de|din|pe|pentru)\s+\1|spre\s+la)(?=\s|[.,!?]|$)/iu;
  for (const {id, level, listening} of deepChapters) {
    for (const group of ['questions', 'transferQuestions'] as const) {
      if (/^G\.A0\.(09|1\d|20)$/.test(id)) assert.equal(listening[group].length, 3, id + ' ' + group);
      if (level === 'A2') assert.equal(listening[group].length, 4, id + ' ' + group);
      for (const question of listening[group]) {
        for (const answer of listeningAnswerKey(question).answers) {
          assert.doesNotMatch(answer, doubled, id + ' ' + group + ' ' + answer);
        }
      }
    }
  }
});
