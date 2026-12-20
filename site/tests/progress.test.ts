import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { register } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createLearningSyncV2 } from '../lib/course/client-sync-v2.ts';
import { createContentClient, loadToday } from '../lib/course/content-client.ts';
import { catalog } from '../lib/course/data.ts';
import { DEEP_VERSION } from '../lib/course/deep-grading.ts';
import { listeningReceiptSummary } from '../lib/course/deep-engine.ts';
import { CLOCK_RETRY, MAX_CLOCK_SKEW } from '../lib/course/learning-event.ts';
import { isRetiredExercise } from '../lib/course/learner-path.ts';
import { contactSync } from './fixtures/contact-sync.ts';
import type { StudyEvidence } from '../lib/course/deep-types.ts';
import { envelopeFromEvents, resumeEnvelope } from '../lib/course/learning-state.ts';
import { MemoryLearningStore } from '../lib/course/learning-store.ts';
import { getStateV2, postEventsV2 } from '../lib/course/learning-sync-v2.ts';
import { createLearningTransport } from '../lib/course/learning-transport.ts';
import { createAccumulator, emptySnapshot, reduceEvents, validateEvent } from '../lib/course/record-engine.ts';
import { createLearningSync, v1LearningAdapter } from '../lib/course/sync.ts';
import { loadPath, pathProgress } from '../lib/course/view-data/path.ts';
import { progressViewData } from '../lib/course/view-data/progress.ts';
import { buildContentBundles } from '../scripts/build-content-bundles.mjs';
import { mount } from './fixtures/lesson-hook-harness.mjs';

const directory = mkdtempSync(join(tmpdir(), 'romlang-progress-'));
after(() => rmSync(directory, { recursive: true, force: true }));
buildContentBundles(directory);
const content = new Map<string, string>();
const client = createContentClient(path => {
  const body = readFileSync(join(directory, decodeURI(path.slice('/content/'.length))), 'utf8');
  content.set(path, body);
  return Promise.resolve(new Response(body));
});
const { index, route, today } = await loadPath(client);
const now = new Date('2026-12-05T10:00:00Z');
const [chapter, partial, assisted, theory] = ['G.A0.09', 'G.A0.10', 'G.A0.11', 'G.A0.12']
  .map(id => today.chapters.find(item => item.id === id)!);
const readingExercise = chapter.exercises[0];

function evidence(id: string, fields: Partial<StudyEvidence> = {}): StudyEvidence {
  return {
    id, at: '2026-12-04T10:00:00Z', chapterId: chapter.id, chapterVersion: DEEP_VERSION,
    action: 'attempt', skill: 'grammar', status: 'correct', novel: true, assisted: false, ...fields,
  };
}

function checks(ch: typeof chapter, limit: number, withHelp = false): StudyEvidence[] {
  return ch.objectives.slice(0, limit).flatMap(goal => {
    const control = ch.exercises.find(item => item.objectiveId === goal.id && item.mode === 'control')!;
    const retention = ch.exercises.find(item => item.objectiveId === goal.id && item.mode === 'retention' && item.familyId !== control.familyId)!;
    return [control, retention].map(item => evidence(item.id, {
      chapterId: ch.id, objectiveId: goal.id, exerciseId: item.id, familyId: item.familyId,
      mode: item.mode, assisted: withHelp, at: (item.mode === 'control' ? '2026-12-01' : '2026-12-03') + 'T09:00:00Z',
    }));
  });
}

const snapshot = emptySnapshot();
const advanced = {
  ...snapshot,
  study: [
    ...checks(chapter, Infinity),
    ...checks(partial, 1),
    ...checks(assisted, Infinity, true),
    evidence('practice', { chapterId: partial.id, mode: 'practice', exerciseId: partial.exercises.find(item => item.mode === 'practice')!.id }),
    evidence('theory', { chapterId: theory.id, action: 'read' }),
  ],
};

