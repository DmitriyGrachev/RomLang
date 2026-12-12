// Run from site with node --experimental-strip-types. This audit applies to Stage 9.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {deepChapters, deepSources, studyLevels} from '../../../lib/course/deep.ts';
import {coverageLink, publishedCoverage} from '../../../lib/course/coverage-material.ts';
import {visualsForChapter} from '../../../lib/course/theory-visuals.ts';
import {buildLessonSteps, theoryScreens} from '../../../lib/course/lesson-steps.ts';
import {lessonStorageKey, lessonCheckpointKey} from '../../../lib/course/lesson-session.ts';
import editions from '../../../content/deep/editions.json' with {type: 'json'};

const base = '212b7ad';
const update = process.argv.includes('--write-identities');
const snapshot = name => JSON.parse(execFileSync('git', ['show', base + ':site/content/deep/' + name + '.json'],
  {encoding: 'utf8', maxBuffer: 32 * 1024 * 1024}));
const original = new Map();
for (const level of studyLevels) {
  const prior = snapshot(level);
  const current = JSON.parse(readFileSync('content/deep/' + level + '.json', 'utf8'));
  const protectedFields = group => group.map(chapter => ({
    ...chapter, sections: chapter.sections.map(({key, title}) => ({key, title})),
    forms: chapter.forms.map(({note, ...fields}) => fields),
  }));
  assert.deepEqual(protectedFields(current), protectedFields(prior), level);
  for (const chapter of prior) original.set(chapter.id, chapter);
}
for (const file of ['editions', 'recovery']) {
  assert.deepEqual(JSON.parse(readFileSync('content/deep/' + file + '.json', 'utf8')), snapshot(file));
}

// Reproduce the serializer and field order used by buildContentBundles.
function bundle(chapter) {
  const keys = Object.keys(chapter.editionIndex ?? {});
  const subset = group => Object.fromEntries(keys.filter(key => group[key]).map(key => [key, group[key]]));
  return {
    chapter,
    editions: keys.length ? {exercises: subset(editions.exercises), productive: subset(editions.productive)} : undefined,
    sources: Object.fromEntries(chapter.sourceIds.map(id => [id, deepSources[id]])),
    visuals: visualsForChapter(chapter.id),
    coverage: Object.fromEntries(chapter.objectives.map(({id}) => [id, coverageLink(id)])),
  };
}

const normalize = text => ' ' + text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim() + ' ';
function audit(chapter) {
  const steps = buildLessonSteps(chapter, [], publishedCoverage);
  const passed = [], visible = [], paragraphs = [], hidden = [];
  let screens = 0, max = 0, words = 0;
  for (const step of steps) {
    if (step.kind === 'theory') {
      passed.push(...step.section.body.map(normalize));
      for (const screen of theoryScreens(step)) {
        const parts = [...screen.paragraphs, ...screen.rows.flatMap(({form, cells}) => [form.title, ...form.headers, ...cells]),
          ...screen.examples.flatMap(e => [e.ro, e.ru])];
        const count = parts.join(' ').match(/\S+/gu)?.length ?? 0;
        assert.ok(count > 0 && count <= 120, step.id);
        max = Math.max(count, max);
        screens++;
        words += screen.paragraphs.join(' ').match(/\S+/gu)?.length ?? 0;
        paragraphs.push(...screen.paragraphs);
        visible.push(...screen.paragraphs.map(normalize), ...screen.examples.map(e => normalize(e.ro)));
      }
    } else {
      for (const key of step.exercise.answers) {
        const target = normalize(key);
        if (!target.trim()) continue;
        if (passed.some(text => text.includes(target)) && !visible.some(text => text.includes(target))) hidden.push([step.id, key]);
      }
    }
  }
  for (const section of chapter.sections) {
    assert.deepEqual(paragraphs.filter(p => section.body.includes(p)), section.body, chapter.id + ':' + section.key);
  }
  assert.equal(new Set(paragraphs).size, paragraphs.length);
  assert.deepEqual(hidden, []);
  return {steps, max, screens, words, paragraphs: paragraphs.length};
}

