import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {register} from 'node:module';
import test from 'node:test';
import {renderToStaticMarkup} from 'react-dom/server';
import type {Learning} from '../app/components/useLearning';
import {communicationChapters} from './fixtures/communication-chapters.ts';
import {catalog} from '../lib/course/data.ts';
import {gradeDeepAnswer} from '../lib/course/deep-grading.ts';
import {objectiveProgress} from '../lib/course/deep-progress.ts';
import {addRecoveryChecks} from '../lib/course/deep-recovery.ts';
import type {DeepChapter, StudyEvidence} from '../lib/course/deep-types.ts';
import {deepChapterMap} from '../lib/course/deep.ts';
import {attemptReview, importAnswerKey, previousEditionNote, workTask, writingDraft, type ChapterEditions} from '../lib/course/editions.ts';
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

import {mount} from './fixtures/lesson-hook-harness.mjs';

register('./fixtures/jsx-loader.mjs', import.meta.url, {data: {lessonInteractions: true}});
const {ArchivedAttempt} = await import('../app/components/EditionHistory.tsx');
const {WorkRecord, WritingPortfolio} = await import('../app/components/StudyStudio.tsx');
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

for (const [revision, rules] of [['6476988', undefined], ['fb2326e', 4]] as const) {
  test(`history and server keys match every exercise at ${revision}, including recovery`, t => {
    const cwd = new URL('../', import.meta.url);
    try {
      execFileSync('git', ['cat-file', '-e', revision + '^{commit}'], {cwd, stdio: 'ignore'});
    } catch {
      return t.skip(`Git history unavailable for ${revision}`);
    }
    const read = (file: string) => JSON.parse(execFileSync('git', ['show', revision + ':site/content/deep/' + file + '.json'],
      {cwd, encoding: 'utf8', maxBuffer: 32 << 20}));
    const recovery = read('recovery');
    let checked = 0;
    for (const level of ['A0', 'A1', 'A2', 'B1', 'B2']) {
      for (const raw of read(level) as DeepChapter[]) {
        const original = addRecoveryChecks(raw, recovery);
        const current = deepChapterMap.get(raw.id)!;
        const server = serverCatalog().studyChapters.get(raw.id)!;
        for (const previous of original.exercises) {
          const id = previous.id;
          const item = current.exercises.find(e => e.id === id)!;
          const receipt = {chapterId: raw.id, exerciseId: id, rules, answer: previous.answers[0]} as StudyEvidence;
          const {exercise} = attemptReview(item, receipt, editions);
          for (const field of ['prompt', 'context', 'choices', 'translation', 'answers', 'kind', 'caseSensitive',
            'punctuationSensitive', 'acceptMissingMarks', 'explanation', 'hint'] as const) {
            assert.deepEqual(exercise[field], previous[field], id + ' ' + field);
          }
          const serverKey = importAnswerKey(server, server.exercises.find(e => e.id === id)!, rules);
          assert.ok(serverKey, id);
          for (const field of ['answers', 'kind', 'caseSensitive', 'punctuationSensitive', 'acceptMissingMarks'] as const) {
            assert.deepEqual(serverKey[field], previous[field], id + ' ' + field);
          }
          if (previous.kind === 'explain') {
            assert.equal(gradeDeepAnswer('explanation', exercise).status, 'pending', id);
          } else {
            assert.ok(previous.answers.some(answer => gradeDeepAnswer(answer, exercise).status === 'correct'), id);
          }
          checked++;
        }
      }
    }
    assert.equal(checked, 3686);
  });
}