test('G.B2.26 replays six saved grades as retained forms without productive work', () => {
  const chapterId = 'G.B2.26';
  const journal = ['control.01', 'control.02', 'control.03', 'retention.05', 'retention.01', 'retention.04']
    .map((key, i) => ({
      id: 'legacy-study-' + i, type: 'study' as const,
      at: i < 3 ? '2026-12-03T09:00:00Z' : '2026-12-04T09:00:00Z',
      payload: {
        chapterId, chapterVersion: DEEP_VERSION, action: 'attempt', exerciseId: chapterId + '.' + key,
        answer: 'stored answer', status: 'correct', novel: true, assisted: false, rules: 1,
      },
    }));
  const state = reduceEvents(journal.map(event => validateEvent(event, catalog, snapshot, true)), catalog);
  assert.deepEqual(state.study.map(event => event.status), journal.map(event => event.payload.status));
  assert.deepEqual(state.events.map(event => event.payload.rules), journal.map(event => event.payload.rules));
  const path = pathProgress(index, route, today, state.study, now);
  const level = path.levels.find(row => row.id === 'B2')!;
  const result = level.chapters.find(row => row.id === chapterId)!;
  assert.equal(level.completed, 1);
  assert.equal(result.credited, true);
  assert.equal(result.statusLabel, 'Правило усвоено');
  assert.equal(result.productive.work, '');
  assert.equal(result.productive.assessment, '');
  const progress = progressViewData(today, state, now).levels.at(-1)!;
  assert.equal(progress.retained, 1);
  assert.deepEqual(progress.productive, { done: 0, self: 0, teacher: 0 });
});

test('productive activity and both feedback sources are independent of form credit and navigation', () => {
  const work = evidence('essay', { action: 'writing', skill: 'writing', assisted: true });
  const feedback = (source: 'self' | 'teacher-reported', targetId = work.id) =>
    evidence(source, { action: 'feedback', targetId, evaluation: { source, scores: {}, comment: '' } });
  const ignored = [evidence('draft', { action: 'draft' }), evidence('listen', { action: 'listening', scenario: 'transfer' }),
    evidence('notes', { action: 'review' }), feedback('teacher-reported', 'missing')];
  const path = (study: StudyEvidence[]) => pathProgress(index, route, today, study, now);
  const labels = (study: StudyEvidence[]) => path(study).levels[0].chapters[0].productive;
  assert.equal(labels(ignored).work, '');
  assert.equal(labels([...ignored, work]).assessment, '');
  assert.match(labels([work, feedback('self')]).assessment, /самопроверка$/);
  assert.match(labels([evidence('transfer', { action: 'review', scenario: 'transfer', objectiveId: chapter.objectives[0].id })]).work, /новая ситуация/);
  const study = [work, feedback('teacher-reported'), feedback('self'),
    evidence('speech', { action: 'speaking', scenario: 'transfer' })];
  assert.match(labels(study).work, /письмо, речь, новая ситуация/);
  assert.match(labels(study).assessment, /самопроверка, оценка преподавателя/);
  assert.equal(path(study).next?.id, path([]).next?.id);
  const row = progressViewData(today, { ...snapshot, study }, now).levels[0];
  assert.deepEqual(row.productive, { done: 1, self: 1, teacher: 1 });
  assert.equal(row.retained, 0);
});

test('Прогресс учитывает все главы, при работе на обязательном пути число полностью закреплённых глав совпадает с «Путём»', () => {
  assert(partial.objectives.length > 1);
  const { levels, goals } = progressViewData(today, advanced, now);
  const path = pathProgress(index, route, today, advanced.study, now);
  assert.deepEqual(levels.map(row => row.retained), path.levels.map(row => row.completed));
  assert.deepEqual(levels.map(row => row.total), [20, 26, 35, 35, 40]);
  assert.deepEqual(levels.map(row => row.total), path.levels.map(row => row.chapters.length));
  assert.deepEqual(path.levels.map(row => row.requiredTotal), [12, 26, 35, 35, 40]);
  assert.deepEqual(levels.map(row => row.retained), [1, 0, 0, 0, 0]);
  assert.deepEqual(levels.map(row => row.studying), [1, 0, 0, 0, 0]);
  assert.equal(goals.independent, chapter.objectives.length + 1);
  assert.equal(goals.retained, chapter.objectives.length + 1);
  assert.equal(goals.total, today.chapters.reduce((sum, item) => sum + item.objectives.length, 0));
});

