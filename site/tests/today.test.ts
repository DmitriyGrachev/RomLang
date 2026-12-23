import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { register } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { setImmediate } from 'node:timers/promises';
import { after, test } from 'node:test';
import { act, createElement } from 'react';
import { renderToString } from 'react-dom/server';
import type { Learning } from '../app/components/useLearning';
import { useReviewCount } from '../app/components/useReviewCount.ts';
import { ActiveStudySession } from '../lib/course/active-study-session.ts';
import { academyUnits } from '../lib/course/academy.ts';
import { reviewableExercises } from '../lib/course/clinic.ts';
import { createLearningSyncV2 } from '../lib/course/client-sync-v2.ts';
import { createContentClient, type ContentIndex, type TodayProjection } from '../lib/course/content-client.ts';
import { dueStudyChapters } from '../lib/course/daily-study.ts';
import { catalog, exerciseMap, practiceExerciseMap } from '../lib/course/data.ts';
import { deepChapterMap, deepChapters } from '../lib/course/deep.ts';
import { DEEP_VERSION } from '../lib/course/deep-grading.ts';
import { isOptionalChapter } from '../lib/course/learner-path.ts';
import { envelopeFromEvents, resumeEnvelope, toWire } from '../lib/course/learning-state.ts';
import { SCHEDULE_POLICY } from '../lib/course/retention-schedule.ts';
import { GRADING_RULES } from '../lib/course/grading-rules.ts';
import type { StudyEvidence } from '../lib/course/deep-types.ts';
import { endingCardMap } from '../lib/course/ending-practice.ts';
import { completedChapterCount, courseContinuation } from '../lib/course/next-action.ts';
import { chapterLearningState, resumeSessionDestination } from '../lib/course/study-navigation.ts';
import { emptySnapshot, reduceEvents } from '../lib/course/records.ts';
import { dueReviewSummary, reviewSources } from '../lib/course/round.ts';
import {
  advanceStudySession, parseStudySessionRoute, readStoredStudySession, recordStudySessionAttempt,
  startStudySession, studySessionStep, studySessionStorageKey,
} from '../lib/course/study-session.ts';
import type { Snapshot } from '../lib/course/types.ts';
import { requiredProjection, loadTodayContent, loadVocabulary, subscribeTodayContent, vocabularySourceIds, type TodayLoadResult } from '../lib/course/view-data/today-content.ts';
import { legacyReviewCatalog, reviewQueueData, todayReviewSummary } from '../lib/course/view-data/review.ts';
import { legacySource } from '../lib/course/review-queue.ts';
import { minutesLabel, todayViewData } from '../lib/course/view-data/today.ts';
import { mount } from './fixtures/lesson-hook-harness.mjs';
import { unitEvidence } from '../lib/course/writing.ts';
import { buildContentBundles } from '../scripts/build-content-bundles.mjs';
import { todayRoot } from './fixtures/today-dom.ts';

register('./fixtures/jsx-loader.mjs', import.meta.url, { data: { lessonInteractions: true } });
register('./fixtures/today-jsx-loader.mjs', import.meta.url);
const { default: TodayPage, TodayPageContent } = await import('../app/screens/TodayPage.tsx');
const { default: PracticeHub } = await import('../app/components/PracticeHub.tsx');
const { default: ReferencePage } = await import('../app/screens/ReferencePage.tsx');

const directory = mkdtempSync(join(tmpdir(), 'romlang-today-'));
after(() => rmSync(directory, { recursive: true, force: true }));
const { bundlePaths } = buildContentBundles(directory);
const index = JSON.parse(readFileSync(join(directory, 'index.json'), 'utf8')) as ContentIndex;
const fullProjection = JSON.parse(readFileSync(join(directory, bundlePaths['today.json']), 'utf8')) as TodayProjection;
const projection = requiredProjection(fullProjection);
const first = projection.chapters.toSorted((a, b) => a.order - b.order)[0];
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
  return { snapshot: { ...emptySnapshot(), study: history }, accountScope: null, sessionMemory: null, storage: null };
}

function bundleResponse(path: string) {
  return Promise.resolve(new Response(readFileSync(join(directory, decodeURIComponent(path.slice('/content/'.length))), 'utf8')));
}

function fixture() {
  const requests: string[] = [];
  const client = createContentClient(path => {
    requests.push(path);
    return bundleResponse(path);
  });
  return { client, chapterLoads: () => requests.filter(path => /\/deep\/.*\.json$/.test(path)) };
}

function view(
  snapshot = emptySnapshot(), at = now,
  continuation = courseContinuation({ study: snapshot.study, preferences: snapshot.preferences }, projection),
) {
  const review = reviewQueueData({ index, projection, chapters: deepChapterMap, snapshot, now: +at });
  return todayViewData({
    content: { index, projection, continuation, example: continuation?.chapter.examples[0], savedSession: false, bookmarked: false, review },
    snapshot, now: at,
  });
}

function render(data: ReturnType<typeof view>) {
  return renderToString(createElement(TodayPageContent, { data, navigate() {},
    source: { plan: data.speaking, index, snapshot: emptySnapshot() },
  })).replaceAll('<!-- -->', '');
}

test('the first lesson has one start action and the loading shell renders with session memory', () => {
  const data = view();
  assert.equal(data.firstLesson, true);
  assert.deepEqual(data.next?.destination, { page: 'learn', id: first.id });
  const html = render(data);
  assert.deepEqual(data.speaking.steps.map(s => [s.page, s.id]), [['learn', first.id], ['talk', first.id]]);
  assert.match(html, /Поздоровайся и поблагодари/);
  assert.match(html, /Начать урок/);
  assert.match(html, /Есть только 3 минуты/);
  assert.match(html, /Послушать «Bună ziua!»/);
  assert.match(html, /Добрый день!/);
  assert.equal(html.match(/class="rl-day-primary"/g)?.length, 1);
  const learning = { snapshot: emptySnapshot(), accountScope: null, status: 'saved' } as Learning;
  const shell = renderToString(createElement(TodayPage, { learning, navigate() {}, sessionMemory: new ActiveStudySession() }));
  assert.match(shell, /Загружаем план на сегодня/);
});

test('короткое повторение открывается из плана и показывает ответ после сравнения', async t => {
  const { root, container, close } = todayRoot();
  const doc = container.ownerDocument;
  const create = doc.createElement.bind(doc);
  const showModal = t.mock.fn();
  t.mock.method(doc, 'createElement', (tag: string) => {
    const node = create(tag);
    return tag === 'dialog' ? Object.assign(node, { showModal }) : node;
  });
  // Use only projected examples so the shared chapter cache stays cold for the menu tests.
  const data = view();
  const navigate = t.mock.fn();
  try {
    await act(() => root.render(createElement(TodayPageContent, {
      data, navigate, source: { plan: { ...data.speaking, vocabularyId: undefined }, index, snapshot: emptySnapshot() },
    })));
    await act(() => container.findButton('Есть только 3 минуты')!.click());
    assert.equal(showModal.mock.callCount(), 1);
    const dialog = container.children[0].children.find(node => node.tagName === 'DIALOG')!;
    assert.match(dialog.textContent, /Повтори вслух/);
    assert.match(dialog.textContent, /Добрый день!/);
    assert.doesNotMatch(dialog.textContent, /Bună ziua!/);
    await act(() => dialog.findButton('Сравнить с образцом')!.click());
    assert.match(dialog.textContent, /Bună ziua!/);
    assert.equal(navigate.mock.callCount(), 0);
  } finally {
    await close();
  }
});

test('Найти сохраняет карту, диагностику и переход к тренировке', () => {
  const html = renderToString(mount().render(ReferencePage, { navigate() {} }));
  assert.match(html, />Найти</);
  assert.match(html, />Карта румынского</);
  assert.deepEqual(
    ['diagnostic', 'training'].filter(page => !html.includes('href="?page=' + page + '"')),
    [],
    'В «Найти» должны оставаться переходы к диагностике и тренировке',
  );
  assert.match(html, /Узнать свой уровень/);
});


test('Today continues an interrupted lesson after reading or practice without a saved legacy round', () => {
  const read: StudyEvidence = { ...visit(studyChapter), action: 'read' };
  const practice = studyAttempt(studyChapter, studyChapter.exercises.find(item => item.mode === 'practice')!);
  for (const event of [read, practice]) {
    const snapshot = emptySnapshot();
    snapshot.preferences.dailyTarget = 15;
    snapshot.study = [event];
    const data = view(snapshot);
    assert.equal(data.next?.action, 'Продолжить урок', event.action);
    assert.deepEqual(data.next?.destination, { page: 'learn', id: 'G.A1.03' }, event.action);
    assert.equal(data.plan.find(item => item.destination.page === 'learn')?.destination, data.next?.destination);
  }
});

test('the projection supplies the section, chapter title and Romanian example', () => {
  const data = view({ ...emptySnapshot(), study: [visit(studyChapter)] });
  const section = projection.sections.find(item => item.id === studyChapter.sectionId)!;
  assert.equal(data.next?.steps.length, section.chapterIds.length);
  assert.equal(data.next?.steps[section.chapterIds.indexOf(studyChapter.id)], 'current');
  assert(data.next?.context.includes(section.title));
  assert.deepEqual(data.next?.example, studyChapter.examples[0]);
  const html = render(data);
  assert.match(html, /<h1[^>]*>План на сегодня/);
  assert.equal(data.speaking.steps[0].id, studyChapter.id);
  assert.match(html, /lang="ro"/);
  assert.ok(html.includes('Послушать «' + studyChapter.examples[0].ro + '»'));
  assert.match(html, /Продолжить урок/);
  assert.match(html, /aria-keyshortcuts="Enter"/);
});

