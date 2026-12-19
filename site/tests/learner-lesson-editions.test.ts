import assert from 'node:assert/strict';
import test from 'node:test';
import {publishedCoverage} from '../lib/course/coverage-material.ts';
import {deepChapterMap} from '../lib/course/deep.ts';
import {DEEP_VERSION} from '../lib/course/deep-grading.ts';
import type {StudyEvidence} from '../lib/course/deep-types.ts';
import {buildLessonSteps, isVisibleLessonStep, lessonPracticePayload} from '../lib/course/lesson-steps.ts';
import {
  emptyLessonDraft, emptyLessonSession, finishLessonSession, firstUnansweredLessonStep, lessonCursor,
  lessonStepIncluded, readArchivedLessonDrafts, readLessonSession, reconcileLessonSession,
  saveLessonSession, shouldKeepLessonCheckpoint, type LessonSession,
} from '../lib/course/lesson-session.ts';
import {chapterPracticeProgress} from '../lib/course/practice-progress.ts';
import {validateStudyPayload} from '../lib/course/study-validation.ts';

const chapterId = 'G.A0.02';
const chapter = deepChapterMap.get(chapterId)!;
const base = buildLessonSteps(chapter, [], publishedCoverage);
const hidden = chapterId + '.practice.01';
const last = chapterId + '.practice.16';
const added = chapterId + '.practice.sapte';
const at = '2026-01-01T10:00:00.000Z';
const old = base.slice(0, 23).filter(step => step.kind === 'practice');
const history: StudyEvidence[] = old.map(({id, exercise}) => ({
  id: 'old.' + id, chapterId, chapterVersion: DEEP_VERSION, at, exerciseId: id,
  action: 'attempt', mode: 'practice', status: 'correct', skill: 'grammar',
  assisted: false, answer: exercise.answers[0] ?? 'exemplu', schedulePolicy: 4,
}));
const receipts = Object.fromEntries(history.map(event => [event.exerciseId!, event.id]));
const journal = (events: StudyEvidence[]) => ({
  history: new Map(events.map(event => [event.id, event])), chapterId, conflicts: new Map(), hasPending: false,
});
const keyFor = (name: string) => ({current: name + '.current', previous: name + '.previous', oldSteps: 23});
function migrate(name: string, change: Partial<LessonSession>) {
  const key = keyFor(name);
  saveLessonSession(null, key.previous, {...emptyLessonSession, index: 23, receipts, ...change});
  return readLessonSession(null, key, base, chapterId)!;
}

test('Снятая подсказка и ввод переживают выход с итога без блокировки проверки и новой серии', () => {
  const key = keyFor('archive');
  const draft = {...emptyLessonDraft, answer: 'încă', hint: true, languageHelp: true};
  const saved = migrate('archive', {index: 1, drafts: {[hidden]: draft}, receipts: {}});
  assert.equal(saved.index, 3);
  assert.equal(base[saved.index].id, chapterId + ':section:1');
  const active = history.filter(e => base.some(step => step.id === e.exerciseId && isVisibleLessonStep(step)));
  active.push({...history[0], id: 'extra', exerciseId: added, practiceRevision: 2});
  const summary = {...saved, index: base.length, receipts: Object.fromEntries(active.map(e => [e.exerciseId!, e.id]))};
  const run = reconcileLessonSession(base, summary, journal(active));
  assert.equal(run.attempts.size, 8);
  assert.equal(run.session.revisitId, undefined);
  assert.equal(shouldKeepLessonCheckpoint(run.steps, run.session, run), false);
  assert.equal(shouldKeepLessonCheckpoint(run.steps, {...summary, drafts: {[hidden]: {...draft, report: 'Почему?'}}}, run), true);
  finishLessonSession(null, key, chapterId, run.steps, run.session);
  assert.equal(readLessonSession(null, key, base, chapterId), undefined);
  assert.deepEqual(readArchivedLessonDrafts(null, chapterId, base), {[hidden]: draft});
  assert.deepEqual(readArchivedLessonDrafts(null, 'G.A0.05', base), {});
});

