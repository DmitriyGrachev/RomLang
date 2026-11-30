import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { register } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setImmediate } from 'node:timers/promises';
import { after, test } from 'node:test';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import type { Learning } from '../app/components/useLearning';
import { ActiveStudySession } from '../lib/course/active-study-session.ts';
import { academyUnits } from '../lib/course/academy.ts';
import { createContentClient, type ContentIndex, type TodayProjection } from '../lib/course/content-client.ts';
import { exerciseMap, practiceExerciseMap } from '../lib/course/data.ts';
import { deepChapterMap } from '../lib/course/deep.ts';
import { DEEP_VERSION } from '../lib/course/deep-grading.ts';
import type { StudyEvidence } from '../lib/course/deep-types.ts';
import { courseContinuation } from '../lib/course/next-action.ts';
import { emptySnapshot } from '../lib/course/records.ts';
import { dueReviewSummary } from '../lib/course/round.ts';
import { startStudySession, studySessionStorageKey } from '../lib/course/study-session-core.ts';
import type { Snapshot } from '../lib/course/types.ts';
import { loadTodayContent, subscribeTodayContent, type TodayLoadResult } from '../lib/course/view-data/today-content.ts';
import { todayReviewSummary, todayViewData } from '../lib/course/view-data/today.ts';
import { unitEvidence } from '../lib/course/writing.ts';
import { buildContentBundles } from '../scripts/build-content-bundles.mjs';

register('./fixtures/jsx-loader.mjs', import.meta.url);
const { default: TodayPage, TodayPageContent } = await import('../app/screens/TodayPage.tsx');

const directory = mkdtempSync(join(tmpdir(), 'romlang-today-'));
after(() => rmSync(directory, { recursive: true, force: true }));
const { bundlePaths } = buildContentBundles(directory);
const index = JSON.parse(readFileSync(join(directory, 'index.json'), 'utf8')) as ContentIndex;
const projection = JSON.parse(readFileSync(join(directory, bundlePaths['today.json']), 'utf8')) as TodayProjection;
const first = projection.chapters[0];
const studyChapter = projection.chapters.find(chapter => chapter.id === 'G.A1.03')!;
const today = '2026-11-30T22:00:00Z';
const beforeToday = '2026-11-30T21:59:59Z';
const now = new Date(today);
const accountScope = 'a'.repeat(64);
const visit = (chapter: { id: string }, at = today): StudyEvidence => ({
  id: chapter.id + '.view', chapterId: chapter.id, chapterVersion: DEEP_VERSION,
  action: 'view', viewIntent: 'study', at, skill: 'grammar', assisted: false,
});
const legacyAttempt = (exerciseId: string): Snapshot['attempts'][string][number] => ({
  exerciseId, at: today, answer: 'răspuns', correct: true, spelling: false, assisted: false, skill: 'grammar', tag: 'grammar',
});

function studyAttempt(
  chapter: TodayProjection['chapters'][number],
  item: TodayProjection['chapters'][number]['exercises'][number],
  at = today,
): StudyEvidence {
  return {
    ...visit(chapter, at), id: item.id, action: 'attempt', exerciseId: item.id, mode: item.mode,
    objectiveId: item.objectiveId, familyId: item.familyId, status: 'correct', novel: true,
    practiceRevision: item.practiceRevision, answer: 'răspuns',
  };
}

function request(history: StudyEvidence[] = []) {
  return { history, preferences: emptySnapshot().preferences, accountScope: null, memory: null, storage: null };
}

function fixture() {
  const requests: string[] = [];
  const client = createContentClient(path => {
    requests.push(path);
    return Promise.resolve(new Response(readFileSync(join(directory, decodeURIComponent(path.slice('/content/'.length))), 'utf8')));
  });
  return { client, chapterLoads: () => requests.filter(path => /\/deep\/.*\.json$/.test(path)) };
}

function view(snapshot = emptySnapshot(), at = now) {
  const continuation = courseContinuation({ study: snapshot.study, preferences: snapshot.preferences }, projection);
  return todayViewData({
    content: { index, projection, continuation, example: continuation?.chapter.examples[0], savedSession: false, bookmarked: false },
    snapshot, now: at,
  });
}

function render(data: ReturnType<typeof view>) {
  return renderToString(createElement(TodayPageContent, { data, navigate() {} }));
}

