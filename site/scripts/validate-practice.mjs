import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { deepChapters } from '../lib/course/deep.ts';
import { audit, detectKeys, isDictation } from './audit-practice.mjs';
import { checkActivePools } from './validate-profile-pools.mjs';
import { normalizeDeep } from '../lib/course/deep-grading.ts';

const phraseText = s => normalizeDeep(s ?? '').replace(/[ăâîșț]/gu, c => c.normalize('NFD')[0])
  .replace(/[^\p{L}\p{N}'-]+/gu, ' ').trim();
const contains = (text, key) => key && (' ' + text + ' ').includes(' ' + key + ' ');

// For new tasks check all accepted variants, including keys without marks.
// The ordinary audit intentionally treats choice and translation as informational.
function phraseLeaks(chapter) {
  const issues = [];
  const situations = new Map();
  const practiced = chapter.exercises.filter(e => e.mode === 'practice')
    .flatMap(e => [e.prompt, e.context, e.audio, ...e.answers, ...(e.choices ?? [])]).map(phraseText);
  const checked = new Set();
  for (const e of chapter.exercises) {
    if (chapter.profile !== 'phrase' && e.sinceSchedulePolicy !== 5) continue;
    const visible = [e.prompt, e.context, e.translation, e.hint, e.tokens?.join(' ')].map(phraseText);
    const audio = phraseText(e.audio);
    if (visible.some(s => contains(s, audio))) issues.push(e.id + ':transcript');
    const keys = e.answers.map(phraseText);
    const sources = isDictation(e) ? visible : [...visible, audio];
    if (keys.some(key => sources.some(s => contains(s, key)))) {
      issues.push(e.id + (e.kind === 'choice' ? ':keyChoice' : ':keyOpen'));
    }
    const situation = [e.prompt, e.context, e.audio].map(phraseText).join('|');
    if (situations.has(situation) && (e.mode !== 'practice' || situations.get(situation) !== 'practice')) {
      issues.push(e.id + ':repeatedSituation');
    }
    situations.set(situation, e.mode);
    if (e.mode === 'practice') continue;
    const long = keys.filter(key => key.split(' ').length >= 3);
    if (long.some(key => practiced.some(s => contains(s, key)))) issues.push(e.id + ':practiceCopy');
    if (long.some(key => checked.has(key))) issues.push(e.id + ':repeatedCheck');
    for (const key of long) checked.add(key);
  }
  return issues;
}

export function violations(chapters, allowlist) {
  for (const [id, reason] of Object.entries(allowlist)) {
    if (typeof reason !== 'string' || !reason.trim()) throw new Error('Нет причины исключения для ' + id);
  }
  const issues = chapters.filter(c => c.profile === 'phrase' || c.exercises.some(e => e.sinceSchedulePolicy === 5))
    .flatMap(phraseLeaks);
  // Translation is audit-only for literal matches. Explicit instructions always fail.
  const exercises = new Map(chapters.flatMap(c => c.exercises.map(e => [e.id, e])));
  for (const { id, mode, matches } of audit(chapters, allowlist)) {
    if (matches.instruction) issues.push(id + ':instruction');
    if (matches.keyOpen && !Object.hasOwn(allowlist, id) &&
        detectKeys({ ...exercises.get(id), translation: '' }).keyOpen) {
      issues.push(id + ':keyOpen');
    }
    if (mode === 'practice') continue;
    if (matches.theoryCopy) issues.push(id + ':theoryCopy');
    if (matches.exampleCopy || matches.restored) issues.push(id + ':examples');
  }
  return [...new Set(issues)].sort();
}

export function compareIssues(current, baseline) {
  const previous = new Set(baseline);
  const actual = new Set(current);
  return {
    added: current.filter(issue => !previous.has(issue)),
    fixed: baseline.filter(issue => !actual.has(issue)),
    retained: baseline.filter(issue => actual.has(issue)),
  };
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) {
  await import('./validate-practice-a1.mjs');
  const { values } = parseArgs({ options: { tighten: { type: 'boolean' } } });
  const dir = resolve(import.meta.dirname, '../content/coverage');
  const retiredPath = resolve(dir, '../deep/retired.json');
  const retired = existsSync(retiredPath) ? JSON.parse(readFileSync(retiredPath, 'utf8')) : [];
  checkActivePools(deepChapters, retired, (ok, message) => {
    if (!ok) {
      console.error('ERROR ' + message);
      process.exitCode = 1;
    }
  });
  const path = resolve(dir, 'practice-baseline.json');
  const allowlist = JSON.parse(readFileSync(resolve(dir, 'practice-allowlist.json'), 'utf8'));
  const baseline = JSON.parse(readFileSync(path, 'utf8'));
  const current = violations(deepChapters, allowlist);
  const { added, fixed, retained } = compareIssues(current, baseline);
  for (const issue of added) console.error('ERROR ' + issue);
  if (added.length) process.exitCode = 1;
  if (fixed.length && values.tighten) {
    writeFileSync(path, JSON.stringify(retained, null, 2) + '\n');
    console.log('Из исходного списка удалено ' + fixed.length);
  } else if (fixed.length) {
    console.log('Исправлено ' + fixed.length + '. Запустите npm run check:practice -- --tighten');
  }
  const count = key => current.filter(issue => issue.endsWith(':' + key)).length;
  console.log('practice: violations=' + current.length + ' new=' + added.length +
    ' theoryCopy=' + count('theoryCopy') + ' examples=' + count('examples'));
}