test('Все 16 ответов подтверждены на последнем разборе. Граница переживает ещё один выпуск, но снимается при старте заново', () => {
  assert.equal(base[22].id, last);
  assert.equal(base[23].id, added);
  const key = keyFor('feedback');
  const run = reconcileLessonSession(base, migrate('feedback', {index: 22}), journal(history));
  assert.equal(run.session.index, 22);
  assert.equal(lessonCursor(base, run.session, 23), 24);
  assert.deepEqual(run.session.skippedIds, [added]);
  const summary = reconcileLessonSession(base, {...run.session, index: 23}, journal(history));
  assert.equal(summary.session.index, 24);
  assert.equal(shouldKeepLessonCheckpoint(base, summary.session, summary), false);
  saveLessonSession(null, key, summary.session);
  const next = {current: 'feedback.next', previous: key.current, oldSteps: 24, ancestor: key};
  const restored = readLessonSession(null, next, base, chapterId)!;
  assert.equal(restored.priorSeries?.oldSteps, 23);
  assert.deepEqual(reconcileLessonSession(base, restored, journal(history)).session.skippedIds, [added]);
  saveLessonSession(null, next);
  saveLessonSession(null, next, emptyLessonSession);
  const fresh = reconcileLessonSession(base, readLessonSession(null, next, base, chapterId)!, journal(history));
  assert.equal(lessonCursor(base, fresh.session, 23), 23);
  assert.equal(fresh.session.priorSeries, undefined);
});

test('Старый итог с пропуском .16 после ответа редакции 2 требует .sapte, даже после перезапуска', () => {
  const partial = history.slice(0, -1);
  const saved = migrate('gap', {revisitId: last, receipts: Object.fromEntries(partial.map(e => [e.exerciseId!, e.id]))});
  assert.equal(saved.index, 24);
  const run = reconcileLessonSession(base, saved, journal(partial));
  assert.equal(run.session.revisitId, last);
  assert.ok(lessonStepIncluded(base[23], run.session));
  const payload = validateStudyPayload({chapterId, action: 'attempt', exerciseId: last, answer: 'țară'},
    deepChapterMap, partial, at, () => undefined);
  const answer = {id: 'again', at, ...payload} as StudyEvidence;
  assert.equal(answer.practiceRevision, 2);
  const updated = [...partial, answer];
  const retry = reconcileLessonSession(base, {...run.session, receipts: {...run.session.receipts, [last]: answer.id}}, journal(updated));
  const revisitId = firstUnansweredLessonStep(base, retry.session.receipts, retry.session);
  assert.equal(revisitId, added);
  const key = keyFor('gap');
  saveLessonSession(null, key, {...retry.session, revisitId});
  const reopened = reconcileLessonSession(base, readLessonSession(null, key, base, chapterId)!, journal(updated));
  assert.equal(reopened.session.revisitId, added);
  assert.equal(shouldKeepLessonCheckpoint(base, reopened.session, reopened), true);
  assert.deepEqual(chapterPracticeProgress(chapter, updated, DEEP_VERSION),
    {practiceAnswered: 7, practiceTotal: 8, practiceComplete: false});
});