test('Прогресс сохраняет зачёт и статистику чтения v17 после вывода заданий и переноса глав в факультатив', () => {
  const completed = 'G.A0.01';
  const started = 'G.A0.02';
  const saved = [
    [completed, 'control.01', 'Maria este aici'],
    [completed, 'control.03', 'citește'],
    [completed, 'control.05', 'Dan este acolo?'],
    [completed, 'retention.01', 'Ana este acasă.'],
    [completed, 'retention.02', 'Ana'],
    [completed, 'retention.03', 'Paul nu este aici'],
    [started, 'practice.01', 'ă'],
  ];
  const journal = saved.map(([chapterId, key, answer], i) => ({
    id: 'v17-reading-' + i, type: 'study' as const,
    at: i < 3 ? '2026-11-28T09:00:00Z' : '2026-11-29T10:00:00Z',
    payload: {
      chapterId, chapterVersion: DEEP_VERSION, action: 'attempt', exerciseId: chapterId + '.' + key,
      answer, status: 'correct', novel: true, assisted: chapterId === started,
    },
  }));
  assert.deepEqual(journal.filter(e => isRetiredExercise(e.payload.exerciseId)).map(e => e.payload.exerciseId),
    ['G.A0.01.control.01', 'G.A0.01.retention.01', 'G.A0.02.practice.01']);
  const state = reduceEvents(journal.map(event => validateEvent(event, catalog, snapshot, true)), catalog);
  assert.deepEqual(state.study.map(e => [e.exerciseId, e.answer, e.status, e.assisted]),
    journal.map(({ payload: p }) => [p.exerciseId, p.answer, p.status, p.assisted]));
  const { levels, goals, skills, activity } = progressViewData(today, state, now);
  assert.equal(levels[0].retained, 1);
  assert.equal(levels[0].studying, 1);
  assert.equal(goals.independent, 3);
  assert.equal(goals.retained, 3);
  assert.deepEqual(skills.reading, { answers: 7, first: 7, correctFirst: 6 });
  assert.equal(activity.activeDays, 2);

  const path = pathProgress(index, route, today, state.study, now);
  const a0 = path.levels[0];
  assert.equal(a0.completed, 0);
  assert.equal(a0.chapters.find(row => row.id === completed && row.optional)?.statusLabel, 'Правило усвоено');
  assert.equal(a0.chapters.find(row => row.id === started && row.optional)?.status, 'studying');
  assert.equal(path.next?.id, 'G.A0.09');
});

test('Progress counts all reading attempts through now and grades only the first of each exercise', () => {
  const feedback = (id: string, targetId: string, source: 'self' | 'teacher-reported') =>
    evidence(id, { action: 'feedback', targetId, evaluation: { source, scores: {}, comment: '' } });
  const skills = progressViewData(today, {
    ...snapshot,
    study: [
      evidence('retry', { skill: 'reading', exerciseId: readingExercise.id }),
      evidence('first', { skill: 'reading', exerciseId: readingExercise.id, status: 'incorrect', at: '2026-12-03T10:00:00Z' }),
      evidence('listen-1', { action: 'listening', score: 2, total: 3 }),
      evidence('listen-2', { action: 'listening', score: 1, total: 2 }),
      evidence('essay', { action: 'writing', assisted: true }),
      evidence('essay-2', { action: 'writing' }),
      evidence('recording', { action: 'speaking', recordingId: 'audio' }),
      evidence('spoken', { action: 'speaking', assisted: true }),
      feedback('teacher', 'essay', 'teacher-reported'),
      feedback('teacher-again', 'essay', 'teacher-reported'),
      feedback('teacher-speaking', 'recording', 'teacher-reported'),
      feedback('self', 'essay-2', 'self'),
    ],
    attempts: { old: [
      { exerciseId: 'old', skill: 'reading', at: '2026-12-04T09:00:00Z', tag: '', answer: 'da', correct: true, spelling: false, assisted: false },
      { exerciseId: 'old', skill: 'reading', at: '2026-12-04T10:00:00Z', tag: '', answer: 'nu', correct: false, spelling: false, assisted: false },
      { exerciseId: 'old', skill: 'reading', at: '2026-12-06T09:00:00Z', tag: '', answer: 'da', correct: true, spelling: false, assisted: false },
    ] },
  }, now).skills;
  const { listening, ...otherSkills } = skills;
  assert.equal(listening.submissions, 2);
  assert.deepEqual(listening.first, { submissions: 1, score: 2, total: 3, scored: 1 });
  assert.deepEqual(listening.repeats, { submissions: 1, score: 1, total: 2, scored: 1 });
  assert.deepEqual(otherSkills, {
    reading: { answers: 4, correctFirst: 1, first: 2 },
    writing: { submissions: 2, teacherFeedback: 1, assisted: 1 },
    speaking: { submissions: 2, recordings: 1, assisted: 1 },
  });
});

