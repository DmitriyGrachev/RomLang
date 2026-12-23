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
  const help = revision ? {} : read('recovery-help');
  return ['A0', 'A1', 'A2', 'B1', 'B2'].flatMap(level => read(level, revision))
    .map(chapter => addRecoveryChecks(chapter, recovery, help));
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
  const {kind, caseSensitive, punctuationSensitive, answers, prompt, context, translation, choices, explanation, hint, acceptMissingMarks} = item;
  return {kind, caseSensitive, punctuationSensitive, answers, prompt, context, translation, choices, explanation, hint, acceptMissingMarks};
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
  const {kind, answers, caseSensitive, punctuationSensitive, acceptMissingMarks} = item;
  return {kind, answers, caseSensitive, punctuationSensitive, acceptMissingMarks};
}

const originals = new Map(chapters(published).map(chapter => [chapter.id, chapter]));
const locals = new Map(chapters(base).map(chapter => [chapter.id, chapter]));
// Rules 5 and 6 shared the exercise bank immediately before rules 7.
const before7 = new Map(chapters('2a77045').map(chapter => [chapter.id, chapter]));
// Rules 7 and 8 shared the A1 bank. Only wording can be archived without a new grading key.
const recoveryBefore9 = read('recovery', '57393dc');
const before9 = new Map(read('A1', '57393dc').flatMap(chapter =>
  addRecoveryChecks(chapter, recoveryBefore9).exercises.map(item => [item.id, exerciseText(item)])));
const expandedId = 'G.A1.24.practice.04';
const lastA1 = read('A1', '10de894').find(chapter => chapter.id === 'G.A1.24');
const rules9 = exerciseText(lastA1.exercises.find(item => item.id === expandedId));
const correctedTranslations = new Set(['G.A1.10.control.vorba-cu-sora', 'G.A1.19.retention.a279']);
// The last release before the listening and speaking replacements. Keep the
// previous rubric and key even when neither early snapshot had this chapter.
const priorRef = '813fdc4';
const prior = new Map(chapters(priorRef).map(chapter => [chapter.id, chapter]));
const priorWork = read('editions', priorRef).productive;
const wordingRef = '68e3813';
const baseline = new Map(chapters(wordingRef).map(chapter => [chapter.id, chapter]));
const baselineWork = read('editions', wordingRef).productive;
// Rules 13 only added answers and clarified wording. The shared earlier text is archived once.
const before13 = new Map(chapters('29b421a').flatMap(chapter => chapter.exercises.map(item => [item.id, exerciseText(item)])));
// Rules 14 only added answers and clarified a few tasks. Only the changed fields are archived.
const rules13 = new Map(chapters('c2fc887').flatMap(chapter => chapter.exercises.map(item => [item.id, exerciseText(item)])));

function changedFields(earlier, current, id) {
  const changed = Object.fromEntries(Object.entries(earlier).filter(([key, value]) => !equal(value, current[key])));
  if (Object.keys(changed).some(key => !['answers', 'prompt', 'hint', 'explanation'].includes(key))
    || earlier.answers.some(answer => !current.answers.includes(answer))) {
    throw new Error('Rules 14 may only add answers and clarify wording: ' + id);
  }
  return changed;
}
const shortA2 = new Set(['02', '03', '08', '13', '14', '26', '27', '31', '33', '35'].map(n => 'G.A2.' + n));

function revisedWork(id, previous, current) {
  const entry = baselineWork[id];
  if (equal(previous, current)) return entry;
  const rubric = current.rubric.map(({label}, i) => ({...previous.rubric[i], label}));
  if (rubric.length !== previous.rubric.length || !equal(current, {...previous, prompt: current.prompt, rubric})) {
    throw new Error('Review changes beyond prompt and rubric labels for ' + id);
  }
  if (!entry) return {edition: 2, base: previous};
  if (entry.edition !== 2 || !entry.base || entry.changedAt || entry.previous) {
    throw new Error('Unexpected productive history for ' + id);
  }
  return {...entry, edition: 3, previous};
}