test('Сверка отличает ожидание от отказа, возвращает основной ответ и повтор с помощью по своим ID', () => {
  const repair = last + ':repair';
  const original = history.at(-1)!;
  const repaired = {...original, id: 'repair', assisted: true, practiceRevision: 2};
  const saved = migrate('conflict', {index: 24, repairIds: [last], receipts: {...receipts, [repair]: repaired.id}});
  const unresolved = journal(history.slice(0, -1));
  const waiting = reconcileLessonSession(base, saved, unresolved);
  assert.equal(waiting.session.index, 25);
  assert.equal(waiting.session.revisitId, undefined);
  assert.equal(shouldKeepLessonCheckpoint(waiting.steps, waiting.session, waiting), true);
  const remote = new Map([[original.id, original], [repaired.id, repaired]]);
  const confirmed = reconcileLessonSession(base, waiting.session, {...unresolved, remote});
  assert.deepEqual(confirmed.session.skippedIds, [added]);
  const missing = reconcileLessonSession(base, confirmed.session, {...journal(history), remote: new Map()});
  assert.equal(missing.session.revisitId, repair);
  assert.equal(missing.session.drafts[repair].retryAssisted, true);
  assert.deepEqual(missing.session.skippedIds, [added]);
  const conflicts = new Map([original, repaired].map(evidence => [evidence.id, {evidence, reason: 'отказ'}]));
  const rejected = reconcileLessonSession(base, confirmed.session, {...journal([...history, repaired]), conflicts});
  assert.equal(rejected.session.skippedIds, undefined);
  assert.equal(rejected.session.revisitId, last);
  const key = keyFor('conflict');
  saveLessonSession(null, key, rejected.session);
  const restored = readLessonSession(null, key, base, chapterId)!;
  for (const id of [last, repair]) {
    const step = rejected.steps.find(step => step.id === id)!;
    assert.ok(step.kind === 'practice');
    const draft = restored.drafts[id];
    assert.equal(draft.answer, original.answer);
    assert.equal(draft.retryAssisted, true);
    assert.equal(lessonPracticePayload(chapterId, step, draft.answer, !!draft.retryAssisted).assisted, true);
  }
  assert.equal(restored.drafts[added], undefined);
});

test('История до выпуска подтверждает серию и при неполном наборе локальных квитанций, чужая история её не закрывает', () => {
  const local = {...receipts};
  delete local[hidden];
  const saved = migrate('journal', {receipts: local});
  const previous = reconcileLessonSession(base, saved, journal(history));
  assert.deepEqual(previous.session.skippedIds, [added]);
  const foreign = history.map(e => e.exerciseId === hidden ? {...e, chapterId: 'G.A0.05'} : e);
  assert.equal(reconcileLessonSession(base, previous.session, journal(foreign)).session.revisitId, added);
  const pendingEventIds = new Set([receipts[hidden]]);
  const optimistic = reconcileLessonSession(base, saved, {...journal(history), hasPending: true, pendingEventIds});
  assert.equal(optimistic.session.revisitId, added);
  const late = history.map(e => e.exerciseId === hidden ? {...e, schedulePolicy: 5, intent: 'training' as const} : e);
  assert.equal(reconcileLessonSession(base, previous.session, journal(late)).session.revisitId, added);
});

test('Отклонение после ожидания в очереди сохраняет введённый текст и признаки помощи на фактической позиции', () => {
  const draft = {...emptyLessonDraft, answer: 'țar', languageHelp: true};
  const saved = migrate('queued', {index: 22, drafts: {[last]: draft}});
  const pendingEventIds = new Set([receipts[last]]);
  const optimistic = reconcileLessonSession(base, saved, {...journal(history), hasPending: true, pendingEventIds});
  assert.ok(optimistic.unconfirmedAttempts.has(last));
  assert.equal(shouldKeepLessonCheckpoint(base, optimistic.session, optimistic), true);
  const key = keyFor('queued');
  saveLessonSession(null, key, optimistic.session);
  const restored = readLessonSession(null, key, base, chapterId)!;
  const conflicts = new Map([[receipts[last], {evidence: history.at(-1)!, reason: 'нет ответа'}]]);
  const rejected = reconcileLessonSession(base, restored, {...journal(history), conflicts});
  assert.equal(rejected.session.index, 22);
  assert.equal(rejected.steps[rejected.session.index].id, last);
  assert.equal(rejected.session.receipts[last], undefined);
  assert.deepEqual(rejected.session.drafts[last], {...draft, retryAssisted: true});
  assert.equal(lessonCursor(base, rejected.session, 23), 23);
  saveLessonSession(null, key, rejected.session);
  const again = reconcileLessonSession(base, readLessonSession(null, key, base, chapterId)!, journal(history.slice(0, -1)));
  assert.deepEqual(again.session.drafts[last], rejected.session.drafts[last]);
  assert.equal(again.session.index, 22);
  assert.equal(again.session.skippedIds, undefined);
});