test('saved chapter and mistakes rounds navigate to LearningSession and restore the current step and draft', async () => {
  const other = projection.chapters.find(chapter => chapter.id === 'G.B1.01')!;
  const attemptedAt = new Date(Date.now() - 60_000).toISOString();
  const history = [studyChapter, other].map(chapter => ({
    ...studyAttempt(chapter, chapter.exercises.find(item => item.mode === 'practice')!, attemptedAt),
    status: 'incorrect' as const,
  }));
  const chapters = [studyChapter, other].map(chapter => deepChapterMap.get(chapter.id)!);
  for (const source of [studyChapter.id, 'mistakes']) {
    const id = source + '~5';
    const round = { ...startStudySession({ source, id, size: 5 }, history, accountScope, { chapters })!, draft: 'Un răspuns în lucru' };
    const storage = {
      getItem: (key: string) => key === studySessionStorageKey(accountScope) ? JSON.stringify(round) : null,
      setItem() {},
    };
    const { client, chapterLoads } = fixture();
    const content = (await loadTodayContent({ ...request(history), accountScope, storage }, client))!;
    assert.equal(content.savedSession, true, id);
    const destination = todayViewData({ content, snapshot: { ...emptySnapshot(), study: history }, now }).next?.destination;
    assert.deepEqual(destination, { page: 'session', id });
    const restored = readStoredStudySession(storage, accountScope, history)!;
    assert.deepEqual(parseStudySessionRoute(destination?.id, history), restored.route);
    assert.deepEqual(studySessionStep(restored), studySessionStep(round));
    assert.equal(restored.draft, round.draft);
    // Both failed attempts are review candidates, even when the resumed round uses one chapter.
    assert.equal(chapterLoads().length, 2);
  }
});

test('an advanced mistakes round displays the chapter of the current step', async () => {
  const other = projection.chapters.find(chapter => chapter.id === 'G.B1.01')!;
  const chapters = [studyChapter, other].map(chapter => deepChapterMap.get(chapter.id)!);
  const startedAt = Date.now();
  const history: StudyEvidence[] = [studyChapter, other].map((chapter, i) => {
    const exercise = chapters[i].exercises.find(item => item.mode === 'practice' && item.kind === 'gap')!;
    return { ...studyAttempt(chapter, exercise, new Date(startedAt - 1000 - i).toISOString()), status: 'incorrect' };
  });
  const round = startStudySession({ source: 'mistakes', id: 'mistakes~5', size: 5 }, history, accountScope, { chapters, now: startedAt })!;
  assert.deepEqual(round.items.map(item => item.chapterId), ['G.A1.03', 'G.B1.01']);
  const confirmed = { ...history[0], id: 'confirmed-first', at: new Date(startedAt).toISOString(), status: 'correct' as const, rules: GRADING_RULES };
  const advanced = { ...advanceStudySession(recordStudySessionAttempt(round, confirmed), startedAt), draft: 'draft for B1' };
  history.push(confirmed);
  const input = { ...request(history), accountScope };
  const storage = {
    getItem: (key: string) => key === studySessionStorageKey(accountScope) ? JSON.stringify(advanced) : null,
    setItem() {},
  };
  const restored = readStoredStudySession(storage, accountScope, history)!;
  assert.equal(studySessionStep(restored)?.position, 2);
  assert.equal(studySessionStep(restored)?.item.chapterId, other.id);
  assert.equal(restored.draft, advanced.draft);
  const { client } = fixture();
  const content = (await loadTodayContent({ ...input, storage }, client))!;
  assert.equal(content.continuation?.chapter.id, other.id);
  const data = todayViewData({ content, snapshot: { ...emptySnapshot(), study: history }, now });
  assert.deepEqual(data.next?.destination, { page: 'session', id: 'mistakes~5' });
  assert.equal(data.next?.title, index.deep.find(chapter => chapter.id === other.id)?.title);
});

test('guest memory and current-account memory take precedence, and invalid storage is rejected', async () => {
  const source = studyChapter.id;
  const chapters = [deepChapterMap.get(source)!];
  const route = { source, id: source + '~5', size: 5 } as const;
  const guest = { ...startStudySession(route, [], null, { chapters })!, draft: 'Un răspuns' };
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
  const sessionMemory = new ActiveStudySession();
  sessionMemory.remember(guest);
  const content = (await loadTodayContent({ ...request(), sessionMemory, storage }, client))!;
  const destination = todayViewData({ content, snapshot: emptySnapshot(), now }).next?.destination;
  assert.deepEqual(destination, { page: 'session', id: route.id });
  assert.deepEqual(parseStudySessionRoute(destination?.id, []), guest.route);
  assert.equal(studySessionStep(guest)?.position, 1);
  assert.equal(guest.draft, 'Un răspuns');
  sessionMemory.remember({ ...guest, accountScope });
  assert.equal((await loadTodayContent({ ...request(), sessionMemory, accountScope, storage }, client))?.continuation?.id, route.id);
  assert.equal(storageReads, 0);
  assert.equal(chapterLoads().length, 1);
  sessionMemory.remember(guest);
  const invalid = await loadTodayContent({ ...request(), sessionMemory, accountScope, storage }, client);
  assert.equal(invalid?.savedSession, false);
  assert.equal(invalid?.continuation?.id, first.id + '~study');
  assert.equal(storageReads, 1);
  assert.equal(sessionMemory.read(), guest);
});

test('completed practice opens control separately after the daily target', () => {
  const practice = first.exercises.filter(item => item.mode === 'practice').map(item => studyAttempt(first, item));
  const snapshot = request([{ ...visit(first), action: 'read' }, ...practice]).snapshot;
  const control = view(snapshot);
  assert.deepEqual(control.next?.destination, { page: 'deep-practice', id: first.id + '~control' });
  assert.equal(control.next?.example, undefined);
  assert.equal(control.next?.goal, 'Проверь себя самостоятельно');
  assert.match(control.next?.title ?? '', /^Проверка главы/);
  assert.equal(control.next?.optional, false);
  assert.equal(control.done, false);
  assert.equal(control.practiced, 1);
  assert.equal(control.independent, 0);
  assert.equal(control.minutesRemaining, 2);
  assert.equal(control.next?.progress, 0);
  assert.equal(control.next?.action, 'Проверить себя');
  assert.ok(control.plan.some(step => step.done && step.title === 'Дневная порция выполнена'));
  assert.doesNotMatch(render(control), /выполнено \d+%/);
  assert.deepEqual(control.speaking.steps.map(s => [s.page, !!s.done]), [['learn', true], ['talk', false], ['sets', false]]);
  assert.equal(render(control).match(/class="rl-day-primary"/g)?.length, 1);
  assert.match(render(control), /aria-keyshortcuts="Enter"[^>]*>Начать разговор/);
});

test('exhausting every control closes the portion until phrase review and shows the later control date', () => {
  const practice = first.exercises.filter(item => item.mode === 'practice').map(item => studyAttempt(first, item));
  const errors = first.exercises.filter(item => item.mode === 'control').map(item => ({
    ...studyAttempt(first, item), status: 'incorrect' as const, schedulePolicy: SCHEDULE_POLICY,
  }));
  const snapshot = request([...practice, ...errors]).snapshot;
  assert.equal(view(request(snapshot.study.slice(0, -1)).snapshot).done, false);
  const data = view(snapshot);
  assert.equal(data.tasks, practice.length + errors.length);
  assert.equal(data.done, true);
  assert.equal(data.next, undefined);
  assert.equal(data.minutesRemaining, 0);
  const phrasesDue = +now + 86_400_000;
  const controlDue = +now + 21 * 86_400_000;
  assert.equal(data.nextReviewDue, phrasesDue);
  assert.equal(data.plan.some(item => item.destination.page === 'deep-practice'), false);
  assert.match(data.waitingForCheck ?? '', /будет доступна 22 декабря/);
  assert.match(render(data), /Начать разговор/);
  assert.doesNotMatch(render(data), /Проверить себя/);

  // The first lesson also schedules its phrases after one day, one card of each phrase per day.
  assert.ok(first.phraseIds?.length);
  const review = reviewQueueData({ index, projection, chapters: deepChapterMap, snapshot, now: phrasesDue });
  assert.deepEqual(review.dueItems.map(item => item.key).sort(),
    first.phraseIds.map(id => `word:${id}:recognition`).sort());
  const tomorrow = view(snapshot, new Date(phrasesDue));
  const step = tomorrow.speaking.steps.find(item => item.page === 'review');
  assert.equal(step?.title, `Повторить ${review.items.length} фраз`);
  assert.equal(step?.minutes, Math.ceil(review.minutes));
  assert.equal(tomorrow.plan.find(item => item.destination.page === 'review')?.minutes, Math.ceil(review.minutes));
  assert.equal(tomorrow.nextReviewDue, controlDue);
  assert.ok(tomorrow.plan.some(item => item.destination.page === 'review' && !item.done));
  assert.equal(tomorrow.plan.some(item => item.destination.page === 'deep-practice'), false);
  assert.equal(view(snapshot, new Date(controlDue - 1)).next, undefined);
  assert.deepEqual(view(snapshot, new Date(controlDue)).next?.destination,
    { page: 'deep-practice', id: first.id + '~control' });
});