test('Progress counts old-version submissions without awarding chapter or goal credit', () => {
  const chapterVersion = 'old';
  const { skills, levels, goals } = progressViewData(today, {
    ...snapshot,
    study: [
      ...checks(chapter, Infinity).map(event => ({ ...event, chapterVersion })),
      evidence('old-listening', { chapterVersion, action: 'listening', score: 2, total: 3 }),
      evidence('old-writing', { chapterVersion, action: 'writing' }),
      evidence('old-speaking', { chapterVersion, action: 'speaking', recordingId: 'audio' }),
      evidence('old-feedback', { chapterVersion, action: 'feedback', targetId: 'old-writing',
        evaluation: { source: 'teacher-reported', scores: {}, comment: '' } }),
    ],
  }, now);
  assert.deepEqual(skills.listening.first, { submissions: 1, score: 2, total: 3, scored: 1 });
  assert.deepEqual(skills.writing, { submissions: 1, teacherFeedback: 1, assisted: 0 });
  assert.deepEqual(skills.speaking, { submissions: 1, recordings: 1, assisted: 0 });
  assert.equal(levels[0].retained, 0);
  assert.equal(goals.independent, 0);
  assert.equal(goals.retained, 0);
});

test('reading uses hint chronology after sync and restore, preserving legacy verdicts', async () => {
  const chapterId = 'G.A0.01';
  const exerciseId = chapterId + '.control.01';
  const answer = {
    id: 'reading-answer', type: 'study', at: '2026-01-01T10:00:00.000Z',
    payload: {chapterId, action: 'attempt', exerciseId, assisted: false, answer: 'Maria este aici'},
  } as const;
  for (const hour of ['09', '11']) {
    const hint = {
      id: 'reading-hint', type: 'study', at: '2026-01-01T' + hour + ':00:00.000Z',
      payload: {chapterId, action: 'help', targetId: exerciseId},
    } as const;
    for (const order of [[hint, answer], [answer, hint]]) {
      const {post, load} = contactSync(catalog);
      for (const event of order) await post([event]);
      const snapshot = resumeEnvelope(catalog, (await load()).envelope).snapshot();
      const stored = structuredClone(snapshot.study);
      assert.deepEqual(progressViewData(today, snapshot, now).skills.reading,
        {answers: 1, first: 1, correctFirst: Number(hour === '11')});
      assert.deepEqual(snapshot.study, stored);

      const legacy = stored.map(event => {
        const copy = {...event};
        delete copy.schedulePolicy;
        delete copy.explicitHelp;
        return copy;
      });
      const original = legacy.find(event => event.id === answer.id)!;
      assert.deepEqual(progressViewData(today, {...snapshot, study: legacy}, now).skills.reading,
        {answers: 1, first: 1, correctFirst: Number(!original.assisted)});
    }
  }
});

test('Progress preserves snapshot order for reading attempts with equal timestamps', () => {
  const { skills } = progressViewData(today, {
    ...snapshot,
    study: [
      evidence('z', { skill: 'reading', exerciseId: readingExercise.id, status: 'incorrect' }),
      evidence('a', { skill: 'reading', exerciseId: readingExercise.id }),
    ],
  }, now);
  assert.deepEqual(skills.reading, { answers: 2, correctFirst: 0, first: 1 });
});

test('Progress activity uses the Bucharest calendar and preserves the known lifetime minimum', () => {
  const at = '2026-12-04T22:30:00Z';
  const study = [
    evidence('old', { action: 'writing', at: '2026-11-02T09:00:00Z' }),
    evidence('overlap', { action: 'writing', at: '2026-11-27T09:00:00Z' }),
    evidence('present', { action: 'writing', at }),
  ];
  const daily = Object.fromEntries(Array.from({ length: 8 }, (_, offset) => [
    new Date(Date.parse('2026-11-28') + offset * 86_400_000).toISOString().slice(0, 10), { deep: ['task'] },
  ]));
  const { activity } = progressViewData(today, { ...snapshot, study }, now, {
    derived: { daily, streakBefore: 2, missionDone: {}, reports: [] },
    watermark: { id: 'present', at, createdAt: at },
  });
  assert.equal(activity.streak, 10);
  assert.equal(activity.activeDays, 11);
  assert.equal(activity.activeDaysAreMinimum, true);
  assert.deepEqual(activity.week.map(day => day.total), [1, 1, 1, 1, 1, 1, undefined]);
  assert.equal(activity.week[0].date, '2026-11-30');
  const known = [...study, evidence('known', { action: 'writing', at: '2026-11-26T09:00:00Z' })];
  assert.equal(progressViewData(today, { ...snapshot, study: known }, now, {
    derived: { daily, streakBefore: 2, missionDone: {}, reports: [] },
    watermark: { id: 'present', at, createdAt: at },
  }).activity.activeDaysAreMinimum, false);
  const raw = progressViewData(today, { ...snapshot, study }, now).activity;
  assert.equal(raw.activeDays, 3);
  assert.equal(raw.activeDaysAreMinimum, false);
  assert.equal(raw.week[5].total, 1);
});

