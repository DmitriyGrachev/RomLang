import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { register } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test, type TestContext } from 'node:test';
import { act, createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import type { Learning } from '../app/components/useLearning';
import { pageHref, readLocation, writeLocation } from '../app/shell/routing.ts';
import { replayIntent } from '../lib/course/activity.ts';
import { createContentClient } from '../lib/course/content-client.ts';
import { studyContinuation } from '../lib/course/daily-study.ts';
import { asLesson } from '../lib/course/data.ts';
import { DEEP_VERSION } from '../lib/course/deep-grading.ts';
import { deepChapterMap, deepChapters, studyLevels } from '../lib/course/deep.ts';
import type { DeepExercise, StudyEvidence, StudyLevel } from '../lib/course/deep-types.ts';
import { emptySnapshot } from '../lib/course/record-engine.ts';
import { checkMode } from '../lib/course/check-flow.ts';
import { chapterCheckTarget } from '../lib/course/next-action.ts';
import { isOptionalChapter } from '../lib/course/learner-path.ts';
import { chapterLearningState } from '../lib/course/study-navigation.ts';
import {
  pathCaption, pathGroups, chapterRows, levelRows, loadPath, pathDestination, pathProgress, pathReturnTargets, pathScrollDelta, pathSections,
  pathTargetId, resolvePathTarget, resolvePathVisit, searchPath, validatePathPosition, withPathReturn, type PathChapter, type PathReturn,
} from '../lib/course/view-data/path.ts';
import { buildContentBundles } from '../scripts/build-content-bundles.mjs';
import { communicationChapters } from './fixtures/communication-chapters.ts';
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
const entryId = deepChapterMap.has('G.A0.09') ? 'G.A0.09' : 'G.A1.25';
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
const [{ default: PathPage, withReading }, { ChapterTitle, PathLevel }, { StudyDiagnostic }] = await Promise.all([
  import('../app/screens/PathPage.tsx'),
  import('../app/screens/path-level.tsx'),
  import('../app/components/StudyDiagnostic.tsx'),
]);
const noop = () => {};

test('all chapters are available to a new learner, with a prerequisite hint and enabled actions', () => {
  const path = pathProgress(index, route, today, []);
  assert.equal(path.next?.id, entryId);
  assert.equal(index.deep[0].id, entryId);
  assert.deepEqual(index.deep[0].prerequisites, []);
  assert.deepEqual(pathChapter('G.A1.01').missing, []);
  const optional = sectionsFor('A0').find(section => section.optional)!;
  assert.equal(optional.title, 'Звуки и письмо — подробно');
  assert.equal(optional.entries.length, 8);
  assert.equal(path.levels[0].requiredTotal, path.levels[0].chapters.length - 8);
  assert.ok(optional.entries.every(entry => entry.rows[0].label === 'по желанию'));
  const chapters = path.levels.flatMap(level => level.chapters);
  assert.equal(chapters.length, deepChapters.length);
  assert(chapters.every(chapter => chapter.status === 'unseen' && !chapter.credited));

  const later = chapters.at(-1)!;
  assert(later.missing.length > 0);
  const output = renderToStaticMarkup(createElement(PathLevel, {
    level: later.level, sections: sectionsFor(later.level).map(withReading), nextId: later.id,
    onAction: noop, onJump: noop,
  }));
  assert.match(output, /Если трудно, начни с этих уроков/);
  assert.match(output, /aria-current="step"/);
  assert.match(output, /<b>Урок<\/b>/);
  assert.match(output, /<b>Проверить себя<\/b>/);
  assert.match(output, /Полное объяснение/);
  assert.equal(output.match(/class="rl-p-start"/g)?.length, 1);
  assert.doesNotMatch(output, /нет данных/);
  const early = chapters.filter(c => /^A[012]$/.test(c.level));
  const fast = pathGroups(early, 'fast');
  const full = pathGroups(early, 'full');
  assert.equal(fast.main.length, 41);
  const order = [
    ['A0', '09 10 11 12 13 14 15 16 17 18 19 20'],
    ['A1', '01 02 03 25 04 05 06 10 11 15 16 17 18 19 20 21 22 26 23'],
    ['A2', '02 03 08 13 14 31 33 26 27 35'],
  ].flatMap(([level, ids]) => ids.split(' ').map(id => 'G.' + level + '.' + id));
  assert.deepEqual(fast.main.map(c => c.id), order);
  assert.equal(fast.later.length, 32);
  assert.deepEqual(new Set([...fast.main, ...fast.later]), new Set(full.main));
  assert.deepEqual(fast.sounds, full.sounds);
  assert.doesNotMatch(output, /\bdisabled\b/);
});

test('completed optional practice still opens its own check without entering the main path', () => {
  const sounds = deepChapterMap.get('G.A0.01')!;
  const history = sounds.exercises.filter(item => item.mode === 'practice' && item.sinceSchedulePolicy !== 5)
    .map(item => attempt(sounds.id, item));
  const entry = sectionsFor('A0', history).flatMap(section => section.entries).find(e => e.chapter.id === sounds.id)!;
  assert.equal(entry.chapter.statusLabel, 'В процессе');
  const check = entry.rows.find(row => row.key === 'check')!.actions[0];
  assert.equal(check.title, 'Проверить себя');
  assert.deepEqual(pathDestination(check, index, {...snapshot, study: history}, now), {page: 'check', id: sounds.id});
  assert.equal(chapterCheckTarget(sounds.id, history, now, sounds).id, sounds.id + '~control');
  assert.equal(checkMode(sounds, history, now), 'control');
  assert.equal(pathProgress(index, route, today, history).next?.id, entryId);
});

test('inserted grammar chapters stay beside their anchors without diverting returning learners', () => {
  for (const [anchor, inserted, completed, next] of [
    ['G.A2.15', 'G.A2.29', 'G.A2.20', 'G.A2.21'],
    ['G.B1.15', 'G.B1.29', 'G.B1.20', 'G.B1.21'],
    ['G.B2.08', 'G.B2.33', 'G.B2.20', 'G.B2.21'],
    ['G.B2.12', 'G.B2.35', 'G.B2.20', 'G.B2.21'],
    ['G.B2.13', 'G.B2.34', 'G.B2.20', 'G.B2.21'],
    ['G.A2.16', 'G.A2.30', 'G.A2.20', 'G.A2.21'],
    ['G.B1.22', 'G.B1.30', 'G.B1.25', 'G.B1.26'],
  ]) {
    const chapter = deepChapterMap.get(completed)!;
    const history = [
      attempt(completed, chapter.exercises.find(item => item.mode === 'practice')!),
      ...chapter.exercises.filter(item => item.mode === 'control').map((item, i) => attempt(completed, item, i + 1)),
      ...chapter.objectives.map(goal => attempt(completed, chapter.exercises.find(item =>
        item.mode === 'retention' && item.objectiveId === goal.id && !item.recovery)!, 4 * day)),
    ];
    assert.ok(chapterLearningState(chapter, history).retained, completed);
    const before = deepChapters.filter(item => item.id !== inserted);
    assert.equal(studyContinuation(before, history)?.chapter.id, next);
    assert.equal(studyContinuation(deepChapters, history)?.chapter.id, next);
    assert.equal(pathProgress(index, route, today, history, now + 5 * day).next?.id, next);

    const section = sectionsFor(chapter.level, history).find(s => s.entries.some(e => e.chapter.id === anchor))!;
    const position = section.entries.findIndex(entry => entry.chapter.id === anchor);
    const added = section.entries[position + 1]?.chapter;
    assert.equal(added?.id, inserted, anchor);
    assert.equal(added.status, 'unseen');
    assert.equal(added.credited, false);
    assert.equal(deepChapters[deepChapters.findIndex(c => c.id === anchor) + 1].id, inserted);
  }
});

test('communication chapters follow their anchors and preserve a later lesson in progress', () => {
  const prior = deepChapters.filter(chapter => !communicationChapters.has(chapter.id));
  for (const [id, {after}] of communicationChapters) {
    const anchor = deepChapterMap.get(after)!;
    const later = prior[prior.indexOf(anchor) + 1];
    const history = [attempt(later.id, later.exercises.find(item => item.mode === 'practice')!)];
    assert.equal(studyContinuation(prior, history)?.chapter.id, later.id, id);
    assert.equal(studyContinuation(deepChapters, history)?.chapter.id, later.id, id);
    assert.equal(pathProgress(index, route, today, history, now + day).next?.id, later.id, id);

    const section = sectionsFor(anchor.level, history).find(s => s.entries.some(e => e.chapter.id === after))!;
    const position = section.entries.findIndex(entry => entry.chapter.id === after);
    const added = section.entries[position + 1]?.chapter;
    if (id === entryId) {
      assert.equal(section.entries[0].chapter.id, id);
      assert.deepEqual(section.entries[0].chapter.missing, []);
    } else assert.equal(added?.id, id, after);
    assert.equal(added.status, 'unseen');
    assert.equal(added.credited, false);
    assert.equal(deepChapters[deepChapters.indexOf(anchor) + 1].id, id);
    assert.ok(deepChapterMap.get(id)!.prerequisites.includes(after), id);
  }
});

test('Path opens a chapter in the lesson after a practice answer', () => {
  const study = [attempt(first.id, first.exercises.find(exercise => exercise.mode === 'practice')!)];
  const sections = sectionsFor(first.level, study);
  const chapter = sections.flatMap(section => section.entries).find(entry => entry.chapter.id === first.id)!;
  const lesson = chapter.rows.find(row => row.key === 'lesson')!.actions[0];
  assert.deepEqual(pathDestination(lesson, index, {...snapshot, study}, now), {page: 'learn', id: first.id});
});

test('next chapter and progress match CourseOverview for diagnostics, reference views, practice and a completed course', () => {
  const check = attempt(diagnostic.id, diagnostic.exercises.find(ex => ex.mode === 'control')!);
  const reference: StudyEvidence = { ...check, id: 'reference', action: 'view', viewIntent: 'reference' };
  const practice = attempt(diagnostic.id, diagnostic.exercises.find(ex => ex.mode === 'practice')!);
  const completed = deepChapters.flatMap(chapter => chapter.exercises.filter(ex => ex.mode === 'control')
    .map((ex, i) => attempt(chapter.id, ex, i)));

  for (const [history, expected, diagnosticStatus] of [
    [[check], entryId, 'pending-delayed-check'],
    [[reference], entryId, 'viewed'],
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
  assert.deepEqual(pathDestination(action, index, { ...snapshot, study }, now), { page: 'check', id: first.id });
  assert.equal(checkMode(first, study, now), 'control');
  assert.equal(checkMode(first, study, now + day), 'retention');
  assert.deepEqual(chapterCheckTarget(first.id, study, now, first), { page: 'deep-practice', id: `${first.id}~control` });
  assert.deepEqual(chapterCheckTarget(first.id, study, now + day, first), { page: 'deep-practice', id: `${first.id}~retention` });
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
  assert.match(output, /id="path-section-A2\.6" tabindex="-1">Уверенное повседневное общение/);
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
  const levelCheck = searchPath('Узнать свой уровень · B2', search, 'A1', all, index)[0];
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

function mountPath(t: TestContext, offline?: (path: string) => boolean) {
  t.mock.method(globalThis, 'fetch', async (path: string) => {
    if (offline?.(path)) throw new TypeError('Failed to fetch');
    return new Response(readFileSync(join(directory, decodeURI(path.slice('/content/'.length))), 'utf8'));
  });
  const { container, root, close } = todayRoot();
  const storage = new Map<string, string>();
  const entries: { href: string; state: unknown }[] = [{ href: 'http://localhost/?page=course&id=A0', state: null }];
  let cursor = 0;
  const history = {
    get state() { return entries[cursor].state; },
    replaceState(state: unknown, _unused: string, href: string) {
      entries[cursor] = { href: new URL(href, entries[cursor].href).href, state };
    },
    pushState(state: unknown, _unused: string, href: string) {
      entries.splice(cursor + 1, Infinity, { href: new URL(href, entries[cursor].href).href, state });
      cursor++;
    },
  };
  const viewportActions: unknown[] = [];
  const targets = new Map<string, { getBoundingClientRect: () => { top: number; height: number } }>();
  const frames = new Map<number, FrameRequestCallback>();
  let lastFrame = 0;
  Object.assign(window, {
    history,
    location: { get href() { return entries[cursor].href; } },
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
        length: storage.size,
        key: (i: number) => [...storage.keys()][i] ?? null,
        removeItem: (key: string) => storage.delete(key),
      };
    },
  });
  Object.assign(document, {
    getElementById: (id: string) => targets.get(id),
    querySelector: () => null,
  });

  const navigate = t.mock.fn((page: string, id?: string, options?: { replace?: boolean }) =>
    writeLocation(history, readLocation(new URL(window.location.href).search), { page, id }, null, options?.replace));
  const learnerSnapshot = emptySnapshot();
  const show = (levelId = readLocation(new URL(window.location.href).search).id, accountScope = 'account-a') =>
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
    return Object.assign(button, { getBoundingClientRect: () => ({ top }), closest: () => ({ getBoundingClientRect: () => ({ top }) }) });
  }
  async function remount(accountScope?: string) {
    await act(() => root.render(null));
    await show(undefined, accountScope);
    flushFrames();
  }
  return {
    container, close, navigate, show, storage, history, viewportActions, flushFrames, stubTarget, stubRowButton, remount,
    back: (steps = 1) => { cursor -= steps; return remount(); },
    blockStorage: () => { blocked = true; },
  };
}

const positionKey = (level: StudyLevel) => 'romlang:path-position:account-a:' + level;
const routerState = { from: { page: 'today' }, __NA: true, routerTree: ['root'] };
const levelCheck: PathReturn = {
  accountScope: 'account-a', level: 'A0', chapterId: null, target: pathTargetId('A0', 'level-check'), offset: 635,
};

test('Path reloads a failed route in the same tab when the local server returns', async t => {
  Object.defineProperty(globalThis, 'location', { configurable: true, value: new URL('http://127.0.0.1:5173/') });
  t.after(() => { Reflect.deleteProperty(globalThis, 'location'); });
  let stopped = true;
  const path = mountPath(t, url => stopped && url.endsWith('/route.json'));
  try {
    await path.show();
    assert.match(path.container.textContent, /START_LOCAL\.cmd/);
    const retry = path.container.findButton('Повторить загрузку');
    assert.ok(retry);
    stopped = false;
    await act(async () => { retry.click(); });
    assert.ok(path.container.findButton('B2'));
    assert.doesNotMatch(path.container.textContent, /START_LOCAL\.cmd/);
  } finally {
    await path.close();
  }
});

test('switching levels clears the return and keeps focus on the level button without moving the viewport', async t => {
  const path = mountPath(t);
  path.history.replaceState(withPathReturn(routerState, levelCheck), '', '?page=course&id=A0');
  try {
    await path.show();
    path.flushFrames();
    path.viewportActions.length = 0;
    const button = path.container.findButton('B2')!;
    const focus = t.mock.fn();
    Object.assign(button, { focus });
    await act(() => button.click());
    await path.show();
    path.flushFrames();
    assert.deepEqual(path.navigate.mock.calls[0].arguments, ['course', 'B2', { replace: true }]);
    assert.deepEqual(focus.mock.calls[0]?.arguments, [{ preventScroll: true }]);
    assert.equal(path.container.findButton('B2'), button);
    assert.deepEqual(path.history.state, routerState);
    assert.deepEqual(path.viewportActions, []);
  } finally {
    await path.close();
  }
});

test('a fresh Path entry opens at the top after leaving for a level check', async t => {
  const path = mountPath(t);
  path.stubTarget(levelCheck.target, 1200, 60);
  try {
    await path.show();
    path.flushFrames();
    assert.ok(path.container.findButton('Быстрый путь'));
    assert.ok(path.container.findButton('Весь курс'));
    for (const label of ['A0 0 из 12', 'A1 0 из 19', 'A2 0 из 10']) {
      assert.ok(path.container.findButton(label), label);
    }
    assert.ok(path.container.findButton('Разговор вслух'));
    assert.ok(path.container.findButton('Проверить себя'));
    assert.ok(path.container.findButton('Полное объяснение'));
    await act(() => path.stubRowButton('Узнать свой уровень · A0', 635).click());
    path.navigate('today');
    path.navigate('course');
    path.viewportActions.length = 0;
    await path.remount();
    assert.ok(path.container.findButton('Урок'));
    assert.deepEqual(path.viewportActions, [['scrollTo', { top: 0, behavior: 'instant' }]]);
    assert.deepEqual(path.history.state, { from: readLocation('?page=today') });
  } finally {
    await path.close();
  }
});

test('Back from a mock exam restores the activated row offset and focuses it', async t => {
  const path = mountPath(t);
  const chapter = sectionsFor('B2')[0].entries[0].chapter;
  const target = pathTargetId('B2', 'mock-exam');
  path.history.replaceState(null, '', '?page=course&id=B2');
  path.stubTarget(target, 1800, 52);
  try {
    await path.show();
    path.flushFrames();
    await act(() => path.container.findButton(pathCaption(chapter).title)!.click());
    await act(() => path.stubRowButton('Пробный экзамен', 635).click());
    assert.deepEqual(path.navigate.mock.calls[0].arguments, ['exam-lab', undefined]);
    path.viewportActions.length = 0;
    await path.back();
    assert.ok(path.container.findButton('Урок'));
    assert.deepEqual(path.viewportActions, [
      ['scrollBy', { top: 1165, behavior: 'instant' }],
      ['focus', target, { preventScroll: true }],
    ]);
  } finally {
    await path.close();
  }
});

test('two history entries at the same Path level restore their own row and offset', async t => {
  const path = mountPath(t);
  const target = pathTargetId(first.id, 'check');
  path.history.replaceState(routerState, '', '?page=course&id=A0');
  path.stubTarget(target, 800, 75);
  path.stubTarget(levelCheck.target, 1200, 60);
  try {
    await path.show();
    path.flushFrames();
    if (entryId !== first.id) await act(() => path.container.findButton(first.title)!.click());
    await act(() => path.stubRowButton('Проверить себя', 354).click());
    path.navigate('course', 'A0');
    await path.remount();
    await act(() => path.stubRowButton('Узнать свой уровень · A0', 635).click());

    path.viewportActions.length = 0;
    await path.back();
    assert.deepEqual(path.viewportActions, [
      ['scrollBy', { top: 565, behavior: 'instant' }],
      ['focus', levelCheck.target, { preventScroll: true }],
    ]);
    path.viewportActions.length = 0;
    await path.back(2);
    assert.deepEqual(path.viewportActions, [
      ['scrollBy', { top: 446, behavior: 'instant' }],
      ['focus', target, { preventScroll: true }],
    ]);
    assert.deepEqual(path.history.state, { ...routerState, pathReturn: {
      accountScope: 'account-a', level: 'A0', chapterId: first.id, sectionId: sectionsFor('A0')[0].id, target, offset: 354,
    } });
  } finally {
    await path.close();
  }
});

test('Back expands and restores the chosen B2 lesson when accessing sessionStorage throws', async t => {
  const path = mountPath(t);
  const chapterId = 'G.B2.31';
  const section = sectionsFor('B2').find(item => item.entries.some(({ chapter }) => chapter.id === chapterId))!;
  const { chapter } = section.entries.find(({ chapter }) => chapter.id === chapterId)!;
  const target = pathTargetId(chapterId, 'lesson');
  path.blockStorage();
  path.stubTarget(target, 900, 50);
  path.history.replaceState(null, '', '?page=course&id=B2');
  try {
    await path.show();
    path.flushFrames();
    assert.ok(path.container.textContent.includes(section.title));
    await act(() => path.container.findButton(pathCaption(chapter).title)!.click());
    await act(() => path.stubRowButton('Урок', 700).click());
    assert.deepEqual(path.navigate.mock.calls[0].arguments, ['learn', chapterId]);
    path.viewportActions.length = 0;
    await path.back();
    assert.ok(path.container.findButton('Урок'));
    assert.deepEqual(path.viewportActions, [
      ['scrollBy', { top: 200, behavior: 'instant' }],
      ['focus', target, { preventScroll: true }],
    ]);
  } finally {
    await path.close();
  }
});

test('a stale Path chapter or foreign account is discarded without removing router fields', async t => {
  const path = mountPath(t);
  const stale = { ...levelCheck, chapterId: 'G.A9.99', target: pathTargetId('G.A9.99') };
  path.stubTarget(levelCheck.target, 1200, 60);
  try {
    for (const invalid of [stale, { ...levelCheck, accountScope: 'account-b' }]) {
      path.history.replaceState(withPathReturn(routerState, invalid), '', '?page=course&id=A0');
      path.viewportActions.length = 0;
      await path.remount();
      assert.ok(path.container.findButton(first.title));
      assert.equal(Boolean(path.container.findButton('Урок')), first.id === entryId);
      assert.deepEqual(path.viewportActions, [['scrollTo', { top: 0, behavior: 'instant' }]]);
      assert.deepEqual(path.history.state, routerState);
    }
  } finally {
    await path.close();
  }
});

test('Path removes obsolete storage keys at mount and preserves unrelated keys', async t => {
  const path = mountPath(t);
  path.storage.set(positionKey('A0'), '{malformed');
  path.storage.set(positionKey('B2'), '{}');
  path.storage.set('romlang:other', 'keep');
  try {
    await path.show();
    assert.deepEqual([...path.storage], [['romlang:other', 'keep']]);
  } finally {
    await path.close();
  }
});

test('Path accepts a return for the matching URL and validates its chapter, section, offset and target', () => {
  const sections = sectionsFor('B2');
  const section = sections[0];
  const chapterId = section.entries[0].chapter.id;
  const position = { sectionId: section.id, chapterId, target: pathTargetId(chapterId, 'lesson'), offset: 300 };
  const pathReturn = { accountScope: 'account-a', level: 'B2' as const, ...position };
  const resolve = (stored: unknown, levelId: string | undefined = 'B2') =>
    resolvePathVisit({ pathReturn: stored }, 'account-a', 'B2', levelId, sections);

  assert.deepEqual(resolve(pathReturn), { position, discard: false });
  for (const invalid of [
    null, { ...pathReturn, chapterId: 'G.A9.99' }, { ...pathReturn, sectionId: sections[1].id },
    { ...pathReturn, target: pathTargetId(chapterId, 'missing') }, { ...pathReturn, offset: '300' },
    { ...pathReturn, offset: Infinity }, { ...pathReturn, level: 'A0' },
    { ...pathReturn, chapterId: section.entries[1].chapter.id },
  ]) assert.equal(resolve(invalid).discard, true);
  assert.equal(resolve(pathReturn, 'A1').discard, true);
  assert.deepEqual(resolvePathVisit(routerState, 'account-a', 'A0', 'A0', []), { discard: false });

  const collapsed = { sectionId: section.id, chapterId: null, target: pathTargetId(chapterId) };
  assert.equal(validatePathPosition(collapsed, 'B2', sections)?.chapterId, null);
});

test('Path return clamps a row above the bottom bar and falls back to the expanded chapter', () => {
  const chapterId = 'G.B2.01';
  const target = pathTargetId('B2', 'mock-exam');
  assert.deepEqual(pathReturnTargets({ chapterId, target, offset: 760 }), [
    { id: target, top: 760 },
    { id: pathTargetId(chapterId), top: undefined },
  ]);
  assert.equal(pathScrollDelta({ top: 1000, height: 50 }, 780, 760), 270);
  assert.equal(pathScrollDelta({ top: 1000, height: 50 }, 780, -15), 1000);
});

function pathChapter(id: string, history: StudyEvidence[] = []) {
  const path = pathProgress(index, route, today, history);
  return path.levels.flatMap(level => level.chapters).find(chapter => chapter.id === id)!;
}

function studyEvent(chapterId: string, action: StudyEvidence['action'], skill: StudyEvidence['skill']): StudyEvidence {
  return { id: action + '-' + chapterId, at: new Date(now).toISOString(), chapterId, chapterVersion: DEEP_VERSION, action, assisted: false, skill };
}

test('every chapter lists listening, speaking and writing after the chapter check, with the legacy page and chapter id', () => {
  for (const chapter of deepChapters) {
    const rows = chapterRows(pathChapter(chapter.id), index);
    const keys = rows.map(row => row.key);
    const talk = /^A[012]$/.test(chapter.level) && !isOptionalChapter(chapter.id);
    assert.equal(keys.indexOf('talk'), talk ? 1 : -1);
    if (talk) assert.deepEqual(rows[1].actions, [{ title: 'Разговор вслух', page: 'talk', id: chapter.id }]);
    assert.deepEqual(keys.filter(key => !['talk', 'topic', 'extra'].includes(key)).slice(0, 5), ['lesson', 'check', 'listening', 'speaking', 'writing'], chapter.id);
    const byKey = new Map(rows.map(row => [row.key, row]));
    assert.deepEqual(byKey.get('listening')!.actions.map(({ page, id }) => ({ page, id })), [{ page: 'listening', id: chapter.id }]);
    assert.deepEqual(byKey.get('speaking')!.actions.map(({ page, id }) => ({ page, id })), [{ page: 'speaking', id: chapter.id }]);
    assert.deepEqual(byKey.get('writing')!.actions.map(({ page, id }) => ({ page, id })), [{ page: 'portfolio', id: chapter.id }]);
    assert.equal(byKey.get('listening')!.title, 'На слух');
    assert.equal(byKey.get('speaking')!.detail, 'Самопроверка');
    assert.equal(byKey.get('writing')!.detail, 'Самопроверка · ' + chapter.writing.targetWords.join('–') + ' слов');
    assert.match(byKey.get('listening')!.detail!, new RegExp('^' + chapter.listening.questions.length + ' вопрос'));
  }
});

test('skill rows show done only for saved results of the same chapter', () => {
  const id = first.id;
  const pending = new Map(chapterRows(pathChapter(id), index).map(row => [row.key, row]));
  assert(['listening', 'speaking', 'writing'].every(key => pending.get(key)!.done === false));

  const drafting = chapterRows(pathChapter(id, [studyEvent(id, 'draft', 'writing'), studyEvent(id, 'help', 'listening')]), index);
  assert(drafting.filter(row => row.done !== undefined).every(row => row.done === false), 'drafts and help are not completion');

  const done = chapterRows(pathChapter(id, [studyEvent(id, 'listening', 'listening'), studyEvent(id, 'writing', 'writing'),
    studyEvent('other-chapter', 'speaking', 'speaking')]), index);
  const state = Object.fromEntries(done.filter(row => row.done !== undefined).map(row => [row.key, row.done]));
  assert.deepEqual(state, { listening: true, speaking: false, writing: true });
  assert.equal(done.find(row => row.key === 'listening')!.label, 'выполнено');
  assert.equal(done.find(row => row.key === 'speaking')!.label, 'по желанию');
});

test('a skill without chapter data gets no row', () => {
  const chapter = pathChapter(first.id);
  const keysFor = (skills: PathChapter['skills']) => chapterRows({ ...chapter, skills }, index).map(row => row.key);
  assert.deepEqual(keysFor(undefined).slice(0, 3), ['lesson', 'talk', 'check']);
  assert(!keysFor(undefined).some(key => ['listening', 'speaking', 'writing'].includes(key)));
  const keys = keysFor({ speaking: true });
  assert(keys.includes('speaking') && !keys.includes('listening') && !keys.includes('writing'));
  assert(!keysFor({ listening: { questions: 0 }, writing: chapter.skills!.writing }).includes('listening'));
});

test("route node state: credited wins over current, others are todo", async () => {
  const { pathNodeState } = await import("../lib/course/view-data/path.ts");
  assert.equal(pathNodeState({ id: "a", credited: true }, "a"), "done");
  assert.equal(pathNodeState({ id: "a", credited: false }, "a"), "current");
  assert.equal(pathNodeState({ id: "b", credited: false }, "a"), "todo");
  assert.equal(pathNodeState({ id: "b", credited: false }), "todo");
});