for (const chapterId of ['G.A2.29', 'G.B1.29', 'G.B2.33', 'G.B2.34', 'G.A2.30', 'G.B1.30', 'G.B2.35', ...communicationChapters.keys()])
test(`${chapterId} was added after both snapshots and has no published work or valid historical keys`, () => {
  const chapter = deepChapterMap.get(chapterId)!;
  const server = serverCatalog().studyChapters.get(chapterId)!;
  for (const suffix of ['writing.main', 'writing.transfer', 'speaking']) {
    const id = chapterId + '.' + suffix;
    if (editions.productive[id]) {
      assert.ok(suffix === 'speaking' || chapter.level === 'A1' || chapter.level === 'A2');
      assert.equal(editions.productive[id].published, undefined);
      assert.equal(editions.productive[id].edition, editions.productive[id].previous ? 3 : 2);
      assert.ok(editions.productive[id].base);
      continue;
    }
    assert.equal(editions.productive[id], undefined);
    assert.equal(chapter.editionIndex?.[id], undefined);
  }
  for (const exercise of chapter.exercises) {
    const exerciseId = exercise.id;
    // The wording shared by all earlier rules is archived once. It is not one of the two snapshots.
    const {before13, before14, ...entry} = editions.exercises[exerciseId];
    if (before14?.answers) assert.ok(before14.answers.every(answer => exercise.answers.includes(answer)), exerciseId);
    if (before13) assert.ok(before13.answers.every(answer => exercise.answers.includes(answer)), exerciseId);
    if (chapter.level === 'A1' && entry.before9) {
      const {before7, before9, ...early} = entry;
      assert.deepEqual(early, {published: null, base: null}, exerciseId);
      assert.ok(before7);
      assert.deepEqual(before7.answers, before14?.answers ?? exercise.answers, exerciseId);
      assert.deepEqual({prompt: before7.prompt, hint: before7.hint, explanation: before7.explanation}, before9);
    } else if (chapter.level === 'A2' && entry.before11) {
      assert.deepEqual(entry, {published: null, base: null, before11: entry.before11}, exerciseId);
    } else {
      assert.deepEqual(entry, {published: null, base: null}, exerciseId);
    }
    for (const rules of [undefined, 2, 3, 4]) {
      assert.equal(importAnswerKey(chapter, exercise, rules), null, exerciseId);
      assert.equal(importAnswerKey(server, exercise, rules), null, exerciseId);
      const attempt = event('old-rules', {
        chapterId, exerciseId, action: 'attempt', answer: exercise.answers[0], rules, status: 'correct',
      });
      assert.equal(validateEvent(attempt, serverCatalog(), emptySnapshot(), 'import').payload.status, 'pending', exerciseId);
    }
    assert.equal(importAnswerKey(server, exercise, GRADING_RULES), exercise);
    if (chapter.sinceSchedulePolicy === 4) {
      const stale = event('stale', {
        chapterId, exerciseId, action: 'attempt', answer: exercise.answers[0], rules: GRADING_RULES, schedulePolicy: 3,
      });
      // Policy 3 predates this chapter. Import must fall back to today's
      // pool, while an actual policy-4 receipt keeps its original pool.
      assert.equal(validateEvent(stale, serverCatalog(), emptySnapshot(), 'import').payload.schedulePolicy, 5, exerciseId);
      const prior = event('prior', {...stale.payload, rules: 6, schedulePolicy: 4});
      const imported = validateEvent(prior, serverCatalog(), emptySnapshot(), 'import');
      assert.equal(imported.payload.schedulePolicy, 4, exerciseId);
      assert.equal(imported.payload.rules, 6, exerciseId);
      assert.equal(validateEvent(imported, serverCatalog(), emptySnapshot(), true).payload.schedulePolicy, 4, exerciseId);
      assert.equal(validateEvent(prior, serverCatalog(), emptySnapshot(), 'receipt').payload.schedulePolicy, 5, exerciseId);
    }
  }
});

test('A1.22 keeps the published Ana question, base gap and current gap separate without git', () => {
  const chapterId = 'G.A1.22';
  const exerciseId = chapterId + '.control.04';
  const exercise = deepChapterMap.get(chapterId)!.exercises.find(e => e.id === exerciseId)!;
  function check(answer: string, rules?: number) {
    const raw = event('apples', {chapterId, exerciseId, action: 'attempt', answer, rules, status: 'incorrect', canonical: 'wrong'});
    const saved = validateEvent(raw, serverCatalog(), emptySnapshot(), 'import');
    const receipt = reduceEvents([saved], catalog).study[0];
    assert.equal(receipt.rules, rules);
    return attemptReview(exercise, receipt, editions);
  }
  const published = check('Ana');
  assert.equal(published.exercise.prompt, '«Ana: Îmi plac merele». Кому нравятся яблоки?');
  assert.deepEqual(published.exercise.choices, ['Irina', 'Ana', 'Paul']);
  assert.deepEqual(published.result, {status: 'correct', canonical: 'Ana'});
  assert.equal(check('ana').result.status, 'incorrect');
  for (const rules of [2, 3, 4]) {
    const base = check('Îmi', rules);
    assert.match(base.exercise.prompt, /___ plac merele/);
    assert.deepEqual(base.result, {status: 'correct', canonical: 'Îmi'});
    assert.equal(check('Ana', rules).result.status, 'incorrect');
  }
  for (const rules of [5, 6, 7, 8]) {
    const reviewed = check('Îmi', rules);
    assert.deepEqual(reviewed.exercise.answers, exercise.answers);
    assert.deepEqual(reviewed.result, {status: 'correct', canonical: 'Îmi'});
    assert.equal(reviewed.exercise.prompt, editions.exercises[exerciseId].before9?.prompt ?? exercise.prompt);
  }
  assert.equal(check('Îmi', GRADING_RULES).exercise, exercise);
});