register('./fixtures/jsx-loader.mjs', import.meta.url, { data: { progressInteractions: true } });
const { ProgressPageContent, default: ProgressPage } = await import('../app/screens/ProgressPage.tsx');
const { Button } = await import('../app/ds/Button.tsx');
const navigate = () => {};

test('G.B2.01 replay keeps the stored 3/4 independent and 4/4 assisted results separate', () => {
  const chapterId = 'G.B2.01';
  const submission = {
    chapterId, action: 'listening', scenario: 'main', answers: ['a', 'b', 'c', 'd'], total: 4,
  };
  const journal = [
    { ...submission, score: 3, assisted: false },
    { chapterId, action: 'help', targetId: chapterId + '.listen.main' },
    { ...submission, score: 4, assisted: true },
  ].map((payload, i) => ({
    id: 'listening-old-' + i, at: `2025-12-04T10:0${i}:00Z`, type: 'study' as const, payload,
  })).map(event => validateEvent(event, catalog, snapshot, true));
  const before = progressViewData(today, reduceEvents(journal.slice(0, 1), catalog), now);
  const data = progressViewData(today, reduceEvents(journal, catalog), now);
  const { listening } = data.skills;
  assert.equal(listening.submissions, 2);
  assert.deepEqual(listening.first, before.skills.listening.first);
  assert.deepEqual(listening.first, { submissions: 1, score: 3, total: 4, scored: 1 });
  assert.deepEqual(listening.assisted, { submissions: 1, score: 4, total: 4, scored: 1 });
  assert.equal(listening.repeats.submissions, 0);
  const html = renderToStaticMarkup(createElement(ProgressPageContent, { data, navigate }));
  assert.match(html, /G\.B2\.01 · Основной сценарий/);
  assert.equal(html.match(/Первые самостоятельные попытки — 1, верно 3 из 4/g)?.length, 2);
  assert.equal(html.match(/С помощью — 1, верно 4 из 4/g)?.length, 2);
  assert.doesNotMatch(html, /3,5 из 4|расшифровк/i);
});

test('F1e P2-4: G.B2.01 listening follows transcript time in both delivery orders, including ties', async () => {
  const chapterId = 'G.B2.01';
  const questions = catalog.studyChapters!.get(chapterId)!.listening.questions;
  const answers = questions.map((question, i) => i ? question.answers[0] : 'eroare');
  const help = validateEvent({
    id: 'H', at: '2026-01-01T11:00:00Z', type: 'study',
    payload: { chapterId, action: 'help', targetId: chapterId + '.listen.main' },
  }, catalog, snapshot);
  for (const hour of [10, 11, 12]) {
    const attempt = validateEvent({
      id: 'A', at: `2026-01-01T${hour}:00:00Z`, type: 'study',
      payload: { chapterId, action: 'listening', scenario: 'main', answers, assisted: false },
    }, catalog, snapshot);
    assert.equal(attempt.payload.score, 3);
    assert.equal(attempt.payload.explicitHelp, false);
    for (const events of [[attempt, help], [help, attempt]]) {
      const store = new MemoryLearningStore();
      for (const [baseRevision, event] of events.entries()) {
        await postEventsV2(store, 'listener', catalog, { baseRevision, events: [event] }, now.toISOString());
      }
      const { envelope } = await getStateV2(store, 'listener', catalog);
      const stored = envelope.state.study.find(e => e.id === 'A')!;
      assert.equal(stored.score, 3);
      assert.equal(stored.explicitHelp, false);
      assert.deepEqual(listeningReceiptSummary(envelope.state.study, 'A'), {score: 3, total: 4, assisted: hour >= 11});
      const { listening } = progressViewData(today, { ...envelope.state, events: [] }, now).skills;
      assert.equal(listening.submissions, 1);
      for (const row of [listening, listening.scenarios[0]]) {
        assert.deepEqual(hour < 11 ? row.first : row.assisted, { submissions: 1, score: 3, total: 4, scored: 1 });
        assert.equal((hour < 11 ? row.assisted : row.first).submissions, 0);
        assert.equal(row.repeats.submissions, 0);
      }
    }
  }
});

