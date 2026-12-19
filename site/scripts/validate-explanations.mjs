// Explanation-quality ratchet for the main-route chapters (content/deep/*.json).
//
//   node scripts/validate-explanations.mjs                  compare with content/coverage/explanations-baseline.json
//   node scripts/validate-explanations.mjs --tighten        rewrite the baseline for IMPROVED metrics only (never loosens)
//   node scripts/validate-explanations.mjs --write-baseline full reset: freeze all current metrics
//   --content-dir <path>                                    use <path>/deep/*.json and <path>/coverage/explanations-baseline.json
//                                                           (default: ../content next to this script; used by tests)
//   npm run check:explanations -- --tighten                 same, via npm
//
// Default mode FAILS when a chapter that is in the baseline gets worse on any metric beyond its tolerance, and
// when a chapter that is NOT in the baseline misses an absolute floor. Improvements are only reported
// («can tighten baseline»). Terminology checks and the level report never fail the run.
// Each content commit must keep theory and exercises consistent: uncoveredExercises has tolerance 0.
//
// Metrics per chapter (code: scripts/explanations-metrics.mjs; tolerance = how much worse is still accepted):
//   limitsWords / interferenceWords   words in sections «Границы правила» (key limits) / «Ловушки перевода» (interference); tol 2
//   repeatedWhyShare                  share of examples+contrasts whose `why` equals another one's (trimmed, non-empty); tol 0.02
//   whyCopiesNote                     share of examples+contrasts whose `why` equals/contains/is contained in a forms-table `note`
//                                     (trim, lower-case; notes and why under 5 words never match); tol 0.02
//   distinctExampleWhy / distinctContrastWhy  count of different `why` among examples / contrasts (higher is better); tol 0
//   templatedExplanationShare / ...Count  share / absolute number of exercises (all kinds, as in the audit) whose
//                                     post-answer explanation equals another's once every «…» fragment and every
//                                     accepted answer is masked; tol 0.02 / 0 (the count stops dilution by new exercises)
//   templatedHintShare / ...Count     same for hints
//   meanExplanationWords              mean words of exercise explanations; tol 1 (short A1 and fast A2 feedback uses separate checks)
//   uncoveredExercises                exercises whose first correct answer has a token absent from this and earlier
//                                     chapters' theory (sections, forms, examples, contrasts, pitfalls, vocabulary);
//                                     tokens from the exercise prompt/context are not required; tol 0.
//                                     On growth the missing tokens of each newly uncovered exercise are listed.
//   uncoveredNowhere, uncoveredIds    (info) the part of them with a token in no theory at all; the exercise ids
//
// Absolute floors for new chapters (derived from docs/audits/2026-12-06-explanations.md: A2/B1 «Границы» and
// «Ловушки» ~30 words, 81% templated explanations/hints, 94-100% of `why` copying the forms note):
//   «Границы» >= 80 words, «Ловушки» >= 80 words, repeated why <= 20%, why copying a table note <= 20%,
//   >= 5 different example why, >= 2 different contrast why, templated explanations <= 30%, templated hints <= 30%,
//   mean explanation >= 6 words except in A1, uncovered exercises <= 5% of the chapter's exercises (at least 1 allowed).
// Phrase lessons omit limits/interference and need one contrast. Each explanation is checked individually.
// (Floors apply only to chapters absent from the baseline, so today's thin chapters are not blocked.)
//
// Terminology warnings: see TERMS in explanations-metrics.mjs (extend the list there).

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  LEVELS, METRICS, FLOORS, UNCOVERED_FLOOR_SHARE, TERMS, computeWithDetails, compareToBaseline, tightenBaseline,
  terminology, levelTotals, explanationIssues,
} from './explanations-metrics.mjs';

const args = process.argv.slice(2);
const dirIndex = args.indexOf('--content-dir');
if (dirIndex >= 0 && !args[dirIndex + 1]) {
  console.error('ERROR --content-dir needs a path');
  process.exit(2);
}
const contentDir = dirIndex >= 0 ? resolve(args[dirIndex + 1]) : resolve(dirname(fileURLToPath(import.meta.url)), '../content');
const BASELINE_PATH = join(contentDir, 'coverage', 'explanations-baseline.json');
const chapters = LEVELS.flatMap((level) => {
  const file = join(contentDir, 'deep', `${level}.json`);
  return existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : [];
});
for (const chapter of chapters) {
  const phrase = chapter.profile === 'phrase';
  for (const exercise of chapter.exercises) {
    if (!phrase && (exercise.sinceSchedulePolicy ?? 1) < 5) continue;
    for (const code of explanationIssues(exercise, phrase)) {
      const problem = code === 'length' ? (phrase ? 'нужно 6–20 слов' : 'нужно 6–25 слов') : 'не найдена форма ответа или причина';
      console.error(`ERROR ${exercise.id}: разбор — ${problem}`);
      process.exitCode = 1;
    }
  }
}
if (process.exitCode) process.exit(1);

const { metrics: current, missing } = computeWithDetails(chapters);
const pct = (n) => `${Math.round(n * 100)}%`;
const num = (n) => (Number.isInteger(n) ? String(n) : n.toFixed(1));

