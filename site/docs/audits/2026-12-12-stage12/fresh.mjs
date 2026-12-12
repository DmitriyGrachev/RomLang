// Из site/ — node --experimental-strip-types docs/audits/2026-12-12-stage12/fresh.mjs
import assert from 'node:assert/strict';
import {deepChapterMap, deepChapters} from '../../../lib/course/deep.ts';
import {catalog} from '../../../lib/course/data.ts';
import {serverCatalog} from '../../../lib/course/server-catalog.ts';
import {
  advanceStudySession, parseStudySessionRoute, recordStudySessionAttempt, restoreStudySession,
  startStudySession, studySessionReport, studySessionStep,
} from '../../../lib/course/study-session.ts';
import {objectiveProgress, retentionAccess, retentionSeries} from '../../../lib/course/deep-progress.ts';
import {courseContinuation} from '../../../lib/course/next-action.ts';
import {practiceItems} from '../../../lib/course/practice-draft.ts';
import {reduceEvents, validateEvent} from '../../../lib/course/records.ts';
import {chapterLearningState, chapterNextAction} from '../../../lib/course/study-navigation.ts';
import {productiveWork} from '../../../lib/course/view-data/productive-work.ts';

const server = serverCatalog();
let state = reduceEvents([], catalog);
let now = Date.parse('2026-10-12T09:00:00Z');

function record(chapter, action, fields = {}) {
  const raw = {
    id: 'fresh-' + (state.events.length + 1), type: 'study', at: new Date(now).toISOString(),
    payload: {chapterId: chapter.id, action, ...fields},
  };
  const event = validateEvent(raw, catalog, state);
  assert.deepEqual(validateEvent(structuredClone(raw), server, state), event);
  state = reduceEvents([...state.events, event], catalog);
  assert.equal(state.study.at(-1).id, raw.id);
  now += 60_000;
  return state.study.at(-1);
}

function answer(chapter, item, text = item.answers[0], expected = 'correct') {
  const attempt = record(chapter, 'attempt', {exerciseId: item.id, answer: text});
  assert.equal(attempt.status, expected, item.id);
  return attempt;
}

function restore() {
  const journal = JSON.parse(JSON.stringify(state.events));
  const restored = reduceEvents(journal, catalog);
  assert.deepEqual(restored, state);
  assert.deepEqual(reduceEvents(journal, server), state);
  assert.deepEqual(reduceEvents([...journal, ...structuredClone(journal)], catalog), restored);
  state = restored;
}

const progress = chapter => chapterLearningState(chapter, state.study);
const goals = chapter => objectiveProgress(chapter, state.study);
const resume = () => courseContinuation(state, {chapters: deepChapters});
assert.deepEqual(state.events, []);
assert.deepEqual(state.study, []);
const first = resume().chapter;
assert.equal(first.id, 'G.A0.01');
assert.equal(resume().id, first.id + '~study');
record(first, 'view', {viewIntent: 'study'});
record(first, 'read');
assert.equal(progress(first).independentObjectives, 0);

const scope = 'a'.repeat(64);
const route = parseStudySessionRoute(first.id + '~5', state.study);
let round = startStudySession(route, state.study, scope, {now, id: 'short-1'});
const tasks = round.items.map(({exerciseId}) => first.exercises.find(item => item.id === exerciseId));
const [question, next] = tasks;
function reopen() {
  const saved = JSON.stringify(round);
  restore();
  assert.equal(restoreStudySession(saved, 'b'.repeat(64), state.study, {now}), null);
  round = restoreStudySession(saved, scope, state.study, {now});
  assert.ok(round);
  return studySessionStep(round);
}
assert.equal(tasks.length, 5);
assert.equal(question.id, 'G.A0.01.practice.cine-citeste');
const miss = answer(first, question, 'citește', 'incorrect');
assert.equal(miss.assisted, false);
round = recordStudySessionAttempt(round, miss);
const feedback = reopen().feedback;
assert.equal(feedback.eventId, miss.id);
assert.equal(feedback.status, 'incorrect');
assert.equal(feedback.canonical, 'Ana');
round = advanceStudySession(round, now);
assert.equal(reopen().item.exerciseId, next.id);
assert.equal(studySessionReport(round).repairRemaining, 1);
for (const item of tasks.slice(1)) {
  assert.equal(studySessionStep(round).item.exerciseId, item.id);
  const accepted = answer(first, item);
  assert.equal(accepted.assisted, false);
  round = advanceStudySession(recordStudySessionAttempt(round, accepted), now);
}
const repair = reopen();
assert.equal(repair.pass, 'repair');
assert.equal(repair.item.exerciseId, question.id);
record(first, 'help', {targetId: question.id});
const corrected = answer(first, question, 'Ana');
assert.equal(corrected.assisted, true);
round = advanceStudySession(recordStudySessionAttempt(round, corrected), now);
assert.equal(reopen(), null);
assert.equal(round.phase, 'complete');
assert.equal(studySessionReport(round).repaired, 1);
assert.equal(studySessionReport(round).independent, 4);
assert.equal(resume().chapter.id, first.id);
assert.equal(resume().page, 'session');
assert.equal(progress(first).practiceAnswered, 5);
assert.equal(progress(first).independentObjectives, 0);

