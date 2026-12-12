// Run from site with node --experimental-strip-types. This audit applies to Stage 10.
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync, writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {deepChapters, deepSources, studyLevels} from '../../../lib/course/deep.ts';
import {coverageLink, publishedCoverage} from '../../../lib/course/coverage-material.ts';
import {visualsForChapter} from '../../../lib/course/theory-visuals.ts';
import {buildLessonSteps} from '../../../lib/course/lesson-steps.ts';
import {lessonStorageKey, lessonCheckpointKey} from '../../../lib/course/lesson-session.ts';
import editions from '../../../content/deep/editions.json' with {type: 'json'};

const base = '813fdc4';
const update = process.argv.includes('--write-identities');
const snapshot = name => JSON.parse(execFileSync('git', ['show', base + ':site/content/deep/' + name + '.json'],
  {encoding: 'utf8', maxBuffer: 32 * 1024 * 1024}));

import {buildCatalog} from '../../../scripts/build-listening-cues.mjs';
import {listeningAnswerKey} from '../../../lib/course/listening-answers.ts';
import {gradeDeepAnswer} from '../../../lib/course/deep-grading.ts';
import {workTask} from '../../../lib/course/editions.ts';
const original = new Map();
for (const level of studyLevels) {
  const prior = snapshot(level);
  const current = JSON.parse(readFileSync('content/deep/' + level + '.json', 'utf8'));
  assert.deepEqual(current.map((chapter, i) => ({
    ...chapter, speaking: prior[i].speaking, listening: prior[i].listening,
  })), prior, level);
  for (const chapter of prior) original.set(chapter.id, chapter);
}
assert.deepEqual(JSON.parse(readFileSync('content/deep/recovery.json', 'utf8')), snapshot('recovery'));
const previousEditions = snapshot('editions');
const previousIndex = JSON.parse(execFileSync('git', ['show', base + ':site/lib/course/edition-index.json'], {maxBuffer: 8 << 20}));

assert.deepEqual(editions.exercises, previousEditions.exercises);
const cues = buildCatalog();
assert.deepEqual(JSON.parse(readFileSync('content/deep/listening-cues.json','utf8')), {...cues});
const linesForAudio = Object.values(cues).flatMap(s => s.cues);
assert.equal(new Set(linesForAudio.map(cue => cue.id)).size, linesForAudio.length);
assert.equal(new Set(deepChapters.flatMap(c => c.speaking.followUps)).size, 432);

// Reproduce the serializer and field order used by buildContentBundles.
function bundle(chapter, archive = editions) {
  const keys = Object.keys(chapter.editionIndex ?? {});
  const subset = group => Object.fromEntries(keys.filter(key => group[key]).map(key => [key, group[key]]));
  return {
    chapter,
    editions: keys.length ? {exercises: subset(archive.exercises), productive: subset(archive.productive)} : undefined,
    sources: Object.fromEntries(chapter.sourceIds.map(id => [id, deepSources[id]])),
    visuals: visualsForChapter(chapter.id),
    coverage: Object.fromEntries(chapter.objectives.map(({id}) => [id, coverageLink(id)])),
  };
}


const raw = data => {
  const value = JSON.stringify(data);
  let hash = 2166136261;
  for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 16777619);
  return [(hash >>> 0).toString(16), value.length];
};
const aliases = [], keys = [], counts = {};