const listening = {};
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
  const third = items(before7.get(chapter.id));
  const previousChapter = baseline.get(chapter.id);
  const previousA2 = chapter.level === 'A2' ? items(previousChapter) : undefined;
  for (const item of chapter.exercises) {
    const latest = exerciseText(item);
    // Every older edition is compared with the last text before rules 14.
    const current = rules13.get(item.id) ?? latest;
    // For A2 a missing older snapshot inherits the pre-11 wording, so identical
    // tasks do not need three extra copies of the old text and grading key.
    const shared = before13.get(item.id) ?? current;
    const revised = !equal(shared, current);
    const feedback = previousA2?.get(item.id);
    const reference = feedback ?? shared;
    const entry = history(first.get(item.id) ?? null, second.get(item.id) ?? null, reference);
    const previous = third.get(item.id) ?? null;
    if (!equal(previous, reference)) entry.before7 = previous;
    const priorText = item.id === expandedId ? rules9 : shared;
    if (item.id === expandedId) {
      if (!equal(current, {...rules9, answers: [...rules9.answers, 'după care']})) {
        throw new Error('Expected only the additional answer după care for ' + item.id);
      }
      entry.before10 = gradingKey(rules9);
    }
    const earlier = before9.get(item.id);
    if (revised) {
      if (shared.answers.some(answer => !current.answers.includes(answer)) || shared.kind !== current.kind) {
        throw new Error('Rules 13 may only add answers to ' + item.id);
      }
      entry.before13 = shared;
    }
    if (previousA2 && !equal(feedback, shared)) {
      if (!feedback || !shortA2.has(chapter.id) || revised
        || !equal(shared, {...feedback, hint: shared.hint, explanation: shared.explanation})) {
        throw new Error('Review changes beyond A2 feedback for ' + item.id);
      }
      entry.before11 = {hint: feedback.hint, explanation: feedback.explanation};
    }
    if (earlier && !equal(earlier, priorText)) {
      if (revised) throw new Error('Review two later editions of ' + item.id);
      const {prompt, hint, explanation} = earlier;
      const wording = {prompt, hint, explanation};
      if (correctedTranslations.has(item.id) && earlier.translation !== current.translation
        && earlier.translation?.trim() && current.translation?.trim()) {
        wording.translation = earlier.translation;
      }
      if (!equal(earlier, {...priorText, ...wording})) {
        throw new Error('Review changes beyond A1 wording for ' + item.id);
      }
      entry.before9 = wording;
    }
    if (!equal(current, latest)) entry.before14 = changedFields(current, latest, item.id);
    if (!Object.keys(entry).length) continue;
    exercises[item.id] = entry;
    ids[item.id] = {published: gradingKey(entry.published), base: gradingKey(entry.base), before7: gradingKey(entry.before7)};
    if (entry.before10) ids[item.id].before10 = entry.before10;
    if (entry.before11) ids[item.id].before11 = true;
    if (entry.before13) ids[item.id].before13 = gradingKey(entry.before13);
    if (entry.before14) ids[item.id].before14 = entry.before14.answers ? {answers: entry.before14.answers} : {};
    if (entry.before9) {
      ids[item.id].before9 = true;
      // Only editions identical to the last A1 bank can keep drafts across this wording change.
      const snapshots = {published: first.get(item.id), base: second.get(item.id), before7: previous};
      const compatible = Object.keys(snapshots).filter(key => equal(snapshots[key], earlier));
      if (compatible.length) ids[item.id].compatibleDrafts = compatible;
    }
  }

  const old = prior.get(chapter.id);
  if (old) {
    for (const scenario of ['main', 'transfer']) {
      const field = scenario === 'main' ? 'questions' : 'transferQuestions';
      const text = scenario === 'main' ? 'script' : 'transferScript';
      const questions = old.listening[field];
      const script = old.listening[text];
      if (equal(questions, chapter.listening[field]) && script === chapter.listening[text]) continue;
      const id = chapter.id + '.listen.' + scenario;
      listening[id] = {title: old.listening.title, script, questions};
      ids[id] = {
        edition: 2, sameScript: script === chapter.listening[text] || undefined,
        previousQuestions: questions.map(({answers, frames}) => ({answers, frames})),
      };
    }
    if (chapter.level === 'A1' || chapter.level === 'A2') {
      for (const scenario of ['speaking', 'main', 'transfer']) {
        const id = chapter.id + (scenario === 'speaking' ? '.speaking' : '.writing.' + scenario);
        const task = value => scenario === 'speaking' ? value.speaking : writingAssignment(value, scenario);
        const entry = revisedWork(id, task(previousChapter), task(chapter));
        if (!entry) continue;
        productive[id] = entry;
        ids[id] = {edition: entry.edition, published: entry.published && true};
      }
      if (Object.keys(ids).length) index[chapter.id] = ids;
      continue;
    }
    if (!equal(old.speaking, chapter.speaking)) {
      const id = chapter.id + '.speaking';
      const earlier = priorWork[id];
      if (earlier && (earlier.edition !== 2 || earlier.changedAt || !earlier.published)) {
        throw new Error('Review historical speaking editions for ' + id);
      }
      const keys = task => task.rubric.map(row => row.key);
      if (!equal(keys(old.speaking), keys(chapter.speaking))) throw new Error('Changed rubric keys for ' + id);
      productive[id] = earlier ? {...earlier, edition: 3, previous: old.speaking} : {edition: 2, base: old.speaking};
      ids[id] = earlier ? {edition: 3, published: true} : {edition: 2};
    }
  }
  // No writing or speaking assignments predate the introduction of a new chapter.
  if (!original && !local) {
    index[chapter.id] = ids;
    continue;
  }
  for (const scenario of ['main', 'transfer', 'speaking']) {
    if (scenario === 'speaking' && productive[chapter.id + '.speaking']) continue;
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

if (!exercises[expandedId]?.before10) throw new Error('Missing ' + expandedId);
writeFileSync(new URL('content/deep/editions.json', root), JSON.stringify({exercises, productive, listening}) + '\n');
writeFileSync(new URL('lib/course/edition-index.json', root), JSON.stringify(index) + '\n');
for (const [label, entries] of Object.entries({exercises, productive})) {
  const count = key => Object.values(entries).filter(entry => entry[key] && entry[key] !== 'published').length;
  const extra = label === 'exercises' ? `, ${count('before7')} before rules 7, ${count('before9')} before rules 9, ${count('before10')} before rules 10, ${count('before11')} before rules 11, ${count('before13')} before rules 13, ${count('before14')} before rules 14` : '';
  console.log(`${label}: ${count('published')} published, ${count('base')} base${extra}`);
}
