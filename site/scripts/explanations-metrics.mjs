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
  templatedExplanationCount: { direction: 'down', tol: 0, label: 'число шаблонных разборов (абсолютное)' },
  templatedHintShare: { direction: 'down', tol: 0.02, label: 'доля шаблонных подсказок' },
  templatedHintCount: { direction: 'down', tol: 0, label: 'число шаблонных подсказок (абсолютное)' },
  meanExplanationWords: { direction: 'up', tol: 1, label: 'среднее слов в разборе' },
  uncoveredExercises: { direction: 'down', tol: 0, label: 'упражнений с формой вне теории' },
};

/**
 * Absolute floors for chapters that have no baseline entry. `uncoveredExercises` is checked separately:
 * at most UNCOVERED_FLOOR_SHARE of the chapter's exercises, but at least UNCOVERED_FLOOR_MIN are always allowed.
 */
export const FLOORS = {
  limitsWords: 80,
  interferenceWords: 80,
  repeatedWhyShare: 0.2,
  whyCopiesNote: 0.2,
  distinctExampleWhy: 5,
  distinctContrastWhy: 2,
  templatedExplanationShare: 0.3,
  templatedHintShare: 0.3,
  meanExplanationWords: 6,
};
const phraseFloors = {
  ...FLOORS,
  limitsWords: 0,
  interferenceWords: 0,
  distinctContrastWhy: 1,
};
export const UNCOVERED_FLOOR_SHARE = 0.05;
export const UNCOVERED_FLOOR_MIN = 1;

// Only these A2 chapters use the shorter practice feedback checked by validate-brief.
export const shortA2 = new Set(["G.A2.02","G.A2.03","G.A2.08","G.A2.13","G.A2.14","G.A2.26","G.A2.27","G.A2.31","G.A2.33","G.A2.35"]);
const appliesToChapter = (id, metric) => metric !== 'meanExplanationWords' || !id.startsWith('G.A1.');

export function floorViolations(id, m) {
  const out = [];
  for (const [metric, floor] of Object.entries(m.profile === 'phrase' ? phraseFloors : FLOORS)) {
    if (!appliesToChapter(id, metric)) continue;
    const ok = METRICS[metric].direction === 'up' ? m[metric] >= floor : m[metric] <= floor;
    if (!ok) out.push({ id, metric, value: m[metric], floor });
  }
  const limit = Math.max(UNCOVERED_FLOOR_MIN, UNCOVERED_FLOOR_SHARE * (m.exercises ?? 0));
  if (m.uncoveredExercises > limit) out.push({ id, metric: 'uncoveredExercises', value: m.uncoveredExercises, floor: limit });
  return out;
}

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

export const mean = (values) => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0);

const sectionWords =(chapter, key) =>
  words((chapter.sections ?? []).filter((s) => s.key === key).flatMap((s) => s.body ?? []).join(' '));

/** Number of items whose key occurs at least twice. Empty keys are ignored. */
export function duplicateCount(allKeys) {
  const keys = allKeys.filter((k) => k !== '');
  const counts = new Map();
  for (const k of keys) counts.set(k, (counts.get(k) ?? 0) + 1);
  return keys.filter((k) => counts.get(k) > 1).length;
}

