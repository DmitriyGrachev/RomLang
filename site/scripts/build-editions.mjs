// From site/: node --experimental-strip-types scripts/build-editions.mjs --published 6476988 --base fb2326e
import {execFileSync} from 'node:child_process';
import {readFileSync, writeFileSync} from 'node:fs';
import {isDeepStrictEqual as equal, parseArgs} from 'node:util';
import {addRecoveryChecks} from '../lib/course/deep-recovery.ts';
import {writingAssignment} from '../lib/course/deep-writing.ts';

const {values: {published, base}} = parseArgs({options: {published: {type: 'string'}, base: {type: 'string'}}});
if ([published, base].some(ref => !ref || ref.startsWith('-'))) {
  throw new Error('Specify --published <git revision> --base <git revision>');
}
const root = new URL('../', import.meta.url);

function git(...args) {
  return execFileSync('git', args, {cwd: root, encoding: 'utf8', maxBuffer: 32 << 20});
}

function read(name, revision) {
  const path = `content/deep/${name}.json`;
  return JSON.parse(revision ? git('show', revision + ':site/' + path) : readFileSync(new URL(path, root), 'utf8'));
}

function chapters(revision) {
  const recovery = read('recovery', revision);
  return ['A0', 'A1', 'A2', 'B1', 'B2'].flatMap(level => read(level, revision))
    .map(chapter => addRecoveryChecks(chapter, recovery));
}

function firstChange(chapter, task, original) {
  const log = git('log', '--reverse', '--format=%H %cI', published + '..' + base, '--', `content/deep/${chapter.level}.json`);
  for (const line of log.trim().split('\n')) {
    const [revision, at] = line.split(' ');
    const snapshot = read(chapter.level, revision).find(c => c.id === chapter.id);
    if (snapshot && !equal(task(snapshot), original)) return at;
  }
  throw new Error('Missing change date for ' + chapter.id);
}

function exerciseText(item) {
  if (!item) return null;
  const {kind, caseSensitive, punctuationSensitive, answers, prompt, context, translation, choices, explanation, hint} = item;
  return {kind, caseSensitive, punctuationSensitive, answers, prompt, context, translation, choices, explanation, hint};
}

// Omitted means identical to current. null means the exercise did not yet exist.
function history(original, local, current) {
  const entry = {};
  if (!equal(original, current)) entry.published = original;
  if (!equal(local, current)) entry.base = local && equal(local, original) ? 'published' : local;
  return entry;
}

function gradingKey(item) {
  if (!item || item === 'published') return item;
  const {kind, answers, caseSensitive, punctuationSensitive} = item;
  return {kind, answers, caseSensitive, punctuationSensitive};
}

const originals = new Map(chapters(published).map(chapter => [chapter.id, chapter]));
const locals = new Map(chapters(base).map(chapter => [chapter.id, chapter]));
const exercises = {};
const productive = {};
const index = {};
for (const chapter of chapters()) {
  const original = originals.get(chapter.id);
  const local = locals.get(chapter.id);
  const ids = {};
  const items = snapshot => new Map(snapshot?.exercises.map(item => [item.id, exerciseText(item)]));
  const first = items(original);
  const second = items(local);
  for (const item of chapter.exercises) {
    const entry = history(first.get(item.id) ?? null, second.get(item.id) ?? null, exerciseText(item));
    if (!Object.keys(entry).length) continue;
    exercises[item.id] = entry;
    ids[item.id] = {published: gradingKey(entry.published), base: gradingKey(entry.base)};
  }

  // A new chapter needs null exercise keys above, but has no earlier work to archive.
  if (!original && !local) {
    index[chapter.id] = ids;
    continue;
  }
  for (const scenario of ['main', 'transfer', 'speaking']) {
    const task = value => scenario === 'speaking' ? value.speaking : writingAssignment(value, scenario);
    const previous = task(original);
    const before = task(local);
    const current = task(chapter);
    const entry = history(previous, before, current);
    if (!Object.keys(entry).length) continue;
    const id = chapter.id + (scenario === 'speaking' ? '.speaking' : '.writing.' + scenario);
    const keys = rubric => rubric.map(row => row.key).sort();
    if ([previous, before].some(old => !equal(keys(old.rubric), keys(current.rubric)))) {
      throw new Error('Changed rubric keys require separate validation for ' + id);
    }
    const edition = entry.base ? 2 : 1;
    const changedAt = equal(previous, before) ? undefined : firstChange(chapter, task, previous);
    productive[id] = {edition, changedAt, ...entry};
    ids[id] = {edition, changedAt, published: entry.published && true};
  }
  if (Object.keys(ids).length) index[chapter.id] = ids;
}

writeFileSync(new URL('content/deep/editions.json', root), JSON.stringify({exercises, productive}) + '\n');
writeFileSync(new URL('lib/course/edition-index.json', root), JSON.stringify(index) + '\n');
for (const [label, entries] of Object.entries({exercises, productive})) {
  const count = key => Object.values(entries).filter(entry => entry[key] && entry[key] !== 'published').length;
  console.log(`${label}: ${count('published')} published, ${count('base')} base`);
}