test('a fresh bookmark cannot make early retention mandatory or open a practice fallback', () => {
  const snapshot = request(first.exercises.filter(item => item.mode !== 'retention')
    .map(item => studyAttempt(first, item))).snapshot;
  const continuation = courseContinuation({ study: snapshot.study, bookmark: { chapterId: first.id, at: +now } }, projection);
  assert.equal(continuation?.id, first.id + '~retention');
  const delayed = view(snapshot, now, continuation);
  assert.equal(delayed.next, undefined);
  assert.equal(delayed.done, true);
  assert.equal(delayed.minutesRemaining, 0);
  assert.equal(delayed.nextReviewDue, +now + 86_400_000);
  assert.match(delayed.waitingForCheck ?? '', /будет доступна 2 декабря/);
  assert.doesNotMatch(render(delayed), /Повторить тему/);
  const partial = view(request(snapshot.study.filter(item => item.mode === 'control')).snapshot, now, continuation);
  assert.equal(partial.done, false);
  assert.deepEqual(partial.plan.filter(item => !item.done).map(item => item.destination),
    [{ page: 'learn', id: projection.chapters[1].id }]);
  const due = view(snapshot, new Date(delayed.nextReviewDue), continuation);
  assert.equal(due.next?.destination.id, first.id + '~retention');
  assert.equal(due.next?.action, 'Повторить тему');
  assert.match(render(due), /Начать повторение/);
  assert.equal(due.done, false);
});

test('exhausted control selects a due retention task using projected exercise metadata', () => {
  const checkedAt = '2026-11-28T20:00:00Z';
  const controls = first.exercises.filter(item => item.mode === 'control');
  const study = first.exercises.filter(item => item.mode === 'practice').map(item => studyAttempt(first, item));
  study.push(...controls.map((item, i) => ({
    ...studyAttempt(first, item, new Date(Date.parse(checkedAt) + i).toISOString()),
    status: i === 0 ? 'correct' as const : 'incorrect' as const,
  })));
  const snapshot = { ...emptySnapshot(), study };
  assert.equal(courseContinuation({ study }, projection)?.id, first.id + '~control');
  const delayed = view(snapshot);
  assert.deepEqual(delayed.next?.destination, { page: 'deep-practice', id: first.id + '~retention~' + first.objectives[0].id });
  assert.equal(delayed.next?.goal, 'Первая цель');
  assert.equal(delayed.next?.example, undefined);
  assert.equal(delayed.next?.action, 'Повторить тему');
  assert.match(render(delayed), /aria-keyshortcuts="Enter"[^>]*>Начать повторение/);
});

test('due chapter checks follow scheduler order and remove their rules from the Today review row', () => {
  const chapters = projection.chapters.slice(0, 2);
  const checks = chapters.map((chapter, i) => chapter.exercises
    .filter(item => item.mode === 'control')
    .map(item => studyAttempt(chapter, item, new Date(+now - (3 + i) * 86_400_000).toISOString())));
  for (const count of [1, 2]) {
    const study = checks.slice(0, count).flat();
    const due = dueStudyChapters(deepChapters, study, now);
    const expected = chapters.slice(0, count).reverse().map(chapter => chapter.id + '~retention');
    assert.deepEqual(due.map(({ chapter, mode }) => chapter.id + '~' + mode), expected);
    const snapshot = { ...emptySnapshot(), study };
    const review = reviewQueueData({ index, projection, chapters: deepChapterMap, snapshot, now: +now });
    assert.ok(review.breakdown.objective > 0);
    const data = view(snapshot);
    assert.deepEqual(data.next?.destination, { page: 'learn', id: projection.chapters[count].id });
    assert.deepEqual(data.plan.filter(item => item.destination.page === 'deep-practice').map(item => item.destination.id), expected);
    assert.equal(data.plan.some(item => item.destination.page === 'review'), false);
    const html = render(data);
    assert.equal(data.plan.filter(step => step.destination.page === 'deep-practice' && !step.done).length, count);
    assert.equal(html.match(/class="rl-day-primary"/g)?.length, 1);
    assert.doesNotMatch(html, /На сегодня всё повторено/);
  }
});

test('Today keeps rules for the other mode of a due chapter check', () => {
  const chapter = studyChapter;
  const practice = chapter.exercises.find(item => item.objectiveId === chapter.objectives[0].id && item.mode === 'practice')!;
  const control = chapter.exercises.find(item => item.objectiveId === chapter.objectives[1].id && item.mode === 'control')!;
  const attemptedAt = new Date(+now - 3 * 86_400_000).toISOString();
  const study = [
    { ...studyAttempt(chapter, practice, attemptedAt), status: 'incorrect' as const },
    studyAttempt(chapter, control, attemptedAt),
  ];
  const snapshot = request(study).snapshot;
  const queue = reviewQueueData({ index, projection, chapters: deepChapterMap, snapshot, now: +now });
  assert.deepEqual(new Set(queue.dueItems.map(item => item.route)), new Set([
    'G.A1.03~control~G.A1.03.o1', 'G.A1.03~retention~G.A1.03.o2',
  ]));

  const { plan } = view(snapshot);
  assert.deepEqual(plan.filter(item => item.destination.page === 'deep-practice').map(item => item.destination.id), ['G.A1.03~control~G.A1.03.o1']);
  assert.equal(plan.find(item => item.destination.page === 'review')?.detail, '1 правило');
});

test('the consolidated chapter count and label require delayed confirmation of all objectives', () => {
  const controls = first.exercises.filter(item => item.mode === 'control').map(item =>
    studyAttempt(first, item, '2026-11-27T22:00:00Z'));
  const delayed = first.objectives.map(objective => studyAttempt(first,
    first.exercises.find(item => item.objectiveId === objective.id && item.mode === 'retention')!,
    '2026-11-30T20:00:00Z'));
  assert.equal(chapterLearningState(first, controls).independent, true);
  for (const [study, expected] of [
    [[], 0], [controls, 0], [[...controls, ...delayed.slice(1)], 0], [[...controls, ...delayed], 1],
  ] as const) {
    const data = view({ ...emptySnapshot(), study: [...study] });
    assert.equal(completedChapterCount(projection.chapters, study, now), expected);
    assert.equal(data.completed, expected);
    assert.equal(data.independent, study.length ? 1 : 0);
    assert.equal(data.practiced, 0);
    assert.equal(data.allRetained, expected === data.chapterTotal);
    assert.doesNotMatch(render(data), /Закреплено глав/);
  }
});

function retainedStudy(catalog = projection): StudyEvidence[] {
  return catalog.chapters.flatMap(chapter => chapter.objectives.flatMap(objective =>
    (['control', 'control', 'retention'] as const).map((mode, i) => ({
      ...visit(chapter, `2026-11-${24 + i}T10:00:00Z`), id: objective.id + '.' + i, action: 'attempt',
      status: 'correct', novel: true, mode, exerciseId: objective.id + '.e' + i,
      familyId: objective.id + '.f' + i, objectiveId: objective.id,
    })),
  ));
}

test('a finite portion uses distinct activities, the selected target and Bucharest midnight', () => {
  const snapshot = emptySnapshot();
  snapshot.preferences.dailyTarget = 5;
  const ids = Object.values(index.lessonExercises).flat().slice(0, 5);
  for (const id of ids.slice(0, 4)) snapshot.attempts[id] = [legacyAttempt(id), legacyAttempt(id)];
  snapshot.study = [visit(first)];
  assert.equal(view(snapshot).done, false);
  snapshot.attempts[ids[4]] = [legacyAttempt(ids[4])];
  const data = view(snapshot);
  assert.equal(data.done, true);
  assert.equal(data.minutesRemaining, 0);
  assert.equal(data.next?.optional, true);
  assert.match(render(data), /Продолжить урок/);
  assert.equal(data.speaking.elapsed, 0);
  assert.equal(view(snapshot, new Date('2026-12-01T21:59:59Z')).done, true);
  assert.equal(view(snapshot, new Date('2026-12-01T22:00:00Z')).done, false);
  snapshot.preferences.dailyTarget = 15;
  assert.equal(view(snapshot).done, false);
  snapshot.preferences.dailyTarget = 5;
  snapshot.reviews[ids[0]] = { due: today, streak: 1 };
  assert.equal(view(snapshot).done, false);
  const unavailable = todayViewData({
    content: { index, projection, continuation: courseContinuation(snapshot, projection),
      savedSession: false, bookmarked: false, example: undefined, review: null },
    snapshot, now,
  });
  assert.equal(unavailable.done, false);
  assert.doesNotMatch(render(unavailable), /План на сегодня выполнен/);
});

test('replaying a saved portion preserves historical grades and counts a duplicate once', () => {
  const catalog = {
    exercises: new Map(), lessonIds: new Set<string>(), wordIds: new Set<string>(),
    missions: new Map(), lessonExercises: new Map(), studyChapters: deepChapterMap,
  };
  const preference = { id: 'target', type: 'preference' as const, at: beforeToday, payload: { dailyTarget: 5 } };
  const attempts = first.exercises.filter(item => item.mode === 'practice').slice(0, 5).map(item => ({
    id: item.id, type: 'study' as const, at: today,
    payload: { ...studyAttempt(first, item), answer: 'old answer', status: 'correct' },
  }));
  const before = reduceEvents([preference, ...attempts.slice(0, 4), attempts[0]], catalog);
  assert.equal(view(before).done, false);
  const after = reduceEvents([preference, ...attempts, attempts[0]], catalog);
  assert.deepEqual(after.study.map(event => event.status), Array(5).fill('correct'));
  assert.equal(view(after).done, true);
});

