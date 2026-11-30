import assert from 'node:assert/strict';
import { register } from 'node:module';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import type { Learning } from '../app/components/useLearning';
import { DEEP_VERSION } from '../lib/course/deep-engine.ts';
import type { DeepChapter, StudyEvidence } from '../lib/course/deep-types.ts';
import { emptySnapshot } from '../lib/course/records.ts';
import { buildDailyQueue, endingSource, wordSource } from '../lib/course/review-queue.ts';
import type { StudySessionState } from '../lib/course/study-session.ts';
import { continuationChapterIds, todayLesson, todayViewData } from '../lib/course/view-data/today.ts';

register('./fixtures/today-jsx-loader.mjs', import.meta.url);
const { default: TodayPage, TodayPageContent } = await import('../app/screens/TodayPage.tsx');
type Inputs = Parameters<typeof todayViewData>[0];

const now = new Date('2026-11-30T22:00:00Z');
const today = '2026-11-30T22:00:00Z';
const beforeToday = '2026-11-30T21:59:59Z';
const level = 'B1' as const;

function chapter(n: number): DeepChapter {
  const id = `G.B1.0${n}`;
  return {
    id, level, title: 'A fi: быть', strand: 'grammar', summary: 'Правило', prerequisites: [],
    legacyLessonIds: ['B1.01'], academyIds: ['ACA.B1.01'],
    objectives: [{ id: id + '.goal', label: 'Выбирать форму', skill: 'grammar' }],
    examples: [{ ro: 'Eu sunt aici.', ru: 'Я здесь.', why: '' }],
    exercises: [1, 2, 3].map(i => ({
      id: id + '.p' + i, objectiveId: id + '.goal', familyId: id + '.pf' + i, mode: 'practice', kind: 'gap',
      prompt: 'Eu … aici.', answers: ['sunt'], explanation: '', hint: '',
    })),
    sections: [], forms: [], contrasts: [], pitfalls: [], selfExplanation: [], sourceIds: [],
    writing: { prompt: '', transferPrompt: '', targetWords: [0, 0], plan: [], rubric: [] },
    speaking: { prompt: '', followUps: [], rubric: [] },
    listening: { title: '', script: '', transferScript: '', questions: [], transferQuestions: [] },
  };
}

const chapters = [chapter(1), chapter(2), chapter(3)];
const legacy = { id: 'B1.01', level, title: 'Базовый урок', goal: '', moduleId: 'B1.M1', order: 1, moduleOrder: 1 };
const life = { id: 'LIFE.B1.01', title: 'Разговор', level };
const academy = { id: 'ACA.B1.01', title: 'Текст и письмо', level };
const index: Inputs['index'] = {
  deep: chapters.map(({ id, title, level, prerequisites, objectives }, index) =>
    ({ id, title, level, prerequisites, objectiveIds: objectives.map(item => item.id), order: index + 1 })),
  modules: [{
    id: legacy.moduleId, title: 'Глаголы', level, order: 1, goal: '',
    lexical_coverage: { domains: '', seed: '', patterns: [] },
  }],
  lessons: [legacy], life: [life], academy: [academy],
  fragmentOwners: { exerciseBundles: {}, words: {}, endings: {}, missions: {}, writing: {} },
};
const projection: Inputs['projection'] = {
  chapterVersion: DEEP_VERSION, wordIds: ['word'],
  chapters: chapters.map(({ id, summary, examples, objectives, exercises }, i) => ({
    id, summary, examples, objectives, exercises, academyId: academy.id,
    ...(i === 0 ? { lifeId: life.id } : {}),
  })),
};
const emptyQueue = { items: [], totalDue: 0, minutes: 0 };
const visit = (chapter: DeepChapter, at = today): StudyEvidence => ({
  id: chapter.id + '.view', chapterId: chapter.id, chapterVersion: DEEP_VERSION,
  action: 'view', viewIntent: 'study', at, skill: 'grammar', assisted: false,
});
function verified(chapter: DeepChapter): StudyEvidence[] {
  return ['control', 'control', 'retention'].map((mode, i) => ({
    ...visit(chapter), id: chapter.id + '-' + i, action: 'attempt', mode,
    status: 'correct', objectiveId: chapter.objectives[0].id, familyId: 'family-' + i,
    exerciseId: 'check-' + i, novel: true, at: `2026-11-${20 + i}T10:00:00Z`,
  }));
}

function view(study: StudyEvidence[] = [], overrides: Partial<Inputs> = {}) {
  const snapshot = { ...emptySnapshot(), study };
  return todayViewData({
    index, projection, chapters, snapshot, now, queue: emptyQueue,
    lesson: todayLesson(chapters, study, null, null, null), ...overrides,
  });
}

test('first visit points to the first chapter and offers a single start action', () => {
  const data = view();
  assert.equal(data.firstLesson, true);
  assert.equal(data.next?.destination.id, chapters[0].id);
  assert.equal(data.next?.action, 'Начать урок');
  const html = renderToString(createElement(TodayPageContent, { data, navigate() {} }));
  assert.match(html, /Начните с первого урока/);
  assert.equal((html.match(/<button/g) ?? []).length, 1);
});

