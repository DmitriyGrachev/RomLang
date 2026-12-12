import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {register} from 'node:module';
import test from 'node:test';
import {renderToStaticMarkup} from 'react-dom/server';
import type {Learning} from '../app/components/useLearning';
import {catalog} from '../lib/course/data.ts';
import {deepChapterMap} from '../lib/course/deep.ts';
import {attemptReview, previousEditionNote, workTask, writingDraft, type ChapterEditions} from '../lib/course/editions.ts';
import {GRADING_RULES} from '../lib/course/grading-rules.ts';
import {importEvents} from '../lib/course/learning-io.ts';
import {MemoryLearningStore} from '../lib/course/learning-store.ts';
import {getStateV2, postEventsV2} from '../lib/course/learning-sync-v2.ts';
import {readPracticeDraft, savePracticeDraft} from '../lib/course/practice-draft.ts';
import {emptySnapshot, reduceEvents, validateEvent} from '../lib/course/record-engine.ts';
import {createLearningSync} from '../lib/course/sync.ts';
import {reconcileStudySession, startStudySession} from '../lib/course/study-session.ts';
import {serverCatalog} from '../lib/course/server-catalog.ts';
import type {LearningEvent} from '../lib/course/types.ts';

register('./fixtures/jsx-loader.mjs', import.meta.url, {data: {lessonInteractions: true}});
const {ArchivedAttempt} = await import('../app/components/EditionHistory.tsx');
const {WorkRecord} = await import('../app/components/StudyStudio.tsx');
const editions: ChapterEditions = JSON.parse(readFileSync(new URL('../content/deep/editions.json', import.meta.url), 'utf8'));
const at = '2026-11-28T12:00:00.000Z';
const chapter = deepChapterMap.get('G.B2.01')!;
const item = chapter.exercises.find(e => e.id === 'G.B2.01.control.02')!;
const assignment = deepChapterMap.get('G.B2.26')!;

function event(id: string, payload: LearningEvent['payload']): LearningEvent {
  return {id, type: 'study', at, payload};
}

const old = event('old', {
  chapterId: chapter.id, action: 'attempt', exerciseId: item.id,
  answer: 'depuseseși', status: 'correct', rules: 4,
});
const work = event('work', {
  chapterId: assignment.id, action: 'writing', scenario: 'transfer', answer: 'Competențe digitale',
});
const feedback = event('teacher', {
  chapterId: assignment.id, action: 'feedback', targetId: work.id,
  evaluation: {source: 'teacher-reported', scores: {task: 2, organisation: 3, range: 1, accuracy: 4}, comment: 'Bine.'},
});

test('the previous review pairs the saved grade with the original prompt, context, answer and explanation', () => {
  const receipt = reduceEvents([old], catalog).study[0];
  const review = attemptReview(item, receipt, editions);
  assert.equal(review.note, previousEditionNote);
  assert.deepEqual(review.result, {status: 'correct', canonical: 'depuseseși'});
  const view = ArchivedAttempt({item, receipt});
  const html = renderToStaticMarkup(view.props.children(editions));
  for (const fragment of [previousEditionNote, 'a depune', 'depusesem', 'Твой ответ — depuseseși', 'Верно', review.exercise.explanation]) {
    assert.ok(html.includes(fragment), fragment);
  }
  assert.ok(!html.includes('citiserăm') && !html.includes(item.explanation));

  const live = validateEvent(event('new', {...old.payload, answer: 'citiseși'}), catalog, emptySnapshot());
  const current = attemptReview(item, reduceEvents([live], catalog).study[0], editions);
  assert.equal(current.exercise, item);
  assert.match(current.exercise.prompt, /citiserăm/);
  assert.equal(current.note, undefined);
  assert.equal(current.result.status, 'correct');
});

test('import preserves old and unversioned grades, while live sync ignores spoofed rules, grades and editions', async () => {
  const store = new MemoryLearningStore();
  const server = serverCatalog();
  const noRules = event('early', {...old.payload, rules: undefined});
  const fresh = event('fresh', {...old.payload, rules: GRADING_RULES});
  const draft = event('draft', {...work.payload, action: 'draft', skill: 'writing'});
  await importEvents(store, 'user', server, [old, noRules, fresh, work, feedback, draft], at);
  const study = (await getStateV2(store, 'user', server)).envelope.state.study;
  assert.deepEqual(study.slice(0, 3).map(e => [e.status, e.rules]), [
    ['correct', 4], ['correct', undefined], ['incorrect', GRADING_RULES],
  ]);
  assert.equal(Object.hasOwn(study[1], 'rules'), false);
  assert.equal(Object.hasOwn(study[3], 'edition'), false);
  assert.equal(writingDraft(assignment, study, 'transfer'), undefined);
  const live = await postEventsV2(store, 'user', server, {baseRevision: 6, events: [
    event('again', old.payload), event('write', {...work.payload, edition: 1}),
    event('speak', {...work.payload, action: 'speaking', edition: 99}),
    event('edit', {...draft.payload, edition: 1}),
  ]}, at);
  const payloads = live.accepted.map(row => row.payload);
  assert.equal(payloads[0].status, 'incorrect');
  assert.equal(payloads[0].rules, GRADING_RULES);
  assert.deepEqual(payloads.slice(1).map(p => p.edition), [2, 2, 2]);
  const all = (await getStateV2(store, 'user', server)).envelope.state.study;
  assert.equal(writingDraft(assignment, all, 'transfer')?.id, 'edit');
});

