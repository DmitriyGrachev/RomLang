import assert from 'node:assert/strict';
import test from 'node:test';
import {catalog} from '../lib/course/data.ts';
import {gradeDeepAnswer, listeningReceiptSummary} from '../lib/course/deep-engine.ts';
import {GRADING_RULES} from '../lib/course/grading-rules.ts';
import {listeningAnswerKey, listeningCoverageGaps} from '../lib/course/listening-answers.ts';
import {emptySnapshot, reduceEvents, validateEvent} from '../lib/course/record-engine.ts';
import {serverCatalog} from '../lib/course/server-catalog.ts';
import {createLearningSync} from '../lib/course/sync.ts';
import type {LearningEvent} from '../lib/course/types.ts';

const chapterId = 'G.B2.01';
const questions = catalog.studyChapters!.get(chapterId)!.listening.questions;
const full = 'Registrul era în sala de ședințe.';
const negative = 'Registrul nu era în sala de ședințe.';
const question = {
  prompt: 'Unde era registrul?', answers: ['în sala de ședințe'],
  frames: ['Registrul era {}.'], explanation: '',
};

test('listening accepts only the key or a complete authored sentence', () => {
  const key = listeningAnswerKey(question);
  for (const answer of [question.answers[0], full, full.slice(0, -1), full.toUpperCase()]) {
    assert.equal(gradeDeepAnswer(answer, key).status, 'correct');
  }
  assert.equal(gradeDeepAnswer('Registrul era in sala de sedinte.', key).status, 'spelling');
  for (const answer of [negative, 'Dosarul era în sala de ședințe.', 'Registrul era în birou, nu în sala de ședințe.']) {
    assert.equal(gradeDeepAnswer(answer, key).status, 'incorrect');
  }
  const legacy = listeningAnswerKey({answers: question.answers});
  assert.equal(gradeDeepAnswer(full, legacy).status, 'incorrect');
  assert.equal(gradeDeepAnswer(question.answers[0], legacy).status, 'correct');
});

test('each frame expands every answer once, including sentence-initial answers', () => {
  const key = listeningAnswerKey({
    answers: ['el', 'Ion', 'el'], frames: ['{} a plecat primul.', 'Primul a plecat {}.'],
  });
  assert.deepEqual(key.answers, ['el', 'Ion', 'el a plecat primul.', 'Ion a plecat primul.',
    'Primul a plecat el.', 'Primul a plecat Ion.']);
  assert.equal(gradeDeepAnswer('El a plecat primul.', key).status, 'correct');
});

test('coverage reports only unmarked questions with all answers up to four words', () => {
  const uncovered = {...question, frames: undefined};
  assert.deepEqual(listeningCoverageGaps([{id: 'test', listening: {
    questions: [question, uncovered, {...uncovered, format: 'short'}],
    transferQuestions: [{...uncovered, answers: ['da', 'da el a venit ieri']}, {...uncovered, frames: []}],
  }}]), ['test.listening.questions[1] Unde era registrul?', 'test.listening.transferQuestions[1] Unde era registrul?']);
});

function submission(answer: string): LearningEvent {
  const answers = questions.map((q, index) => index === 1 ? answer : q.answers[0]);
  return {id: 'listening-example', type: 'study', at: '2026-11-28T12:00:00.000Z',
    payload: {action: 'listening', chapterId, scenario: 'main', answers}};
}

test('G.B2.01 scores the full sentence 4/4 and the negation 3/4 in both catalogs', () => {
  for (const source of [catalog, serverCatalog()]) {
    for (const [answer, score] of [[full, 4], [negative, 3]] as const) {
      const {payload} = validateEvent(submission(answer), source, emptySnapshot());
      assert.equal(payload.total, 4);
      assert.equal(payload.score, score);
    }
  }
});

test('listening replay and display preserve old scores, import applies current rules', async () => {
  const event = validateEvent(submission(full), serverCatalog(), emptySnapshot());
  for (const rules of [1, 2, 3]) {
    const old = {...event, payload: {...event.payload, rules, score: 3}};
    const history = reduceEvents([old], catalog).study;
    for (let display = 0; display < 2; display++) {
      assert.deepEqual(listeningReceiptSummary(history, old.id), {score: 3, total: 4, assisted: false});
    }
    const sync = createLearningSync({load: async () => [], save: async events => events}, catalog);
    await sync.restore([old]);
    const {snapshot} = sync.getState();
    assert.equal(snapshot.events[0].payload.rules, GRADING_RULES);
    assert.equal(snapshot.study[0].score, 4);
  }
});

test('every short-answer listening question in the course is framed or marked short', async () => {
  const {deepChapters} = await import('../lib/course/deep.ts');
  assert.deepEqual(listeningCoverageGaps(deepChapters), []);
});

test('negation, another participant and contrast are rejected on every framed question', async () => {
  const {deepChapters} = await import('../lib/course/deep.ts');
  let checked = 0;
  for (const chapter of deepChapters) {
    for (const group of ['questions', 'transferQuestions'] as const) {
      chapter.listening[group].forEach((question, index) => {
        if (!question.frames?.length) return;
        const key = listeningAnswerKey(question);
        const where = `${chapter.id}.${group}[${index}]`;
        for (const frame of question.frames) {
          for (const answer of question.answers) {
            const sentence = frame.replace('{}', () => answer);
            const [first, ...rest] = sentence.split(' ');
            const variants = [
              // negation inserted after the first word: "Registrul nu era …"
              /^(nu|n-)/i.test(rest[0] ?? '') ? null : [first, 'nu', ...rest].join(' '),
              // another participant in place of an authored subject
              frame.startsWith('{}') ? null : ['Altcineva', ...rest].join(' '),
              // the key inside a contrast
              `${frame.replace('{}', () => 'altceva')}, nu ${answer}`,
            ];
            for (const variant of variants) {
              if (!variant || key.answers.includes(variant)) continue;
              assert.notEqual(gradeDeepAnswer(variant, key).status, 'correct', `${where}: ${variant}`);
              checked++;
            }
          }
        }
      });
    }
  }
  assert.ok(checked > 2000, `only ${checked} negative variants checked`);
});
