import assert from 'node:assert/strict';
import test from 'node:test';
import {answerNote, authoredNotes} from '../lib/course/answer-notes/index.ts';
import {deepChapters} from '../lib/course/deep.ts';
import {DEEP_VERSION, gradeDeepAnswer, normalizeForAnswerKey} from '../lib/course/deep-grading.ts';
import type {StudyEvidence} from '../lib/course/deep-types.ts';
import {GRADING_RULES} from '../lib/course/grading-rules.ts';

const bank = new Map(deepChapters.flatMap(chapter =>
  chapter.exercises.map(item => [item.id, {chapter, item}] as const)));

function attempt(id: string, answer: string): StudyEvidence {
  const {chapter, item} = bank.get(id)!;
  const {status, canonical} = gradeDeepAnswer(answer, item);
  return {id: 'receipt', at: '2026-12-12T08:00:00Z', action: 'attempt', assisted: false, skill: 'grammar',
    chapterId: chapter.id, chapterVersion: DEEP_VERSION, rules: GRADING_RULES, exerciseId: id,
    status, answer, canonical: status === 'incorrect' ? undefined : canonical};
}

function explain(id: string, answer: string, patch: Partial<StudyEvidence> = {}) {
  const {chapter, item} = bank.get(id)!;
  return answerNote(chapter, item, Object.freeze({...attempt(id, answer), ...patch}));
}

test('each authored explanation requires its own wrong answer, exact exercise and current first key', () => {
  const seen = new Set<string>();
  for (const [id, input, key, kind, message] of authoredNotes) {
    const {item} = bank.get(id)!;
    const pair = JSON.stringify([id, normalizeForAnswerKey(input, item)]);
    assert.ok(!seen.has(pair), pair);
    seen.add(pair);
    assert.equal(item.answers[0], key, pair);
    assert.equal(gradeDeepAnswer(input, item).status, 'incorrect', pair);
    assert.deepEqual(explain(id, input), {source: 'author', kind, message}, pair);
    assert.ok(message.trim() && message !== item.explanation);
    assert.equal(explain(id, input + ' ??? alt text'), undefined, pair);
  }
  for (const [id, {item}] of bank) {
    for (const value of item.choices ?? []) {
      if (gradeDeepAnswer(value, item).status === 'incorrect') assert.equal(explain(id, value)?.source, 'author', id);
    }
    for (const key of item.answers) assert.equal(explain(id, key, {status: 'incorrect'}), undefined, id);
    assert.equal(explain(id, 'alt răspuns necunoscut 9981'), undefined, id);
  }
});

const first = 'G.A1.01.practice.01';
test('observed forms identify a specific contrast, including full input in a single gap', () => {
  for (const input of ['este', 'Eu este', ' EU   ESTE OLENA. ']) {
    assert.equal(explain(first, input)?.kind, 'person');
    assert.match(explain(first, input)!.message, /sunt/u);
  }
  for (const [id, input, kind] of [
    ['G.A0.01.control.05', 'Dana este la acasă?', 'preposition'],
    ['G.A0.01.retention.03', 'Paul este nu aici', 'order'],
    ['G.A0.04.practice.06', 't', 'interference'],
    ['G.A0.06.control.03', 'doi student', 'agreement'],
    ['G.A0.08.practice.08', 'copiii', 'article'],
    ['G.A1.03.control.01', 'ele', 'pronoun'],
    ['G.A1.21.practice.05', 'merge', 'tense'],
    ['G.A1.26.retention.t15', 'negru', 'agreement'],
  ]) assert.equal(explain(id, input)?.kind, kind, id);
  assert.equal(explain(first, 'suntem')?.source, 'person');
  assert.equal(explain(first, 'Eu suntem Olena.')?.source, 'person');
  assert.equal(explain(first, 'Eu suntem Dana.'), undefined);
  assert.equal(explain('G.A1.21.practice.01', 'avem'), undefined);
  assert.match(explain('G.A1.21.practice.01', 'ai')!.message, /вспомогательная форма ai подходит для tu/u);
  assert.match(explain('G.A1.02.practice.02', 'am')!.message, /подходит для eu\./u);
  assert.equal(explain('G.A1.01.practice.09', 'Eu este aici.')?.source, 'pitfall');
  assert.equal(explain('G.A1.01.practice.09', 'Eu este la gară.'), undefined);
  const edit = 'G.A2.01.practice.o1.3';
  assert.match(explain(edit, 'Eu citește adresa.')!.message, /citește.+citesc/u);
  for (const value of ['citește', 'Noi citește adresa.', 'Eu citeste adresa.']) assert.equal(explain(edit, value), undefined);
  assert.equal(explain('G.B2.01.practice.09', 'plecasem')?.source, 'edit');
});

