import assert from 'node:assert/strict';
import test from 'node:test';
import {
  FLOORS, compareToBaseline, computeChapterMetrics, duplicateShare, maskExplanation, maskHint, median,
  repeatedWhyShare, whyCopiesNoteShare, distinctWhy, terminology, uncoveredByChapter, words,
} from '../scripts/explanations-metrics.mjs';

const lorem = (n: number) => Array.from({ length: n }, (_, i) => `слово${'абвгд'[i % 5]}`).join(' ');

function chapter(id: string, overrides: Record<string, unknown> = {}) {
  const [, level] = id.split('.');
  return {
    id, level, sections: [], forms: [], examples: [], contrasts: [], pitfalls: [], vocabulary: [], exercises: [],
    ...overrides,
  };
}

const exercise = (id: string, answer: string, explanation: string, hint = 'Подсказка', extra: Record<string, unknown> = {}) => ({
  id, kind: 'gap', prompt: 'Вставьте форму.', context: '', answers: [answer], explanation, hint, ...extra,
});

test('words and median', () => {
  assert.equal(words('Îl văd pe Mihai.'), 4);
  assert.equal(median([]), 0);
  assert.equal(median([1, 5, 3]), 3);
  assert.equal(median([1, 2, 3, 4]), 2.5);
});

test('limits and interference section word counts', () => {
  const c = chapter('G.A2.01', {
    sections: [
      { key: 'limits', body: [lorem(10), lorem(5)] },
      { key: 'interference', body: [lorem(7)] },
      { key: 'usage', body: [lorem(100)] },
    ],
  });
  const m = computeChapterMetrics(c);
  assert.equal(m.limitsWords, 15);
  assert.equal(m.interferenceWords, 7);
});

test('repeated why share counts examples and contrasts whose trimmed why occurs twice', () => {
  const c = chapter('G.A2.01', {
    examples: [{ why: 'Одно.' }, { why: ' Одно. ' }, { why: 'Другое.' }],
    contrasts: [{ why: 'Третье.' }],
  });
  assert.equal(repeatedWhyShare(c), 0.5);
  assert.equal(repeatedWhyShare(chapter('G.A2.02')), 0);
  assert.equal(duplicateShare(['a', 'b', 'c']), 0);
});

test('templated explanations are equal once the expected answer is masked', () => {
  const rule = 'Личное имя требует pe.';
  const c = chapter('G.A2.01', {
    exercises: [
      exercise('e1', 'pe', `Нужная форма: «pe». ${rule}`),
      exercise('e2', 'Îl cunosc pe Vlad.', `Нужная форма: «Îl cunosc pe Vlad.». ${rule}`),
      exercise('e3', 'la', 'Нужная форма: «la». Совсем другое правило о предлоге la.'),
      exercise('e4', 'x', 'Объяснение.', 'h', { kind: 'explain' }),
    ],
  });
  assert.equal(maskExplanation(c.exercises[0]), maskExplanation(c.exercises[1]));
  assert.notEqual(maskExplanation(c.exercises[0]), maskExplanation(c.exercises[2]));
  const m = computeChapterMetrics(c);
  assert.equal(m.exercises, 4); // explain-kind exercises stay in the denominator, as in the audit
  assert.equal(m.templatedExplanationShare, 0.5);
});

test('templated hints are equal once the quoted target is masked', () => {
  const c = chapter('G.A2.01', {
    exercises: [
      exercise('e1', 'a', 'Е1.', 'Проверьте цель «маркировать имя».'),
      exercise('e2', 'b', 'Е2.', 'Проверьте цель «другая цель».'),
      exercise('e3', 'c', 'Е3.', 'Посмотрите раздел «Границы правила» и найдите исключение.'),
    ],
  });
  assert.equal(maskHint(c.exercises[0]), maskHint(c.exercises[1]));
  assert.equal(computeChapterMetrics(c).templatedHintShare, 0.6667);
});

test('median explanation words', () => {
  const c = chapter('G.A2.01', {
    exercises: [exercise('e1', 'a', lorem(4)), exercise('e2', 'b', lorem(10)), exercise('e3', 'c', lorem(20))],
  });
  assert.equal(computeChapterMetrics(c).medianExplanationWords, 10);
});

