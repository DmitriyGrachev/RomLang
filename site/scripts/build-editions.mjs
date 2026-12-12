// From site/: node --experimental-strip-types scripts/build-editions.mjs --base fb2326e
import {execFileSync} from 'node:child_process';
import {readFileSync, writeFileSync} from 'node:fs';
import {isDeepStrictEqual, parseArgs} from 'node:util';
import {addRecoveryChecks} from '../lib/course/deep-recovery.ts';
import {writingAssignment} from '../lib/course/deep-writing.ts';

const {values: {base}} = parseArgs({options: {base: {type: 'string'}}});
if (!base || base.startsWith('-')) throw new Error('Specify --base <git revision>');
const root = new URL('../', import.meta.url);

function read(name, revision) {
  const path = `content/deep/${name}.json`;
  return JSON.parse(revision
    ? execFileSync('git', ['show', revision + ':site/' + path], {cwd: root, encoding: 'utf8', maxBuffer: 32 << 20})
    : readFileSync(new URL(path, root), 'utf8'));
}

function chapters(revision) {
  const recovery = read('recovery', revision);
  return ['A0', 'A1', 'A2', 'B1', 'B2'].flatMap(level => read(level, revision))
    .map(chapter => addRecoveryChecks(chapter, recovery));
}

function visible({prompt, context, translation, choices, answers}) {
  return {prompt, context, translation, choices, answers};
}

const originals = new Map(chapters(base).map(chapter => [chapter.id, chapter]));
const exercises = {};
const productive = {};
// Only numbers go into the grading catalogs. All text stays in chapter bundles.
const index = {};
for (const chapter of chapters()) {
  const before = originals.get(chapter.id);
  if (!before) continue;
  const ids = {};
  const oldItems = new Map(before.exercises.map(item => [item.id, item]));
  for (const item of chapter.exercises) {
    const old = oldItems.get(item.id);
    if (!old || isDeepStrictEqual(visible(item), visible(old))) continue;
    const previous = {...visible(old), explanation: old.explanation};
    exercises[item.id] = {since: 5, previous};
    ids[item.id] = exercises[item.id].since;
  }

  for (const scenario of ['main', 'transfer', 'speaking']) {
    const task = value => scenario === 'speaking' ? value.speaking : writingAssignment(value, scenario);
    const previous = task(before);
    const current = task(chapter);
    if (isDeepStrictEqual(previous, current)) continue;
    const id = chapter.id + (scenario === 'speaking' ? '.speaking' : '.writing.' + scenario);
    const keys = rubric => rubric.map(row => row.key).sort();
    if (!isDeepStrictEqual(keys(previous.rubric), keys(current.rubric))) {
      throw new Error('Changed rubric keys require separate validation for ' + id);
    }
    productive[id] = {edition: 2, previous};
    ids[id] = productive[id].edition;
  }
  if (Object.keys(ids).length) index[chapter.id] = ids;
}

writeFileSync(new URL('content/deep/editions.json', root), JSON.stringify({exercises, productive}) + '\n');
writeFileSync(new URL('lib/course/edition-index.json', root), JSON.stringify(index) + '\n');
console.log(`${Object.keys(exercises).length} exercises, ${Object.keys(productive).length} productive tasks`);