const sequence = steps => steps.map(s => s.kind === 'practice' ? [s.id, s.exercise, s.choices] : [s.id, s.section.key]);
const raw = data => {
  const value = JSON.stringify(data);
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
  return [(hash >>> 0).toString(16), value.length];
};
const aliases = [], keys = [], counts = {};
const totals = {steps: 0, practice: 0, paragraphs: 0, screens: 0, max: 0, words: 0, previousWords: 0, hidden: 0};
for (const chapter of deepChapters) {
  const {id, level} = chapter;
  const {sections, forms} = original.get(id);
  const old = {...chapter, sections, forms};
  const previous = audit(old);
  const current = audit(chapter);
  assert.deepEqual(sequence(previous.steps), sequence(current.steps), id);
  const before = bundle(old);
  const after = bundle(chapter);
  const priorKey = lessonStorageKey(null, id, before);
  keys.push(priorKey);
  const [hash, length] = raw(after);
  const [, , draftHash, draftLength] = JSON.parse(priorKey.slice('romana-lesson-v2:'.length));
  const stats = counts[level] ??= {chapters: 0, changed: 0};
  stats.chapters++;
  if (JSON.stringify(before) !== JSON.stringify(after)) {
    assert.notDeepEqual(raw(before), raw(after));
    stats.changed++;
    aliases.push([id, [hash, length, draftHash, draftLength]]);
  }
  if (!update) {
    for (const scope of [null, 'test-account']) {
      assert.deepEqual(lessonCheckpointKey(scope, id, after), lessonCheckpointKey(scope, id, before), id);
      assert.notEqual(lessonStorageKey(scope, id, {...after, changed: true}), lessonStorageKey(scope, id, before), id);
    }
  }
  if (id === 'G.B2.12') {
    const earlier = structuredClone(before);
    const task = earlier.chapter.exercises.find(item => item.id === 'G.B2.12.retention.a207');
    task.prompt = task.prompt.replace('пятью словами', 'четырьмя словами');
    assert.deepEqual(raw(earlier), ['7d1b6c9c', 117549]);
    assert.deepEqual(raw(before), ['93e79ae6', 117546]);
    assert.equal(lessonStorageKey(null, id, earlier), priorKey);
    assert.deepEqual(audit(earlier.chapter).steps, previous.steps);
  }
  totals.steps += current.steps.length;
  totals.practice += current.steps.filter(s => s.kind === 'practice').length;
  totals.max = Math.max(totals.max, current.max);
  totals.previousWords += previous.words;
  for (const key of ['words', 'screens', 'paragraphs']) totals[key] += current[key];
}
const digest = createHash('sha256').update(JSON.stringify(keys)).digest('hex');
console.log({counts, totals, changed: aliases.length, draftKeys: digest});
assert.equal(keys.length, 144);
assert.equal(totals.steps, 3305);
assert.equal(totals.practice, 2297);

assert.equal(digest, '6cfe658322f98145b0ce81815d8c4e8d0e03a667c645218f1931f84dbf3371ae');
const file = 'lib/course/theory-draft-keys.ts';
const lines = aliases.map(([id, [hash, len, old, size]]) => "  ['" + id + "', ['" + hash + "', " + len + ", '" + old + "', " + size + "]],");
const output = [
  '// Generated by docs/audits/2026-12-12-stage9/verify.mjs --write-identities.',
  '// Same practice, choices and step order. Only the teaching text changed.',
  'export const theoryDraftKeys = new Map<string, [hash: string, length: number, draftHash: string, draftLength: number]>([',
  ...lines, ']);', '',
].join('\n');
if (update) writeFileSync(file, output);
else assert.equal(readFileSync(file, 'utf8').replaceAll('\r\n', '\n'), output);
