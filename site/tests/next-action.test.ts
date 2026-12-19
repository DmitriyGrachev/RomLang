import assert from 'node:assert/strict';
import test from 'node:test';
import {lessonEntryPage, replayIntent} from '../lib/course/activity.ts';
import {dailyStudyActivity, dailyStudyTarget, studyContinuation} from '../lib/course/daily-study.ts';
import {deepChapterMap, deepChapters} from '../lib/course/deep.ts';
import * as legacyEngine from '../lib/course/deep-engine.ts';
import {bucharestDay} from '../lib/course/daily-event.ts';
import {objectiveProgress, studyReviewMode} from '../lib/course/deep-progress.ts';
import type {DeepChapter, DeepExercise, StudyEvidence} from '../lib/course/deep-types.ts';
import {asLesson, checkpoints, lessons} from '../lib/course/data.ts';
import {chapterCheckTarget, chapterDisplayStatus, courseContinuation, replayEntry} from '../lib/course/next-action.ts';
import {chapterLearningState, chapterNextAction, resumableStudySession} from '../lib/course/study-navigation.ts';
import * as legacySession from '../lib/course/study-session.ts';
import * as sessionCore from '../lib/course/study-session-core.ts';

const now = Date.parse('2026-11-30T22:30:00.000Z');
const day = 86_400_000;
const accountScope = 'a'.repeat(64);
const chapter = deepChapterMap.get('G.A1.03')!;
const laterChapter = deepChapters.at(-1)!;
const projections = {
  chapters: deepChapters.map(({id, level, objectives, exercises}, index) => ({
    id, level, order: index + 1,
    objectives: objectives.map(({id, label}) => ({id, label})),
    exercises: exercises.map(({id, familyId, objectiveId, mode, practiceRevision}) =>
      ({id, familyId, objectiveId, mode, practiceRevision})),
  })),
};
const projected = (chapterId: string) => projections.chapters.find(item => item.id === chapterId)!;

function studyEvent(chapter: DeepChapter, action: StudyEvidence['action'], time: number): StudyEvidence {
  return {
    id: `${chapter.id}.${action}.${time}`, at: new Date(time).toISOString(),
    chapterId: chapter.id, chapterVersion: legacyEngine.DEEP_VERSION, action, assisted: false, skill: 'grammar',
  };
}

function receipt(chapter: DeepChapter, exercise: DeepExercise, history: StudyEvidence[], time: number, answer = exercise.answers[0]): StudyEvidence {
  const {at} = studyEvent(chapter, 'attempt', time);
  const payload = legacyEngine.validateStudyPayload({chapterId: chapter.id, action: 'attempt', exerciseId: exercise.id, answer},
    deepChapterMap, history, at);
  return {id: `${exercise.id}.${time}`, at, ...payload} as StudyEvidence;
}

type State = Parameters<typeof courseContinuation>[0];

// The existing TodayView open handler and CourseOverview's current-chapter selection.
function legacyDestination(state: State) {
  const saved = resumableStudySession(state.session ?? null, state.accountScope ?? null);
  const remembered = state.bookmark && deepChapterMap.get(state.bookmark.chapterId);
  const latestWorkAt = state.study.reduce((latest, event) =>
    event.chapterVersion === legacyEngine.DEEP_VERSION && deepChapterMap.has(event.chapterId)
      && (event.action === 'attempt' || event.action === 'read')
      ? Math.max(latest, Date.parse(event.at) || 0) : latest, 0);
  const savedChapter = saved && (deepChapterMap.get(saved.route.source) ?? deepChapterMap.get(saved.items[0]?.chapterId));
  const selected = savedChapter ?? (remembered && state.bookmark!.at >= latestWorkAt ? remembered
    : studyContinuation(deepChapters, state.study)!.chapter);
  const next = chapterNextAction(selected, state.study);
  const destination = saved ? {page: 'session', id: saved.route.id}
    : next.stage === 'practice' ? {page: 'session', id: selected.id + '~' + dailyStudyTarget(state.preferences)}
      : {page: next.page, id: next.id};
  return {chapterId: selected.id, ...destination};
}