const totals = {steps:0, practice:0, versions:0, scripts:0, questions:0, citations:0, variants:0, replies:0, models:0};
for (const chapter of deepChapters) {
  const {id, level, speaking, listening} = chapter;
  const prior = original.get(id);
  const old = {...chapter, listening: prior.listening, speaking: prior.speaking};
  if (previousIndex[id]) old.editionIndex = previousIndex[id];
  else delete old.editionIndex;
  assert.deepEqual(speaking.rubric.map(r=>r.key), old.speaking.rubric.map(r=>r.key));
  if (!['A0','A1'].includes(level)) assert.ok(speaking.reply?.text && speaking.reply.prompt, id);
  if (level !== 'A0') assert.ok(!speaking.followUps.some(line => /[а-яё]/iu.test(line)), id);
  if (speaking.reply) totals.replies++;
  if (listening.pace) {
    const roles = ['main','transfer'].map(s=>cues[id+'.'+s].speakers.length).sort();
    assert.ok(roles[0] === 1 && [2,3].includes(roles[1]), id);
    if (level === 'B1') {
      const topics = [...listening.questions,...listening.transferQuestions].map(q=>q.focus);
      for (const focus of ['speaker','stance','inference']) assert.ok(topics.includes(focus),id+' '+focus);
      assert.ok(topics.includes('reason') || topics.includes('condition'),id);
    }
  }
  if (speaking.model) totals.models++;
  if (JSON.stringify(speaking) !== JSON.stringify(old.speaking)) {
    const edition = old.editionIndex?.[id + '.speaking']?.edition ?? 1;
    const event = {skill:'speaking', edition, at:'2026-12-12T12:00:00Z'};
    assert.deepEqual(workTask(chapter,event,editions), old.speaking, id);
    assert.deepEqual(workTask(chapter,{...event,edition:1},editions),
      workTask(old,{...event,edition:1},previousEditions),id);
    totals.versions++;
  }
  for (const variant of ['main','transfer']) {
    const field = variant === 'main' ? 'questions' : 'transferQuestions';
    const q = listening[field];
    const index = chapter.editionIndex?.[id + '.listen.' + variant];
    if (index) {
      const earlier = old.listening[field];
      assert.deepEqual(editions.listening[id+'.listen.'+variant].questions, earlier);
      assert.deepEqual(index.previousQuestions, earlier.map(({answers,frames})=>frames?{answers,frames}:{answers}));
    }
    for (const question of q) {
      const key = listeningAnswerKey(question);
      for (const answer of key.answers) {
        assert.equal(gradeDeepAnswer(answer, key).status,'correct', id + ' ' + answer);
        totals.variants++;
      }
      assert.equal(gradeDeepAnswer('zzzzz',key).status,'incorrect');
    }
    if (!listening.pace) continue;
    const scenario = cues[id + '.' + variant];
    const script = scenario.cues.map(cue=>cue.text).join('\n');
    const words = script.trim().split(/\s+/).length;
    assert.ok(level === 'B1' ? words>=135 && words<=205 : words>=190 && words<=245, id);
    assert.notEqual(listening.pace, listening.transferPace);
    assert.equal(q.length,4);
    assert.equal(q[0].focus,'gist');
    const thirds = new Set();
    for (const item of q) {
      assert.ok(item.focus && item.evidence.length >= (['gist','inference','stance'].includes(item.focus)?2:1),id);
      assert.equal(new Set(item.evidence).size,item.evidence.length);
      for (const quote of item.evidence) {
        assert.equal(script.split(quote).length,2,id + ' ' + quote);
        const start = script.split(quote)[0].trim();
        thirds.add(Math.floor((start ? start.split(/\s+/).length : 0)*3/words));
        totals.citations++;
      }
      totals.questions++;
    }
    assert.ok(thirds.has(1) && thirds.has(2),id);
    totals.scripts++;
  }
  const steps = buildLessonSteps(chapter, [], publishedCoverage);
  assert.deepEqual(steps, buildLessonSteps(old, [], publishedCoverage), id);
  totals.steps += steps.length;
  totals.practice += steps.filter(s => s.kind === 'practice').length;
  const before = bundle(old, previousEditions);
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

}
assert.equal(totals.questions,256);
assert.equal(totals.scripts,64);
assert.equal(totals.replies,110);
assert.equal(totals.models,11);
assert.equal(Object.keys(editions.listening).length,67);
const digest = createHash('sha256').update(JSON.stringify(keys)).digest('hex');
console.log({counts, totals, changed: aliases.length, draftKeys: digest});
assert.equal(keys.length, 144);
assert.equal(totals.steps, 3305);
assert.equal(totals.practice, 2297);

assert.equal(digest, '6cfe658322f98145b0ce81815d8c4e8d0e03a667c645218f1931f84dbf3371ae');
const file = 'lib/course/audio-draft-keys.ts';
const lines = aliases.map(([id, [hash, len, old, size]]) => "  ['" + id + "', ['" + hash + "', " + len + ", '" + old + "', " + size + "]],");
const output = [
  '// Generated by docs/audits/2026-12-12-stage10/verify.mjs --write-identities.',
  '// Same task IDs, grading, choices and step order. Only listening, speaking and their archives changed.',
  'export const audioDraftKeys = new Map<string, [hash: string, length: number, draftHash: string, draftLength: number]>([',
  ...lines, ']);', '',
].join('\n');
if (update) writeFileSync(file, output);
else assert.equal(readFileSync(file, 'utf8').replaceAll('\r\n', '\n'), output);