/** Share of non-empty keys that occur at least twice. */
export function duplicateShare(allKeys) {
  const total = allKeys.filter((k) => k !== '').length;
  return total ? duplicateCount(allKeys) / total : 0;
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

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Masks everything that varies per exercise: every «…» fragment becomes «_», then every whole-word occurrence of
 * any accepted answer (also without its trailing punctuation) becomes «_». What is left is the template.
 */
export function maskTemplate(text, exercise) {
  let out = trim(nfc(text)).replace(/«[^»]*»/g, '«_»');
  const answers = (exercise.answers ?? []).flatMap((a) => {
    const t = trim(nfc(a));
    return [t, t.replace(/[.!?…]+$/u, '')];
  });
  for (const a of [...new Set(answers)].filter((x) => x && x !== '_').sort((x, y) => y.length - x.length)) {
    out = out.replace(new RegExp(`(?<![\\p{L}\\p{N}])${escapeRe(a)}(?![\\p{L}\\p{N}])`, 'giu'), '_');
  }
  return out;
}

export const maskExplanation = (exercise) => maskTemplate(exercise.explanation, exercise);
export const maskHint = (exercise) => maskTemplate(exercise.hint, exercise);

/** Lower-cased words (hyphenated compounds stay whole), diacritics folded: «București» matches «Bucuresti». */
export const tokens = (s) => nfc(s).toLocaleLowerCase('ro').normalize('NFD').replace(/\p{M}/gu, '').match(/\p{L}+(?:[-’']\p{L}+)*/gu) ?? [];

export function explanationIssues(e, phrase) {
  const text = e.explanation ?? ''
  const issues = []
  if (words(text) < 6 || words(text) > (phrase ? 20 : 25)) issues.push('length')
  const explanation = tokens(text)
  const normalized = ' ' + explanation.join(' ') + ' '
  const answers = (e.answers ?? []).map(tokens)
  const answer = answers.some(key => key.length && normalized.includes(' ' + key.join(' ') + ' '))
  // In phrase lessons a connective alone gives no evidence for the answer.
  const legacyReason = !phrase && /потому что|поэтому|так как|ведь/iu.test(text)
  // «Значит» can introduce a translation or just a conclusion («а значит, …»).
  const meaning = phrase
    ? /\p{Script=Latin}+[»”"’!]?\s+(?:означает|значит)(?:,\s+что)?\s+[«„“"]?\p{Script=Cyrillic}/iu.test(text)
    : /означает|значит/iu.test(text)
  const reason = /указывает|показывает|обозначает|называем|просишь|отвечаешь|благодаришь|предлагаешь|уточняешь|вежлив|звучит|слышно/iu
  // A speaker's name in the prompt or audio says nothing about the chosen answer.
  const forms = answers.flat().filter(t => /^[a-z][-a-z’']+$/u.test(t) && !['de', 'la', 'si', 'cu', 'in', 'pe'].includes(t))
  const form = explanation.some(t => forms.includes(t))
  const order = /(?:ид[её]т|стоит|ставим|пишем|говорим|следует)\s+(?:сразу\s+)?(?:перед|после)\s+\p{L}+/iu
  if (!answer && !form && !legacyReason && !meaning && !reason.test(text) && !order.test(text)) issues.push('specific')
  return issues
}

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
 * reproduces the 2026-12-06 audit closest (see the script header for the resulting totals). Returns per-chapter
 * { uncovered, nowhere, missing } where `uncovered`/`nowhere` are exercise id lists (`nowhere`: a token occurs in
 * no chapter's theory at all) and `missing` maps an uncovered exercise id to its missing tokens.
 */
export function uncoveredByChapter(chapters) {
  const perChapter = chapters.map((c) => new Set(tokens(theoryText(c))));
  const allTheory = new Set();
  for (const set of perChapter) for (const t of set) allTheory.add(t);
  // Keep the historical audit reproducible. Optional phonetics cannot supply
  // answers to the conversations, nor can conversations mask legacy gaps.
  const legacy = new Set();
  const conversations = new Set();
  return chapters.map((chapter, index) => {
    const phrase = chapter.profile === 'phrase';
    const seen = phrase ? conversations : legacy;
    for (const t of perChapter[index]) seen.add(t);
    const uncovered = [];
    const nowhere = [];
    const missingByExercise = {};
    for (const e of chapter.exercises ?? []) {
      if (e.kind === 'explain') continue;
      // T1 checks comprehension by selecting a Russian translation.
      if (phrase && e.template === 'T1' && e.kind === 'choice' && !e.choicesInRomanian) continue;
      const answer = e.answers?.[0];
      if (!answer) continue;
      const given = new Set(tokens(`${e.prompt ?? ''} ${e.context ?? ''}`));
      const missing = tokens(answer).filter((t) => !given.has(t) && !seen.has(t));
      if (!missing.length) continue;
      uncovered.push(e.id);
      missingByExercise[e.id] = [...new Set(missing)];
      if (missing.some((t) => !allTheory.has(t))) nowhere.push(e.id);
    }
    return { uncovered, nowhere, missing: missingByExercise };
  });
}

export function computeChapterMetrics(chapter, coverage = { uncovered: [], nowhere: [] }) {
  // All exercises (incl. kind 'explain') form the denominator of the template shares, as in the audit (81% = 508/620 in A2);
  // coverage below skips 'explain' (no answer key).
  const exercises = chapter.exercises ?? [];
  // The legacy floor measures the original prose. Short additions are checked
  // per exercise for length and specificity, not rewarded for extra words.
  const legacy = exercises.filter(e => (e.sinceSchedulePolicy ?? 1) < 5);
  const measured = legacy.length ? legacy : exercises;
  return {
    ...(chapter.profile === 'phrase' ? { profile: 'phrase' } : {}),
    exercises: exercises.length,
    limitsWords: sectionWords(chapter, 'limits'),
    interferenceWords: sectionWords(chapter, 'interference'),
    repeatedWhyShare: round(repeatedWhyShare(chapter)),
    whyCopiesNote: round(whyCopiesNoteShare(chapter)),
    distinctExampleWhy: distinctWhy(chapter.examples),
    distinctContrastWhy: distinctWhy(chapter.contrasts),
    templatedExplanationShare: round(duplicateShare(exercises.map(maskExplanation))),
    templatedExplanationCount: duplicateCount(exercises.map(maskExplanation)),
    templatedHintShare: round(duplicateShare(exercises.map(maskHint))),
    templatedHintCount: duplicateCount(exercises.map(maskHint)),
    meanExplanationWords: round(mean(measured.map((e) => words(e.explanation))), 2),
    uncoveredExercises: coverage.uncovered.length,
    uncoveredNowhere: coverage.nowhere.length,
    uncoveredIds: [...coverage.uncovered],
  };
}

export function sortChapters(chapters) {
  const rank = (c) => c.profile === 'phrase' ? -1 : LEVELS.indexOf(c.level) * 1000 + Number(String(c.id).split('.').pop());
  return [...chapters].sort((a, b) => rank(a) - rank(b));
}

/** Per-chapter metrics plus, for uncovered exercises, the missing tokens: { metrics, missing: { [exerciseId]: tokens } }. */
export function computeWithDetails(chaptersInput) {
  const chapters = sortChapters(chaptersInput);
  const coverage = uncoveredByChapter(chapters);
  const metrics = Object.fromEntries(chapters.map((c, i) => [c.id, computeChapterMetrics(c, coverage[i])]));
  const missing = Object.assign({}, ...coverage.map((c) => c.missing ?? {}));
  return { metrics, missing };
}

export const computeAll = (chapters) => computeWithDetails(chapters).metrics;

/**
 * Compare current metrics with baseline. Returns { worse, better, floors, newChapters, removed, newlyUncovered }.
 * `newlyUncovered`: for chapters whose uncoveredExercises grew, the exercise ids that the baseline did not list
 * (all current ones if the baseline has no id list).
 */
export function compareToBaseline(current, baseline) {
  const worse = [];
  const better = [];
  const floors = [];
  const newChapters = [];
  const newlyUncovered = {};
  for (const [id, m] of Object.entries(current)) {
    const base = baseline[id];
    if (!base) {
      newChapters.push(id);
      floors.push(...floorViolations(id, m));
      continue;
    }
    for (const [metric, spec] of Object.entries(METRICS)) {
      if (base[metric] === undefined || !appliesToChapter(id, metric)) continue;
      if (metric === 'meanExplanationWords' && shortA2.has(id)) {
        if (m[metric] < FLOORS[metric]) worse.push({id, metric, from: FLOORS[metric], to: m[metric]});
        continue;
      }
      const delta = spec.direction === 'up' ? base[metric] - m[metric] : m[metric] - base[metric];
      if (delta > spec.tol + 1e-9) worse.push({ id, metric, from: base[metric], to: m[metric] });
      else if (delta < -1e-9) better.push({ id, metric, from: base[metric], to: m[metric] });
    }
    if (m.uncoveredExercises > base.uncoveredExercises) {
      const known = new Set(base.uncoveredIds ?? []);
      newlyUncovered[id] = (m.uncoveredIds ?? []).filter((e) => !known.has(e));
    }
  }
  const removed = Object.keys(baseline).filter((id) => !current[id]);
  return { worse, better, floors, newChapters, removed, newlyUncovered };
}

/**
 * Baseline with only the improved metrics replaced by current values; nothing is ever loosened, chapters not in
 * the baseline are not added. An improved `uncoveredExercises` also refreshes `uncoveredIds` and `uncoveredNowhere`.
 */
export function tightenBaseline(current, baseline) {
  const next = structuredClone(baseline);
  const changed = [];
  for (const { id, metric, to } of compareToBaseline(current, baseline).better) {
    next[id][metric] = to;
    changed.push({ id, metric });
    if (metric === 'uncoveredExercises') {
      next[id].uncoveredIds = current[id].uncoveredIds;
      next[id].uncoveredNowhere = current[id].uncoveredNowhere;
    }
  }
  return { baseline: next, changed };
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
      avgTemplatedExplanationCount: avg('templatedExplanationCount'),
      avgTemplatedHintCount: avg('templatedHintCount'),
      meanExplanationWords: avg('meanExplanationWords'),
      uncovered: sum('uncoveredExercises'),
      uncoveredNowhere: sum('uncoveredNowhere'),
    });
  }
  return rows;
}
