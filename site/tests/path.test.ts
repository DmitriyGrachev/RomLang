import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { register } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test, type TestContext } from 'node:test';
import { act, createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Learning } from '../app/components/useLearning';
import { pageHref, readLocation } from '../app/shell/routing.ts';
import { replayIntent } from '../lib/course/activity.ts';
import { createContentClient } from '../lib/course/content-client.ts';
import { studyContinuation } from '../lib/course/daily-study.ts';
import { asLesson } from '../lib/course/data.ts';
import { DEEP_VERSION } from '../lib/course/deep-grading.ts';
import { deepChapterMap, deepChapters, studyLevels } from '../lib/course/deep.ts';
import type { DeepExercise, StudyEvidence, StudyLevel } from '../lib/course/deep-types.ts';
import { emptySnapshot } from '../lib/course/record-engine.ts';
import { chapterLearningState } from '../lib/course/study-navigation.ts';
import {
  levelRows, loadPath, pathDestination, pathProgress, pathReturnTargets, pathScrollDelta, pathSections,
  pathTargetId, resolvePathTarget, searchPath, validatePathPosition,
} from '../lib/course/view-data/path.ts';
import { buildContentBundles } from '../scripts/build-content-bundles.mjs';
import { todayRoot } from './fixtures/today-dom.ts';

const directory = mkdtempSync(join(tmpdir(), 'romlang-path-'));
after(() => rmSync(directory, { recursive: true, force: true }));
const { bundlePaths } = buildContentBundles(directory);