test('the first lesson has one start action and the loading shell renders with session memory', () => {
  const data = view();
  assert.equal(data.firstLesson, true);
  assert.deepEqual(data.next?.destination, { page: 'learn', id: first.id + '~study' });
  assert.match(render(data), /Начните с первого урока/);
  assert.equal((render(data).match(/<button/g) ?? []).length, 1);
  const learning = { snapshot: emptySnapshot(), accountScope: null, status: 'saved' } as Learning;
  const shell = renderToString(createElement(TodayPage, { learning, navigate() {}, sessionMemory: new ActiveStudySession() }));
  assert.match(shell, /Загружаем план на сегодня/);
});

test('the projection supplies the section, chapter title and Romanian example', () => {
  const data = view({ ...emptySnapshot(), study: [visit(studyChapter)] });
  const section = projection.sections.find(item => item.id === studyChapter.sectionId)!;
  assert.equal(data.next?.steps.length, section.chapterIds.length);
  assert.equal(data.next?.steps[section.chapterIds.indexOf(studyChapter.id)], 'current');
  assert(data.next?.context.includes(section.title));
  assert.deepEqual(data.next?.example, studyChapter.examples[0]);
  const html = render(data);
  assert.match(html, /<h1[^>]*>Сегодня/);
  assert.match(html, /lang="ro"/);
  assert.match(html, /Послушать пример/);
  assert.match(html, /Продолжить урок/);
  assert.match(html, /aria-keyshortcuts="Enter"/);
});

test('a saved chapter or cross-chapter mistakes round keeps its exact route and display chapter', async () => {
  const other = projection.chapters.find(chapter => chapter.id === 'G.B1.01')!;
  const attemptedAt = new Date(Date.now() - 60_000).toISOString();
  const history = [studyChapter, other].map(chapter => ({
    ...studyAttempt(chapter, chapter.exercises.find(item => item.mode === 'practice')!, attemptedAt),
    status: 'incorrect' as const,
  }));
  const chapters = [studyChapter, other].map(chapter => deepChapterMap.get(chapter.id)!);
  for (const source of [studyChapter.id, 'mistakes']) {
    const id = source + '~5';
    const round = startStudySession({ source, id, size: 5 }, history, accountScope, { chapters })!;
    const storage = {
      getItem: (key: string) => key === studySessionStorageKey(accountScope) ? JSON.stringify(round) : null,
      setItem() {},
    };
    const { client, chapterLoads } = fixture();
    const content = (await loadTodayContent({ ...request(history), accountScope, storage }, client))!;
    assert.equal(content.savedSession, true, id);
    assert.equal(content.continuation?.chapter.id, round.items[0].chapterId);
    assert.deepEqual(todayViewData({ content, snapshot: { ...emptySnapshot(), study: history }, now }).next?.destination,
      { page: 'learn', id });
    assert.equal(chapterLoads().length, source === 'mistakes' ? 2 : 1);
  }
});

test('guest memory and current-account memory take precedence, and invalid storage is rejected', async () => {
  const source = studyChapter.id;
  const chapters = [deepChapterMap.get(source)!];
  const route = { source, id: source + '~5', size: 5 } as const;
  const guest = startStudySession(route, [], null, { chapters })!;
  const missingDraft = { ...guest, accountScope, contentKey: 'invalid' };
  let storageReads = 0;
  const storage = {
    getItem(key: string) {
      if (key !== studySessionStorageKey(accountScope)) return null;
      storageReads++;
      return JSON.stringify(missingDraft);
    },
    setItem() {},
  };
  const { client, chapterLoads } = fixture();
  assert.equal((await loadTodayContent({ ...request(), memory: guest, storage }, client))?.continuation?.id, route.id);
  assert.equal((await loadTodayContent({ ...request(), memory: { ...guest, accountScope }, accountScope, storage }, client))?.continuation?.id, route.id);
  assert.equal(storageReads, 0);
  assert.equal(chapterLoads().length, 0);
  const invalid = await loadTodayContent({ ...request(), memory: guest, accountScope, storage }, client);
  assert.equal(invalid?.savedSession, false);
  assert.equal(invalid?.continuation?.id, first.id + '~study');
  assert.equal(storageReads, 1);
});

test('completed practice opens control, and the delayed check keeps its retention target', () => {
  const practice = first.exercises.filter(item => item.mode === 'practice').map(item => studyAttempt(first, item));
  const snapshot = { ...emptySnapshot(), study: practice };
  const control = view(snapshot);
  assert.deepEqual(control.next?.destination, { page: 'deep-practice', id: first.id + '~control' });
  assert.equal(control.plan[1].destination, control.next?.destination);
  assert.equal(control.done, false);
  assert.equal((render(control).match(/data-variant="primary"/g) ?? []).length, 1);
  assert.match(render(control), /aria-keyshortcuts="Enter"[^>]*>Проверить себя/);

  const checkedAt = '2026-11-28T20:00:00Z';
  const check = first.exercises.find(item => item.mode === 'control')!;
  const earlierPractice = practice.map(event => ({ ...event, at: checkedAt }));
  const delayed = view({ ...snapshot, study: [...earlierPractice, studyAttempt(first, check, checkedAt)] });
  assert.deepEqual(delayed.next?.destination, { page: 'deep-practice', id: first.id + '~retention' });
  assert.match(render(delayed), /aria-keyshortcuts="Enter"[^>]*>Повторить тему/);
});