test('a completed chapter only closes the day when the portion is complete', () => {
  for (const count of [1, projection.chapters.length - 1, projection.chapters.length]) {
    const ids = new Set(projection.chapters.slice(0, count).map(chapter => chapter.id));
    const study = retainedStudy().filter(event => ids.has(event.chapterId) && !event.id.endsWith('.1'))
      .map(event => ({ ...event, at: event.mode === 'retention' ? '2026-01-02T10:00:00Z' : '2026-01-01T10:00:00Z' }));
    const original = structuredClone(study);
    const snapshot = { ...emptySnapshot(), study };
    const data = view(snapshot, new Date('2026-01-02T11:00:00Z'));
    assert.equal(data.completed, count);
    assert.equal(data.done, count > 1);
    assert.equal(data.allRetained, count === projection.chapters.length);
    assert.equal(data.minutesRemaining === 0, count > 1);
    assert.equal(data.plan.every(item => item.done), count > 1);
    if (count === 1) assert.ok(data.plan.some(item => item.title === 'Формы закреплены'));
    assert.equal(data.completed, count);
    assert.doesNotMatch(render(data), /Все уроки пройдены/, 'control and retention alone do not complete practice');
    if (count < projection.chapters.length) {
      assert.equal(data.next?.optional, count > 1);
      assert.equal(view(snapshot, new Date('2026-01-03T11:00:00Z')).done, false);
    }
    assert.deepEqual(study, original);
  }
});

test('P2-6: the last delayed check of a chapter counts as one of fifteen activities', () => {
  const snapshot = emptySnapshot();
  snapshot.preferences.dailyTarget = 15;
  for (const [i, goal] of first.objectives.entries()) {
    const items = first.exercises.filter(item => item.objectiveId === goal.id);
    snapshot.study.push(
      studyAttempt(first, items.find(item => item.mode === 'control')!, '2026-01-01T10:00:00Z'),
      studyAttempt(first, items.find(item => item.mode === 'retention')!, `2026-01-0${i === first.objectives.length - 1 ? 3 : 2}T10:00:00Z`),
    );
  }
  const data = view(snapshot, new Date('2026-01-03T11:00:00Z'));
  assert.equal(data.completed, 1);
  assert.equal(data.done, false);
  assert.equal(data.next?.optional, false);
  assert.ok(data.plan.some(item => item.done && item.title === 'Формы закреплены'));
  assert.deepEqual([data.tasks, data.target], [1, 15]);
});

test('a completed legacy plan keeps lesson choice and the practice hub still supports review', async () => {
  const snapshot = { ...emptySnapshot(), study: retainedStudy(fullProjection) };
  assert.equal(view(snapshot).done, false);
  snapshot.preferences.dailyTarget = 5;
  for (const id of Object.values(index.lessonExercises).flat().slice(0, 5)) snapshot.attempts[id] = [legacyAttempt(id)];
  const sources = reviewSources(snapshot, reviewableExercises(snapshot, [...exerciseMap.values()],
    new Set(practiceExerciseMap.keys())), now);
  assert.deepEqual(sources, { due: [], errors: [], fresh: [] });
  const data = view(snapshot);
  assert.equal(data.completed, projection.chapters.length);
  assert.equal(data.done, true);
  const { container, root, close } = todayRoot();
  const destinations: string[] = [];
  const learning = { snapshot, accountScope: null, status: 'saved' } as Learning;
  const sessionMemory = new ActiveStudySession();
  const navigate = (page: string) => { destinations.push(page); };
  try {
    await act(() => root.render(createElement(TodayPageContent, { data, navigate })));
    assert.match(container.textContent, /Начать урок/);
    const choose = container.findButton('Выбрать другой урок');
    assert(choose);
    choose.click();
    assert.deepEqual(destinations, ['course']);
    await act(() => root.render(createElement(PracticeHub, { learning, sessionMemory, navigate })));
    assert.match(container.textContent, /Практика/);
    const reviewTopic = container.findButton('Повторить тему');
    assert(reviewTopic);
    reviewTopic.click();
    assert.deepEqual(destinations, ['course', 'deep-practice']);
  } finally {
    await close();
  }
});

test('the legacy review count matches the previous shell for the whole catalog', () => {
  const snapshot = emptySnapshot();
  const ids = new Set([...Object.keys(index.exerciseOwner), ...Object.keys(index.fragmentOwners.exerciseBundles)]);
  for (const id of ids) snapshot.reviews[id] = { due: today, streak: 0 };
  const bankIds = new Set(practiceExerciseMap.keys());
  function shellSummary() {
    return dueReviewSummary(snapshot.reviews, snapshot.attempts, exerciseMap, bankIds, now.getTime());
  }
  assert.deepEqual(todayReviewSummary(index, snapshot, now), shellSummary());
  const queued = () => legacySource.items(snapshot, now.getTime(), { wordIds: new Set(), legacy: legacyReviewCatalog(index) });
  assert.equal(queued().length, todayReviewSummary(index, snapshot, now).count);
  for (const id of ids) snapshot.attempts[id] = [legacyAttempt(id)];
  assert.deepEqual(todayReviewSummary(index, snapshot, now), shellSummary());
  // The queue lists exactly the exercises the Today summary counts, for the whole catalog.
  assert.equal(queued().length, todayReviewSummary(index, snapshot, now).count);
  assert.ok(queued().length > 0);

});

test('Today lists the review kinds with Russian plurals and estimates minutes', () => {
  const snapshot = emptySnapshot();
  const scheduled = { due: today, streak: 0, lastAt: beforeToday, attempts: 1 };
  for (const id of projection.wordIds.slice(0, 8)) snapshot.wordReviews[id + ':recall'] = scheduled;
  for (const id of [...endingCardMap.keys()].slice(0, 4)) snapshot.endingReviews[id] = scheduled;
  for (const id of Object.values(index.lessonExercises).flat().slice(0, 5)) snapshot.reviews[id] = scheduled;
  const data = view(snapshot);
  assert.equal(data.plan[0].detail, '8 слов, 4 окончания, 5 заданий уроков');
  // Ten minutes a day leave five for review.
  assert.equal(data.plan[0].minutes, 5);
  assert.deepEqual(data.plan[0].destination, { page: 'review' });
  assert.deepEqual(data.speaking.steps.map(s => s.page), ['review', 'learn', 'talk']);
  assert.match(render(data), /aria-keyshortcuts="Enter"[^>]*>Начать повторение/);

  // The queue corrects future-dated failures for clock skew before the chapter check is due.
  const future = new Date(+now + 60_000).toISOString();
  snapshot.study = projection.chapters.slice(0, 2).map(chapter => ({
    ...studyAttempt(chapter, chapter.exercises.find(item => item.mode === 'practice')!, future),
    status: 'incorrect',
  }));
  const mixed = view(snapshot).plan.find(item => item.destination.page === 'review');
  assert.equal(mixed?.detail, '8 слов, 4 окончания, 2 правила, 5 заданий уроков');
  assert.equal(mixed?.minutes, 5);
  snapshot.preferences.dailyMinutes = 30;
  assert.equal(view(snapshot).plan.find(item => item.destination.page === 'review')?.minutes, 8);
});

test('the menu review count debounces, ignores stale loads and rearms at each deadline', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now });
  const pending = Promise.withResolvers<Response>();
  const fetch = t.mock.method(globalThis, 'fetch', (path: string) =>
    /\/deep\/.*\.json$/.test(path) ? pending.promise : bundleResponse(path));
  const { container, root, close } = todayRoot();
  function Counter({ snapshot, enabled }: { snapshot: Snapshot; enabled: boolean }) {
    return createElement('span', null, String(useReviewCount(snapshot, null, enabled)));
  }
  const show = (snapshot: Snapshot, enabled = true) => act(() => root.render(createElement(Counter, { snapshot, enabled })));
  const tick = (ms: number) => act(async () => {
    t.mock.timers.tick(ms);
    await setImmediate();
  });
  const earlier = emptySnapshot();
  const checkedAt = new Date(+now - 3 * 86_400_000).toISOString();
  earlier.study = first.exercises.filter(item => item.mode === 'control').map(item => studyAttempt(first, item, checkedAt));
  const latest = emptySnapshot();
  const scheduled = { due: today, streak: 0, lastAt: beforeToday, attempts: 1 };
  latest.wordReviews[projection.wordIds[0] + ':recall'] = scheduled;
  latest.reviews[Object.values(index.lessonExercises).flat()[0]] = scheduled;
  const endingIds = [...endingCardMap.keys()];
  latest.endingReviews[endingIds[0]] = { ...scheduled, due: new Date(+now + 2000).toISOString() };
  latest.endingReviews[endingIds[1]] = { ...scheduled, due: new Date(+now + 3000).toISOString() };
  try {
    await show(earlier, false);
    await tick(499);
    assert.equal(fetch.mock.callCount(), 0);
    await show(latest);
    await tick(499);
    await show(earlier);
    await tick(499);
    assert.equal(fetch.mock.callCount(), 0);
    await tick(1);
    const chapter = fetch.mock.calls.find(({ arguments: [path] }) => String(path).includes('/deep/'));
    assert.ok(chapter, 'the first calculation is pending on a candidate chapter');
    await show(latest);
    assert.equal(container.textContent, '0');
    await tick(500);
    assert.equal(container.textContent, '2');
    await act(async () => {
      pending.resolve(await bundleResponse(String(chapter.arguments[0])));
      await setImmediate();
    });
    assert.equal(container.textContent, '2');
    await tick(1);
    assert.equal(container.textContent, '2');
    await tick(1);
    assert.equal(container.textContent, '3');
    await tick(1000);
    assert.equal(container.textContent, '4');
    await show(earlier);
    await tick(500);
    const earlierQueue = reviewQueueData({ index, projection, chapters: deepChapterMap, snapshot: earlier, now: Date.now() });
    assert.equal(container.textContent, String(earlierQueue.dueItems.length));
    assert.equal(fetch.mock.callCount(), 3);
  } finally {
    await close();
  }
});