function fixture() {
  const requests: string[] = [];
  const client = createContentClient(path => {
    requests.push(path);
    assert.match(path, /^\/content\//);
    return Promise.resolve(new Response(readFileSync(join(directory, decodeURI(path.slice('/content/'.length))), 'utf8')));
  });
  return { client, requests };
}

const { index, route, today } = await loadPath(fixture().client);
const now = Date.parse('2026-11-30T09:00:00Z');
const day = 86_400_000;
const first = deepChapters[0];
const diagnostic = deepChapterMap.get('G.A1.05')!;
const snapshot = { completed: {}, study: [] };

function attempt(chapterId: string, exercise: DeepExercise, offset = 0, status: StudyEvidence['status'] = 'correct'): StudyEvidence {
  return {
    id: exercise.id, chapterId, action: 'attempt', at: new Date(now + offset).toISOString(), chapterVersion: DEEP_VERSION,
    exerciseId: exercise.id, objectiveId: exercise.objectiveId, familyId: exercise.familyId, mode: exercise.mode,
    practiceRevision: exercise.practiceRevision, status, novel: true, assisted: false, skill: 'grammar',
  };
}

function sectionsFor(level: StudyLevel, history: StudyEvidence[] = []) {
  const path = pathProgress(index, route, today, history);
  return pathSections(level, path.levels.find(item => item.id === level)!.chapters, index, route);
}

register('./fixtures/jsx-loader.mjs', import.meta.url);
const [{ default: PathPage }, { ChapterTitle, PathLevel }, { StudyDiagnostic }] = await Promise.all([
  import('../app/screens/PathPage.tsx'),
  import('../app/screens/path-level.tsx'),
  import('../app/components/StudyDiagnostic.tsx'),
]);
const noop = () => {};

test('all chapters are available to a new learner, with a prerequisite hint and enabled actions', () => {
  const path = pathProgress(index, route, today, []);
  assert.equal(path.next?.id, first.id);
  const chapters = path.levels.flatMap(level => level.chapters);
  assert.equal(chapters.length, deepChapters.length);
  assert(chapters.every(chapter => chapter.status === 'unseen' && !chapter.credited));

  const later = chapters.at(-1)!;
  assert(later.missing.length > 0);
  const output = renderToStaticMarkup(createElement(PathLevel, {
    level: later.level, sections: sectionsFor(later.level), nextId: later.id,
    onAction: noop, onJump: noop,
  }));
  assert.match(output, /Рекомендуем сначала:/);
  assert.match(output, /aria-current="step"/);
  assert.match(output, />Урок<\/span><svg/);
  assert.match(output, />Проверка главы<\/span><svg/);
  assert.doesNotMatch(output, /\bdisabled\b/);
});

test('next chapter and progress match CourseOverview for diagnostics, reference views, practice and a completed course', () => {
  const check = attempt(diagnostic.id, diagnostic.exercises.find(ex => ex.mode === 'control')!);
  const reference: StudyEvidence = { ...check, id: 'reference', action: 'view', viewIntent: 'reference' };
  const practice = attempt(diagnostic.id, diagnostic.exercises.find(ex => ex.mode === 'practice')!);
  const completed = deepChapters.flatMap(chapter => chapter.exercises.filter(ex => ex.mode === 'control')
    .map((ex, i) => attempt(chapter.id, ex, i)));

  for (const [history, expected, diagnosticStatus] of [
    [[check], first.id, 'pending-delayed-check'],
    [[reference], first.id, 'viewed'],
    [[practice], diagnostic.id, 'studying'],
    [completed, deepChapters.at(-1)!.id, 'pending-delayed-check'],
  ] as const) {
    const path = pathProgress(index, route, today, history);
    const legacy = studyContinuation(deepChapters, history)!;
    assert.equal(path.next?.id, legacy.chapter.id);
    assert.equal(path.next?.id, expected);
    for (const chapter of path.levels.flatMap(level => level.chapters)) {
      const state = chapterLearningState(deepChapterMap.get(chapter.id)!, history);
      assert.equal(chapter.credited, state.independent);
      if (chapter.id === diagnostic.id) {
        assert.equal(chapter.status, diagnosticStatus);
        if (chapter.status === 'viewed') assert(state.theoryOpened && !state.theoryRead && !state.practiceAnswered);
        if (chapter.status === 'studying') assert(state.practiceAnswered > 0);
      }
    }
    // Control answers alone are independent credit, not consolidation: the level count waits for the delayed check.
    if (history === completed) assert(path.levels.every(level => level.completed === 0 && level.chapters.every(chapter => chapter.credited)));
  }
});

test('the chapter check offers a due delayed check before the chapter earns credit', () => {
  const controls = first.exercises.filter(ex => ex.mode === 'control' && ex.objectiveId === first.objectives[0].id);
  const study = controls.map((exercise, i) => attempt(first.id, exercise, i, i === 0 ? 'correct' : 'incorrect'));
  const entry = sectionsFor(first.level, study).flatMap(section => section.entries).find(entry => entry.chapter.id === first.id)!;
  assert.equal(entry.chapter.credited, false);
  assert.equal(entry.chapter.status, 'pending-delayed-check');
  const action = entry.rows.find(row => row.key === 'check')!.actions[0];
  assert.deepEqual(pathDestination(action, index, { ...snapshot, study }, now), { page: 'deep-practice', id: `${first.id}~control` });
  assert.deepEqual(pathDestination(action, index, { ...snapshot, study }, now + day), { page: 'deep-practice', id: `${first.id}~retention` });
});

test('the B2 level check reaches B2 diagnostics, and missing or invalid links default to A0', () => {
  const action = levelRows('B2')[0].actions[0];
  const loc = readLocation(pageHref(action.page, action.id));
  assert.deepEqual(loc, { page: 'diagnostic', id: 'B2' });
  const router = readFileSync(new URL('../app/components/CourseApp.tsx', import.meta.url), 'utf8');
  assert.match(router, /case 'diagnostic':return <StudyDiagnostic[^>]*levelId=\{loc\.id\}/);
  for (const [levelId, expected] of [[loc.id, 'B2'], [undefined, 'A0'], ['C2', 'A0']]) {
    const output = renderToStaticMarkup(createElement(StudyDiagnostic, { levelId, learning: {} as Learning, navigate: noop }));
    assert(output.includes(`<option value="${expected}" selected="">`));
  }
  assert.equal(levelRows('B2')[1].actions[0].page, 'exam-lab');
});

test('completed section checks and extra lessons use the RouteView resets', () => {
  const sections = sectionsFor('A1');
  const check = sections.flatMap(section => section.end).find(row => row.key === 'section-check')!.actions[0];
  const practice = sections.flatMap(section => section.entries).flatMap(entry => entry.rows)
    .find(row => row.key === 'practice')!;
  assert.match(practice.detail ?? '', /три ошибки/);
  for (const action of [check, practice.actions[0]]) {
    const id = action.id!;
    const exerciseIds = asLesson(id)!.exercises.map(exercise => exercise.id);
    assert(exerciseIds.length > 0);
    assert.deepEqual(pathDestination(action, index, snapshot, now), { page: 'lesson', id });
    assert.deepEqual(pathDestination(action, index, { ...snapshot, completed: { [id]: new Date(now).toISOString() } }, now), {
      page: 'lesson', id, events: replayIntent(id, exerciseIds),
    });
  }
});

test('section assignments, all 48 checkpoints and sections without chapters follow the Route projection', () => {
  const sections = studyLevels.flatMap(level => sectionsFor(level));
  const checks = sections.flatMap(section => section.end.filter(row => row.key === 'section-check'));
  assert.equal(checks.length, 48);
  assert.deepEqual(checks.map(check => check.actions[0].id), route.modules.map(module => module.checkpointId));
  assert.deepEqual(sections.filter(section => !section.entries.length).map(section => section.id), ['A2.6', 'B1.9', 'B1.11', 'B2.5', 'B2.7']);
  for (const section of sections) {
    const projected = route.sections.find(item => item.id === section.id)!;
    assert.equal(section.title, projected.title);
    assert.deepEqual(section.entries.map(entry => entry.chapter.id), projected.chapterIds);
    assert.deepEqual(section.end.filter(row => row.key.startsWith('life-')).map(row => row.actions[0].id), projected.situationIds);
  }
  for (const [level, label] of [['A1', 'по желанию'], ['B2', 'для раздела']] as const) {
    const reading = sectionsFor(level).flatMap(section => section.entries).flatMap(entry => entry.rows)
      .find(row => row.key === 'reading');
    assert.equal(reading?.label, label);
    assert.equal(reading.actions[0].page, 'academy');
  }
  const empty = sections.find(section => section.id === 'A2.6')!;
  const output = renderToStaticMarkup(createElement(PathLevel, {
    level: 'A2', sections: [empty], onAction: noop, onJump: noop,
  }));
  assert.match(output, /Ситуация · /);
  assert.match(output, /Проверка раздела/);
});

test('opening any of the five levels downloads only three shared files and zero chapters', async () => {
  for (const level of studyLevels) {
    const { client, requests } = fixture();
    const { index, route, today } = await loadPath(client);
    const progress = pathProgress(index, route, today, []);
    const sections = pathSections(level, progress.levels.find(item => item.id === level)!.chapters, index, route);
    const nextId = sections[0].entries[0]?.chapter.id;
    renderToStaticMarkup(createElement(PathLevel, { level, sections, nextId, onAction: noop, onJump: noop }));
    assert.equal(requests.filter(path => path.includes('/deep/')).length, 0, level);
    assert.deepEqual(requests, ['/content/index.json', `/content/${bundlePaths['route.json']}`, `/content/${bundlePaths['today.json']}`]);
  }
});

test('an index refresh during a cold Path open reloads the other projection', async () => {
  const oldIndex = { ...index, contentHash: 'old' };
  const oldRoute = { ...route, chapters: [] };
  let current = oldIndex;
  const result = await loadPath({
    loadIndex: async () => current,
    loadRoute: async () => current === oldIndex ? oldRoute : route,
    loadToday: async () => {
      current = index;
      return today;
    },
  });
  assert.equal(result.index, index);
  assert.equal(result.route, route);
  assert.equal(result.today, today);
});

test('search finds chapters, material rows and module titles from other levels', async () => {
  const search = await fixture().client.loadSearch('textbook');
  const sections = sectionsFor('A1');
  const query = 'Уверенное повседневное общение';
  const all = (['A0', 'A1', 'A2', 'B1', 'B2'] as const).flatMap(level => sectionsFor(level));
  const hit = searchPath(query, search, 'A1', all, index).find(result => result.sectionId === 'A2.6' && !result.chapterId);
  assert.deepEqual(hit, { level: 'A2', title: query, sectionId: 'A2.6', target: pathTargetId('section-A2.6') });
  const output = renderToStaticMarkup(createElement(PathLevel, {
    level: 'A2', sections: sectionsFor('A2'), jump: hit, onAction: noop, onJump: noop,
  }));
  assert.match(output, /id="path-section-A2\.6" aria-expanded="true"/);
  assert.equal(searchPath('G.B2.32', search, 'A1', sections, index)[0].target, pathTargetId('G.B2.32'));

  const { chapter, rows } = sections.flatMap(section => section.entries).find(entry => entry.rows.some(row => row.key === 'practice'))!;
  const practice = rows.find(row => row.key === 'practice')!;
  const material = searchPath(practice.actions[0].id!, search, 'B2', [], index).find(result => result.actionId === practice.actions[0].id)!;
  assert.equal(resolvePathTarget(material, sections).target, pathTargetId(chapter.id, 'practice'));
});

test('search finds sections, section checks and level-end rows of every level from any open level', async () => {
  const search = await fixture().client.loadSearch('textbook');
  const all = (['A0', 'A1', 'A2', 'B1', 'B2'] as const).flatMap(level => sectionsFor(level));
  const a0 = all.find(section => section.level === 'A0')!;
  const fromB2 = searchPath(a0.title, search, 'B2', all, index).find(result => result.sectionId === a0.id && !result.chapterId);
  assert.equal(fromB2?.level, 'A0');
  assert.equal(fromB2?.target, pathTargetId('section-' + a0.id));
  const mock = searchPath('Пробный экзамен', search, 'A1', all, index).find(result => result.target === pathTargetId('B2', 'mock-exam'));
  assert.equal(mock?.level, 'B2');
  const levelCheck = searchPath('Проверка уровня B2', search, 'A1', all, index)[0];
  assert.deepEqual([levelCheck.level, levelCheck.target], ['B2', pathTargetId('B2', 'level-check')]);
  for (const section of all) {
    for (const open of ['A0', 'B2'] as const) {
      assert.ok(searchPath(section.title, search, open, all, index).some(result => result.sectionId === section.id), section.title + ' from ' + open);
    }
  }
});

test('PathPage renders its loading state and chapter titles mark only Romanian fragments', () => {
  const pending = renderToStaticMarkup(createElement(PathPage, { learning: {} as Learning, navigate: noop }));
  assert.match(pending, /Путь/);
  assert.match(pending, /Загружаем путь курса/);
  const title = renderToStaticMarkup(createElement(ChapterTitle, { title: 'Будущее B2: o să, am să и voi' }));
  assert.match(title, /^Будущее B2: <span[^>]*lang="ro"[^>]*>o să, am să<\/span> и <span[^>]*lang="ro"[^>]*>voi<\/span>$/);
});

test('the B2 situation title has a Romanian language and font marker', () => {
  const sections = sectionsFor('B2');
  const sectionId = sections[4].id;
  const output = renderToStaticMarkup(createElement(PathLevel, {
    level: 'B2', sections, onAction: noop, onJump: noop,
    jump: { level: 'B2', sectionId, title: sections[4].title, target: pathTargetId('section-' + sectionId) },
  }));
  assert.match(output, /Ситуация · <span lang="ro" class="rl-ds-ro">Spațiul comun: propunere și obiecție<\/span>/);
});

function mountPath(t: TestContext) {
  t.mock.method(globalThis, 'fetch', (path: string) =>
    Promise.resolve(new Response(readFileSync(join(directory, decodeURI(path.slice('/content/'.length))), 'utf8'))));
  const { container, root, close } = todayRoot();
  const storage = new Map<string, string>();
  const viewportActions: unknown[] = [];
  const targets = new Map<string, { getBoundingClientRect: () => { top: number; height: number } }>();
  const frames = new Map<number, FrameRequestCallback>();
  let lastFrame = 0;
  Object.assign(window, {
    requestAnimationFrame: (callback: FrameRequestCallback) => { frames.set(++lastFrame, callback); return lastFrame; },
    cancelAnimationFrame: (frame: number) => frames.delete(frame),
    innerHeight: 844,
    scrollBy: (options: ScrollToOptions) => viewportActions.push(['scrollBy', options]),
    scrollTo: (options: ScrollToOptions) => viewportActions.push(['scrollTo', options]),
  });
  let blocked = false;
  Object.defineProperty(window, 'sessionStorage', {
    get() {
      if (blocked) throw new DOMException('Storage blocked', 'SecurityError');
      return {
        getItem: (key: string) => storage.get(key) ?? null,
        setItem: (key: string, value: string) => storage.set(key, value),
        removeItem: (key: string) => storage.delete(key),
      };
    },
  });
  Object.assign(document, {
    getElementById: (id: string) => targets.get(id),
    querySelector: () => null,
  });

  const navigate = t.mock.fn();
  const learnerSnapshot = emptySnapshot();
  const show = (levelId?: string, accountScope = 'account-a') =>
    act(() => root.render(createElement(PathPage, {
      learning: { snapshot: learnerSnapshot, accountScope } as Learning, navigate, levelId,
    })));
  function flushFrames() {
    for (const [frame, callback] of frames) {
      frames.delete(frame);
      callback(0);
    }
  }
  function stubTarget(id: string, top: number, height: number) {
    const node = {
      getClientRects: () => [{}],
      getBoundingClientRect: () => ({ top, height }),
      focus: (options: FocusOptions) => viewportActions.push(['focus', id, options]),
    };
    targets.set(id, node);
    return node;
  }
  function stubRowButton(label: string, top: number) {
    const button = container.findButton(label)!;
    return Object.assign(button, { closest: () => ({ getBoundingClientRect: () => ({ top }) }) });
  }
  return {
    container, root, close, navigate, show, storage, viewportActions, flushFrames, stubTarget, stubRowButton,
    blockStorage: () => { blocked = true; },
  };
}

const positionKey = (level: StudyLevel) => 'romlang:path-position:account-a:' + level;

test('switching levels keeps focus on the level button and restores expansion without moving the viewport', async t => {
  const path = mountPath(t);
  const section = sectionsFor('B2').find(item => item.entries.some(({ chapter }) => chapter.id === 'G.B2.31'))!;
  const entry = section.entries.find(({ chapter }) => chapter.id === 'G.B2.31')!;
  const target = pathTargetId(entry.chapter.id);
  path.storage.set(positionKey('B2'), JSON.stringify({ sectionId: section.id, chapterId: entry.chapter.id, target }));
  path.stubTarget(target, 1100, 60);
  try {
    await path.show('A0');
    const button = path.container.findButton('B2')!;
    const focus = t.mock.fn();
    Object.assign(button, { focus });
    await act(() => button.click());
    await path.show('B2');
    assert.deepEqual(path.navigate.mock.calls[0].arguments, ['course', 'B2', { replace: true }]);
    assert.deepEqual(focus.mock.calls[0]?.arguments, [{ preventScroll: true }]);
    assert.equal(path.container.findButton('B2'), button);
    assert.ok(path.container.findButton(entry.chapter.title));
    assert.ok(path.container.findButton('Урок'));
    path.flushFrames();
    assert.deepEqual(path.viewportActions, []);
  } finally {
    await path.close();
  }
});

test('Back from a mock exam restores the activated row offset and focuses it', async t => {
  const path = mountPath(t);
  const chapter = sectionsFor('B2')[0].entries[0].chapter;
  const target = pathTargetId('B2', 'mock-exam');
  path.stubTarget(pathTargetId(chapter.id), 1110, 60);
  path.stubTarget(target, 1800, 52);
  try {
    await path.show('B2');
    await act(() => path.container.findButton(chapter.title)?.click());
    await act(() => path.stubRowButton('Пробный экзамен', 635).click());
    assert.deepEqual(path.navigate.mock.calls[0].arguments, ['exam-lab', undefined]);
    assert.equal(JSON.parse(path.storage.get(positionKey('B2'))!).target, target);
    assert.equal(JSON.parse(path.storage.get(positionKey('B2'))!).top, 635);

    await act(() => path.root.render(null));
    await path.show('B2');
    path.flushFrames();
    assert.deepEqual(path.viewportActions, [
      ['scrollBy', { top: 1165, behavior: 'instant' }],
      ['focus', target, { preventScroll: true }],
    ]);
  } finally {
    await path.close();
  }
});

test('a stale Path chapter is discarded and the current chapter opens', async t => {
  const path = mountPath(t);
  const section = sectionsFor('A0')[0];
  path.storage.set(positionKey('A0'), JSON.stringify({
    sectionId: section.id, chapterId: 'G.A9.99', target: pathTargetId('G.A9.99'),
  }));
  try {
    await path.show('A0');
    assert.ok(path.container.findButton('Урок'));
    assert.equal(path.storage.has(positionKey('A0')), false);
  } finally {
    await path.close();
  }
});

test('Path validates the stored chapter, section and target, and accepts an explicit collapse', () => {
  const sections = sectionsFor('B2');
  const section = sections[0];
  const chapterId = section.entries[0].chapter.id;
  const position = { sectionId: section.id, chapterId, target: pathTargetId(chapterId, 'lesson'), top: 300 };
  assert.deepEqual(validatePathPosition(position, 'B2', sections), position);
  assert.equal(validatePathPosition({ ...position, chapterId: 'G.A9.99' }, 'B2', sections), undefined);
  assert.equal(validatePathPosition({ ...position, sectionId: sections[1].id }, 'B2', sections), undefined);
  assert.equal(validatePathPosition({ ...position, target: pathTargetId(chapterId, 'missing') }, 'B2', sections), undefined);
  const collapsed = { sectionId: section.id, chapterId: null, target: pathTargetId(chapterId) };
  assert.equal(validatePathPosition(collapsed, 'B2', sections)?.chapterId, null);
});

test('Path return clamps a row above the bottom bar and falls back to the expanded chapter', () => {
  const chapterId = 'G.B2.01';
  const target = pathTargetId('B2', 'mock-exam');
  assert.deepEqual(pathReturnTargets({ chapterId, target, top: 760 }), [
    { id: target, top: 760 },
    { id: pathTargetId(chapterId), top: undefined },
  ]);
  assert.equal(pathScrollDelta({ top: 1000, height: 50 }, 780, 760), 270);
  assert.equal(pathScrollDelta({ top: 1000, height: 50 }, 780, -15), 1000);
});

test('Path restores the chosen lesson by account and tolerates blocked storage', async t => {
  const path = mountPath(t);
  const { close, container, navigate, root, show, viewportActions } = path;
  const chapter = sectionsFor('A1')[0].entries[0].chapter;
  const target = pathTargetId(chapter.id, 'lesson');
  path.stubTarget(target, 760, 50);
  const chapterButton = () => container.findButton(chapter.title);
  const lessonButton = () => container.findButton('Урок');
  try {
    await show('invalid');
    assert.ok(container.findButton(first.title));
    const levelButton = container.findButton('A1');
    assert.ok(levelButton);
    Object.assign(levelButton, { focus: noop });
    await act(() => levelButton.click());
    assert.deepEqual(navigate.mock.calls[0].arguments, ['course', 'A1', { replace: true }]);

    await show('A1');
    assert.ok(chapterButton());
    assert.equal(lessonButton(), undefined);
    await act(() => chapterButton()?.click());
    assert.ok(lessonButton());
    await act(() => path.stubRowButton('Урок', 700).click());
    assert.deepEqual(navigate.mock.calls[1].arguments, ['learn', chapter.id]);

    await act(() => root.render(null));
    await show('A1');
    assert.ok(lessonButton());
    path.flushFrames();
    assert.deepEqual(viewportActions, [
      ['scrollBy', { top: 60, behavior: 'instant' }],
      ['focus', target, { preventScroll: true }],
    ]);

    await show('B2');
    assert.ok(container.findButton('Пробный экзамен'));
    assert.equal(chapterButton(), undefined);
    await show('A1', 'account-b');
    assert.equal(lessonButton(), undefined);
    path.flushFrames();
    assert.equal(viewportActions.length, 2);

    path.blockStorage();
    await show('A1', 'account-a');
    assert.ok(chapterButton());
    assert.equal(lessonButton(), undefined);
    await act(() => chapterButton()?.click());
    assert.ok(lessonButton());
    await act(() => path.stubRowButton('Урок', 700).click());
    assert.deepEqual(navigate.mock.calls[2].arguments, ['learn', chapter.id]);
  } finally {
    await close();
  }
});