test('continuation skips a verified chapter at the study anchor and preserves a saved chapter', () => {
  const history = [visit(chapters[0]), ...verified(chapters[0])];
  assert.deepEqual(continuationChapterIds(index.deep, history, null), [chapters[0].id, chapters[1].id]);
  assert.equal(view(history).next?.destination.id, chapters[1].id);
  const session = {
    phase: 'repair', accountScope: 'account', chapterVersion: DEEP_VERSION,
    route: { source: chapters[2].id },
  } as StudySessionState;
  const lesson = todayLesson(chapters, history, null, session, 'account');
  assert.equal(lesson?.chapter.id, chapters[2].id);
  assert.equal(lesson?.resume, true);
  assert.equal(todayLesson(chapters, history, null, session, 'other')?.chapter.id, chapters[1].id);
});

test('review, lesson, then the highest applicable extra step', () => {
  const current = chapters[2];
  const checked = [...verified(chapters[0]), ...verified(chapters[1]), visit(current)];
  const snapshot = { ...emptySnapshot(), study: checked };
  snapshot.wordReviews['word:recall'] = { due: today, streak: 0, lastAt: beforeToday, attempts: 1 };
  snapshot.wordReviews['word:recognition'] = { due: today, streak: 0, lastAt: beforeToday, attempts: 1 };
  const queue = buildDailyQueue([wordSource, endingSource], snapshot, {
    wordIds: new Set(projection.wordIds), exercises: new Map(), lessonIds: new Set(),
    missions: new Map(), lessonExercises: new Map(),
  }, now.getTime(), 5);
  const data = view(checked, { snapshot, queue });
  assert.deepEqual(data.plan.map(item => item.destination.page), ['review', 'learn', 'life']);
  assert.equal(data.plan[0].detail, '1 слово');
  assert.equal(data.plan[2].destination.id, life.id);
  assert.equal(data.minutes, data.plan.reduce((sum, item) => sum + item.minutes, 0));
  assert.deepEqual(data.next?.steps, ['done', 'done', 'current']);
  assert.equal(view([visit(current)]).plan[2].destination.id, academy.id);

  const mistakes: StudyEvidence[] = current.exercises.map((item, i) => ({
    ...visit(current), id: 'miss-' + i, exerciseId: item.id, mode: 'practice', action: 'attempt',
    status: i === 0 ? 'spelling' : 'incorrect',
  }));
  assert.equal(view([...checked, ...mistakes.slice(0, 2)]).plan[2].destination.page, 'life');
  assert.equal(view([...checked, ...mistakes]).plan[2].destination.id, legacy.id);
});

test('all chapters done and review clear offers early review', () => {
  const data = view(chapters.flatMap(verified));
  assert.equal(data.done, true);
  assert.equal(data.completed, chapters.length);
  const html = renderToString(createElement(TodayPageContent, { data, navigate() {} }));
  assert.match(html, /План на сегодня выполнен/);
  assert.match(html, /Повторить заранее/);
});

test('a practice series completed today can finish the daily plan', () => {
  const [first] = chapters;
  const attempts: StudyEvidence[] = first.exercises.map(item => ({
    ...visit(first), id: item.id, action: 'attempt', exerciseId: item.id, mode: 'practice', status: 'correct',
  }));
  const withoutReading = {
    ...projection,
    chapters: projection.chapters.map(item => ({ ...item, academyId: undefined })),
  };
  assert.equal(view(attempts, { projection: withoutReading }).done, true);
  assert.equal(view(attempts.map(event => ({ ...event, at: beforeToday })), { projection: withoutReading }).done, false);
});

test('Bucharest midnight shifts the plan date and marks today separately from previous activity', () => {
  const [first] = chapters;
  const attempt: StudyEvidence = {
    ...visit(first, beforeToday), action: 'attempt', exerciseId: first.exercises[0].id, mode: 'practice',
  };
  const before = view([attempt], { now: new Date(beforeToday) });
  const after = view([attempt]);
  assert.equal(before.date, '2026-11-30');
  assert.equal(after.date, '2026-12-01');
  assert.match(after.dateLabel, /1 декабря/);
  assert.deepEqual(after.weekdays.slice(0, 2).map(day => [day.active, day.current]), [[true, false], [false, true]]);
  assert.equal(after.streak, 1);
});

test('TodayPage server shell and loaded Today content render from fixtures', () => {
  const learning = { snapshot: emptySnapshot(), accountScope: null, status: 'saved' } as Learning;
  const shell = renderToString(createElement(TodayPage, { learning, navigate() {} }));
  assert.match(shell, /Загружаем план на сегодня/);
  const html = renderToString(createElement(TodayPageContent, { data: view([visit(chapters[0])]), navigate() {} }));
  assert.match(html, /<h1[^>]*>Сегодня/);
  assert.match(html, /lang="ro"[^>]*>A fi/);
  assert.match(html, /Eu sunt aici\./);
  assert.match(html, /Послушать пример/);
  assert.match(html, /Раздел 1 «Глаголы» · глава 1 из 3/);
  assert.match(html, /Продолжить урок/);
  assert.match(html, /aria-keyshortcuts="Enter"/);
  assert.equal((html.match(/data-variant="primary"/g) ?? []).length, 1);
});
