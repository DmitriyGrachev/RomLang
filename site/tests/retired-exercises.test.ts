import assert from 'node:assert/strict';
import test from 'node:test';
import {register} from 'node:module';
import type {DeepChapter, DeepExercise, StudyEvidence} from '../lib/course/deep-types.ts';
import type {LearningEvent} from '../lib/course/types.ts';

// Isolated module graph. Simulate a withdrawal even before the authored list is integrated.
const loader = `
  export async function resolve(name, context, next) {
    if (!name.endsWith('/retired-ids.ts')) return next(name, context);
    return {shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent('export const retiredIds = new Set(["old","closed","reserve"])')};
  }`;
register('data:text/javascript,' + encodeURIComponent(loader));
const {deepChapterMap} = await import('../lib/course/deep.ts');
const {DEEP_VERSION} = await import('../lib/course/deep-grading.ts');
const {isRetiredExercise} = await import('../lib/course/learner-path.ts');
const {controlSeries, retentionAccess, retentionSeries, objectiveProgress} = await import('../lib/course/deep-progress.ts');
const {chapterPracticeProgress} = await import('../lib/course/practice-progress.ts');
const {practiceItems, readPracticeDraft, savePracticeDraft} = await import('../lib/course/practice-draft.ts');
const {startStudySession, restoreStudySession, selectStudyMistakes} = await import('../lib/course/study-session-core.ts');
const {buildLessonSteps} = await import('../lib/course/lesson-steps.ts');
const {emptyLessonDraft, emptyLessonSession, readLessonSession, saveLessonSession, lessonCursor,
  lessonResults, reconcileLessonSession, shouldKeepLessonCheckpoint} = await import('../lib/course/lesson-session.ts');
const {validateEvent} = await import('../lib/course/record-engine.ts');
const {emptySnapshot, reduceEvents, withGradingData} = await import('../lib/course/records.ts');
const {objectiveSource} = await import('../lib/course/review-queue.ts');
const {GRADING_RULES} = await import('../lib/course/grading-rules.ts');
const {effectiveAttempts, familiarWait} = await import('../lib/course/retention-schedule.ts');

const source = deepChapterMap.get('G.A0.01')!;
const chapterId = source.id;
const objectiveId = source.objectives[0].id;
const time = Date.parse('2026-03-01T10:00:00Z');
const at = new Date(time).toISOString();
function task(id: string, mode: DeepExercise['mode'], extra: Partial<DeepExercise> = {}): DeepExercise {
  return {id, mode, objectiveId, familyId: id, kind: 'gap', prompt: id, answers: ['bun'], hint: '', explanation: '', ...extra};
}
const old = task('old', 'practice');
const keep = task('keep', 'practice');
const added = task('added', 'practice', {sinceSchedulePolicy: 5, practiceRevision: 2});
const closed = task('closed', 'control');
const live = task('live', 'control');
const reserve = task('reserve', 'retention', {recovery: true});
const replacement = task('replacement', 'retention', {sinceSchedulePolicy: 5, recovery: true});
const chapter: DeepChapter = {...source, objectives: source.objectives.slice(0, 1), sections: source.sections.slice(0, 1),
  exercises: [old, keep, closed, live, reserve, added, replacement]};
const studyChapters = new Map([[chapterId, chapter]]);
const catalog = withGradingData({studyChapters, exercises: new Map(), lessonIds: new Set<string>(),
  wordIds: new Set<string>(), missions: new Map(), lessonExercises: new Map()});

function attempt(item: DeepExercise, policy?: number): LearningEvent {
  return {type: 'study', at, id: item.id, payload: {chapterId, chapterVersion: DEEP_VERSION, action: 'attempt',
    exerciseId: item.id, objectiveId, familyId: item.familyId, mode: item.mode, answer: 'bun', status: 'incorrect', assisted: false, novel: true, rules: GRADING_RULES,
    ...(policy !== undefined && {schedulePolicy: policy})}};
}

test('replay keeps grades and policy, import regrades, live and offline attempts on closed IDs are training', () => {
  for (const policy of [undefined, 1, 2, 3, 4, 5]) {
    const raw = attempt(closed, policy);
    const replay = validateEvent(raw, catalog, emptySnapshot(), true).payload;
    assert.equal(replay.status, 'incorrect');
    assert.equal(replay.schedulePolicy, policy);
    assert.equal(replay.intent, undefined);
    const imported = validateEvent(raw, catalog, emptySnapshot(), 'import').payload;
    assert.equal(imported.status, 'correct');
    assert.equal(imported.schedulePolicy, policy && policy >= 2 ? policy : 5);
    assert.equal(imported.intent, policy && policy >= 2 && policy < 5 ? undefined : 'training');
    for (const context of [false, 'receipt'] as const) {
      const current = validateEvent(raw, catalog, emptySnapshot(), context).payload;
      assert.equal(current.schedulePolicy, 5);
      assert.equal(current.intent, 'training');
    }
    const early = validateEvent(attempt(replacement, policy), catalog, emptySnapshot(), 'import');
    assert.equal(early.payload.schedulePolicy, 5);
  }
  assert.throws(() => validateEvent(attempt(closed, 6), catalog, emptySnapshot(), true));
});

