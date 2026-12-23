import assert from 'node:assert/strict';
import test from 'node:test';
import {answerNote} from '../lib/course/answer-notes/index.ts';
import {catalog} from '../lib/course/data.ts';
import {DEEP_VERSION, gradeDeepAnswer, punctuationSlip, studyAnswerFeedback} from '../lib/course/deep-grading.ts';
import type {StudyEvidence} from '../lib/course/deep-types.ts';
import {GRADING_RULES} from '../lib/course/grading-rules.ts';
import {emptySnapshot, reduceEvents, validateEvent} from '../lib/course/record-engine.ts';
import {serverCatalog} from '../lib/course/server-catalog.ts';
import type {LearningEvent} from '../lib/course/types.ts';

const chapters = [...catalog.studyChapters.values()];
const typed = chapters.flatMap(chapter => chapter.exercises)
  .filter(item => item.punctuationSensitive && item.kind !== 'choice' && item.kind !== 'explain');
const bare = (answer: string) => answer.replace(/[.!?]$/, '');

// A statement becomes a question here, so the mark is what the task checks.
const questions = ['G.A0.01.practice.11', 'G.A0.01.control.05', 'G.A1.01.control.03', 'G.A1.01.retention.02',
  'G.A1.10.control.05', 'G.A1.12.control.03', 'G.A1.12.retention.02', 'G.B2.21.control.09', 'G.B2.22.retention.06'];

function find(id: string) {
  const chapter = chapters.find(entry => id.startsWith(entry.id + '.'))!;
  return {chapter, item: chapter.exercises.find(exercise => exercise.id === id)!};
}

function attempt(id: string, answer: string, fields: LearningEvent['payload'] = {}): LearningEvent {
  return {
    id: 'mark', type: 'study', at: '2026-12-12T12:00:00.000Z',
    payload: {action: 'attempt', chapterId: find(id).chapter.id, exerciseId: id, answer, ...fields},
  };
}

function reason(id: string, answer: string) {
  const {chapter, item} = find(id);
  const receipt = {id: 'one', action: 'attempt', chapterId: chapter.id, exerciseId: id, chapterVersion: DEEP_VERSION,
    rules: GRADING_RULES, answer, ...gradeDeepAnswer(answer, item)} as StudyEvidence;
  assert.equal(receipt.status, 'incorrect', id + ' ' + answer);
  return answerNote(chapter, item, receipt)?.message ?? '';
}

test('a whole sentence without its last mark is accepted and the mark is named', () => {
  const samples = [
    ['G.A1.17.control.03', 'Unde e Radu', 'Пропущен вопросительный знак в конце.'],
    ['G.A1.24.control.a283', 'nu cumpăr mere, ci pere și prune', 'Пропущена точка в конце.'],
    ['G.A1.19.control.a279-transfer', 'Te rog să nu fii trist. Fii curajos', 'Пропущен восклицательный знак в конце.'],
  ];
  for (const source of [catalog, serverCatalog()]) for (const [id, answer, note] of samples) {
    const {item} = find(id);
    const saved = validateEvent(attempt(id, answer), source, emptySnapshot());
    const [receipt] = reduceEvents([saved], source).study;
    assert.deepEqual([receipt.rules, receipt.status], [GRADING_RULES, 'correct'], id);
    assert.equal(bare(receipt.canonical!).toLocaleLowerCase('ro'), answer.toLocaleLowerCase('ro'));
    assert.equal(punctuationSlip(answer, item, receipt), note);
    assert.equal(punctuationSlip(receipt.canonical!, item, receipt), undefined);
  }
});

test('missing Romanian letters still need a look when the mark is missing too', () => {
  const {item} = find('G.A1.10.control.intrebare-mesaj');
  const answer = 'Citesti mesajul';
  const graded = gradeDeepAnswer(answer, item);
  assert.deepEqual(graded, {status: 'spelling', canonical: 'Citești mesajul?'});
  assert.equal(punctuationSlip(answer, item, {...graded, exerciseId: item.id}),
    'Пропущен вопросительный знак в конце. Обрати внимание и на диакритику.');
  assert.equal(gradeDeepAnswer('Citeșți mesajul', item).status, 'incorrect');
});

test('a period can soften an exclamation without adding emphasis or turning a statement into a question', () => {
  const commands = typed.filter(item => item.answers.some(answer => answer.endsWith('!')));
  assert.equal(commands.length, 10);
  for (const item of commands) for (const expected of item.answers.filter(value => value.endsWith('!'))) {
    const answer = bare(expected) + '.';
    const result = gradeDeepAnswer(answer, item);
    assert.equal(result.status, 'correct', item.id);
    assert.match(punctuationSlip(answer, item, {...result, exerciseId: item.id}) ?? '', /восклицательный знак/u);
    assert.equal(gradeDeepAnswer(bare(expected) + '?', item).status, 'incorrect', item.id);
  }
  const {item} = find('G.A1.24.control.a283');
  assert.equal(gradeDeepAnswer('Nu cumpăr mere, ci pere și prune!', item).status, 'incorrect');
  const demo = {kind: 'transform' as const, answers: ['Ana este aici?'], punctuationSensitive: true};
  assert.equal(gradeDeepAnswer('Ana este aici', demo).status, 'incorrect');
  assert.equal(gradeDeepAnswer('Ana este aici?', demo).status, 'correct');
});