function assertContinuation(state: State, expectedId: string) {
  const {chapter, page, id} = courseContinuation(state, projections)!;
  assert.equal(id, expectedId);
  assert.deepStrictEqual({chapterId: chapter.id, page, id}, legacyDestination(state));
}

test('compact continuation preserves Today and CourseOverview entry rules', () => {
  const diagnostic = laterChapter.exercises.find(item => item.mode === 'control' && item.answers.length)!;
  const diagnosticAnswer = receipt(laterChapter, diagnostic, [], now);
  const read = studyEvent(chapter, 'read', now - 1000);
  const bookmark = {chapterId: chapter.id, at: now - 2000};
  const first = deepChapterMap.get('G.A0.09') ?? deepChapterMap.get('G.A1.25')!;
  assertContinuation({study: [diagnosticAnswer]}, first.id + '~study');
  assertContinuation({study: [read, diagnosticAnswer], preferences: {dailyTarget: 15}}, chapter.id + '~15');
  assertContinuation({study: [], bookmark}, chapter.id + '~study');
  assertContinuation({study: [studyEvent(first, 'read', now)], bookmark}, first.id + '~10');
  assertContinuation({study: [...deepChapters.flatMap(item => item.exercises.filter(ex => ex.mode === 'control')
    .map((ex, index) => ({
      ...studyEvent(item, 'attempt', now + index), id: ex.id, mode: ex.mode, status: 'correct' as const,
      familyId: ex.familyId, exerciseId: ex.id, objectiveId: ex.objectiveId, novel: true,
    }))), read]}, laterChapter.id + '~retention');
});

test('lookup restores chapter and multi-chapter mistake rounds using only their bundles', () => {
  const history = [chapter, laterChapter].map((item, index) => {
    const exercise = item.exercises.find(ex => ex.mode === 'practice' && ex.kind !== 'explain')!;
    return receipt(item, exercise, [], now - index - 1000, 'răspuns greșit');
  });
  const options = {now, id: 'parity.round'};
  for (const source of [chapter.id, 'mistakes']) {
    const route = legacySession.parseStudySessionRoute(source + '~5', history)!;
    const round = {...legacySession.startStudySession(route, history, accountScope, options)!, draft: 'un răspuns'};
    const storage = {getItem: () => JSON.stringify(round)};
    const candidate = sessionCore.readStoredStudySessionCandidate(storage, accountScope, now)!;
    assert.equal(candidate.chapterIds.length, source === 'mistakes' ? 2 : 1);
    const chapters = candidate.chapterIds.map(id => JSON.parse(JSON.stringify(deepChapterMap.get(id))) as DeepChapter);
    const saved = sessionCore.restoreStudySession(candidate.raw, accountScope, history, {chapters, now});
    assert(saved);
    assert.equal(JSON.stringify(saved), JSON.stringify(legacySession.readStoredStudySession(storage, accountScope, history, {now})));
    assert.deepStrictEqual(sessionCore.readStoredStudySession(storage, accountScope, history, {chapters, now}), saved);
    assert.equal(sessionCore.restoreStudySession(candidate.raw, accountScope, history, {chapters: [], now}), null);
    assert.equal(sessionCore.readStoredStudySessionCandidate(storage, null, now), null);
    assertContinuation({study: history, session: saved, accountScope}, source + '~5');
    assertContinuation({study: history, session: {...round, accountScope: null}}, source + '~5');
  }
});