test('import cannot earn control or retention credit for carte under any edition', async () => {
  for (const rules of [undefined, 4, 5]) {
    const store = new MemoryLearningStore();
    const events = ['control.02', 'retention.04'].map((suffix, index) => ({
      ...event(suffix, {...old.payload, exerciseId: chapter.id + '.' + suffix, rules, answer: 'carte', canonical: 'carte'}),
      at: index ? '2026-12-05T12:00:00.000Z' : at,
    }));
    await importEvents(store, 'user', serverCatalog(), events, events[1].at);
    const study = (await getStateV2(store, 'user', serverCatalog())).envelope.state.study;
    assert.equal(study.length, 2);
    for (const receipt of study) {
      assert.equal(receipt.rules, rules);
      assert.equal(receipt.status, 'incorrect');
      assert.equal(receipt.canonical, undefined);
    }
    const progress = objectiveProgress(chapter, study).find(goal => goal.id === item.objectiveId)!;
    assert.equal(progress.independent, false);
    assert.equal(progress.retained, false);
  }
});

test('an unidentified edition stays pending even if the answer matches the current key', () => {
  const server = serverCatalog();
  const current = server.studyChapters.get(chapter.id)!;
  const absent = {...current, editionIndex: {[item.id]: {published: null}}};
  for (const rules of [null, 0, 1, '4', 2.5, undefined]) {
    const raw = event('unknown', {...old.payload, rules, answer: item.answers[0], canonical: 'forged'});
    const source = rules === undefined ? {...server, studyChapters: new Map([[chapter.id, absent]])} : server;
    const saved = validateEvent(raw, source, emptySnapshot(), 'import');
    assert.equal(saved.payload.status, 'pending');
    assert.equal(saved.payload.rules, rules);
    assert.equal(saved.payload.canonical, undefined);
    assert.equal(reduceEvents([saved], catalog).study[0].status, 'pending');
  }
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

test('import checks old and unversioned answers, while live sync ignores spoofed rules, grades and editions', async () => {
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
  assert.deepEqual(payloads.slice(1).map(p => p.edition), [2, 3, 2]);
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
  assert.equal(workTask(assignment, {...speech, edition: 2}, editions), editions.productive[assignment.id + '.speaking'].previous);
  assert.equal(workTask(assignment, {...speech, edition: 3}, editions), assignment.speaking);
});

test('B2.25 dates separate unstamped works, drafts and help, and explicit stamps win', () => {
  const chapterId = 'G.B2.25';
  const chapter = deepChapterMap.get(chapterId)!;
  const targetId = chapterId + '.writing.main';
  const changedAt = editions.productive[targetId].changedAt!;
  assert.equal(changedAt, '2026-12-10T09:50:59+02:00');
  const before = new Date(Date.parse(changedAt) - 1).toISOString();
  const help = {...event('help', {chapterId, action: 'help', targetId}), at: before};
  const previous = reduceEvents([help], catalog);
  for (const action of ['draft', 'writing']) {
    function imported(at: string, edition?: number) {
      const raw = {...event('essay', {chapterId, action, skill: 'writing', answer: 'Eseu', edition}), at};
      const saved = validateEvent(raw, serverCatalog(), previous, 'import');
      return reduceEvents([saved], catalog).study[0];
    }
    const published = imported(before);
    const base = imported(changedAt);
    const plan = (work: StudyEvidence) => {
      const task = workTask(chapter, work, editions)!;
      assert.ok('plan' in task);
      return task.plan[0];
    };
    assert.equal(published.assisted, true);
    assert.equal(base.assisted, false);
    assert.equal(plan(published), 'Alegeți criteriul pentru spațiul public.');
    assert.equal(plan(base), 'Scrieți o introducere cu o teză care răspunde la întrebare.');
    assert.equal(plan(imported(before, 1)), plan(base));
    assert.equal(plan(imported(before, 2)), chapter.writing.plan[0]);
  }
});

test('B2.26 help stays with its work, including live drafts and the writing checkbox', async () => {
  const server = serverCatalog();
  const chapterId = assignment.id;
  const targetId = chapterId + '.writing.transfer';
  const help = event('help', {chapterId, action: 'help', targetId});
  const store = new MemoryLearningStore();
  await importEvents(store, 'user', server, [help, work], at);
  const prior = (await getStateV2(store, 'user', server)).envelope.state.study;
  assert.equal(prior[0].edition, undefined);
  assert.equal(prior[1].assisted, true);
  const draft = {...work.payload, action: 'draft', skill: 'writing'};
  const live = await postEventsV2(store, 'user', server, {baseRevision: 2, events: [
    event('draft', draft), event('new', work.payload), event('dictionary', {...help.payload, edition: 1}),
    event('edit', draft), event('after', work.payload),
  ]}, at);
  assert.deepEqual(live.accepted.map(e => [e.payload.edition, e.payload.assisted]),
    [[2, false], [2, false], [2, true], [2, true], [2, true]]);
  const study = (await getStateV2(store, 'user', server)).envelope.state.study;
  function editor(helps: StudyEvidence[]) {
    const renderer = mount();
    const learning = {snapshot: {...emptySnapshot(), study: helps}} as Learning;
    const page = WritingPortfolio({id: chapterId + '~transfer', learning, navigate: () => {}});
    const html = renderToStaticMarkup(renderer.render(page.type, page.props));
    renderer.unmount();
    return html;
  }
  const clean = editor([prior[0]]);
  assert.doesNotMatch(clean, /Открыт словарь|type="checkbox"[^>]*(disabled|checked)/);
  assert.match(clean, /Использовал образец/);
  const assisted = editor(study.filter(e => e.action === 'help'));
  assert.match(assisted, /Открыт словарь/);
  assert.match(assisted, /type="checkbox"[^>]*disabled/);
  assert.match(assisted, /type="checkbox"[^>]*checked/);
});

test('speaking help uses the task edition for both the shared and scenario-specific targets', () => {
  const chapterId = assignment.id;
  for (const suffix of ['speaking', 'speaking.main']) {
    const help = event('help', {chapterId, action: 'help', targetId: chapterId + '.' + suffix});
    const submit = event('speak', {chapterId, action: 'speaking', answer: 'Bine.'});
    assert.equal(validateEvent(submit, catalog, reduceEvents([help], catalog)).payload.assisted, false);
    const fresh = validateEvent(help, catalog, emptySnapshot());
    assert.equal(fresh.payload.edition, 3);
    assert.equal(validateEvent(submit, catalog, reduceEvents([fresh], catalog)).payload.assisted, true);
  }
});

for (const chapterId of ['G.B2.20', 'G.B2.23']) {
  test(chapterId + ' saved speaking work shows only the reply of its own edition', () => {
    const chapter = deepChapterMap.get(chapterId)!;
    const reply = chapter.speaking.reply!;
    const speech = event('speech', {chapterId, action: 'speaking', answer: 'Încep.\n\nRăspund.'});
    function render(event: LearningEvent) {
      const snapshot = reduceEvents([event], catalog);
      return renderToStaticMarkup(WorkRecord({chapter, work: snapshot.study[0], learning: {snapshot} as Learning, editions}));
    }
    const previous = render(speech);
    const current = render(validateEvent(speech, catalog, emptySnapshot()));
    for (const line of [reply.text, reply.prompt]) {
      assert.ok(!previous.includes(line));
      assert.ok(current.includes(line));
    }
    assert.ok(current.includes('Încep.\n\nRăspund.'));
    if (chapterId === 'G.B2.23') {
      assert.match(current, /de miercuri pe marți, la ora 16/);
      assert.match(current, /логотип до полудня понедельника/);
    }
  });
}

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