function printLevelReport() {
  console.log('\nИтоги по уровням (разборы, границы/ловушки, теория → упражнения):');
  const rows = levelTotals(chapters, current).map((r) => ({
    level: r.level,
    chapters: r.chapters,
    exercises: r.exercises,
    'границы, медиана слов': num(r.medianLimitsWords),
    'ловушки, медиана слов': num(r.medianInterferenceWords),
    'повтор why, средн.': pct(r.avgRepeatedWhy),
    'why = примечание к таблице, средн.': pct(r.avgWhyCopiesNote),
    'разных why пример./контраст., средн.': `${num(r.avgDistinctExampleWhy)}/${num(r.avgDistinctContrastWhy)}`,
    'шаблонных разборов, средн.': pct(r.avgTemplatedExplanation),
    'шаблонных подсказок, средн.': pct(r.avgTemplatedHint),
    'разбор, среднее слов': num(r.meanExplanationWords),
    'форма вне теории': r.uncovered,
    'из них нигде': r.uncoveredNowhere,
  }));
  console.table(rows);
  const total = rows.reduce((a, r) => a + r['форма вне теории'], 0);
  const nowhere = rows.reduce((a, r) => a + r['из них нигде'], 0);
  console.log(`Всего упражнений с формой вне теории: ${total}, из них нигде в курсе: ${nowhere}.`);
}

function printTerminology() {
  const result = terminology(chapters, TERMS);
  console.log('\nТерминология (предупреждения, не ошибки):');
  for (const r of result) {
    console.log(`  ${r.term}: первое употребление ${r.firstUsed ?? '—'}, первое определение ${r.firstDefined ?? '—'}`);
  }
  for (const r of result) if (r.warning) console.warn(`WARN ${r.warning}`);
}

const writeBaseline = (chaptersMetrics) => {
  mkdirSync(dirname(BASELINE_PATH), { recursive: true });
  const body = { version: 2, metrics: Object.keys(METRICS), floors: FLOORS, chapters: chaptersMetrics };
  writeFileSync(BASELINE_PATH, `${JSON.stringify(body, null, 1)}\n`);
};

if (args.includes('--write-baseline')) {
  writeBaseline(current);
  console.log(`Baseline written: ${BASELINE_PATH} (${Object.keys(current).length} chapters)`);
  printLevelReport();
  printTerminology();
  process.exit(0);
}

if (!existsSync(BASELINE_PATH)) {
  console.error(`ERROR no baseline at ${BASELINE_PATH}; run: node scripts/validate-explanations.mjs --write-baseline`);
  process.exit(1);
}
const baseline = JSON.parse(readFileSync(BASELINE_PATH, 'utf8')).chapters;

if (args.includes('--tighten')) {
  const { baseline: next, changed } = tightenBaseline(current, baseline);
  if (!changed.length) {
    console.log('Nothing to tighten: no metric is better than the baseline.');
  } else {
    writeBaseline(next);
    console.log(`Baseline tightened: ${changed.length} metrics in ${new Set(changed.map((c) => c.id)).size} chapters`);
    for (const c of changed) console.log(`  ${c.id}: ${METRICS[c.metric].label} ${baseline[c.id][c.metric]} -> ${next[c.id][c.metric]}`);
  }
  process.exit(0);
}

const { worse, better, floors, newChapters, removed, newlyUncovered } = compareToBaseline(current, baseline);

printLevelReport();
printTerminology();

for (const id of newChapters) console.log(`${id}: new chapter (not in baseline): floors apply`);
for (const w of worse) console.error(`ERROR ${w.id}: ${METRICS[w.metric].label} стало хуже: ${w.from} -> ${w.to}`);
for (const [id, exerciseIds] of Object.entries(newlyUncovered)) {
  for (const exerciseId of exerciseIds) console.error(`  ${id}: ${exerciseId} — в теории нет: ${(missing[exerciseId] ?? []).join(', ')}`);
}
for (const f of floors) {
  const limit = f.metric === 'uncoveredExercises' ? `не более ${f.floor} (${pct(UNCOVERED_FLOOR_SHARE)} упражнений, минимум 1)` : `порог ${f.floor}`;
  console.error(`ERROR ${f.id}: new chapter (not in baseline): floors apply; ниже нормы «${METRICS[f.metric].label}»: ${f.value} (${limit})`);
  if (f.metric === 'uncoveredExercises') {
    for (const exerciseId of current[f.id].uncoveredIds) console.error(`  ${f.id}: ${exerciseId} — в теории нет: ${(missing[exerciseId] ?? []).join(', ')}`);
  }
}
if (removed.length) console.warn(`WARN главы из baseline отсутствуют в контенте: ${removed.join(', ')}`);
if (better.length) {
  console.log(`\nУлучшения: ${better.length} метрик в ${new Set(better.map((b) => b.id)).size} главах; run npm run check:explanations -- --tighten`);
  for (const b of better.slice(0, 20)) console.log(`  ${b.id}: ${METRICS[b.metric].label} ${b.from} -> ${b.to}`);
  if (better.length > 20) console.log(`  … и ещё ${better.length - 20}`);
}
console.log(`\nexplanations: chapters=${Object.keys(current).length} worse=${worse.length} belowFloor=${floors.length} improved=${better.length}`);
if (worse.length || floors.length) process.exitCode = 1;