test('uncovered exercises use theory of this and earlier chapters, ignoring prompt tokens and diacritics', () => {
  const c1 = chapter('G.A1.01', {
    examples: [{ ro: 'Casa este mare.', ru: 'Дом большой.', why: 'Форма casa.' }],
    exercises: [
      exercise('c1.a', 'casa', 'x'), // covered by own theory
      exercise('c1.b', 'masina', 'x'), // in theory of later chapter only
      exercise('c1.c', 'zzz', 'x'), // nowhere
      { ...exercise('c1.d', 'zzz', 'x'), prompt: 'Вставьте zzz.' }, // given by the prompt
    ],
  });
  const c2 = chapter('G.A1.02', {
    vocabulary: [{ ro: 'mașină', ru: 'машина', note: '' }],
    exercises: [exercise('c2.a', 'Mașină', 'x'), exercise('c2.b', 'casa', 'x'), exercise('c2.c', 'yyy', 'x', 'h', { kind: 'explain' })],
  });
  const [r1, r2] = uncoveredByChapter([c1, c2]);
  assert.deepEqual(r1.uncovered, ['c1.b', 'c1.c']);
  assert.deepEqual(r1.nowhere, ['c1.c']);
  assert.deepEqual(r2.uncovered, []);
});

const good = {
  exercises: 10, limitsWords: 100, interferenceWords: 100, repeatedWhyShare: 0.1, templatedExplanationShare: 0.2,
  whyCopiesNote: 0, distinctExampleWhy: 8, distinctContrastWhy: 2,
  templatedHintShare: 0.2, medianExplanationWords: 20, uncoveredExercises: 0, uncoveredNowhere: 0,
};

test('ratchet: equal or better passes, worse fails', () => {
  const baseline = { 'G.A2.01': { ...good, limitsWords: 50, templatedExplanationShare: 0.8, uncoveredExercises: 3 } };
  const same = compareToBaseline({ 'G.A2.01': { ...baseline['G.A2.01'] } }, baseline);
  assert.deepEqual([same.worse.length, same.better.length, same.floors.length], [0, 0, 0]);

  const better = compareToBaseline({ 'G.A2.01': { ...good, limitsWords: 90, templatedExplanationShare: 0.1 } }, baseline);
  assert.equal(better.worse.length, 0);
  assert.ok(better.better.length >= 3);

  const worse = compareToBaseline(
    { 'G.A2.01': { ...baseline['G.A2.01'], limitsWords: 40, uncoveredExercises: 4, templatedExplanationShare: 0.9 } },
    baseline,
  );
  assert.deepEqual(worse.worse.map((w: { metric: string }) => w.metric).sort(), ['limitsWords', 'templatedExplanationShare', 'uncoveredExercises']);
});

test('ratchet: tolerance absorbs tiny regressions only', () => {
  const baseline = { 'G.A2.01': { ...good } };
  const small = compareToBaseline({ 'G.A2.01': { ...good, limitsWords: 98, repeatedWhyShare: 0.11 } }, baseline);
  assert.equal(small.worse.length, 0);
  const big = compareToBaseline({ 'G.A2.01': { ...good, limitsWords: 97 } }, baseline);
  assert.equal(big.worse.length, 1);
});

test('floors apply to chapters without a baseline entry', () => {
  const ok = compareToBaseline({ 'G.B2.99': { ...good } }, {});
  assert.equal(ok.floors.length, 0);

  const bad = compareToBaseline(
    {
      'G.B2.99': {
        ...good, limitsWords: FLOORS.limitsWords - 1, interferenceWords: 10, repeatedWhyShare: 0.5,
        templatedExplanationShare: 0.9, templatedHintShare: 0.9, medianExplanationWords: 5,
      },
    },
    {},
  );
  assert.deepEqual(
    bad.floors.map((f: { metric: string }) => f.metric).sort(),
    ['interferenceWords', 'limitsWords', 'medianExplanationWords', 'repeatedWhyShare', 'templatedExplanationShare', 'templatedHintShare'],
  );
  const boundary = compareToBaseline({ 'G.B2.99': { ...good, limitsWords: 80, interferenceWords: 80, repeatedWhyShare: 0.2, templatedExplanationShare: 0.3, templatedHintShare: 0.3, medianExplanationWords: 15 } }, {});
  assert.equal(boundary.floors.length, 0);
});

test('chapters removed from content are reported, not failed', () => {
  const r = compareToBaseline({}, { 'G.A2.01': { ...good } });
  assert.deepEqual(r.removed, ['G.A2.01']);
  assert.equal(r.worse.length, 0);
});