test('progress and calendar results match the legacy entries on compact metadata', () => {
  const viewed = studyEvent(chapter, 'view', now - 10_000);
  const exercise = chapter.exercises.find(item => item.mode === 'practice' && item.answers.length)!;
  const answer = receipt(chapter, exercise, [viewed], now);
  const history = [viewed, answer];
  const compact = projected(chapter.id);
  assert.equal(JSON.stringify(objectiveProgress(compact, history)), JSON.stringify(legacyEngine.objectiveProgress(chapter, history)));
  assert.deepStrictEqual(chapterLearningState(compact, history), chapterLearningState(chapter, history));
  assert.deepStrictEqual(chapterNextAction(compact, history), chapterNextAction(chapter, history));
  assert.equal(chapterDisplayStatus(compact, []), 'unseen');
  assert.equal(chapterDisplayStatus(compact, [viewed]), 'viewed');
  assert.equal(chapterDisplayStatus(compact, history), 'studying');
  const activity = dailyStudyActivity({study: history}, new Date(now));
  assert.equal(bucharestDay(now), '2026-12-01');
  assert.deepStrictEqual(activity.today, {date: '2026-12-01', total: 1, deep: 1, legacy: 0, words: 0, endings: 0});
  for (const status of ['correct', 'spelling', 'incorrect', 'pending', 'submitted', undefined] as const) {
    assert.equal(sessionCore.needsStudyRepair({status}), status === 'spelling' || status === 'incorrect');
  }
});

test('check uses the engine cooldown and offers a due retention task before independent credit', () => {
  const first = deepChapterMap.get('G.A2.01')!;
  const objective = first.objectives[0];
  const controls = first.exercises.filter(item => item.objectiveId === objective.id && item.mode === 'control');
  const history: StudyEvidence[] = [];
  for (const [index, item] of controls.entries()) {
    history.push(receipt(first, item, history, now + index, index === 0 ? item.answers[0] : 'răspuns greșit'));
  }
  const compact = projected(first.id);
  assert.equal(chapterLearningState(compact, history).independent, false);
  assert.equal(chapterDisplayStatus(compact, history), 'pending-delayed-check');
  assert.equal(studyReviewMode(first.id, history, now + day, compact), legacyEngine.studyReviewMode(first.id, history, now + day, first));
  assert.deepStrictEqual(chapterCheckTarget(first.id, history, now, compact), {page: 'deep-practice', id: first.id + '~control'});
  assert.deepStrictEqual(chapterCheckTarget(first.id, history, now + day, compact), {page: 'deep-practice', id: first.id + '~retention'});
  assert.deepStrictEqual(chapterCheckTarget(first.id, history.slice(0, 1), now + day, compact), {page: 'deep-practice', id: first.id + '~retention'});
});

test('check after one correct and one wrong control answer goes to retention, not exhausted control', () => {
  const first = deepChapterMap.get('G.A2.01')!;
  const controls = first.exercises.filter(item => item.mode === 'control').slice(0, 2);
  const history: StudyEvidence[] = [];
  history.push(receipt(first, controls[0], history, now, controls[0].answers[0]));
  history.push(receipt(first, controls[1], history, now + 1, 'răspuns greșit'));
  const compact = projected(first.id);
  assert.equal(legacyEngine.studyReviewMode(first.id, history, now + day, first), 'retention');
  assert.deepStrictEqual(chapterCheckTarget(first.id, history, now + day, compact), {page: 'deep-practice', id: first.id + '~retention'});
});

test('replay of a completed lesson or checkpoint emits the RouteView resets before opening', () => {
  for (const [kind, id] of [['lesson', lessons[0].id], ['checkpoint', checkpoints[0].id]] as const) {
    const exerciseIds = asLesson(id)!.exercises.map(item => item.id);
    const entry = replayEntry(kind, id);
    const events = entry.events(exerciseIds);
    assert.deepStrictEqual({page: entry.page, id: entry.id, events}, {
      page: lessonEntryPage(id, {}, {[id]: new Date(now).toISOString()}, exerciseIds),
      id,
      events: replayIntent(id, exerciseIds),
    });
    assert(events.slice(0, -1).every(event => event.type === 'draft' && event.payload.text === ''));
    assert.deepStrictEqual(events.at(-1), {type: 'cursor', payload: {lessonId: id, index: 0}});
  }
});