test('the menu review count recovers without a snapshot change and cancels retries on input change or unmount', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now });
  const [, transient, unavailable] = projection.chapters;
  let transientLoads = 0;
  let unavailableLoads = 0;
  t.mock.method(globalThis, 'fetch', async (path: string) => {
    if (path.endsWith(`/deep/${transient.id}.json`) && ++transientLoads === 1) throw new Error('offline');
    if (path.endsWith(`/deep/${unavailable.id}.json`)) {
      unavailableLoads++;
      throw new Error('offline');
    }
    return bundleResponse(path);
  });
  const baseline = emptySnapshot();
  baseline.reviews[Object.values(index.lessonExercises).flat()[0]] = { due: today, streak: 1 };
  const checkedAt = new Date(+now - 3 * 86_400_000).toISOString();
  const withDueCheck = (chapter: typeof first) => ({
    ...baseline,
    study: [studyAttempt(chapter, chapter.exercises.find(item => item.mode === 'control')!, checkedAt)],
  });
  const recovering = withDueCheck(transient);
  const failing = withDueCheck(unavailable);
  const { container, root, close } = todayRoot();
  function Counter({ snapshot }: { snapshot: Snapshot }) {
    return createElement('span', null, String(useReviewCount(snapshot, null, true)));
  }
  const show = (snapshot: Snapshot) => act(() => root.render(createElement(Counter, { snapshot })));
  const tick = (ms: number) => act(async () => { t.mock.timers.tick(ms); await setImmediate(); });
  try {
    await show(baseline);
    await tick(500);
    assert.equal(container.textContent, '1');
    await show(recovering);
    await tick(500);
    assert.equal(transientLoads, 1);
    assert.equal(container.textContent, '1');
    await tick(4_999);
    assert.equal(transientLoads, 1);
    await tick(1);
    assert.equal(transientLoads, 2);
    assert.equal(container.textContent, '2');

    await show(failing);
    await tick(500);
    await tick(5_000);
    assert.equal(unavailableLoads, 2);
    assert.equal(container.textContent, '2');
    await tick(29_999);
    assert.equal(unavailableLoads, 2);
    await tick(1);
    assert.equal(unavailableLoads, 3);
    await show(baseline);
    await tick(120_000);
    assert.equal(unavailableLoads, 3);

    await show(failing);
    await tick(500);
    assert.equal(unavailableLoads, 4);
  } finally {
    await close();
  }
  await tick(5_000);
  assert.equal(unavailableLoads, 4);
});

test('Today keeps the lesson, activity and plan when a review chapter fails and retries only the queue', async t => {
  t.mock.timers.enable({ apis: ['Date'], now });
  const pending = Promise.withResolvers<Response>();
  const chapterPath = `/deep/${studyChapter.id}.json`;
  const requests: string[] = [];
  t.mock.method(globalThis, 'fetch', async (path: string) => {
    if (!path.endsWith(chapterPath)) return bundleResponse(path);
    requests.push(path);
    if (requests.length === 1) throw new Error('offline');
    return pending.promise;
  });
  const checkedAt = new Date(+now - 3 * 86_400_000).toISOString();
  const check = studyChapter.exercises.find(item => item.mode === 'control')!;
  const snapshot = request([studyAttempt(studyChapter, check, checkedAt)]).snapshot;
  const exerciseId = Object.values(index.lessonExercises).flat()[0];
  snapshot.attempts[exerciseId] = [legacyAttempt(exerciseId)];
  snapshot.reviews[exerciseId] = { due: today, streak: 1 };
  const learning = { snapshot, accountScope: null, status: 'saved' } as Learning;
  const sessionMemory = new ActiveStudySession();
  const readSession = t.mock.method(sessionMemory, 'read');
  const { container, root, close } = todayRoot();
  try {
    await act(() => root.render(createElement(TodayPage, {
      learning, sessionMemory, navigate() { assert.fail('retry must stay on Today'); },
    })));
    assert.equal(requests.length, 1);
    assert(container.findButton('Начать урок'));
    assert.match(container.textContent, /План на сегодня/);
    assert.match(container.textContent, /вслух/);
    assert.match(container.textContent, /На этой неделе/);
    assert.match(container.textContent, /Не удалось загрузить повторение/);
    const retry = container.findButton('Попробовать ещё раз');
    assert(retry);

    await act(() => retry.click());
    assert.equal(requests.length, 2);
    assert(container.findButton('Начать урок'));
    assert.match(container.textContent, /План на сегодня/);
    await act(async () => pending.resolve(await bundleResponse(requests[1])));
    assert.equal(readSession.mock.callCount(), 1);
    assert.doesNotMatch(container.textContent, /Не удалось загрузить повторение/);
    assert.match(container.textContent, /Повторить 2 задания/);
    assert(container.findButton('Начать повторение'));
  } finally {
    await close();
  }
});

test('mounted Today makes a review startable at the deadline without a focus or snapshot change', async t => {
  t.mock.timers.enable({ apis: ['Date', 'setTimeout'], now });
  t.mock.method(globalThis, 'fetch', (url: string) => bundleResponse(url));
  const exerciseId = Object.values(index.lessonExercises).flat()[0];
  const snapshot = emptySnapshot();
  snapshot.study = [visit(studyChapter)];
  snapshot.reviews[exerciseId] = { due: new Date(+now + 1000).toISOString(), streak: 1 };
  const learning = { snapshot, accountScope: null, status: 'saved' } as Learning;
  const { container, root, close } = todayRoot();
  try {
    await act(() => root.render(createElement(TodayPage, { learning, navigate() {}, sessionMemory: new ActiveStudySession() })));
    assert.doesNotMatch(container.textContent, /Повторение|Повторить 1 задание/);
    assert(container.findButton('Продолжить урок'));
    assert.equal(container.findButton('Начать повторение'), undefined);
    await act(() => t.mock.timers.tick(999));
    assert.equal(container.findButton('Начать повторение'), undefined);
    await act(() => t.mock.timers.tick(1));
    assert.match(container.textContent, /Повторить 1 задание/);
    assert(container.findButton('Начать повторение'));
  } finally {
    await close();
  }
});

test('finishing the last review keeps the earned minute and the remaining portion after the course', () => {
  const exerciseId = Object.values(index.lessonExercises).flat()[0];
  const snapshot = { ...emptySnapshot(), study: retainedStudy() };
  snapshot.attempts[exerciseId] = [{ ...legacyAttempt(exerciseId), at: beforeToday }];
  snapshot.reviews[exerciseId] = { due: today, streak: 1 };
  const before = view(snapshot);
  assert.equal(before.minutes, 6);
  assert.equal(before.minutesDone, 0);
  snapshot.attempts[exerciseId].push(legacyAttempt(exerciseId));
  snapshot.reviews[exerciseId] = { due: '2026-12-03T22:00:00Z', streak: 2 };
  const after = view(snapshot);
  assert.equal(after.plan[0].done, true);
  assert.equal(after.minutesDone, 1);
  assert.equal(after.minutes, 6);
  const html = render(after);
  assert.equal(after.tasks, 1);
  assert.doesNotMatch(html, /Начать повторение/);
  assert.doesNotMatch(html, /1\/0|План на сегодня выполнен/);
});

test('the goal includes earned work alongside the remaining plan', () => {
  const chapter = first;
  const exercise = chapter.exercises.find(item => item.mode === 'practice')!;
  const data = view({ ...emptySnapshot(), study: [studyAttempt(chapter, exercise)] });
  assert.equal(data.minutesDone, 1);
  assert.equal(data.minutes, data.plan[1].minutes + 1);
});

test('opening Today loads zero chapters for a new learner and for a learner with views of every chapter', async () => {
  const history = projection.chapters.map(chapter => visit(chapter));
  assert.equal(history.length, deepChapters.filter(chapter => !isOptionalChapter(chapter.id)).length);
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
  assert.equal(data.extra?.title, 'Ещё практика по теме');
  assert.equal(data.extra?.minutes, 5);
  assert.equal(data.extra?.done, true);
  assert.equal(data.minutesDone, 0);
});

