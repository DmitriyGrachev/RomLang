// Pure metric code for the explanation-quality ratchet (see validate-explanations.mjs).
// Chapter shape: see lib/course/deep-types.ts and content/deep/*.json.

export const LEVELS = ['A0', 'A1', 'A2', 'B1', 'B2'];

/** Metrics: direction 'up' = higher is better, 'down' = lower is better; tol = allowed regression. */
export const METRICS = {
  limitsWords: { direction: 'up', tol: 2, label: 'слов в «Границы правила»' },
  interferenceWords: { direction: 'up', tol: 2, label: 'слов в «Ловушки перевода»' },
  repeatedWhyShare: { direction: 'down', tol: 0.02, label: 'доля повторяющихся why (примеры/контрасты)' },
  whyCopiesNote: { direction: 'down', tol: 0.02, label: 'доля why, копирующих примечание к таблице форм' },
  distinctExampleWhy: { direction: 'up', tol: 0, label: 'разных why у примеров' },
  distinctContrastWhy: { direction: 'up', tol: 0, label: 'разных why у контрастов' },
  templatedExplanationShare: { direction: 'down', tol: 0.02, label: 'доля шаблонных разборов упражнений' },
  templatedHintShare: { direction: 'down', tol: 0.02, label: 'доля шаблонных подсказок' },
  medianExplanationWords: { direction: 'up', tol: 0.5, label: 'медиана слов в разборе' },
  uncoveredExercises: { direction: 'down', tol: 0, label: 'упражнений с формой вне теории' },
};

/** Absolute floors for chapters that have no baseline entry. */
export const FLOORS = {
  limitsWords: 80,
  interferenceWords: 80,
  repeatedWhyShare: 0.2,
  whyCopiesNote: 0.2,
  templatedExplanationShare: 0.3,
  templatedHintShare: 0.3,
  medianExplanationWords: 15,
};