test('F1e P2-4: explicit listening help survives sync, old flags and stored scores survive replay', () => {
  const chapterId = 'G.B2.01';
  const payload = { chapterId, action: 'listening', answers: ['a', 'b', 'c', 'd'] };
  const raw = { id: 'A', at: '2026-01-01T12:00:00Z', type: 'study' as const, payload };
  for (const explicitHelp of [null, 1, 'false']) {
    assert.throws(() => validateEvent({ ...raw, payload: { ...payload, explicitHelp } }, catalog, snapshot), /помощи/);
  }
  const explicit = validateEvent({ ...raw, payload: { ...payload, assisted: true, explicitHelp: false } }, catalog, snapshot);
  assert.equal(explicit.payload.explicitHelp, true);
  const inferred = validateEvent({ ...raw, payload: { ...payload, assisted: true, explicitHelp: false } }, catalog, snapshot, 'receipt');
  assert.equal(inferred.payload.explicitHelp, false);
  const old = validateEvent({ ...raw, payload: { ...payload, score: 3, assisted: false } }, catalog, snapshot, true);
  assert.ok(!('explicitHelp' in old.payload));
  const help = evidence('H', { chapterId, action: 'help', targetId: chapterId + '.listen.main', at: '2026-01-01T11:00:00Z' });
  const normalized = validateEvent(raw, catalog, { ...snapshot, study: [help] });
  assert.equal(normalized.payload.explicitHelp, false);
  assert.equal(normalized.payload.assisted, true);
  assert.deepEqual(validateEvent(normalized, catalog, snapshot, true), normalized);
  const transfer = evidence('B', { chapterId, action: 'listening', scenario: 'transfer', assisted: true,
    explicitHelp: false, score: 2, total: 4 });
  const study = [help, transfer, ...reduceEvents([old, { ...explicit, id: 'C' }], catalog).study];
  assert.deepEqual(listeningReceiptSummary(study, 'A'), {score: 3, total: 4, assisted: false});
  assert.deepEqual(listeningReceiptSummary(study, 'B'), {score: 2, total: 4, assisted: false});
  const { listening } = progressViewData(today, { ...snapshot, study }, now).skills;
  assert.deepEqual(listening.first, { submissions: 2, score: 5, total: 8, scored: 2 });
  assert.equal(listening.assisted.submissions, 1);
  const replay = validateEvent({ ...explicit, payload: { ...explicit.payload, score: 3 } }, catalog, snapshot, true);
  assert.equal(replay.payload.score, 3);
  assert.equal(replay.payload.explicitHelp, true);
  const noTranscript = progressViewData(today, reduceEvents([replay], catalog), now).skills.listening;
  assert.deepEqual(noTranscript.assisted, { submissions: 1, score: 3, total: 4, scored: 1 });
});

const chapterId = 'G.B2.01';
const transcript = {chapterId, action:'help', targetId:chapterId + '.listen.main'};
const listening = {
  chapterId, action:'listening', scenario:'main', assisted:false,
  answers:catalog.studyChapters.get(chapterId)!.listening.questions.map((q, i) => i ? q.answers[0] : 'eroare'),
};
const opened = Date.UTC(2026, 0, 1, 11);

test('F1f P2-4/5: only new listening answers follow known transcripts, receipt and progress agree after refresh', async () => {
  for (const delta of [-3_600_000, -10_000, 3_600_000]) {
    for (const late of [false, true]) {
      const {client} = contactSync(catalog);
      const reader = await client(opened);
      const listener = await client(opened + delta);
      const known = delta === -10_000;
      reader.online(!late);
      reader.send('study', transcript);
      await reader.retry();
      if (known && !late) await listener.refresh();
      const receipt = listener.send('study', listening);
      const shifted = known && !late;
      assert.equal(Date.parse(receipt.at), shifted ? opened + 1 : opened + delta);
      await listener.retry();
      reader.online(true);
      await reader.retry();
      await listener.refresh();
      const {snapshot, conflicts} = listener.getState();
      assert.deepEqual(conflicts, []);
      assert.equal(snapshot.study.find(e => e.id === receipt.id)!.at, receipt.at);
      const assisted = shifted || delta > 0;
      assert.deepEqual(listeningReceiptSummary(snapshot.study, receipt.id), {score:3, total:4, assisted});
      const stats = progressViewData(today, snapshot, now).skills.listening;
      assert.deepEqual(assisted ? stats.assisted : stats.first, {submissions:1, scored:1, score:3, total:4});
    }
  }
});