test('reimporting unversioned and policy 2–4 answers regrades once and never duplicates a closed ID', async () => {
  const {importEvents} = await import('../lib/course/learning-io.ts');
  const {MemoryLearningStore} = await import('../lib/course/learning-store.ts');
  const {getStateV2} = await import('../lib/course/learning-sync-v2.ts');
  const store = new MemoryLearningStore();
  const events = [undefined, 2, 3, 4].map((policy, index) => {
    const event = attempt(closed, policy);
    if (!policy) delete event.payload.rules;
    return {...event, id: 'import.' + index};
  });
  assert.equal((await importEvents(store, 'user', catalog, events, at)).accepted, 4);
  assert.equal((await importEvents(store, 'user', catalog, events, at)).skipped, 4);
  const study = (await getStateV2(store, 'user', catalog)).envelope.state.study;
  assert.deepEqual(study.map(e => e.schedulePolicy), [4, 2, 3, 4]);
  assert.ok(study.every(e => e.status === 'correct'));
  // Only actual imports without either stamp can restore published evidence.
  assert.equal(study[0].intent, undefined);
  const oldQueued = validateEvent(events[0], catalog, emptySnapshot(), 'receipt');
  assert.equal(oldQueued.payload.intent, 'training');
});

test('an unstamped published series stays complete after import, export and another import', () => {
  const events = [old, keep, closed].map(item => {
    const raw = attempt(item);
    delete raw.payload.rules;
    raw.payload.courseVersion = '17';
    return raw;
  });
  const restore = (events: LearningEvent[]) => events.map(raw => validateEvent(raw, catalog, emptySnapshot(), 'import'));
  const imported = restore(events);
  for (const receipts of [imported, restore(JSON.parse(JSON.stringify(imported)))]) {
    const history = reduceEvents(receipts, catalog).study;
    assert.deepEqual(history.map(e => e.schedulePolicy), [4, 4, 4]);
    assert.deepEqual(history.map(e => e.intent), [undefined, undefined, undefined]);
    assert.deepEqual(chapterPracticeProgress(chapter, history, DEEP_VERSION),
      {practiceComplete: true, practiceAnswered: 2, practiceTotal: 2});
  }
  for (const context of [false, 'receipt'] as const) {
    const late = validateEvent(events[0], catalog, emptySnapshot(), context);
    assert.deepEqual([late.payload.schedulePolicy, late.payload.intent], [5, 'training']);
  }
});

test('each control uses its own delayed pool, including gaps and overlapping members of one family', () => {
  const hint = {chapterId, chapterVersion: DEEP_VERSION, action: 'help', targetId: 'other', id: 'help',
    assisted: true, skill: 'grammar', at} as const;
  const checks: StudyEvidence[] = [2, 3, 4, 5].map(schedulePolicy => ({...hint, action: 'attempt',
    id: 'check' + schedulePolicy, objectiveId, familyId: live.id, exerciseId: live.id, mode: 'control', schedulePolicy}));
  const dates = (...items: DeepExercise[]) => [...effectiveAttempts([hint, ...checks],
    new Map([['other', 'other']]), new Map([[objectiveId, [task('other', 'retention'), ...items]]])).delayedAt.values()];
  const cool = time + familiarWait;
  assert.deepEqual(dates({...reserve, sinceSchedulePolicy: 4}), [cool, cool, -Infinity, cool]);
  assert.deepEqual(dates(reserve, {...replacement, familyId: reserve.id}), [-Infinity, -Infinity, -Infinity, -Infinity]);
  assert.deepEqual(dates(replacement), [cool, cool, cool, -Infinity]);
  assert.deepEqual(dates({...reserve, sinceSchedulePolicy: 3}, replacement), [cool, -Infinity, -Infinity, -Infinity]);
});