test('all retained chapters and an empty review queue offer early review', () => {
  const study: StudyEvidence[] = projection.chapters.flatMap(chapter => chapter.objectives.flatMap(objective =>
    (['control', 'control', 'retention'] as const).map((mode, i) => ({
      ...visit(chapter, `2026-11-${20 + i}T10:00:00Z`), id: objective.id + '.' + i, action: 'attempt',
      status: 'correct', novel: true, mode, exerciseId: objective.id + '.e' + i,
      familyId: objective.id + '.f' + i, objectiveId: objective.id,
    })),
  ));
  const data = view({ ...emptySnapshot(), study });
  assert.equal(data.completed, 120);
  assert.equal(data.done, true);
  assert.match(render(data), /План на сегодня выполнен/);
  assert.match(render(data), /Повторить заранее/);
});

test('Today Review matches the shell for the whole catalog, including unattempted practice bank items', () => {
  const snapshot = emptySnapshot();
  const ids = new Set([...Object.keys(index.exerciseOwner), ...Object.keys(index.fragmentOwners.exerciseBundles)]);
  for (const id of ids) snapshot.reviews[id] = { due: today, streak: 0 };
  const bankIds = new Set(practiceExerciseMap.keys());
  function shellSummary() {
    return dueReviewSummary(snapshot.reviews, snapshot.attempts, exerciseMap, bankIds, now.getTime());
  }
  assert.deepEqual(todayReviewSummary(index, snapshot, now), shellSummary());
  for (const id of ids) snapshot.attempts[id] = [legacyAttempt(id)];
  assert.deepEqual(todayReviewSummary(index, snapshot, now), shellSummary());

  const sample = emptySnapshot();
  const exerciseId = [...exerciseMap.keys()].find(id => !bankIds.has(id))!;
  sample.reviews[exerciseId] = { due: today, streak: 0 };
  sample.wordReviews['word:recall'] = { due: today, streak: 0, lastAt: beforeToday, attempts: 1 };
  const data = view(sample);
  assert.equal(data.plan[0].detail, '1 задание');
  assert.deepEqual(data.plan[0].destination, { page: 'review' });
  assert.match(render(data), /aria-label="Начать повторение"[^>]*>Начать повторение/);
});

test('opening Today loads zero chapters for a new learner and for a learner with 120 views', async () => {
  const history = projection.chapters.map(chapter => visit(chapter));
  assert.equal(history.length, 120);
  for (const study of [[], history]) {
    const { client, chapterLoads } = fixture();
    const content = await loadTodayContent(request(study), client);
    assert(content?.continuation);
    assert.equal(chapterLoads().length, 0);
  }
});

test('earned minutes roll over at midnight in Bucharest and retain a completed objective review', () => {
  const check = first.exercises.find(item => item.mode === 'control')!;
  const earlier = studyAttempt(first, check, beforeToday);
  const before = view({ ...emptySnapshot(), study: [earlier] }, new Date(beforeToday));
  const after = view({ ...emptySnapshot(), study: [earlier] });
  assert.equal(before.date, '2026-11-30');
  assert.equal(before.minutesDone, 1);
  assert.equal(after.date, '2026-12-01');
  assert.equal(after.minutesDone, 0);
  assert.match(after.dateLabel, /1 декабря/);
  assert.deepEqual(after.weekdays.slice(0, 2).map(day => [day.active, day.current]), [[true, false], [false, true]]);
  assert.equal(after.streak, 1);
  const reviewed = { ...studyAttempt(first, check), studyIntent: 'review' as const };
  const done = view({ ...emptySnapshot(), study: [reviewed] });
  assert.equal(done.plan[0].done, true);
  assert.equal(done.minutesDone, 1);
});

