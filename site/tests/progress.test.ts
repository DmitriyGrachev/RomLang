import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { register } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { createContentClient } from '../lib/course/content-client.ts';
import { DEEP_VERSION } from '../lib/course/deep-grading.ts';
import type { StudyEvidence } from '../lib/course/deep-types.ts';
import { emptySnapshot } from '../lib/course/record-engine.ts';
import { loadPath, pathProgress } from '../lib/course/view-data/path.ts';
import { progressViewData } from '../lib/course/view-data/progress.ts';
import { buildContentBundles } from '../scripts/build-content-bundles.mjs';

const directory = mkdtempSync(join(tmpdir(), 'romlang-progress-'));
after(() => rmSync(directory, { recursive: true, force: true }));
buildContentBundles(directory);
const client = createContentClient(path => Promise.resolve(
  new Response(readFileSync(join(directory, decodeURI(path.slice('/content/'.length))))),
));
const { index, route, today } = await loadPath(client);
const now = new Date('2026-12-05T10:00:00Z');
const [chapter, partial, assisted, theory] = today.chapters;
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

test('Progress matches Path by level and only an entirely retained chapter counts', () => {
  assert(partial.objectives.length > 1);
  const { levels, goals } = progressViewData(today, advanced, now);
  const path = pathProgress(index, route, today, advanced.study, now);
  assert.deepEqual(levels.map(row => row.retained), path.levels.map(row => row.completed));
  assert.deepEqual(levels.map(row => row.total), [8, 24, 28, 28, 32]);
  assert.deepEqual(levels.map(row => row.retained), [1, 0, 0, 0, 0]);
  assert.deepEqual(levels.map(row => row.studying), [1, 0, 0, 0, 0]);
  assert.equal(goals.independent, chapter.objectives.length + 1);
  assert.equal(goals.retained, chapter.objectives.length + 1);
  assert.equal(goals.total, today.chapters.reduce((sum, item) => sum + item.objectives.length, 0));
});

test('Progress skills count first reading results, listening scores and submission evidence', () => {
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
    ] },
  }, now).skills;
  assert.deepEqual(skills, {
    reading: { answers: 3, correctFirst: 1, first: 2 },
    listening: { submissions: 2, score: 3, total: 5, scored: 2 },
    writing: { submissions: 2, teacherFeedback: 1, assisted: 1 },
    speaking: { submissions: 2, recordings: 1, assisted: 1 },
  });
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
  const raw = progressViewData(today, { ...snapshot, study }, now).activity;
  assert.equal(raw.activeDays, 3);
  assert.equal(raw.activeDaysAreMinimum, false);
  assert.equal(raw.week[5].total, 1);
});

register('./fixtures/jsx-loader.mjs', import.meta.url);
const { ProgressPageContent, default: ProgressPage } = await import('../app/screens/ProgressPage.tsx');
const navigate = () => {};

test('Progress renders new and advanced learners and keeps the legacy history link during loading', () => {
  const render = (state: typeof snapshot) => renderToStaticMarkup(
    createElement(ProgressPageContent, { data: progressViewData(today, state, now), navigate }),
  );
  const fresh = render(snapshot);
  assert.match(fresh, /закреплено 0 из 8/);
  assert.equal([...fresh.matchAll(/ещё не было/g)].length, 4);
  assert.match(fresh, /href="\?page=course&amp;id=B2"/);

  const experienced = render({ ...advanced, study: [...advanced.study, evidence('essay', { action: 'writing' })] });
  assert.match(experienced, /закреплено 1 из 8/);
  assert.match(experienced, /изучается 1/);
  assert.match(experienced, /Сдано работ: 1/);
  assert.match(experienced, /data-active="true"/);

  const shell = renderToStaticMarkup(createElement(ProgressPage, {
    learning: { snapshot } as React.ComponentProps<typeof ProgressPage>['learning'], navigate,
  }));
  assert.match(shell, /role="status">Загружаем прогресс/);
  assert.match(shell, /href="\?page=legacy-progress"/);
  assert.match(shell, /Уровень CEFR курс не присваивает/);
});