test('F1f A: study and listening contacts respect the same objective or script, including the skew boundary', async () => {
  const [item, sibling] = chapter.exercises.filter(e => e.objectiveId === chapter.objectives[0].id);
  const attempt = {chapterId:chapter.id, action:'attempt', exerciseId:item.id, answer:'Ana'};
  const hint = {chapterId:chapter.id, action:'help', targetId:sibling.id};
  for (const [prior, payload] of [[attempt, hint], [hint, attempt], [transcript, listening], [listening, transcript]]) {
    const {client} = contactSync(catalog);
    const other = await client(opened);
    other.send('study', prior);
    await other.retry();
    const blocked = await client(opened - MAX_CLOCK_SKEW);
    assert.throws(() => blocked.send('study', payload), {message:CLOCK_RETRY});
    assert.equal(blocked.getState().hasPending, false);
    const ready = await client(opened - MAX_CLOCK_SKEW + 1);
    assert.equal(Date.parse(ready.send('study', payload).at), opened + 1);
    await ready.retry();
    assert.deepEqual(ready.getState().conflicts, []);
    const different = await client(opened - MAX_CLOCK_SKEW);
    const sent = different.send('study', {...transcript, targetId:chapterId + '.listen.transfer'});
    assert.equal(Date.parse(sent.at), opened - MAX_CLOCK_SKEW);
    await different.retry();
  }
});

test('F1f P3-7: explicit replay preserves stored novelty and receipt scores in both policy generations', async () => {
  const item = chapter.exercises[0];
  const attempt = {chapterId:chapter.id, action:'attempt', exerciseId:item.id, answer:'Ana'};
  for (const payload of [listening, attempt]) {
    const {client} = contactSync(catalog);
    const first = await client(opened - 3_600_000);
    const a = first.send('study', payload);
    await first.retry();
    const second = await client(opened + 3_600_000);
    const b = second.send('study', payload);
    await second.retry();
    assert.deepEqual([a.payload.novel, b.payload.novel], [true, false]);
    for (const legacy of [false, true]) {
      const events = structuredClone([a, b]);
      if (legacy) {
        for (const e of events) {
          delete e.payload.explicitHelp;
          delete e.payload.schedulePolicy;
        }
      }
      if (payload === listening) Object.assign(events[1].payload, {score:1, total:5, assisted:true});
      const replay = createAccumulator(catalog);
      for (const e of events) replay.append(validateEvent(e, catalog, replay.snapshot, true));
      assert.deepEqual(replay.snapshot.study, reduceEvents(events, catalog).study);
      assert.deepEqual(replay.snapshot.study.map(e => e.novel), [true, false]);
      if (payload === listening) {
        assert.deepEqual(listeningReceiptSummary(replay.snapshot.study, b.id), {score:1, total:5, assisted:legacy});
      }
    }
  }
});

test('Listening groups independent attempts chronologically by chapter and scenario after help', () => {
  const fields = { action: 'listening', total: 4, score: 2, novel: false } as const;
  const study = [
    evidence('repeat', { ...fields, score: 4 }),
    evidence('helped', { ...fields, assisted: true, at: '2026-12-01T10:00:00Z' }),
    evidence('first', { ...fields, at: '2026-12-02T10:00:00Z' }),
    evidence('transfer', { ...fields, scenario: 'transfer' }),
    evidence('other', { ...fields, chapterId: partial.id }),
    evidence('future', { ...fields, at: '2026-12-06T10:00:00Z' }),
  ];
  const { listening } = progressViewData(today, { ...snapshot, study }, now).skills;
  assert.equal(listening.submissions, 5);
  assert.equal(listening.scenarios.length, 3);
  assert.equal(listening.scenarios[0].first.score, 2);
  assert.equal(listening.scenarios[0].repeats.score, 4);
  assert.equal(listening.scenarios[0].assisted.submissions, 1);
  assert.deepEqual(listening.first, { submissions: 3, score: 6, total: 12, scored: 3 });
  assert.deepEqual(listening.repeats, { submissions: 1, score: 4, total: 4, scored: 1 });
});

test('Progress renders new and advanced learners and keeps the legacy history link during loading', () => {
  const render = (state: typeof snapshot) => renderToStaticMarkup(
    createElement(ProgressPageContent, { data: progressViewData(today, state, now), navigate }),
  );
  const fresh = render(snapshot);
  assert.match(fresh, /Правило усвоено в 0 из 20/);
  assert.doesNotMatch(fresh, /нет данных|Письмо и речь · работы в 0/);
  assert.equal([...fresh.matchAll(/ещё не было/g)].length, 4);
  assert.match(fresh, /href="\?page=course&amp;id=B2"/);

  const experienced = render({ ...advanced, study: [...advanced.study, evidence('essay', { action: 'writing' })] });
  assert.match(experienced, /Правило усвоено в 1 из 20/);
  assert.match(experienced, /Письмо и речь · работы в 1 из 20/);
  assert.match(experienced, /изучается 1/);
  assert.match(experienced, /Сдано работ: 1/);
  assert.match(experienced, /data-active="true"/);

  const shell = renderToStaticMarkup(mount().render(ProgressPage, {
    accountScope: null, learning: { snapshot, status: 'loading', hasSnapshot: false, retry: async () => {} }, navigate,
  }));
  assert.match(shell, /role="status">Загружаем прогресс/);
  assert.match(shell, /href="\?page=legacy-progress"/);
  assert.match(shell, /Курс не присваивает уровень CEFR/);
});