test('an old extra stays completed without crediting five minutes today', () => {
  const chapter = projection.chapters.find(item => item.legacyLessonIds.length
    && item.exercises.filter(exercise => exercise.mode === 'practice').length >= 3)!;
  const earlier = '2026-11-29T10:00:00Z';
  const study = chapter.exercises.filter(item => item.mode === 'practice').slice(0, 3).map(item => ({
    ...studyAttempt(chapter, item, earlier), status: 'incorrect' as const,
  }));
  const snapshot = { ...emptySnapshot(), study };
  snapshot.completed[chapter.legacyLessonIds[0]] = earlier;
  const data = view(snapshot);
  assert.equal(data.plan.at(-1)?.title, 'Ещё практика по теме');
  assert.equal(data.plan.at(-1)?.minutes, 5);
  assert.equal(data.plan.at(-1)?.done, true);
  assert.equal(data.minutesDone, 0);
});

test('the Academy extra matches unitEvidence for the projected required writing task', () => {
  const chapter = projection.chapters.find(chapter => chapter.level === 'B2' && chapter.academyId === 'ACA.B2.13')!;
  const academy = academyUnits.find(unit => unit.id === chapter.academyId)!;
  const exerciseIds = [...academy.exercises, ...academy.readings.flatMap(item => item.questions), ...academy.checkpoint]
    .map(item => item.id);
  const snapshot = { ...emptySnapshot(), study: [visit(chapter)] };
  snapshot.attempts = Object.fromEntries(exerciseIds.map(id => [id, [legacyAttempt(id)]]));
  const alternate = Object.entries(index.fragmentOwners.writing).find(([id, [group, owner]]) =>
    group === 'academy' && owner === academy.id && id !== academy.writing.id)?.[0];
  assert(alternate);
  const draft: Snapshot['writing'][string] = {
    text: 'Un text', revisions: [], criteria: [], drafts: {}, scenario: 'main', modelViewed: false,
  };
  function assertCompletion(expected: boolean) {
    const extra = view(snapshot).plan.at(-1);
    assert.equal(extra?.title, 'Чтение и письмо');
    assert.deepEqual(extra?.destination, { page: 'academy', id: academy.id });
    assert.equal(extra?.done, unitEvidence(academy, snapshot).completed);
    assert.equal(extra?.done, expected);
  }
  snapshot.writing[alternate] = draft;
  assertCompletion(false);
  snapshot.writing[academy.writing.id] = draft;
  assertCompletion(true);
  delete snapshot.attempts[academy.checkpoint[0].id];
  assertCompletion(false);
});

test('a content update discards an in-flight chapter fallback and publishes one release', async () => {
  const oldStarted = Promise.withResolvers<void>();
  const oldResponse = Promise.withResolvers<Response>();
  const fresh = Promise.withResolvers<void>();
  const chapterKey = `deep/${first.id}.json`;
  const chapterLoads: string[] = [];
  const releases = ['old', 'new'].map(contentHash => ({
    ...index, contentHash, bundlePaths: { 'today.json': `${contentHash}/today.json`, [chapterKey]: `${contentHash}/${chapterKey}` },
    deep: index.deep.map(chapter => ({ ...chapter, title: contentHash + ' title' })),
  }));
  let release = releases[0];
  const client = createContentClient(async path => {
    if (path === '/content/index.json') return Response.json(release);
    if (path.endsWith('/today.json')) {
      return Response.json({
        ...projection,
        chapters: [{ ...first, examples: [], summary: path.split('/')[2] }, ...projection.chapters.slice(1)],
      });
    }
    chapterLoads.push(path);
    if (path === '/content/old/' + chapterKey) {
      oldStarted.resolve();
      return oldResponse.promise;
    }
    return Response.json({ chapter: { ...first, examples: [{ ro: 'Un exemplu nou', ru: 'Новый пример' }] } });
  });
  const results: (TodayLoadResult | undefined)[] = [];
  const unsubscribe = subscribeTodayContent(request(), result => {
    results.push(result);
    if (result) fresh.resolve();
  }, client);
  try {
    await oldStarted.promise;
    release = releases[1];
    await client.revalidateIndex('old');
    await fresh.promise;
    oldResponse.resolve(Response.json({ chapter: { ...first, examples: [{ ro: 'Vechi', ru: 'Старый пример' }] } }));
    await setImmediate();
    assert.equal(results.length, 2);
    assert.equal(results[0], undefined);
    const result = results[1];
    assert(result && 'content' in result);
    assert.equal(result.content.index.contentHash, 'new');
    assert.equal(result.content.continuation?.chapter.summary, 'new');
    assert.equal(result.content.example?.ro, 'Un exemplu nou');
    assert.deepEqual(chapterLoads, ['/content/old/' + chapterKey, '/content/new/' + chapterKey]);
  } finally {
    unsubscribe();
  }
});
