import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { deepChapters } from '../lib/course/deep.ts';
import { detectKeys } from './audit-practice.mjs';

export function violations(chapters, allowlist) {
  for (const [id, reason] of Object.entries(allowlist)) {
    if (typeof reason !== 'string' || !reason.trim()) throw new Error('Нет причины исключения для ' + id);
  }
  const issues = [];
  for (const chapter of chapters) {
    for (const e of chapter.exercises) {
      // Translation is audit-only for literal matches. Explicit instructions always fail.
      const { instruction } = detectKeys(e);
      if (instruction) issues.push(e.id + ':instruction');
      if (!Object.hasOwn(allowlist, e.id) && detectKeys({ ...e, translation: '' }).keyOpen) {
        issues.push(e.id + ':keyOpen');
      }
    }
  }
  return issues.sort();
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
  const path = resolve(dir, 'practice-baseline.json');
  const allowlist = JSON.parse(readFileSync(resolve(dir, 'practice-allowlist.json'), 'utf8'));
  const baseline = JSON.parse(readFileSync(path, 'utf8'));
  const current = violations(deepChapters, allowlist);
  const { added, fixed, retained } = compareIssues(current, baseline);
  for (const issue of added) console.error('ERROR раскрытый ключ ' + issue);
  if (added.length) process.exitCode = 1;
  if (fixed.length && values.tighten) {
    writeFileSync(path, JSON.stringify(retained, null, 2) + '\n');
    console.log('Из исходного списка удалено ' + fixed.length);
  } else if (fixed.length) {
    console.log('Исправлено ' + fixed.length + '. Запустите npm run check:practice -- --tighten');
  }
  console.log('practice: violations=' + current.length + ' new=' + added.length);
}