test('editorial labels are not part of an answer and a neighbouring question cannot explain a statement', () => {
  assert.equal(explain('G.A0.01.practice.12', 'Ana este aici. !'), undefined);
  assert.equal(explain('G.A0.01.practice.12', 'Ana este aici. ?'), undefined);
  assert.equal(explain('G.A0.01.practice.12', 'Anaeste aici.')?.source, 'pitfall');
  assert.equal(explain('G.A1.11.practice.12', 'Voi merge la curs.')?.source, 'pitfall');
  assert.equal(explain('G.A1.11.practice.12', 'Voi merge la curs. (voi — «вы», требуется настоящее время)'), undefined);
});

test('missing marks require a saved matching spelling variant, never a guess about a different letter', () => {
  const id = 'G.A1.01.practice.05';
  assert.match(explain(id, 'esti')!.message, /ești \(s → ș\)/u);
  for (const input of ['ești', 'eşti', 'es\u0326ti', 'ești tu', 'eşți', 'eștî']) assert.equal(explain(id, input), undefined);
  for (const canonical of [undefined, 'sunt']) assert.equal(explain(id, 'esti', {canonical}), undefined);
  assert.equal(explain(id, 'esti', {status: 'incorrect'}), undefined);
  const {chapter, item} = bank.get(id)!;
  const question = {...item, answers: ['Ești aici?'], caseSensitive: true, punctuationSensitive: true};
  const check = (answer: string) => answerNote(chapter, question, {...attempt(id, 'xyz'), answer});
  assert.equal(check('Ești aici.')?.source, 'punctuation');
  assert.equal(check('ești aici.'), undefined);
  assert.equal(check('Esti aici.'), undefined);
});

test('no diagnoses before a receipt, on stale grades, conflicting identifiers or free self-evaluation', () => {
  const {chapter, item} = bank.get(first)!;
  const evidence = attempt(first, 'este');
  for (const rules of [5, 6, 7, 8, GRADING_RULES]) {
    assert.ok(answerNote(chapter, item, {...evidence, rules}));
    assert.equal(answerNote(chapter, item, {...evidence, rules, canonical: 'eram'}), undefined);
  }
  assert.equal(answerNote(chapter, item), undefined);
  assert.equal(answerNote(chapter, {...item, answers: ['altceva']}, evidence), undefined);
  assert.equal(answerNote(chapter, {...item, kind: 'explain'}, evidence), undefined);
  for (const patch of [
    {rules: undefined}, {rules: 4}, {rules: GRADING_RULES + 1}, {action: 'help'},
    {chapterVersion: '1.0.0'}, {chapterId: 'G.A1.02'}, {exerciseId: 'G.A1.01.practice.02'},
    {status: 'correct'}, {status: 'pending'}, {status: 'submitted'}, {status: undefined},
    {answer: ''}, {answer: ' '}, {answer: 'sunt'}, {canonical: 'eram'},
  ] as Partial<StudyEvidence>[]) assert.equal(explain(first, 'este', patch), undefined, JSON.stringify(patch));
});