const work = record(first, 'writing', {
  scenario: 'main', answer: 'Nume: Ana\nData: 5 mai\nSala: 12\nAna citește.',
});
const scores = Object.fromEntries(first.writing.rubric.map(r => [r.key, 4]));
const beforeSelf = goals(first);
record(first, 'feedback', {targetId: work.id, evaluation: {source: 'self', scores, comment: ''}});
const assessment = productiveWork(state.study);
assert.equal(assessment.self, true);
assert.equal(assessment.teacher, false);
assert.deepEqual(goals(first), beforeSelf);

function finishChapter(chapter, practice) {
  for (const item of practice) {
    if (item.kind === 'explain') {
      answer(chapter, item, 'Участник Ana, глагол este. Вопросительный знак превращает сообщение в вопрос.', 'pending');
    } else {
      assert.equal(answer(chapter, item).assisted, false);
    }
  }
  assert.equal(progress(chapter).practiceComplete, true);
  assert.equal(chapterNextAction(chapter, state.study).id, chapter.id + '~control');
  assert.equal(goals(chapter).length, 3);
  assert.ok(goals(chapter).every(g => !g.independent && !g.retained && !g.evidence.length));

  const controls = practiceItems(chapter, 'control', state.study, undefined, now);
  const secondChecks = new Map();
  for (const goal of goals(chapter)) {
    const [one, two] = controls.filter(item => item.objectiveId === goal.id);
    assert.notEqual(one.familyId, two.familyId);
    const current = () => goals(chapter).find(g => g.id === goal.id);
    const initial = answer(chapter, one);
    assert.equal(initial.assisted, false);
    assert.equal(current().independent, false);
    // Новый ID для знакомого задания проверяет другой случай, чем дубль журнала.
    const repeat = answer(chapter, one);
    assert.notEqual(repeat.id, initial.id);
    assert.equal(repeat.novel, false);
    assert.equal(current().independent, false);
    const second = answer(chapter, two);
    assert.equal(second.assisted, false);
    assert.deepEqual(current().evidence.map(e => e.id), [initial.id, second.id]);
    secondChecks.set(goal.id, second.at);
  }
  assert.equal(progress(chapter).independent, true);
  assert.equal(progress(chapter).retainedObjectives, 0);
  restore();

  // Отсчитываем сутки от второго контроля каждой цели в порядке отправки.
  for (const [objectiveId, at] of secondChecks) {
    now = Date.parse(at) + 86_400_000;
    assert.deepEqual(retentionSeries(chapter, state.study, now - 1), []);
    const due = retentionSeries(chapter, state.study, now);
    assert.equal(due.length, 1);
    const [item] = due;
    assert.equal(item.objectiveId, objectiveId);
    assert.equal(item.mode, 'retention');
    assert.equal(retentionAccess(chapter, item, state.study, now - 1).available, false);
    assert.equal(retentionAccess(chapter, item, state.study, now).available, true);
    const delayed = answer(chapter, item);
    assert.equal(delayed.assisted, false);
    const goal = goals(chapter).find(g => g.id === item.objectiveId);
    assert.equal(goal.evidence.at(-1).id, delayed.id);
    assert.equal(goal.retained, true);
  }
  restore();
  assert.equal(progress(chapter).retained, true);
}

const remaining = practiceItems(first, 'practice', state.study).filter(item => !tasks.includes(item));
finishChapter(first, remaining);
// Прямой вход в добавленную главу без прохождения промежуточных глав.
const added = deepChapterMap.get('G.A1.25');
record(added, 'read');
finishChapter(added, practiceItems(added, 'practice', state.study));
assert.equal(progress(first).retained, true);
console.log(`OK · Новый ученик · Событий в журнале — ${state.events.length} · ${first.id} и ${added.id} · Закреплены все 6 целей · Восстановление без дублей`);