test('only active tasks reach practice, checks, queue, mistakes and restored drafts', () => {
  const study = reduceEvents([attempt(closed, 4), attempt(old, 4)], catalog).study;
  assert.equal(objectiveProgress(chapter, study)[0].evidence[0].id, closed.id);
  assert.deepEqual(selectStudyMistakes(study, [chapter]), []);
  assert.deepEqual(controlSeries(chapter, study), [live]);
  assert.equal(retentionAccess(chapter, closed, [], time).role, 'training');
  assert.deepEqual(practiceItems(chapter, 'retention', [], objectiveId, time), [keep, added]);
  const route = chapterId + '~control~' + objectiveId;
  savePracticeDraft(null, route, {version: DEEP_VERSION, ids: [closed.id, live.id], mode: 'control', index: 0,
    receipt: '', answer: 'старый', help: true, wordHelp: true});
  const resumed = readPracticeDraft(null, route, chapter, 'control', study, objectiveId, time);
  assert.deepEqual(resumed.ids, [live.id]);
  assert.equal(resumed.answer, '');
  assert.equal(resumed.help, false);
  assert.equal(resumed.inputs?.[0].answer, 'старый');
  assert.equal(objectiveSource.items({...emptySnapshot(), study}, time, catalog)[0].exerciseId, live.id);
  const correct = reduceEvents([{...attempt(live, 4), payload: {...attempt(live, 4).payload, status: 'correct'}}], catalog);
  assert.deepEqual(retentionSeries(chapter, correct.study, time + 86400000), [replacement]);
  const complete = reduceEvents([attempt(keep, 4), attempt(old, 4)], catalog).study;
  assert.equal(chapterPracticeProgress(chapter, complete, DEEP_VERSION).practiceComplete, true);
  assert.deepEqual(chapterPracticeProgress(chapter, study, DEEP_VERSION),
    {practiceAnswered: 0, practiceTotal: 2, practiceComplete: false});
});

test('restoring an old short round keeps the input with its question and validates the new content key', () => {
  const scope = 'a'.repeat(64);
  const options = {chapters: [chapter], now: time};
  const route = {source: chapterId, id: chapterId + '~5', size: 5 as const};
  const fresh = startStudySession(route, [], scope, options)!;
  assert.deepEqual(fresh.items.map(item => item.exerciseId), [keep.id, added.id]);
  const text = JSON.stringify([old, keep].map(item => [chapterId, item]));
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  const saved = {...fresh, items: [old, keep].map(item => ({chapterId, exerciseId: item.id})),
    contentKey: (hash >>> 0).toString(16), draft: 'старый', hintOpen: true};
  const next = restoreStudySession(saved, scope, [], options)!;
  assert.equal(next.draft, '');
  assert.equal(next.hintOpen, false);
  assert.equal(next.items[0].exerciseId, keep.id);
  assert.deepEqual(restoreStudySession(next, scope, [], options), next);
  const history = reduceEvents([attempt(old, 4)], catalog).study;
  const answered = {...saved, acknowledged: 1, attempts: [{...saved.items[0], eventId: old.id, pass: 'first'}], draft: 'acum'};
  const resumed = restoreStudySession(answered, scope, history, options)!;
  assert.equal(resumed.draft, 'acum');
  assert.equal(resumed.hintOpen, true);
  assert.equal(resumed.acknowledged, 0);
});

