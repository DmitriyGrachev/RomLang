import {test} from 'node:test';
import assert from 'node:assert/strict';
import {gradeDeepAnswer} from '../lib/course/deep-engine.ts';
import {deepExerciseMap} from '../lib/course/deep.ts';
import {normalizeRomanianDiacritics} from '../lib/course/engine.ts';

type GradingItem = Parameters<typeof gradeDeepAnswer>[1];
type Status = ReturnType<typeof gradeDeepAnswer>['status'];
type GradingCase = [
  name: string,
  answer: string,
  answers: string[],
  status: Status,
  flags?: Omit<GradingItem, 'answers'>,
];

const cases: GradingCase[] = [
  ['exact', 'înțeles', ['înțeles'], 'correct'],
  ['omitted breve', 'sa', ['să'], 'spelling'],
  ['omitted all marks', 'inteles', ['înțeles'], 'spelling'],
  ['omitted some marks', 'inţeles', ['înțeles'], 'spelling'],
  ['wrong circumflex', 'fâcut', ['făcut'], 'incorrect'],
  ['wrong breve', 'rămăne', ['rămâne'], 'incorrect'],
  ['extra mark', 'casă', ['casa'], 'incorrect'],
  ['cedilla input', 'ştiinţă', ['știință'], 'correct'],
  ['decomposed input', 'înțeles'.normalize('NFD'), ['înțeles'], 'correct'],
  ['case and punctuation by default', '  Știu\t că   ÎNȚELEGI!?  ', ['știu că înțelegi.'], 'correct'],
  ['matching case with omitted marks', 'A A I S T', ['Ă Â Î Ș Ț'], 'spelling', {kind: 'gap', caseSensitive: true}],
  ['incorrect case with omitted marks', 'inteleg', ['ÎNȚELEG'], 'incorrect', {kind: 'gap', caseSensitive: true}],
  ['incorrect case with correct marks', 'ț', ['Ț'], 'incorrect', {kind: 'gap', caseSensitive: true}],
  ['matching punctuation with omitted marks', 'sa?', ['să?'], 'spelling', {kind: 'gap', punctuationSensitive: true}],
  ['incorrect punctuation with correct marks', 'să!', ['să?'], 'incorrect', {kind: 'gap', punctuationSensitive: true}],
  ['exact alternative wins over omission', 'fată', ['față', 'fată'], 'correct'],
  ['plain accepted alternative wins', 'sa', ['să', 'sa'], 'correct'],
  ['both alternatives have omitted marks', 'fata', ['fată', 'față'], 'spelling'],
  ['only the second alternative has omitted marks', 'fata', ['copilă', 'față'], 'spelling'],
  ['choice with omitted marks', 'tara', ['țară'], 'incorrect', {kind: 'choice'}],
  ['choice with incorrect case', 'ț', ['Ț'], 'incorrect', {kind: 'choice'}],
  ['choice with incorrect punctuation', 'Pleci.', ['Pleci?'], 'incorrect', {kind: 'choice'}],
  ['choice with equivalent cedilla', 'Ţ', ['Ț'], 'correct', {kind: 'choice'}],
  ['empty input', '', ['să'], 'incorrect'],
  ['whitespace input', ' \t ', ['să'], 'incorrect'],
  ['supplementary character before the omissions', '🙂 inteleg', ['🙂 înțeleg'], 'spelling'],
  ['supplementary character after the omissions', 'inteleg 🙂', ['înțeleg 🙂'], 'spelling'],
  ['different supplementary character', '🙃 inteleg', ['🙂 înțeleg'], 'incorrect'],
  // policy undecided
  ['en dash in place of hyphen', 'dă–mi', ['dă-mi'], 'incorrect'],
];

for (const [name, answer, answers, status, flags] of cases) {
  test(name, () => {
    assert.equal(gradeDeepAnswer(answer, {kind: 'gap', answers, ...flags}).status, status);
  });
}

test('only omitted marks are optional on flagged written answers, after exact matches', () => {
  const key: GradingItem = {kind: 'transform', answers: ['Unde e gara?', 'Unde e stația?'], acceptMissingMarks: true};
  for (const answer of ['Unde e statia?', '  UNDE  E STAȚIA ', 'Unde e staţia?']) {
    assert.deepEqual(gradeDeepAnswer(answer, key), {status: 'correct', canonical: 'Unde e stația?'});
  }
  assert.deepEqual(gradeDeepAnswer('fată', {...key, answers: ['față', 'fată']}), {status: 'correct', canonical: 'fată'});
  const strict = {...key, answers: ['Îmi dați o pâine?'], caseSensitive: true, punctuationSensitive: true};
  for (const answer of ['Imi dati o paine?', 'Îmi dati o pâine?']) {
    assert.deepEqual(gradeDeepAnswer(answer, strict), {status: 'correct', canonical: strict.answers[0]});
  }
  for (const answer of ['Îmi dați o păine?', 'Imi dati o pain?', 'imi dati o paine?', 'Imi dati o paine.', '']) {
    assert.equal(gradeDeepAnswer(answer, strict).status, 'incorrect', answer);
  }
  assert.equal(gradeDeepAnswer('Unde e statia?', {...key, kind: 'choice'}).status, 'incorrect');
  assert.equal(gradeDeepAnswer('Unde e statia?', {...key, kind: 'explain'}).status, 'pending');
  assert.equal(gradeDeepAnswer('Unde e statia?', {...key, acceptMissingMarks: false}).status, 'spelling');
});

test('the Ștefan retention exercise checks capitalization throughout the answer', () => {
  const exercise = deepExerciseMap.get('G.A0.02.retention.02');
  assert.ok(exercise);
  assert.equal(gradeDeepAnswer('Bună, Ștefan!', exercise).status, 'correct');
  assert.equal(gradeDeepAnswer('Bună, ștefan!', exercise).status, 'incorrect');
  assert.equal(gradeDeepAnswer('Bună, stefan!', exercise).status, 'incorrect');
  assert.equal(gradeDeepAnswer('bună, Ștefan!', exercise).status, 'incorrect');
  assert.equal(gradeDeepAnswer('Buna, Stefan!', exercise).status, 'spelling');
});

test('feedback renders modern Romanian letters from a legacy answer key', () => {
  const legacyKey = 'Ştiinţa şi Ţara'.normalize('NFD');
  const result = gradeDeepAnswer('Știința și Țara', {kind: 'gap', answers: [legacyKey]});
  assert.equal(result.status, 'correct');
  assert.equal(result.canonical, legacyKey);
  assert.equal(normalizeRomanianDiacritics(result.canonical), 'Știința și Țara');
});