test('Progress offers a history retry when the catalog is ready but the first history load failed', async t => {
  t.mock.method(globalThis, 'fetch', (path: string) => {
    const body = content.get(path);
    return Promise.resolve(body ? new Response(body) : new Response(null, { status: 404 }));
  });
  const window = Object.assign(new EventTarget(), { setInterval, clearInterval });
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', { configurable: true, value: window });
  const renderer = mount();
  t.after(() => {
    renderer.unmount();
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  });
  const accountScope = 'progress-test';
  let historyAvailable = false;
  const request = t.mock.fn(async () => historyAvailable
    ? Response.json({ accountScope, revision: 0, envelope: envelopeFromEvents(catalog, []) })
    : Response.json({ error: 'Unavailable' }, { status: 503 }));
  const sync = createLearningSyncV2(createLearningTransport(accountScope, request), catalog, () => undefined);
  const render = () => renderer.render(ProgressPage, {
    accountScope, learning: { ...sync.getState(), retry: sync.retry }, navigate,
  });
  render();
  renderer.commit();
  await loadToday();
  await sync.initialize();

  const tree = render();
  const html = renderToStaticMarkup(tree);
  assert.match(html, /Не удалось загрузить историю занятий/);
  assert.doesNotMatch(html, /Правило усвоено в 0|Всего дней с занятиями|ещё не было/);
  const button = tree.props.children[1].props.children[1];
  assert.equal(button.type, Button);
  assert.equal(button.props.children, 'Повторить');
  historyAvailable = true;
  await button.props.onClick();
  assert.equal(request.mock.callCount(), 2);
  assert.match(renderToStaticMarkup(render()), /Правило усвоено в 0 из 20/);
  historyAvailable = false;
  await sync.refresh();
  assert.equal(sync.getState().status, 'error');
  assert.match(renderToStaticMarkup(render()), /Правило усвоено в 0 из 20/);
});

test('Progress shows a guest chapter answer from v1 session history and reports a signed-in failure', async t => {
  t.mock.method(globalThis, 'fetch', (path: string) => {
    const body = content.get(path);
    return Promise.resolve(body ? new Response(body) : new Response(null, { status: 404 }));
  });
  const originalWindow = Object.getOwnPropertyDescriptor(globalThis, 'window');
  Object.defineProperty(globalThis, 'window', {
    configurable: true, value: Object.assign(new EventTarget(), { setInterval, clearInterval }),
  });
  const renderer = mount();
  t.after(() => {
    renderer.unmount();
    if (originalWindow) Object.defineProperty(globalThis, 'window', originalWindow);
    else Reflect.deleteProperty(globalThis, 'window');
  });
  const unauthorized = Object.assign(new Error('Sign in'), { status: 401 });
  const sync = v1LearningAdapter(createLearningSync({
    load: async () => { throw unauthorized; },
    save: async () => { throw unauthorized; },
  }, catalog));
  await sync.initialize();
  const exercise = catalog.studyChapters!.get(chapter.id)!.exercises.find(item => item.mode === 'practice')!;
  sync.send('study', { chapterId: chapter.id, action: 'attempt', exerciseId: exercise.id, answer: exercise.answers[0] });
  await sync.retry();
  const state = sync.getState();
  assert.equal(state.status, 'signin');
  assert.equal(state.hasSnapshot, false);
  const render = (accountScope: string | null) => renderer.render(ProgressPage, {
    accountScope, learning: { ...state, retry: sync.retry }, navigate,
  });
  render(null);
  renderer.commit();
  await loadToday();
  const guest = renderToStaticMarkup(render(null));
  assert.match(guest, /<dt>Всего дней с занятиями<\/dt><dd>1<\/dd>/);
  assert.doesNotMatch(guest, /Не удалось загрузить историю занятий/);
  assert.match(renderToStaticMarkup(render('progress-test')), /Не удалось загрузить историю занятий/);
});