test('replay keeps the old work and teacher rubric byte-identical and current work uses the new rubric', () => {
  const live = validateEvent(event('work', {...work.payload, edition: 1}), catalog, emptySnapshot());
  assert.equal(live.payload.edition, 2);
  assert.deepEqual(validateEvent(live, catalog, emptySnapshot(), true), live);
  const original = structuredClone(live);
  delete original.payload.edition;
  const teacher = validateEvent(feedback, catalog, reduceEvents([original], catalog));
  const history = [original, teacher];
  const snapshot = reduceEvents(history, catalog);
  const replayed = history.map(e => validateEvent(e, catalog, snapshot, true));
  assert.equal(JSON.stringify(replayed), JSON.stringify(history));
  assert.equal(JSON.stringify(reduceEvents(replayed, catalog)), JSON.stringify(snapshot));

  function render(submission: LearningEvent) {
    const snapshot = reduceEvents([submission, teacher], catalog);
    return renderToStaticMarkup(WorkRecord({chapter: assignment, work: snapshot.study[0], learning: {snapshot} as Learning, editions}));
  }
  const earlier = render(original);
  for (const phrase of ['competențe digitale', 'Două direcții pentru educația digitală', 'Organizare · 3/4', 'Revizie · 4/4', 'Cititorul poate urmări']) {
    assert.ok(earlier.includes(phrase), phrase);
  }
  assert.doesNotMatch(earlier, /Решение для Аны|Границы вывода/);
  const latest = render(live);
  assert.match(latest, /Решение для Аны · 3\/4/);
  assert.match(latest, /Границы вывода · 4\/4/);
  assert.doesNotMatch(latest, /Organizare|competențe digitale/);

  const speech = {...snapshot.study[0], action: 'speaking' as const, skill: 'speaking' as const};
  assert.notEqual(workTask(assignment, speech, editions)?.prompt, assignment.speaking.prompt);
  assert.equal(workTask(assignment, {...speech, edition: 2}, editions), assignment.speaking);
});

test('v1 restores through the import endpoint and refreshes the saved grade', async () => {
  let confirmed: LearningEvent[] = [];
  const sync = createLearningSync({
    load: async () => confirmed,
    save: async () => assert.fail('restore cannot use a live POST'),
    importBatch: async batch => {confirmed = batch;},
  }, catalog);
  await sync.restore([old, work, feedback]);
  const {study} = sync.getState().snapshot;
  assert.equal(study[0].rules, 4);
  assert.equal(study[0].status, 'correct');
  assert.equal(Object.hasOwn(study[1], 'edition'), false);
  assert.equal(study[2].targetId, work.id);
});

test('a short session cannot recover an interrupted send from the same answer to the previous task', () => {
  const chapters = [{...chapter, exercises: chapter.exercises.filter(e => e.id === 'G.B2.01.practice.11')}];
  const exerciseId = chapters[0].exercises[0].id;
  const round = startStudySession({id: chapter.id + '~5', source: chapter.id, size: 5}, [], null, {chapters, now: Date.parse(at) - 1})!;
  const live = validateEvent(event('same', {...old.payload, exerciseId}), catalog, emptySnapshot());
  const receipt = reduceEvents([live], catalog).study[0];
  const interrupted = {...round, draft: receipt.answer!};
  assert.equal(reconcileStudySession(interrupted, [{...receipt, rules: 4}], chapters).attempts.length, 0);
  assert.equal(reconcileStudySession(interrupted, [receipt], chapters).attempts.length, 1);
});

test('practice drops obsolete active and parked inputs with a notice and restores current inputs', () => {
  const route = chapter.id + '~practice';
  const draft = readPracticeDraft(null, route, chapter, 'practice', []);
  const id = 'G.B2.01.practice.11';
  const key = 'romana-deep-practice:' + draft.version + ':test:' + route;
  const entries = new Map<string, string>();
  const sessionStorage = {getItem: (id: string) => entries.get(id), setItem: (id: string, text: string) => entries.set(id, text)};
  Object.defineProperty(globalThis, 'window', {configurable: true, value: {sessionStorage}});
  try {
    entries.set(key, JSON.stringify({...draft, answer: 'old', index: draft.ids.indexOf(id),
      inputs: [{id, mode: 'practice', answer: 'earlier', help: true, wordHelp: false, archived: true}]}));
    const restored = readPracticeDraft('test', route, chapter, 'practice', []);
    assert.equal(restored.answer, '');
    assert.equal(restored.inputs?.length, 0);
    assert.equal(restored.droppedDraft, true);
    savePracticeDraft('test', route, {...restored, answer: 'current'});
    const fresh = readPracticeDraft('test', route, chapter, 'practice', []);
    assert.equal(fresh.answer, 'current');
    assert.equal(fresh.droppedDraft, undefined);
  } finally {
    Reflect.deleteProperty(globalThis, 'window');
  }
});