test('terminology: first use, first definition and warnings', () => {
  const c1 = chapter('G.A1.01', { sections: [{ key: 'usage', title: 'T', body: ['Здесь подлежащее стоит перед глаголом.'] }] });
  const c2 = chapter('G.A1.02', { sections: [{ key: 'usage', title: 'T', body: ['Подлежащее — это тот, кто действует.', 'Парадигма — таблица форм.'] }] });
  const c3 = chapter('G.A1.03', { sections: [{ key: 'usage', title: 'T', body: ['Antecedent стоит в начале.'] }] });
  const terms = [
    { term: 'подлежащее', pattern: /подлежащ/i },
    { term: 'парадигма', pattern: /парадигм/i },
    { term: 'antecedent', pattern: /antecedent/i },
    { term: 'клитика', pattern: /клитик/i },
  ];
  const result = terminology([c3, c2, c1], terms); // order is by course id, not by argument order
  type TermRow = { term: string; firstUsed: string | null; firstDefined: string | null; warning: string | null };
  const by: Record<string, TermRow> = Object.fromEntries((result as TermRow[]).map((r) => [r.term, r]));
  assert.equal(by['подлежащее'].firstUsed, 'G.A1.01');
  assert.equal(by['подлежащее'].firstDefined, 'G.A1.02');
  assert.match(by['подлежащее'].warning ?? '',/G\.A1\.01.*G\.A1\.02/);
  assert.equal(by['парадигма'].warning, null);
  assert.match(by['antecedent'].warning ?? '',/определения нет/);
  assert.equal(by['клитика'].firstUsed, null);
  assert.equal(by['клитика'].warning, null);
});

test('whyCopiesNote: why equal to, containing or contained in a long forms note', () => {
  const note = 'Личное имя как определённый прямой объект требует pe перед именем.';
  const c = chapter('G.A2.01', {
    forms: [{ note }, { note: 'Коротко.' }],
    examples: [
      { why: ` ${note.toUpperCase()} ` }, // equal after trim/lowercase
      { why: `Выбран фрагмент «pe». ${note}` }, // contains the note
      { why: 'Личное имя как определённый прямой объект' }, // contained in the note
      { why: 'Совсем другое объяснение для этого примера.' },
    ],
    contrasts: [{ why: 'Коротко.' }, { why: 'Контраст про предлог la и его значение.' }],
  });
  assert.equal(whyCopiesNoteShare(c), 0.5);
  assert.equal(computeChapterMetrics(c).whyCopiesNote, 0.5);
});

test('whyCopiesNote: short notes and chapters without notes never match', () => {
  const short = chapter('G.A2.01', { forms: [{ note: 'Один два три.' }], examples: [{ why: 'Один два три.' }] });
  assert.equal(whyCopiesNoteShare(short), 0);
  assert.equal(whyCopiesNoteShare(chapter('G.A2.02', { examples: [{ why: 'Любое длинное объяснение примера здесь.' }] })), 0);
  assert.equal(whyCopiesNoteShare(chapter('G.A2.03')), 0);
});

test('distinct why counts for examples and contrasts', () => {
  const c = chapter('G.A2.01', {
    examples: [{ why: 'А' }, { why: ' а ' }, { why: 'Б' }, { why: '' }],
    contrasts: [{ why: 'В' }, { why: 'В' }],
  });
  assert.equal(distinctWhy(c.examples), 2);
  const m = computeChapterMetrics(c);
  assert.deepEqual([m.distinctExampleWhy, m.distinctContrastWhy], [2, 1]);
});

test('ratchet: whyCopiesNote and distinct counts', () => {
  const baseline = { 'G.A2.01': { ...good, whyCopiesNote: 0.5, distinctExampleWhy: 5, distinctContrastWhy: 2 } };
  const ok = compareToBaseline({ 'G.A2.01': { ...baseline['G.A2.01'], whyCopiesNote: 0.51, distinctExampleWhy: 6 } }, baseline);
  assert.equal(ok.worse.length, 0);
  assert.equal(ok.better.length, 1);
  const bad = compareToBaseline({ 'G.A2.01': { ...baseline['G.A2.01'], whyCopiesNote: 0.6, distinctExampleWhy: 4 } }, baseline);
  assert.deepEqual(bad.worse.map((w: { metric: string }) => w.metric).sort(), ['distinctExampleWhy', 'whyCopiesNote']);
});

test('floor: whyCopiesNote at most 20% for new chapters', () => {
  assert.equal(compareToBaseline({ 'G.B2.99': { ...good, whyCopiesNote: 0.2 } }, {}).floors.length, 0);
  const r = compareToBaseline({ 'G.B2.99': { ...good, whyCopiesNote: 0.21 } }, {});
  assert.deepEqual(r.floors.map((f: { metric: string }) => f.metric), ['whyCopiesNote']);
});