export const words = (s) => (String(s ?? '').match(/[\p{L}\p{N}]+(?:[-’'][\p{L}\p{N}]+)*/gu) ?? []).length;
const trim = (s) => String(s ?? '').trim().replace(/\s+/g, ' ');
const nfc = (s) => String(s ?? '').normalize('NFC');
const round = (n, d = 4) => Math.round(n * 10 ** d) / 10 ** d;

export function median(values) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

const sectionWords = (chapter, key) =>
  words((chapter.sections ?? []).filter((s) => s.key === key).flatMap((s) => s.body ?? []).join(' '));

/** Share of items whose key occurs at least twice among all items. */
export function duplicateShare(keys) {
  if (!keys.length) return 0;
  const counts = new Map();
  for (const k of keys) counts.set(k, (counts.get(k) ?? 0) + 1);
  return keys.filter((k) => counts.get(k) > 1).length / keys.length;
}

export function repeatedWhyShare(chapter) {
  const whys = [
    ...(chapter.examples ?? []).map((x) => trim(x.why)),
    ...(chapter.contrasts ?? []).map((x) => trim(x.why)),
  ].filter(Boolean);
  return duplicateShare(whys);
}

const norm = (s) => trim(nfc(s)).toLocaleLowerCase('ro');
const MIN_NOTE_WORDS = 5;

/** Number of distinct non-empty `why` values among items (examples or contrasts). */
export function distinctWhy(items) {
  return new Set((items ?? []).map((x) => norm(x?.why)).filter(Boolean)).size;
}

/**
 * Share of examples and contrasts whose `why` equals, contains or is contained in a forms-table `note`
 * (trimmed, lower-cased). Notes shorter than 5 words are ignored, and so are `why` values shorter than 5 words
 * (otherwise a one-word `why` would be "contained" in any long note).
 */
export function whyCopiesNoteShare(chapter) {
  const notes = (chapter.forms ?? []).map((t) => norm(t.note)).filter((n) => words(n) >= MIN_NOTE_WORDS);
  const whys = [...(chapter.examples ?? []), ...(chapter.contrasts ?? [])].map((x) => norm(x.why)).filter(Boolean);
  if (!whys.length || !notes.length) return 0;
  const copies = whys.filter((w) => words(w) >= MIN_NOTE_WORDS && notes.some((n) => n === w || n.includes(w) || w.includes(n)));
  return copies.length / whys.length;
}

/** Explanation with the expected answer masked: «Нужная форма: «X». …» becomes «Нужная форма: «_». …». */
export function maskExplanation(exercise) {
  return trim(nfc(exercise.explanation)).replace(/(Нужная форма:\s*)«[^»]*»/i, '$1«_»');
}

/** Hint with the target masked: «цель «…»» becomes «цель «_»» (other quoted forms stay, they carry real content). */
export function maskHint(exercise) {
  return trim(nfc(exercise.hint)).replace(/(цел[ьи]\s*)«[^»]*»/gi, '$1«_»');
}

/** Lower-cased words (hyphenated compounds stay whole), diacritics folded: «București» matches «Bucuresti». */
export const tokens = (s) => nfc(s).toLocaleLowerCase('ro').normalize('NFD').replace(/\p{M}/gu, '').match(/\p{L}+(?:[-’']\p{L}+)*/gu) ?? [];

/** Everything the learner could have read as theory in a chapter (not exercise prompts). */
export function theoryText(chapter) {
  const parts = [];
  for (const s of chapter.sections ?? []) parts.push(s.title, ...(s.body ?? []));
  for (const t of chapter.forms ?? []) {
    parts.push(t.title, t.note, ...(t.headers ?? []));
    for (const row of t.rows ?? []) parts.push(...row);
  }
  for (const x of chapter.examples ?? []) parts.push(x.ro, x.ru, x.why);
  for (const c of chapter.contrasts ?? []) parts.push(c.left?.ro, c.left?.ru, c.left?.why, c.right?.ro, c.right?.ru, c.right?.why, c.why);
  for (const p of chapter.pitfalls ?? []) parts.push(p.wrong, p.right, p.why);
  for (const v of chapter.vocabulary ?? []) parts.push(v.ro, v.ru, v.note);
  return parts.filter(Boolean).join('\n');
}

/**
 * Chapters must be passed in course order. For each exercise, the tokens of its first correct answer are
 * checked against theory of this and earlier chapters; tokens already given in the exercise prompt/context are
 * not required to be in theory (the prompt is not theory, but it is the exercise's own material). This matching
 * reproduces the 2026-12-06 audit closest (see the script header for the resulting totals). Returns per-chapter { uncovered, nowhere } id lists;
 * `nowhere` are the uncovered exercises with a token that occurs in no chapter's theory at all.
 */
export function uncoveredByChapter(chapters) {
  const perChapter = chapters.map((c) => new Set(tokens(theoryText(c))));
  const allTheory = new Set();
  for (const set of perChapter) for (const t of set) allTheory.add(t);
  const seen = new Set();
  return chapters.map((chapter, index) => {
    for (const t of perChapter[index]) seen.add(t);
    const uncovered = [];
    const nowhere = [];
    for (const e of chapter.exercises ?? []) {
      if (e.kind === 'explain') continue;
      const answer = e.answers?.[0];
      if (!answer) continue;
      const given = new Set(tokens(`${e.prompt ?? ''} ${e.context ?? ''}`));
      const missing = tokens(answer).filter((t) => !given.has(t) && !seen.has(t));
      if (!missing.length) continue;
      uncovered.push(e.id);
      if (missing.some((t) => !allTheory.has(t))) nowhere.push(e.id);
    }
    return { uncovered, nowhere };
  });
}

export function computeChapterMetrics(chapter, coverage = { uncovered: [], nowhere: [] }) {
  // All exercises (incl. kind 'explain') form the denominator of the template shares, as in the audit (81% = 508/620 in A2);
  // coverage below skips 'explain' (no answer key).
  const exercises = chapter.exercises ?? [];
  return {
    exercises: exercises.length,
    limitsWords: sectionWords(chapter, 'limits'),
    interferenceWords: sectionWords(chapter, 'interference'),
    repeatedWhyShare: round(repeatedWhyShare(chapter)),
    whyCopiesNote: round(whyCopiesNoteShare(chapter)),
    distinctExampleWhy: distinctWhy(chapter.examples),
    distinctContrastWhy: distinctWhy(chapter.contrasts),
    templatedExplanationShare: round(duplicateShare(exercises.map(maskExplanation))),
    templatedHintShare: round(duplicateShare(exercises.map(maskHint))),
    medianExplanationWords: median(exercises.map((e) => words(e.explanation))),
    uncoveredExercises: coverage.uncovered.length,
    uncoveredNowhere: coverage.nowhere.length,
  };
}

export function sortChapters(chapters) {
  const rank = (c) => LEVELS.indexOf(c.level) * 1000 + Number(String(c.id).split('.').pop());
  return [...chapters].sort((a, b) => rank(a) - rank(b));
}

export function computeAll(chaptersInput) {
  const chapters = sortChapters(chaptersInput);
  const coverage = uncoveredByChapter(chapters);
  return Object.fromEntries(chapters.map((c, i) => [c.id, computeChapterMetrics(c, coverage[i])]));
}

/** Compare current metrics with baseline. Returns { worse, better, floors, removed }. */
export function compareToBaseline(current, baseline) {
  const worse = [];
  const better = [];
  const floors = [];
  for (const [id, m] of Object.entries(current)) {
    const base = baseline[id];
    if (!base) {
      for (const [metric, floor] of Object.entries(FLOORS)) {
        const ok = METRICS[metric].direction === 'up' ? m[metric] >= floor : m[metric] <= floor;
        if (!ok) floors.push({ id, metric, value: m[metric], floor });
      }
      continue;
    }
    for (const [metric, spec] of Object.entries(METRICS)) {
      if (base[metric] === undefined) continue;
      const delta = spec.direction === 'up' ? base[metric] - m[metric] : m[metric] - base[metric];
      if (delta > spec.tol + 1e-9) worse.push({ id, metric, from: base[metric], to: m[metric] });
      else if (delta < -1e-9) better.push({ id, metric, from: base[metric], to: m[metric] });
    }
  }
  const removed = Object.keys(baseline).filter((id) => !current[id]);
  return { worse, better, floors, removed };
}

// ---- Terminology ----

/** Extend this list when the theory work introduces new terms. `pattern` finds any use of the word. */
export const TERMS = [
  { term: 'подлежащее', pattern: /подлежащ/i },
  { term: 'причастие', pattern: /причасти/i },
  { term: 'клитика', pattern: /клитик/i },
  { term: 'mai-mult-ca-perfect', pattern: /mai-mult-ca-perfect/i },
  { term: 'antecedent', pattern: /antecedent/i },
  { term: 'неслоговое i', pattern: /неслогов/i },
  { term: 'синтетическая форма', pattern: /синтетическ/i },
  { term: 'парадигма', pattern: /парадигм/i },
  { term: 'регистр', pattern: /регистр/i },
];

const DEFINITION_MARK = /—|(?<![\p{L}])это(?![\p{L}])/iu;

function theorySentences(chapter) {
  const glossary = (chapter.glossary ?? []).map((g) => (typeof g === 'string' ? g : `${g.term ?? g.ro ?? ''} — ${g.definition ?? g.ru ?? ''}`));
  return [...theoryText(chapter).split(/(?<=[.!?])\s+|\n+/u), ...glossary];
}

/** Per term: first chapter using it, first chapter defining it (term and «—»/«это» in one sentence). */
export function terminology(chaptersInput, terms = TERMS) {
  const chapters = sortChapters(chaptersInput);
  return terms.map(({ term, pattern }) => {
    let firstUsed = null;
    let firstDefined = null;
    chapters.forEach((chapter, index) => {
      const hits = theorySentences(chapter).filter((s) => pattern.test(s));
      if (hits.length && firstUsed === null) firstUsed = index;
      if (hits.some((s) => DEFINITION_MARK.test(s)) && firstDefined === null) firstDefined = index;
    });
    const id = (i) => (i === null ? null : chapters[i].id);
    let warning = null;
    if (firstUsed !== null && firstDefined === null) warning = `«${term}»: используется с ${id(firstUsed)}, определения нет`;
    else if (firstUsed !== null && firstUsed < firstDefined) warning = `«${term}»: используется в ${id(firstUsed)}, определяется только в ${id(firstDefined)}`;
    return { term, firstUsed: id(firstUsed), firstDefined: id(firstDefined), warning };
  });
}

// ---- Reporting ----

export function levelTotals(chaptersInput, metrics) {
  const chapters = sortChapters(chaptersInput);
  const rows = [];
  for (const level of LEVELS) {
    const ids = chapters.filter((c) => c.level === level).map((c) => c.id);
    if (!ids.length) continue;
    const ms = ids.map((id) => metrics[id]);
    const sum = (k) => ms.reduce((a, m) => a + m[k], 0);
    const avg = (k) => sum(k) / ms.length;
    rows.push({
      level,
      chapters: ids.length,
      exercises: sum('exercises'),
      medianLimitsWords: median(ms.map((m) => m.limitsWords)),
      medianInterferenceWords: median(ms.map((m) => m.interferenceWords)),
      avgRepeatedWhy: avg('repeatedWhyShare'),
      avgWhyCopiesNote: avg('whyCopiesNote'),
      avgDistinctExampleWhy: avg('distinctExampleWhy'),
      avgDistinctContrastWhy: avg('distinctContrastWhy'),
      avgTemplatedExplanation: avg('templatedExplanationShare'),
      avgTemplatedHint: avg('templatedHintShare'),
      medianExplanationWords: median(ms.map((m) => m.medianExplanationWords)),
      uncovered: sum('uncoveredExercises'),
      uncoveredNowhere: sum('uncoveredNowhere'),
    });
  }
  return rows;
}