test('only independent corrections remove mistakes, and a new error reopens them', () => {
  const chapter = projection.chapters.find(item => item.legacyLessonIds.length &&
    item.exercises.filter(exercise => exercise.mode === 'practice').length >= 5)!;
  const items = chapter.exercises.filter(item => item.mode === 'practice').slice(0, 3);
  const study = items.map(item => ({ ...studyAttempt(chapter, item, beforeToday), status: 'spelling' as const }));
  const corrections = items.map(item => ({ ...studyAttempt(chapter, item), id: item.id + '.correction' }));
  const extra = (...events: StudyEvidence[]) => view(request([...study, ...events]).snapshot).extra?.title;
  assert.equal(extra(...corrections.map(event => ({ ...event, assisted: true }))), 'Ещё практика по теме');
  assert.notEqual(extra(...corrections), 'Ещё практика по теме');
  assert.equal(extra(...corrections, ...study.map(event => ({ ...event, id: event.id + '.retry', at: today }))), 'Ещё практика по теме');
});

test('late help preceding three saved corrections keeps the extra practice open', () => {
  const items = studyChapter.exercises.filter(item => item.mode === 'practice').slice(0, 3);
  const mistakes = items.map(item => ({
    ...studyAttempt(studyChapter, item, '2026-11-30T21:59:58Z'), status: 'incorrect' as const,
  }));
  const corrections = items.map(item => ({
    ...studyAttempt(studyChapter, item), id: item.id + '.fix', schedulePolicy: SCHEDULE_POLICY, explicitHelp: false,
  }));
  const hints = items.map(item => ({
    ...visit(studyChapter, beforeToday), id: item.id + '.help', action: 'help' as const, targetId: item.id,
  }));
  const snapshot = request([...mistakes, ...corrections]).snapshot;
  assert.notEqual(view(snapshot).extra?.title, 'Ещё практика по теме');
  snapshot.study.push(...hints);
  assert.equal(view(snapshot).extra?.title, 'Ещё практика по теме');
  assert.ok(corrections.every(event => !event.assisted && event.status === 'correct'));
});

test('correcting practice removes the extra but keeps a scheduled check exactly once', async t => {
  t.mock.method(Date, 'now', () => +now);
  const chapter = projection.chapters.find(item => item.legacyLessonIds.length &&
    item.exercises.filter(exercise => exercise.mode === 'practice').length >= 5)!;
  const items = chapter.exercises.filter(item => item.mode === 'practice').slice(0, 3);
  const study = [
    ...items.map(item => ({ ...studyAttempt(chapter, item, '2026-11-25T10:00:00Z'), status: 'incorrect' as const })),
    ...items.map(item => ({ ...studyAttempt(chapter, item, '2026-11-25T11:00:00Z'), id: item.id + '.correction' })),
  ];
  const { client } = fixture();
  const input = request(study);
  const content = (await loadTodayContent(input, client))!;
  const data = todayViewData({ content, snapshot: input.snapshot, now });
  assert.notEqual(data.extra?.title, 'Ещё практика по теме');
  assert.ok(content.review?.dueItems.some(item => item.kind === 'objective'));
  assert.equal(data.plan.filter(item => item.destination.page === 'deep-practice').length, 1);
  assert.equal(data.plan.some(item => item.destination.page === 'review'), false);
});

test('optional history, bookmark and saved round stay available outside Today', async () => {
  const chapter = fullProjection.chapters.find(item => item.id === 'G.A0.01')!;
  const source = chapter.id;
  const study = chapter.exercises.filter(item => item.mode === 'practice').map(item =>
    ({ ...studyAttempt(chapter, item), status: 'incorrect' as const }));
  const round = startStudySession({ source, id: source + '~5', size: 5 }, [], accountScope,
    { chapters: [deepChapterMap.get(source)!] })!;
  const sessionMemory = new ActiveStudySession();
  sessionMemory.remember(round);
  const storage = {
    getItem(key: string) {
      return JSON.stringify(key === studySessionStorageKey(accountScope) ? round : {
        chapterId: source, at: +now, section: 'textbook-a', layer: 'core', offset: 0, label: 'A0',
      });
    },
    setItem() { assert.fail(); }, removeItem() { assert.fail(); },
  };
  const { client, chapterLoads } = fixture();
  const snapshot = request(study).snapshot;
  const content = (await loadTodayContent({ snapshot, accountScope, storage, sessionMemory }, client))!;
  assert.equal(sessionMemory.read(), round);
  assert.equal(content.savedSession, false);
  assert.equal(content.bookmarked, false);
  assert.equal(content.continuation?.chapter.id, first.id);
  assert.equal(content.review?.dueItems.length, 0);
  assert.equal(content.review?.nextDue, Infinity);
  assert.deepEqual(chapterLoads(), []);
  const data = todayViewData({ content, snapshot, now });
  assert.equal(data.tasks, 0);
  assert.equal(data.streak, 1);
  assert.equal(data.weekdays.find(day => day.current)?.active, true);
  assert.equal(data.practiced, 0);
  assert.equal(data.firstLesson, true);
  assert.equal(data.date, '2026-12-01');
  assert.equal(data.chapterTotal, projection.chapters.length);
  const daily = { watermark: null, derived: { missionDone: {}, reports: [], streakBefore: 0,
    daily: { [data.date]: { deep: [source + '|old', first.id + '|new'] } } } };
  assert.equal(todayViewData({ content, snapshot, now, daily }).tasks, 1);
});

test('optional days survive the compact window and its next trim without entering the assignment', () => {
  const optional = fullProjection.chapters.find(chapter => chapter.id === 'G.A0.01')!;
  const ordered = Array.from({ length: 10 }, (_, i) => {
    const chapter = i === 0 || i === 9 ? optional : first;
    const item = chapter.exercises.find(exercise => exercise.mode === 'practice')!;
    const at = new Date(+now + i * 86_400_000).toISOString();
    const id = 'day-' + i;
    const event = { type: 'study' as const, id, at, payload: { ...studyAttempt(chapter, item, at), id } };
    return { event, key: { id, at, createdAt: at } };
  });
  const base = toWire(envelopeFromEvents(catalog, ordered.slice(0, 9)));
  assert.equal(base.derived.streakBefore, 1);
  const fold = resumeEnvelope(catalog, base);
  assert.equal(fold.append(ordered[9].event, ordered[9].key), 'applied');
  for (const daily of [base, fold.envelope(), envelopeFromEvents(catalog, ordered)]) {
    const at = new Date(daily.watermark!.at);
    const raw = view(reduceEvents(ordered.slice(0, daily.revision).map(entry => entry.event), catalog), at);
    const snapshot = { ...daily.state, events: [] };
    const review = reviewQueueData({ index, projection, chapters: deepChapterMap, snapshot, now: +at });
    const compact = todayViewData({ snapshot, daily, now: at, content: {
      index, projection, review, continuation: courseContinuation(snapshot, projection),
      savedSession: false, bookmarked: false, example: undefined,
    } });
    assert.equal(raw.streak, daily.revision);
    assert.equal(compact.streak, raw.streak);
    assert.deepEqual(compact.weekdays, raw.weekdays);
    assert.equal(compact.tasks, daily.revision === 9 ? 1 : 0);
    assert.equal(compact.tasks, raw.tasks);
  }
});

test('phrase count uses distinct confirmed Romanian responses in situation lessons', () => {
  const chapter = { ...first, id: 'G.A0.09' };
  const attempt = studyAttempt(chapter, first.exercises[0]);
  const snapshot = request([visit(chapter), { ...attempt, canonical: 'Bună ziua!' },
    { ...attempt, id: 'again', canonical: 'bună ziua' }, { ...attempt, id: 'ru', canonical: 'Добрый день!' },
    { ...attempt, id: 'hinted', canonical: 'Salut!', assisted: true }, { ...attempt, id: 'miss', status: 'incorrect' },
  ]).snapshot;
  const data = todayViewData({ snapshot, now, content: {
    index, projection: { ...projection, chapters: [chapter] }, continuation: undefined,
    savedSession: false, bookmarked: false, example: undefined, review: null,
  } });
  assert.equal(data.phrases, 1);
});

test('two sample phrases are different even when several lessons share a greeting', () => {
  const examples = [
    [{ ro: 'Mulțumesc!', ru: 'Спасибо!' }, { ro: 'Bună ziua!', ru: 'Добрый день!' }],
    [{ ro: 'Bună ziua.', ru: 'Здравствуйте.' }],
  ];
  const chapters = ['G.A0.09', 'G.A0.13'].map((id, i) => ({ ...first, id, examples: examples[i] }));
  const attempt = studyAttempt(chapters[0], first.exercises[0]);
  const snapshot = request([visit(chapters[0]), { ...attempt, canonical: 'Bună ziua!' },
    { ...attempt, id: 'thanks', canonical: 'Mulțumesc!' }]).snapshot;
  const data = todayViewData({ snapshot, now, content: {
    index, projection: { ...projection, chapters }, continuation: undefined,
    savedSession: false, bookmarked: false, example: undefined, review: null,
  } });
  assert.equal(data.phrases, 2);
  assert.deepEqual(data.samples.map(({ ro }) => ro), ['Mulțumesc!', 'Bună ziua!']);
});