test('physical checkpoints preserve hidden answers, questions and repairs, including an ancestor and a completed summary', () => {
  const base = buildLessonSteps(chapter, []);
  const prefix = base.slice(0, -1);
  assert.deepEqual(prefix.map(step => step.id), [chapterId + ':section:0', old.id, keep.id]);
  const key = {current: 'latest', previous: 'earlier', oldSteps: prefix.length,
    ancestor: {current: 'earlier', previous: 'first', oldSteps: prefix.length}};
  const draft = {...emptyLessonDraft, answer: 'încă', hint: true, report: 'Почему?'};
  const repair = keep.id + ':repair';
  const original = {...emptyLessonSession, index: 1, drafts: {old: draft, [repair]: draft},
    receipts: {old: 'old', keep: 'keep'}, repairIds: [old.id, keep.id]};
  const read = () => readLessonSession(null, key, base, chapterId)!;
  const study = reduceEvents([attempt(old, 4), attempt(keep, 4)], catalog).study;
  const journal = {chapterId, history: new Map(study.map(e => [e.id, e])), conflicts: new Map(),
    hasPending: true, pendingEventIds: new Set([old.id])};
  saveLessonSession(null, 'first', original);
  const after = read();
  assert.equal(after.index, 2);
  assert.equal(after.drafts.keep, undefined);
  assert.equal(lessonCursor(base, after, after.index - 1, -1), 0);
  assert.equal(reconcileLessonSession(base, after, journal).session.drafts.old.report, 'Почему?');
  saveLessonSession(null, 'first', {...original, index: 3, revisitId: old.id});
  const run = reconcileLessonSession(base, read(), journal);
  assert.equal(run.session.revisitId, undefined);
  assert.equal(run.steps[run.session.index].id, repair);
  assert.equal(run.session.drafts[repair].hint, true);
  assert.equal(lessonResults(base, run.attempts, new Set()).total, 1);
  assert.equal(isRetiredExercise(old.id, 4), false);
  saveLessonSession(null, key, run.session);
  assert.deepEqual(read(), JSON.parse(JSON.stringify(run.session)));
  const previousSummary = {...original, index: prefix.length, repairIds: [], drafts: {old: draft}};
  saveLessonSession(null, 'first-summary', previousSummary);
  const completed = readLessonSession(null, {...key, current: 'latest-summary', previous: 'first-summary', ancestor: undefined}, base, chapterId)!;
  const completeHistory = study.map(e => ({...e, status: 'correct' as const}));
  const finished = reconcileLessonSession(base, completed, {...journal, history: new Map(completeHistory.map(e => [e.id, e]))});
  assert.equal(finished.session.index, finished.steps.length);
  assert.equal(finished.session.revisitId, undefined);
  const summary = {...run.session, index: run.steps.length, receipts: {...run.session.receipts, [repair]: 'fixed'}};
  saveLessonSession(null, key, summary);
  const result = reconcileLessonSession(base, read(), journal);
  assert.equal(result.session.revisitId, undefined);
  assert.equal(result.session.index, result.steps.length);
  assert.equal(shouldKeepLessonCheckpoint(result.steps, result.session, result), true);
  saveLessonSession(null, 'v1', {index: 1, receipts: {}, repairIds: [], draft} as unknown as typeof original);
  const restored = readLessonSession(null, 'v1', base, chapterId)!;
  assert.equal(restored.drafts[old.id].answer, draft.answer);
  assert.equal(restored.index, 2);
});

for (const mixed of [false, true]) test('1000 saved events preserve ' + (mixed ? 'policies 2–4' : 'unstamped v17 receipts'), async () => {
  const {dailyStudyActivity} = await import('../lib/course/daily-study.ts');
  const before = {...chapter, exercises: chapter.exercises.filter(x => x.sinceSchedulePolicy !== 5)};
  const original = {...catalog, studyChapters: new Map([[chapterId, before]])};
  const events: LearningEvent[] = [];
  for (let i = 0; i < 100; i++) {
    const event = (offset: number, payload: LearningEvent['payload']): LearningEvent => ({
      type: 'study', at: new Date(time + (i * 3 + offset - 300) * 86400000).toISOString(),
      id: 'stored.' + events.length, payload: {chapterId, chapterVersion: DEEP_VERSION, ...payload},
    });
    const answer = (item: DeepExercise, day: number) => {
      const {payload} = attempt(item, mixed ? 2 + i % 3 : undefined);
      delete payload.rules;
      return event(day, {...payload, courseVersion: '17', status: 'correct', canonical: 'bun', ...(mixed && {explicitHelp: false})});
    };
    events.push(event(0, {action: 'read'}));
    events.push(answer(old, 0));
    events.push(answer(closed, 0));
    events.push(answer(live, 0));
    events.push(answer(reserve, 1));
    events.push({...events.at(-1)!});
    events.push(event(0.5, {action: 'help', targetId: reserve.id}));
    events.push(event(2, {action: 'writing', answer: 'Bună ziua!'}));
    const retry = answer(live, 2);
    if (mixed) retry.payload.intent = 'training';
    events.push(retry);
    events.push({...event(2, {}), type: 'wordReview', payload: {wordId: 'test', mode: 'recognition', recalled: true}});
  }
  assert.equal(events.length, 1000);
  function replay(data: typeof catalog) {
    const bank = {...data, wordIds: new Set(['test'])};
    const receipts = events.map(raw => {
      const receipt = validateEvent(raw, bank, emptySnapshot(), true);
      // The first expansion makes the original implicit revision 1 explicit.
      if (receipt.payload.mode === 'practice') receipt.payload.practiceRevision ??= 1;
      return receipt;
    });
    return reduceEvents(receipts, bank);
  }
  assert.deepEqual(reduceEvents(events, original), reduceEvents(events, catalog));
  const prior = replay(original);
  const current = replay(catalog);
  assert.equal(current.events.length, 900);
  assert.equal(current.study.filter(item => item.action === 'writing').length, 100);
  assert.equal(Object.keys(current.wordReviews).length, 1);
  assert.deepEqual(current, prior);
  const now = new Date(time);
  assert.deepEqual(dailyStudyActivity(current, now), dailyStudyActivity(prior, now));
  assert.deepEqual(objectiveProgress(chapter, current.study), objectiveProgress(before, prior.study));
});
