import assert from 'node:assert/strict';
import test from 'node:test';
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  FLOORS, compareToBaseline, computeChapterMetrics, computeWithDetails, duplicateShare, maskExplanation, maskHint, median,
  explanationIssues, tightenBaseline,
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

test('в разборе фразы причинный союз сам по себе не объясняет выбор ответа', () => {
  const check = (explanation: string) => explanationIssues(
    exercise('G.A0.12.control.03', 'Zece lei.', explanation), true,
  );
  for (const link of ['ведь', 'потому что', 'так как', 'поэтому', 'а значит,', 'значит,']) {
    assert.deepEqual(check(`Это ответ на вопрос, ${link} он правильный`), ['specific'], link);
  }
  for (const quote of ['«Cât costă?»', 'Ana']) {
    assert.deepEqual(check('Это ответ на вопрос ' + quote + ', а значит, он правильный.'), ['specific']);
  }
  assert.deepEqual(check('Am primit значит, что сообщение уже получено.'), []);
  assert.deepEqual(check('Cobor значит «я спускаюсь» или «я выхожу».'), []);
  assert.deepEqual(check('Zece lei пишется без de, ведь десять меньше двадцати.'), []);
  assert.deepEqual(check('Предлог не нужен, ведь название валюты идёт сразу после числа.'), []);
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
  const rule = 'Личное имя требует маркер.';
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

test('mean explanation words', () => {
  const c = chapter('G.A2.01', {
    exercises: [exercise('e1', 'a', lorem(4)), exercise('e2', 'b', lorem(10)), exercise('e3', 'c', lorem(20))],
  });
  assert.equal(computeChapterMetrics(c).meanExplanationWords, 11.33);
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
  templatedHintShare: 0.2, meanExplanationWords: 20, uncoveredExercises: 0, uncoveredNowhere: 0,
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

test('only A1 can shorten explanations beyond the tolerance or below the new chapter floor', () => {
  const metric = (entry: { metric: string }) => entry.metric;
  for (const level of ['A0', 'A1', 'A2', 'B1', 'B2']) {
    const id = `G.${level}.99`;
    const shorter = { [id]: { ...good, meanExplanationWords: 5 } };
    const baseline = { [id]: good };
    const expected = level === 'A1' ? [] : ['meanExplanationWords'];
    assert.deepEqual(compareToBaseline(shorter, baseline).worse.map(metric), expected, id);
    assert.deepEqual(compareToBaseline(shorter, {}).floors.map(metric), expected, id);
    assert.equal(compareToBaseline({ [id]: { ...good, meanExplanationWords: 19 } }, baseline).worse.length, 0, id);
  }
});

test('floors apply to chapters without a baseline entry', () => {
  const ok = compareToBaseline({ 'G.B2.99': { ...good } }, {});
  assert.equal(ok.floors.length, 0);

  const bad = compareToBaseline(
    {
      'G.B2.99': {
        ...good, limitsWords: FLOORS.limitsWords - 1, interferenceWords: 10, repeatedWhyShare: 0.5,
        templatedExplanationShare: 0.9, templatedHintShare: 0.9,
      },
    },
    {},
  );
  assert.deepEqual(
    bad.floors.map((f: { metric: string }) => f.metric).sort(),
    ['interferenceWords', 'limitsWords', 'repeatedWhyShare', 'templatedExplanationShare', 'templatedHintShare'],
  );
  const boundary = compareToBaseline({ 'G.B2.99': { ...good, limitsWords: 80, interferenceWords: 80, repeatedWhyShare: 0.2, templatedExplanationShare: 0.3, templatedHintShare: 0.3, meanExplanationWords: 15 } }, {});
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

test('masking: every quoted fragment and every accepted answer occurrence is masked', () => {
  const e1 = exercise('e1', 'pe', 'Форма «pe» нужна: pe стоит перед именем «Mihai».');
  const e2 = { ...exercise('e2', 'la', 'Форма «la» нужна: la стоит перед именем «Elena».'), answers: ['la', 'la.'] };
  assert.equal(maskExplanation(e1), maskExplanation(e2));
  // whole words only: «pe» inside «pentru» is kept
  assert.match(maskExplanation(exercise('e3', 'pe', 'pentru pe')), /^pentru _$/);
  assert.equal(maskHint(exercise('e4', 'x', 'e', 'Цель «А» и «Б».')), 'Цель «_» и «_».');
});

test('templated counts are absolute and empty keys are ignored', () => {
  const c = chapter('G.A2.01', {
    exercises: [
      exercise('e1', 'a', 'Одинаковый разбор.', 'Подсказка один.'),
      exercise('e2', 'b', 'Одинаковый разбор.', 'Подсказка два.'),
      exercise('e3', 'c', '', ''),
      exercise('e4', 'd', '', ''),
    ],
  });
  const m = computeChapterMetrics(c);
  assert.equal(m.templatedExplanationCount, 2);
  assert.equal(m.templatedHintCount, 0);
  assert.equal(m.templatedExplanationShare, 1); // 2 of the 2 non-empty explanations
  assert.equal(duplicateShare(['', '', 'x']), 0);
});

test('ratchet: templated count may not rise even when the share falls', () => {
  const baseline = { 'G.A2.01': { ...good, templatedExplanationShare: 0.5, templatedExplanationCount: 5 } };
  const r = compareToBaseline({ 'G.A2.01': { ...baseline['G.A2.01'], templatedExplanationShare: 0.2, templatedExplanationCount: 6 } }, baseline);
  assert.deepEqual(r.worse.map((w: { metric: string }) => w.metric), ['templatedExplanationCount']);
});

test('floors: new chapters need distinct why and few uncovered exercises', () => {
  const metric = (r: { floors: { metric: string }[] }) => r.floors.map((f) => f.metric);
  assert.deepEqual(metric(compareToBaseline({ x: { ...good, distinctExampleWhy: 4, distinctContrastWhy: 1 } }, {})), ['distinctExampleWhy', 'distinctContrastWhy']);
  // 5% of 10 exercises is 0.5, but at least 1 is allowed
  assert.equal(compareToBaseline({ x: { ...good, uncoveredExercises: 1 } }, {}).floors.length, 0);
  assert.deepEqual(metric(compareToBaseline({ x: { ...good, uncoveredExercises: 2 } }, {})), ['uncoveredExercises']);
  assert.equal(compareToBaseline({ x: { ...good, exercises: 100, uncoveredExercises: 5 } }, {}).floors.length, 0);
  assert.equal(compareToBaseline({ x: { ...good, exercises: 100, uncoveredExercises: 6 } }, {}).floors.length, 1);
  assert.deepEqual(compareToBaseline({ x: { ...good } }, {}).newChapters, ['x']);
});

test('uncovered growth lists the newly uncovered exercises and their missing tokens', () => {
  const c1 = chapter('G.A1.01', { vocabulary: [{ ro: 'casa' }], exercises: [exercise('a', 'casa', 'x'), exercise('b', 'masina verde', 'x')] });
  const { metrics, missing } = computeWithDetails([c1]);
  assert.deepEqual(metrics['G.A1.01'].uncoveredIds, ['b']);
  assert.deepEqual(missing.b, ['masina', 'verde']);
  const baseline = { 'G.A1.01': { ...metrics['G.A1.01'], uncoveredExercises: 0, uncoveredIds: [] } };
  assert.deepEqual(compareToBaseline(metrics, baseline).newlyUncovered, { 'G.A1.01': ['b'] });
});

test('tightenBaseline replaces improved metrics only and never loosens', () => {
  const baseline = { 'G.A2.01': { ...good, limitsWords: 50, repeatedWhyShare: 0.3, meanExplanationWords: 20, uncoveredExercises: 2, uncoveredIds: ['a', 'b'] } };
  const current = {
    'G.A2.01': { ...good, limitsWords: 60, repeatedWhyShare: 0.31, meanExplanationWords: 18, uncoveredExercises: 1, uncoveredIds: ['a'] },
    'G.A2.02': { ...good },
  };
  const { baseline: next, changed } = tightenBaseline(current, baseline);
  assert.deepEqual(changed.map((c: { metric: string }) => c.metric).sort(), ['limitsWords', 'uncoveredExercises']);
  assert.equal(next['G.A2.01'].limitsWords, 60);
  assert.equal(next['G.A2.01'].repeatedWhyShare, 0.3); // slightly worse: kept, not loosened
  assert.equal(next['G.A2.01'].meanExplanationWords, 20);
  assert.deepEqual(next['G.A2.01'].uncoveredIds, ['a']);
  assert.equal(next['G.A2.02'], undefined); // new chapters are not added
});

// ---- CLI ----

const script = fileURLToPath(new URL('../scripts/validate-explanations.mjs', import.meta.url));
const section = (key: string, n: number) => ({ key, title: key, body: [lorem(n)] });

function syntheticChapters(limitsWords = 90) {
  const make = (n: number) =>
    chapter(`G.A0.0${n}`, {
      sections: [section('limits', limitsWords), section('interference', 90)],
      forms: [{ title: 't', headers: ['a'], rows: [['casa']], note: '' }],
      examples: Array.from({ length: 6 }, (_, i) => ({ ro: 'casa', ru: 'дом', why: `Причина номер ${i} для примера.` })),
      contrasts: [{ why: 'Контраст один.' }, { why: 'Контраст два.' }],
      vocabulary: [{ ro: 'casa', ru: 'дом', note: '' }],
      exercises: Array.from({ length: 4 }, (_, i) =>
        exercise(`G.A0.0${n}.e${i}`, 'casa', `Разбор номер ${i} с достаточно длинным текстом объяснения, который содержит больше пятнадцати слов для проверки нижней границы.`, `Подсказка ${i}.`)),
    });
  return [make(1), make(2), make(3)];
}

function runCli(dir: string, ...extra: string[]) {
  return spawnSync(process.execPath, [script, '--content-dir', dir, ...extra], { encoding: 'utf8' });
}

function withContent(limitsWords: number, body: (dir: string) => void) {
  const dir = mkdtempSync(join(tmpdir(), 'expl-'));
  try {
    mkdirSync(join(dir, 'deep'));
    writeFileSync(join(dir, 'deep', 'A0.json'), JSON.stringify(syntheticChapters(limitsWords)));
    body(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const baselinePath = (dir: string) => join(dir, 'coverage', 'explanations-baseline.json');
const readBaseline = (dir: string) => JSON.parse(readFileSync(baselinePath(dir), 'utf8')).chapters;

test('CLI: missing baseline fails, --write-baseline then default run passes', () => {
  withContent(90, (dir) => {
    assert.notEqual(runCli(dir).status, 0);
    assert.equal(runCli(dir, '--write-baseline').status, 0);
    assert.equal(runCli(dir).status, 0);
  });
});

test('CLI: regression exits non-zero, improvement exits zero and --tighten changes only improved metrics', () => {
  withContent(90, (dir) => {
    runCli(dir, '--write-baseline');
    const original = readBaseline(dir);

    // regression: «Границы» shrinks from 90 to 20 words
    writeFileSync(join(dir, 'deep', 'A0.json'), JSON.stringify(syntheticChapters(20)));
    const bad = runCli(dir);
    assert.notEqual(bad.status, 0);
    assert.match(bad.stderr, /G\.A0\.01.*стало хуже/);
    assert.equal(runCli(dir, '--tighten').status, 0);
    assert.deepEqual(readBaseline(dir), original); // tighten never loosens

    // improvement: «Границы» grows to 150 words
    writeFileSync(join(dir, 'deep', 'A0.json'), JSON.stringify(syntheticChapters(150)));
    const improved = runCli(dir);
    assert.equal(improved.status, 0);
    assert.match(improved.stdout, /npm run check:explanations -- --tighten/);
    assert.equal(runCli(dir, '--tighten').status, 0);
    const tightened = readBaseline(dir);
    for (const id of Object.keys(original)) {
      assert.equal(tightened[id].limitsWords, 150);
      assert.deepEqual({ ...tightened[id], limitsWords: 0 }, { ...original[id], limitsWords: 0 });
    }
  });
});

test('CLI: a chapter absent from the baseline must meet the floors', () => {
  withContent(90, (dir) => {
    runCli(dir, '--write-baseline');
    const baseline = readBaseline(dir);
    delete baseline['G.A0.03'];
    writeFileSync(baselinePath(dir), JSON.stringify({ chapters: baseline }));
    const ok = runCli(dir);
    assert.match(ok.stdout, /G\.A0\.03: new chapter \(not in baseline\): floors apply/);
    assert.equal(ok.status, 0);
    writeFileSync(join(dir, 'deep', 'A0.json'), JSON.stringify(syntheticChapters(10)));
    const bad = runCli(dir);
    assert.notEqual(bad.status, 0);
    assert.match(bad.stderr, /G\.A0\.03: new chapter \(not in baseline\)/);
  });
});