test('legacy typed replies from the 12 A0 checks accept an omitted last mark on import, never on replay', () => {
  for (const source of [catalog, serverCatalog()]) for (let number = 9; number <= 20; number++) {
    const id = 'G.A0.' + String(number).padStart(2, '0') + '.control.01';
    const {item} = find(id);
    const answer = bare(item.answers[0]);
    const old = attempt(id, answer, {chapterVersion: DEEP_VERSION, rules: 11, status: 'incorrect'});
    const saved = validateEvent(old, source, emptySnapshot(), true);
    assert.equal(saved.payload.status, 'incorrect');
    const imported = validateEvent(old, source, emptySnapshot(), 'import');
    assert.equal(imported.payload.status, 'correct', id);
    assert.equal(imported.payload.canonical, item.answers[0], id);
    for (const option of item.choices!) {
      assert.equal(gradeDeepAnswer(option, item).status === 'correct', item.answers.includes(option));
    }
  }
  const {item} = find('G.A0.10.control.01');
  assert.equal(gradeDeepAnswer('Nu știu', item).status, 'correct');
  assert.equal(gradeDeepAnswer('Nu știu?', item).status, 'incorrect');
  assert.equal(gradeDeepAnswer('Nu știu', {...item, id: undefined}).status, 'incorrect');
});

test('a wrong mark, a wrong word and an unfinished sentence stay errors', () => {
  const {item} = find('G.A1.17.control.03');
  for (const answer of ['Unde e Radu.', 'Unde e Radu!', 'Unde e Radu,', 'Unde e Maria', 'Unde e', '']) {
    assert.equal(gradeDeepAnswer(answer, item).status, 'incorrect', answer);
  }
  assert.match(reason(item.id, 'Unde e Radu.'), /вопросительный знак/);
});

test('the mark stays part of the answer where it makes the question or the punctuation is checked', () => {
  for (const id of questions) {
    const {item} = find(id);
    assert.ok(item.punctuationSensitive && item.answers.every(answer => answer.endsWith('?')), id);
    for (const answer of item.answers) assert.match(reason(id, bare(answer)), /вопросительный знак/, id);
  }
  const exact = typed.filter(item => item.caseSensitive);
  assert.ok(exact.length > 10 && exact.every(item => item.id.startsWith('G.B1.30.')));
  for (const item of exact) assert.equal(gradeDeepAnswer(bare(item.answers[0]), item).status, 'incorrect', item.id);
});

test('every other typed sentence of the course is accepted without its last mark', () => {
  const others = typed.filter(item => !item.caseSensitive && !questions.includes(item.id));
  assert.ok(others.length > 400);
  for (const item of others) for (const answer of item.answers.filter(value => /[\p{L}\p{N}][.!?]$/u.test(value))) {
    assert.equal(gradeDeepAnswer(bare(answer), item).status, 'correct', item.id + ' ' + answer);
  }
});

test('a missing comma keeps its grade after A0 but the reason is named', () => {
  for (const answer of ['Nu cumpăr mere ci pere și prune.', 'Nu cumpăr mere, ci pere, și prune']) {
    assert.match(reason('G.A1.24.control.a283', answer), /запятых/);
  }
  assert.doesNotMatch(reason('G.A1.24.control.a283', 'Nu cumpăr pere ci mere și prune.'), /запятых/);
});

test('grades saved before the change replay as they were, while an import is checked again', () => {
  const id = 'G.A1.17.control.03';
  const {item} = find(id);
  const answer = 'Unde e Radu';
  for (const source of [catalog, serverCatalog()]) for (const rules of [undefined, 5, 7, 10, 11]) {
    const event = attempt(id, answer, {chapterVersion: DEEP_VERSION, rules, status: 'incorrect'});
    const replay = validateEvent(event, source, emptySnapshot(), true);
    const [old] = reduceEvents([replay], source).study;
    assert.equal(studyAnswerFeedback(answer, item, old).status, 'incorrect');
    assert.equal(punctuationSlip(answer, item, old), undefined);
    if (rules === undefined || rules < 7) continue;
    const imported = validateEvent(event, source, emptySnapshot(), 'import');
    assert.deepEqual([imported.payload.rules, imported.payload.status], [rules, 'correct']);
  }
});

test('two later question-mark tasks keep an earlier accepted answer on import', () => {
  for (const id of ['G.B2.21.control.09', 'G.B2.22.retention.06']) {
    const {item} = find(id);
    const answer = bare(item.answers[0]);
    const status = (rules: number | undefined) =>
      validateEvent(attempt(id, answer, {rules}), catalog, emptySnapshot(), 'import').payload.status;
    assert.deepEqual([status(12), status(GRADING_RULES)], ['correct', 'incorrect'], id);
    assert.equal(gradeDeepAnswer(answer, item).status, 'incorrect');
    assert.equal(validateEvent(attempt(id, answer), catalog, emptySnapshot()).payload.status, 'incorrect');
  }
});