test('a late hint, even while queued, prevents an independent phrase without regrading', () => {
  const chapter = { ...first, id: 'G.A0.09' };
  const item = chapter.exercises.find(item => item.mode === 'practice')!;
  const answer = { ...studyAttempt(chapter, item), canonical: 'Bună ziua!', answer: 'old answer',
    explicitHelp: false, schedulePolicy: SCHEDULE_POLICY };
  const hint = { ...visit(chapter, beforeToday), action: 'help' as const, targetId: item.id };
  const snapshot = request([answer]).snapshot;
  const count = (pendingEventIds?: ReadonlySet<string>) => todayViewData({ snapshot, now, pendingEventIds, content: {
    index, projection: { ...projection, chapters: [chapter] }, continuation: undefined,
    savedSession: false, bookmarked: false, example: undefined, review: null,
  } }).phrases;
  assert.equal(count(), 1);
  snapshot.study.push(hint);
  assert.equal(count(new Set([hint.id])), 0);
  assert.equal(count(), 0);
  assert.equal(answer.assisted, false);
  assert.equal(answer.status, 'correct');
});

test('V2 counts the phrase and activity only after confirmation and drops rejected answers', async t => {
  t.mock.timers.enable({ apis: ['Date'], now });
  const chapter = { ...first, id: 'G.A0.09' };
  const full = deepChapterMap.get(first.id)!;
  const exercise = { ...full.exercises.find(item => item.mode === 'practice')!, answers: ['Bună ziua!'] };
  const localCatalog = { ...catalog, studyChapters: new Map([[chapter.id, { ...full, id: chapter.id, exercises: [exercise] }]]) };
  for (const accept of [true, false]) {
    const saved = Promise.withResolvers<void>();
    const sync = createLearningSyncV2({
      load: async () => ({ envelope: envelopeFromEvents(localCatalog, []), etag: null }),
      receipts: async () => [],
      save: async (events, revision) => {
        await saved.promise;
        if (!accept) throw Object.assign(new Error('rejected'), { status: 400, code: 'invalid_event' });
        const createdAt = new Date(+now + revision).toISOString();
        const accepted = events.map(event => ({ ...event, key: { id: event.id, at: event.at, createdAt } }));
        return { accepted, revision: revision + accepted.length, rebase: false };
      },
      exportPage: async () => assert.fail(), importBatch: async () => assert.fail(),
    }, localCatalog, () => undefined, undefined, () => now.toISOString());
    await sync.initialize();
    const read = () => {
      const { snapshot, pendingEventIds, derived, watermark } = sync.getState();
      assert.deepEqual(snapshot.events, []);
      return todayViewData({ snapshot, now, pendingEventIds, daily: { derived: derived!, watermark: watermark ?? null },
        content: { index, projection: { ...projection, chapters: [chapter] }, continuation: undefined,
          savedSession: false, bookmarked: false, example: undefined, review: null } });
    };
    const sent = sync.send('study', { chapterId: chapter.id, exerciseId: exercise.id,
      action: 'attempt', assisted: false, answer: 'Bună ziua!' });
    assert.equal(sync.getState().pendingEventIds?.has(sent.id), true);
    assert.equal(sync.getState().snapshot.study[0].status, 'correct');
    const pending = read();
    assert.equal(pending.phrases, 0);
    assert.equal(pending.tasks, 0);
    assert.equal(pending.streak, 0);
    assert.match(render(pending), /Ждём подтверждения/);
    saved.resolve();
    await sync.retry();
    const result = read();
    assert.equal(result.awaitingResults, false);
    assert.equal(result.phrases, Number(accept));
    assert.equal(result.tasks, Number(accept));
    assert.equal(sync.getState().conflicts.length, Number(!accept));
    if (accept) {
      sync.send('study', { chapterId: chapter.id, exerciseId: exercise.id,
        action: 'attempt', assisted: false, answer: 'Bună ziua!' });
      assert.equal(read().tasks, 1, 'a pending repeat keeps the confirmed activity key');
      assert.equal(read().phrases, 1);
      await sync.retry();
    }
  }
});

