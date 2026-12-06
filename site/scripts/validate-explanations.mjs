// Explanation-quality ratchet for the 120 main-route chapters (content/deep/*.json).
//
//   node scripts/validate-explanations.mjs                  compare with content/coverage/explanations-baseline.json
//   node scripts/validate-explanations.mjs --write-baseline freeze the current per-chapter metrics as the baseline
//
// Default mode FAILS when a chapter that is in the baseline gets worse on any metric beyond its tolerance, and
// when a chapter that is NOT in the baseline misses an absolute floor. Improvements are only reported
// («can tighten baseline»): run --write-baseline after content work to raise the bar. Terminology checks and the
// level report never fail the run.
//
// Metrics per chapter (code: scripts/explanations-metrics.mjs; tolerance = how much worse is still accepted):
//   limitsWords / interferenceWords   words in sections «Границы правила» (key limits) / «Ловушки перевода» (interference); tol 2
//   repeatedWhyShare                  share of examples+contrasts whose `why` equals another one's (trimmed); tol 0.02
//   whyCopiesNote                     share of examples+contrasts whose `why` equals/contains/is contained in a forms-table `note`
//                                     (trim, lower-case; notes and why under 5 words never match); tol 0.02
//   distinctExampleWhy / distinctContrastWhy  count of different `why` among examples / contrasts (higher is better); tol 0
//   templatedExplanationShare         share of exercises (all kinds, as in the audit) whose post-answer explanation equals another's
//                                     once the answer is masked («Нужная форма: «X».» -> «_»); tol 0.02
//   templatedHintShare                same for hints with «цель «…»» masked; tol 0.02
//   medianExplanationWords            median words of exercise explanations; tol 0.5
//   uncoveredExercises                exercises whose first correct answer has a token absent from this and earlier
//                                     chapters' theory (sections, forms, examples, contrasts, pitfalls, vocabulary);
//                                     tokens from the exercise prompt/context are not required; tol 0
//   uncoveredNowhere                  (info) of those, ones with a token in no chapter's theory at all
//
// Absolute floors for new chapters (derived from docs/audits/2026-12-06-explanations.md: A2/B1 «Границы» and
// «Ловушки» ~30 words, 81% templated explanations/hints, 94-100% repeated `why`):
//   «Границы» >= 80 words, «Ловушки» >= 80 words, repeated why <= 20%, why copying a table note <= 20%, templated explanations <= 30%,
//   templated hints <= 30%, median explanation >= 15 words.
// (Floors apply only to chapters absent from the baseline, so today's thin chapters are not blocked.)
//
// Terminology warnings: see TERMS in explanations-metrics.mjs (extend the list there).

import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import {
  LEVELS, METRICS, FLOORS, TERMS, computeAll, compareToBaseline, terminology, levelTotals,
} from './explanations-metrics.mjs';

const BASELINE_PATH = 'content/coverage/explanations-baseline.json';
const chapters = LEVELS.flatMap((level) => JSON.parse(readFileSync(`content/deep/${level}.json`, 'utf8')));
const current = computeAll(chapters);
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
    'разбор, медиана слов': num(r.medianExplanationWords),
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

if (process.argv.includes('--write-baseline')) {
  mkdirSync(dirname(BASELINE_PATH), { recursive: true });
  const body = { version: 1, metrics: Object.keys(METRICS), floors: FLOORS, chapters: current };
  writeFileSync(BASELINE_PATH, `${JSON.stringify(body, null, 1)}\n`);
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
const { worse, better, floors, removed } = compareToBaseline(current, baseline);

printLevelReport();
printTerminology();

for (const w of worse) console.error(`ERROR ${w.id}: ${METRICS[w.metric].label} стало хуже: ${w.from} -> ${w.to}`);
for (const f of floors) console.error(`ERROR ${f.id}: новая глава ниже нормы по «${METRICS[f.metric].label}»: ${f.value} (порог ${f.floor})`);
if (removed.length) console.warn(`WARN главы из baseline отсутствуют в контенте: ${removed.join(', ')}`);
if (better.length) {
  const chaptersBetter = new Set(better.map((b) => b.id));
  console.log(`\nМожно ужесточить baseline: ${better.length} улучшений в ${chaptersBetter.size} главах (node scripts/validate-explanations.mjs --write-baseline).`);
  for (const b of better.slice(0, 20)) console.log(`  ${b.id}: ${METRICS[b.metric].label} ${b.from} -> ${b.to}`);
  if (better.length > 20) console.log(`  … и ещё ${better.length - 20}`);
}
console.log(`\nexplanations: chapters=${Object.keys(current).length} worse=${worse.length} belowFloor=${floors.length} improved=${better.length}`);
if (worse.length || floors.length) process.exitCode = 1;