test('mounted Today waits for confirmation of the last required task and keeps a confirmed duplicate', async t => {
  t.mock.timers.enable({ apis: ['Date'], now });
  t.mock.method(globalThis, 'fetch', (url: string) => bundleResponse(url));
  const practice = first.exercises.filter(item => item.mode === 'practice').slice(0, 5);
  const snapshot = request(practice.map(item => studyAttempt(first, item))).snapshot;
  snapshot.preferences.dailyTarget = 5;
  const sessionMemory = new ActiveStudySession();
  const { container, root, close } = todayRoot();
  const show = async (...ids: string[]) => {
    const pendingEventIds: ReadonlySet<string> = new Set(ids);
    const learning = { snapshot, accountScope: null, status: ids.length ? 'saving' : 'saved', pendingEventIds } as Learning;
    await act(() => root.render(createElement(TodayPage, { learning, navigate() {}, sessionMemory })));
  };
  const confirmed = (id: string) => todayViewData({
    snapshot, now, pendingEventIds: new Set([id]),
    content: { index, projection, continuation: undefined, savedSession: false,
      bookmarked: false, example: undefined, review: null },
  });
  try {
    await show(practice[4].id);
    assert.equal(confirmed(practice[4].id).tasks, 4);
    assert.match(container.textContent, /Ждём подтверждения/);
    assert.equal(container.findButton('Продолжить урок'), undefined);
    assert.doesNotMatch(container.textContent, /План на сегодня выполнен|Дневная порция выполнена|всё повторено/);
    await show();
    assert.equal(view(snapshot).done, true);
    assert.equal(view(snapshot).tasks, 5);
    assert(container.findButton('Продолжить урок'));
    assert.doesNotMatch(container.textContent, /Ждём подтверждения/);
    snapshot.study.push({ ...snapshot.study[4], id: 'repeat' });
    await show('repeat');
    assert.equal(confirmed('repeat').tasks, 5);
    assert.match(container.textContent, /Ждём подтверждения/);
    await show('unknown');
    assert.doesNotMatch(container.textContent, /Заданий выполнено|Заданий подтверждено|План на сегодня выполнен/);
  } finally {
    await close();
  }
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
    const extra = view(snapshot).extra;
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

test('a revision clears a stale round from guest and signed-in shared memory and rejects its stored copy', async () => {
  const chapter = deepChapterMap.get(studyChapter.id)!;
  const route = { source: chapter.id, id: chapter.id + '~5', size: 5 } as const;
  for (const scope of [null, accountScope]) {
    const round = { ...startStudySession(route, [], scope)!, draft: 'Un răspuns în lucru' };
    const currentId = studySessionStep(round)?.item.exerciseId;
    const chapterKey = `deep/${chapter.id}.json`;
    let revision = 'old';
    const client = createContentClient(async path => {
      if (path === '/content/index.json') return Response.json({
        ...index, contentHash: revision,
        bundlePaths: { 'today.json': `${revision}/today.json`, [chapterKey]: `${revision}/${chapterKey}` },
      });
      if (path.endsWith('/today.json')) return Response.json(projection);
      const exercises = path.startsWith('/content/changed/') ? chapter.exercises.map(exercise =>
        exercise.id === currentId ? { ...exercise, prompt: exercise.prompt + ' (nou)' } : exercise) : chapter.exercises;
      return Response.json({ chapter: { ...chapter, exercises } });
    });
    const sessionMemory = new ActiveStudySession();
    sessionMemory.remember(round);
    const storage = {
      getItem: (key: string) => key === studySessionStorageKey(scope) ? JSON.stringify(round) : null,
      setItem() {},
    };
    const input = { ...request(), accountScope: scope, sessionMemory, storage };
    let published = Promise.withResolvers<TodayLoadResult>();
    const unsubscribe = subscribeTodayContent(input, result => { if (result) published.resolve(result); }, client);
    try {
      for (const next of ['old', 'compatible', 'changed']) {
        if (next !== revision) {
          published = Promise.withResolvers<TodayLoadResult>();
          const previous = revision;
          revision = next;
          await client.revalidateIndex(previous);
        }
        const result = await published.promise;
        assert('content' in result);
        const { content } = result;
        assert.equal(content.index.contentHash, next);
        assert.equal(content.savedSession, next !== 'changed');
        assert.equal(sessionMemory.read(), next === 'changed' ? null : round, scope ?? 'guest');
        if (next === 'changed') {
          assert.equal(resumeSessionDestination(chapter.id + '~15', sessionMemory.read(), scope), chapter.id + '~15');
        }
        const data = todayViewData({ content, snapshot: emptySnapshot(), now });
        assert.deepEqual(data.next?.destination, next === 'changed'
          ? { page: 'learn', id: first.id }
          : { page: 'session', id: route.id });
      }
    } finally {
      unsubscribe();
    }
  }
});

test('a stored round rejected by current content is removed, so session entry cannot restore its draft', async () => {
  const chapter = deepChapterMap.get(studyChapter.id)!;
  const route = { source: chapter.id, id: chapter.id + '~5', size: 5 } as const;
  const round = { ...startStudySession(route, [], accountScope)!, draft: 'Un răspuns vechi' };
  const currentId = studySessionStep(round)?.item.exerciseId;
  const chapterKey = `deep/${chapter.id}.json`;
  const client = createContentClient(async path => {
    if (path === '/content/index.json') return Response.json({
      ...index, contentHash: 'changed', bundlePaths: { 'today.json': 'changed/today.json', [chapterKey]: `changed/${chapterKey}` },
    });
    if (path.endsWith('/today.json')) return Response.json(projection);
    return Response.json({ chapter: { ...chapter, exercises: chapter.exercises.map(exercise =>
      exercise.id === currentId ? { ...exercise, prompt: exercise.prompt + ' (nou)' } : exercise) } });
  });
  const key = studySessionStorageKey(accountScope)!;
  const rows = new Map([[key, JSON.stringify(round)]]);
  const storage = {
    getItem: (name: string) => rows.get(name) ?? null,
    setItem: (name: string, value: string) => { rows.set(name, value); },
    removeItem: (name: string) => { rows.delete(name); },
  };
  const content = (await loadTodayContent({ ...request(), accountScope, sessionMemory: new ActiveStudySession(), storage }, client))!;
  assert.equal(content.savedSession, false);
  assert.equal(rows.has(key), false);
  // CourseApp and LearningSession re-read the same key before opening a session.
  assert.equal(readStoredStudySession(storage, accountScope, []), null);

  // A round saved after Today read the old copy is a different value and is kept.
  rows.set(key, JSON.stringify(round));
  let reads = 0;
  const replaced = { ...storage, getItem: (name: string) => name === key && ++reads > 1 ? JSON.stringify({ ...round, draft: 'nou' }) : rows.get(name) ?? null };
  await loadTodayContent({ ...request(), accountScope, sessionMemory: new ActiveStudySession(), storage: replaced }, client);
  assert.equal(rows.has(key), true);
});

test('Сегодня показывает один активный шаг, длительность и семь дней практики', () => {
  const data = view({ ...emptySnapshot(), study: [visit(studyChapter)] });
  const html = render(data);
  assert.match(html, /<h1[^>]*>План на сегодня · 10 минут/);
  assert.match(html, /10 минут в день · Быстрый путь/);
  assert.doesNotMatch(html, /<time dateTime=|Слова дня|нет данных/);
  assert.equal(html.match(/class="rl-day-primary"/g)?.length, 1);
  assert.equal(html.match(/aria-current="step"/g)?.length, 1);
  const list = html.match(/<ol class="rl-day-steps"[^>]*>([\s\S]*?)<\/ol>/)?.[1];
  assert.ok(list);
  assert.doesNotMatch(list, /data-done="true"/);
  const rows = [...list.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/g)];
  assert.deepEqual(data.speaking.steps.map(s => s.page), ['learn', 'talk']);
  assert.equal(rows.length, 2);
  data.speaking.steps.forEach((step, i) => {
    assert.ok(step.minutes > 0 && rows[i][1].includes(minutesLabel(step.minutes)));
    assert.ok(step.title && rows[i][1].includes(step.title));
  });
  assert.match(html, /На этой неделе/);
  assert.equal(html.match(/data-active="/g)?.length, 7);
  assert.equal(html.match(/aria-current="date"/g)?.length, 1);
});

test('цель в минутах исключает длинные паузы и сохраняет старую норму заданий', () => {
  const snapshot = emptySnapshot();
  snapshot.preferences.dailyTarget = 15;
  snapshot.preferences.dailyMinutes = 5;
  snapshot.preferences.route = 'full';
  const items = first.exercises.filter(item => item.mode === 'practice');
  snapshot.study = [0, 2, 5, 7, 8].map((minute, i) =>
    studyAttempt(first, items[i], new Date(+now + minute * 60000).toISOString()));
  const data = view(snapshot, new Date(+now + 480000));
  assert.equal(data.target, 15);
  assert.equal(data.speaking.elapsed, 5);
  assert.match(render(data), /Сегодня 5 минут · План выполнен/);
  assert.match(render(data), /5 минут в день · Весь курс/);
});

test('the continuation tracks the progress of the current chapter', () => {
  const none = view({ ...emptySnapshot(), study: [visit(studyChapter)] });
  assert.equal(none.next?.progress, 0);
  const answered = view({ ...emptySnapshot(), study: [studyAttempt(studyChapter, studyChapter.exercises.find(item => item.mode === 'practice')!)] });
  assert.ok(answered.next!.progress > 0 && answered.next!.progress < 1);
});

test('words of the day render with listening buttons and without side effects', () => {
  const data = view({ ...emptySnapshot(), study: [visit(studyChapter)] });
  const html = renderToString(createElement(TodayPageContent, {
    data, navigate() {}, vocabulary: [{ ro: 'apă', ru: 'вода' }, { ro: 'pâine', ru: 'хлеб' }, { ro: 'casă', ru: 'дом' }],
  }));
  assert.match(html, /Послушай и повтори/);
  assert.equal((html.match(/aria-label="Послушать «/g) ?? []).length, 2);
  assert.match(html, /lang="ro">(apă|pâine|casă)</);
});

test('vocabulary comes from the current chapter, else the previous one, and failures are silent', async () => {
  const ordered = projection.chapters.toSorted((a, b) => a.order - b.order);
  assert.deepEqual(vocabularySourceIds(projection, ordered[0].id), [ordered[0].id]);
  assert.deepEqual(vocabularySourceIds(projection, ordered[1].id), [ordered[1].id, ordered[0].id]);
  assert.deepEqual(vocabularySourceIds(projection, 'missing'), []);
  const words = [{ ro: 'apă', ru: 'вода' }];
  const chapters: Record<string, unknown> = { a: { vocabulary: [] }, b: { vocabulary: words }, c: {} };
  const client = { loadChapter: async (id: string) => {
    if (id === 'x') throw new Error('offline');
    return { chapter: chapters[id] } as never;
  } };
  assert.deepEqual(await loadVocabulary(['a', 'b'], client), words);
  assert.deepEqual(await loadVocabulary(['x', 'b'], client), words);
  assert.deepEqual(await loadVocabulary(['a', 'c', 'x'], client), []);
  assert.deepEqual(await loadVocabulary([], client), []);
});

test('план дня набирает выбранные минуты, а долг повторений не закрывает урок', () => {
  const plan = (dailyMinutes: 5 | 10 | 20 | 30 | 45 | 60 | 90, change?: (snapshot: Snapshot) => void) => {
    const snapshot = emptySnapshot();
    snapshot.preferences.dailyMinutes = dailyMinutes;
    change?.(snapshot);
    return view(snapshot).speaking;
  };
  const total = (steps: ReturnType<typeof plan>['steps']) => steps.reduce((sum, s) => sum + (s.done ? 0 : s.minutes), 0);
  let previous = 0;
  for (const minutes of [10, 20, 30, 45, 60, 90] as const) {
    const { steps } = plan(minutes);
    assert.ok(Math.abs(total(steps) - minutes) <= 6, minutes + ' → ' + total(steps));
    assert.ok(total(steps) > previous);
    assert.ok(steps.length <= 7);
    assert.equal(steps.filter(s => s.page === 'talk').length, 1);
    previous = total(steps);
  }
  const due = (count: number, reviewed = 0) => (snapshot: Snapshot) => {
    projection.wordIds.slice(0, count).forEach((id, i) => {
      snapshot.wordReviews[id + ':recall'] = {
        due: i < reviewed ? '2027-01-01T10:00:00Z' : today, streak: 0, lastAt: beforeToday, attempts: 1,
      };
      if (i < reviewed) snapshot.wordAttempts[id] = [{
        wordId: id, mode: 'recall', answer: 'x', correct: true, spelling: false, canonical: 'x',
        assisted: false, source: 'checked', at: today,
      }];
    });
  };
  // 300 cards are 100 minutes: half of the day goes to them, then exactly one lesson, then cards again.
  const half = plan(60, due(300));
  assert.deepEqual(half.steps.map(s => [s.page, s.done ?? false]), [
    ['review', false], ['learn', false], ['talk', false], ['review', false],
  ]);
  assert.equal(half.steps[0].minutes, 30);
  assert.ok(Math.abs(total(half.steps) - 60) <= 1);
  // Today's share is over: the lesson becomes the main step, the rest of the queue stays visible.
  const after = plan(10, due(300, 15));
  assert.deepEqual(after.steps.map(s => [s.page, s.done ?? false]), [['review', true], ['learn', false], ['talk', false]]);
  assert.equal(after.steps[0].note, 'сделано, ещё 285 на потом');
  // A few cards above today's share wait for tomorrow and do not leave the day empty.
  for (const [minutes, cards] of [[30, 47], [60, 92], [60, 110], [90, 137]] as const) {
    const { steps } = plan(minutes, due(cards));
    assert.ok(Math.abs(total(steps) - minutes) <= 6, minutes + ' и ' + cards + ' → ' + total(steps));
    assert.equal(new Set(steps.map(s => s.page + s.id + s.title)).size, steps.length);
  }
  // Yesterday's conversation is not a new lesson: with a long queue today still gets one.
  const talkLeft = plan(60, snapshot => {
    due(300)(snapshot);
    snapshot.study.push(...first.exercises.filter(e => e.mode === 'practice')
      .map(e => studyAttempt(first, e, beforeToday)));
  });
  assert.deepEqual(talkLeft.steps.map(s => [s.page, s.done ?? false]), [
    ['review', false], ['learn', true], ['talk', false], ['learn', false], ['review', false],
  ]);
  // Endings used up today's share: the row must not claim that the waiting words are done.
  const endings = plan(10, snapshot => {
    due(40)(snapshot);
    snapshot.endingActivity = { '2026-12-01': Array(15).fill(Date.parse(today)) };
  }).steps[0];
  assert.deepEqual([endings.title, endings.done, endings.note], ['Повторение', true, 'сделано, ещё 40 на потом']);
  // Five minutes are enough for the cards alone.
  assert.deepEqual(plan(5, due(300)).steps.map(s => s.page), ['review']);
});
