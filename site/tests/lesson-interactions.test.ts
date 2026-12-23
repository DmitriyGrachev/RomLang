import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {readFile, mkdtemp, rm} from 'node:fs/promises';
import {register} from 'node:module';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {setImmediate as nextTurn} from 'node:timers/promises';
import test, {before, after} from 'node:test';
import {Children, cloneElement, createElement, isValidElement, type ReactElement, type ReactNode} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import type {Learning} from '../app/components/useLearning';
import {deepChapters, deepSources} from '../lib/course/deep.ts';
import {gradeDeepAnswer} from '../lib/course/deep-grading.ts';
import {loadChapter, loadIndex} from '../lib/course/content-client.ts';
import {plainTask} from '../lib/course/plain-task.ts';
import {loadDictionaryWords} from '../lib/course/word-lookup.ts';
import {lessonChapterId, pageHref} from '../app/shell/routing.ts';
import type {DeepChapter, DeepExercise} from '../lib/course/deep-types.ts';
import {emptyLessonDraft, lessonExposureKey, lessonReportBudget, lessonReportText, prepareLessonReport, readLessonExposure,
  readLessonSession, lessonStorageKey, lessonCheckpointKey, saveLessonSession, reconcileLessonSession,
  firstUnansweredLessonStep, lessonResults, shouldKeepLessonCheckpoint, type LessonSession} from '../lib/course/lesson-session.ts';
import {learnerEditions} from '../lib/course/learner-draft-keys.ts';
import {lessonEditions, stageFourEditions, stageFiveEditions} from '../lib/course/lesson-editions.ts';
import {createLearningSyncV2, type LearningTransportV2} from '../lib/course/client-sync-v2.ts';
import type {LearningCache} from '../lib/course/learning-cache.ts';
import {MemoryLearningStore} from '../lib/course/learning-store.ts';
import {getStateV2, postEventsV2} from '../lib/course/learning-sync-v2.ts';
import {createLearningSync, v1LearningAdapter} from '../lib/course/sync.ts';
import {buildLessonSteps, lessonEvidence} from '../lib/course/lesson-steps.ts';
import {createAccumulator, validateEvent, withGradingData, type Catalog} from '../lib/course/records.ts';
import {chapterLearningState} from '../lib/course/study-navigation.ts';
import {readPracticeDraft, savePracticeDraft} from '../lib/course/practice-draft.ts';
import {objectiveProgress, objectiveReviewSchedules, retentionAccess} from '../lib/course/deep-progress.ts';
import {validateEvent as replayEvent} from '../lib/course/record-engine.ts';
import {romanianGlossary, visibleLanguageSupport, romanianTextSegments, findRomanianPhraseMatches} from '../lib/course/romanian-glossary.ts';
import {createGlossaryMatcher} from '../lib/course/glossary-match.ts';
import {shownNote} from '../lib/course/word-meaning.ts';
import {isRetiredExercise} from '../lib/course/learner-path.ts';
import languageIndex from '../content/course-language-index.json' with {type: 'json'};
import type {LearningEvent} from '../lib/course/types.ts';
import {buildContentBundles} from '../scripts/build-content-bundles.mjs';
import {ActiveStudySession} from '../lib/course/active-study-session.ts';
import {startStudySession, recordStudySessionAttempt} from '../lib/course/study-session.ts';
import {mount} from './fixtures/lesson-hook-harness.mjs';

register('./fixtures/jsx-loader.mjs', import.meta.url, {data: {lessonInteractions: true}});
const {AnswerDetail} = await import('../app/components/AnswerDetail.tsx');
const {default: LearningSession} = await import('../app/components/LearningSession.tsx');
const {SavedStudyAnswer} = await import('../app/components/SavedStudyAnswer.tsx');
const {CheckRun} = await import('../app/screens/CheckFlow.tsx');
const {LessonAudio} = await import('../app/screens/lesson-audio.tsx');
const {DeepChapterView, DeepPracticeView} = await import('../app/components/DeepCourse.tsx');
const {default: TextbookChapter} = await import('../app/components/TextbookChapter.tsx');
const {LessonArticle, LessonBrief} = await import('../app/screens/lesson-article.tsx');
const {default: LessonFlow, LessonRun} = await import('../app/screens/LessonFlow.tsx');
const {LessonRoute} = await import('../app/screens/lesson-route.tsx');
const {LessonShell} = await import('../app/ds/LessonShell.tsx');
const {AppShell} = await import('../app/shell/AppShell.tsx');
const {ChoiceOptions} = await import('../app/ds/ChoiceOptions.tsx');
const {TypedAnswer} = await import('../app/ds/TypedAnswer.tsx');
const {LessonLanguageHelp, loadLessonLanguage, lessonLanguageHelp} = await import('../app/screens/lesson-help.tsx');
const {ExerciseLanguageHelp} = await import('../app/components/CourseLanguageHelp.tsx');
const original = deepChapters.find(chapter => chapter.id === 'G.A0.01')!;
let accounts = 0;
const bundleFor = (chapter: DeepChapter) => ({chapter, sources: {}, visuals: [], coverage: {}});
const navigate = () => {};
const foundReceipts = (events: LearningEvent[]) => ({events, queuedEventIds: new Set<string>()});

let directory: string;
const originalFetch = globalThis.fetch;
before(async () => {
  directory = await mkdtemp(join(tmpdir(), 'romlang-lesson-language-'));
  buildContentBundles(directory);
  globalThis.fetch = async (path) => {
    const url = String(path);
    assert.ok(url.startsWith('/content/'), url);
    return new Response(await readFile(join(directory, decodeURI(url.slice('/content/'.length)))));
  };
});
after(async () => {
  globalThis.fetch = originalFetch;
  if (directory) await rm(directory, {recursive: true, force: true});
});

function storage() {
  const values = new Map<string, string>();
  Object.defineProperty(globalThis, 'window', {configurable: true, value: {
    sessionStorage: {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
      removeItem: (key: string) => values.delete(key),
    },
    history: {},
    setInterval: () => 0, clearInterval: () => {}, addEventListener: () => {}, removeEventListener: () => {},
  }});
  return values;
}

function lessonCatalog(chapter: DeepChapter): Catalog {
  return {studyChapters: new Map([[chapter.id, chapter]]), exercises: new Map(), lessonIds: new Set(),
    wordIds: new Set(), missions: new Map(), lessonExercises: new Map()};
}

function driver(chapter: DeepChapter, baseline: LearningEvent[] = []) {
  const catalog = lessonCatalog(chapter);
  const fold = createAccumulator(catalog);
  for (const event of baseline) fold.append(validateEvent(event, catalog, fold.snapshot));
  const sent: LearningEvent[] = [];
  const raw: LearningEvent['payload'][] = [];
  const remote = new Map<string, LearningEvent>();
  const receiptEvents = (ids: string[]) => ids.flatMap(id => remote.has(id) ? [remote.get(id)!] : []);
  const learning: Learning = {
    accountScope: (++accounts).toString(16).padStart(64, '0'),
    snapshot: {...fold.snapshot, study: [...fold.snapshot.study], xp: 40}, hasSnapshot: true, status: 'saved', error: '', hasPending: false,
    recoveryWarning: '', conflicts: [],
    send(type, payload) {
      raw.push(payload);
      const event = validateEvent({id: `sent-${sent.length}`, at: new Date().toISOString(), type, payload}, catalog, fold.snapshot);
      fold.append(event);
      sent.push(event);
      return event;
    },
    sendPrepared(prepared) {
      raw.push(prepared.payload);
      const event = validateEvent(prepared, catalog, fold.snapshot);
      fold.append(event);
      sent.push(event);
      return event;
    },
    whenQueued: async () => true, retry: async () => {}, restore: async () => {},
    receipts: async ids => receiptEvents(ids),
    lookupReceipts: async ids => foundReceipts(receiptEvents(ids)),
    exportProgress: async () => ({events: [], conflicts: [], partial: false, partialReason: ''}),
    exportConflicts: () => {},
  };
  function publish({replacements = [], pending = false, omit = [] as string[]}: {
    replacements?: LearningEvent[]; pending?: boolean; omit?: string[];
  } = {}) {
    const byId = new Map(replacements.map(event => [event.id, lessonEvidence(event)]));
    learning.snapshot = {...fold.snapshot, xp: 40 + fold.snapshot.xp, study: fold.snapshot.study.filter(event => !omit.includes(event.id))
      .map(event => byId.get(event.id) ?? event)};
    learning.hasPending = pending;
    learning.status = pending ? 'saving' : 'saved';
  }
  return {learning, publish, sent, raw, remote, append: fold.append};
}

type Node = ReactElement<Record<string, unknown>>;
function descendants(value: ReactNode): Node[] {
  if (Array.isArray(value)) return value.flatMap(descendants);
  if (!isValidElement<Record<string, unknown>>(value)) return [];
  return [value, ...descendants(value.props.children as ReactNode)];
}

function find(tree: ReactNode, predicate: (node: Node) => boolean) {
  const node = descendants(tree).find(predicate);
  assert.ok(node, 'Expected to find a control in the rendered screen');
  return node;
}

function press(tree: ReactNode, label: string) {
  const button = find(tree, node => typeof node.props.onClick === 'function' && node.props.children === label);
  (button.props.onClick as () => void)();
}

const saveQuestionLabel = 'Отправить';
const savedQuestionLabel = 'Вопрос записан в журнал';
const pendingQuestionLabel = 'Вопрос отправлен, ждёт подтверждения';
const questionsHeading = 'Вопросы преподавателю';
const resendQuestionLabel = 'Отправить снова';
const discardQuestionLabel = 'Убрать из урока';
const followUpLabel = 'Задать ещё вопрос';
const restartLabel = 'Начать урок заново';
const questionText = 'Почему мой ответ не подходит?';

function questionField(tree: ReactNode) {
  return find(tree, node => node.type === 'textarea' && node.props.rows === 3);
}

function editQuestion(tree: ReactNode, value: string) {
  (questionField(tree).props.onChange as (event: {currentTarget: {value: string}}) => void)({currentTarget: {value}});
}

function questionButton(tree: ReactNode, label = saveQuestionLabel) {
  return find(tree, node => node.props.children === label && typeof node.props.onClick === 'function');
}

function feedback(tree: ReactNode) {
  return find(tree, node => Boolean(node.props.feedback)).props.feedback as {
    onAction: () => void; actionLabel: string; state: string; body?: ReactNode;
  };
}

test('only an anchored chapter uses the shell Back bar and Escape listener', () => {
  storage();
  const renderer = mount();
  const listen = test.mock.method(window, 'addEventListener');
  const onExitLesson = test.mock.fn();
  const render = (id: string) => {
    const tree = renderer.render(AppShell, {
      page: 'learn', modalLesson: Boolean(lessonChapterId(id)), sync: null, reviewCount: 0, savedWordCount: 0,
      navigate, onExitLesson, children: null, saveStatus: 'Прогресс сохранён', signInHref: '/signin', legacyFocus: false,
    });
    renderer.commit();
    return renderToStaticMarkup(tree);
  };
  assert.doesNotMatch(render('G.A0.01'), /rl-shell-exit|Назад/);
  assert.equal(listen.mock.calls.filter(call => String(call.arguments[0]) === 'keydown').length, 0, 'only the native dialog handles Escape on the modal route');
  const anchored = render('G.A0.01~section-2');
  assert.match(anchored, /rl-shell-exit/);
  assert.match(anchored, /Назад/);
  assert.match(anchored, /Прогресс сохранён/);
  assert.match(anchored, /href="\/signin"/);
  assert.equal(listen.mock.calls.filter(call => String(call.arguments[0]) === 'keydown').length, 1);
  renderer.unmount();
});

test('the teacher question disclosure has at least 4.5:1 contrast in light and dark', () => {
  const css = readFileSync(new URL('../app/screens/lesson.css', import.meta.url), 'utf8');
  const tokens = readFileSync(new URL('../app/ds/tokens.css', import.meta.url), 'utf8');
  const foreground = css.match(/\.rl-lesson-scene > details > summary\s*\{[^}]*color:\s*var\((--rl-ds-[\w-]+)\)/)?.[1];
  assert.ok(foreground);
  const background = tokens.match(/\.rl-ds\s*\{[^}]*background:\s*var\((--rl-ds-[\w-]+)\)/)?.[1];
  assert.ok(background);
  const luminance = (hex: string) => {
    const [r, g, b] = [0, 2, 4].map(start => {
      const channel = parseInt(hex.slice(start, start + 2), 16) / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    });
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  const palettes = [...tokens.matchAll(/\{([^{}]*--rl-ds-scheme:\s*(light|dark);[^{}]*)\}/g)];
  assert.deepEqual(palettes.map(match => match[2]), ['light', 'dark', 'dark']);
  for (const [, palette, theme] of palettes) {
    const color = (token: string) => {
      const hex = palette.match(new RegExp(`${token}:\\s*#([0-9a-fA-F]{6});`))?.[1];
      assert.ok(hex, token);
      return luminance(hex);
    };
    const a = color(foreground);
    const b = color(background);
    const contrast = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
    assert.ok(contrast >= 4.5, `${theme}: ${contrast.toFixed(2)}:1`);
  }
});

function openLesson(chapter: DeepChapter, learning: Learning, onClose = navigate) {
  const renderer = mount();
  const bundle = bundleFor(chapter);
  return {
    render(attach?: (tree: ReactNode) => void): ReactNode {
      const tree = renderer.render(LessonRun, {bundle, learning, onClose});
      attach?.(tree);
      renderer.commit();
      return tree;
    },
    replayEffects: renderer.replayEffects,
    unmount: renderer.unmount,
  };
}

test('the lazy lesson fallback closes by Escape or × and the loaded dialog handles Escape once', () => {
  storage();
  const onClose = test.mock.fn();
  const listen = test.mock.method(window, 'addEventListener');
  const {learning} = driver(original);
  const props = {chapterId: original.id, learning, navigate, onClose};
  const route = LessonRoute(props);
  const loaded = openLesson(original, learning, onClose);
  const shell = mount();
  const renderDialog = (lesson: ReactNode) => {
    const element = find(lesson, node => node.type === LessonShell);
    const tree = shell.render(LessonShell, element.props);
    return find(tree, node => node.type === 'dialog');
  };
  const appShell = mount();
  appShell.render(AppShell, {page: 'learn', modalLesson: true, sync: null, reviewCount: 0, savedWordCount: 0,
    navigate, onExitLesson: onClose, children: route, saveStatus: 'Прогресс сохранён', signInHref: null, legacyFocus: false});
  appShell.commit();
  const escape = (dialog: Node) => {
    const event = {preventDefault: test.mock.fn(), stopPropagation: test.mock.fn()};
    (dialog.props.onCancel as (event: unknown) => void)(event);
    assert.equal(event.preventDefault.mock.callCount(), 1);
    assert.equal(event.stopPropagation.mock.callCount(), 1);
  };
  const pending = renderDialog(route.props.fallback);
  escape(pending);
  assert.equal(onClose.mock.callCount(), 1);
  const close = find(pending, node => node.props['aria-label'] === 'Выйти из урока');
  (close.props.onClick as () => void)();
  assert.equal(onClose.mock.callCount(), 2);

  escape(renderDialog(loaded.render()));
  assert.equal(onClose.mock.callCount(), 3);
  assert.equal(listen.mock.calls.filter(call => String(call.arguments[0]) === 'keydown').length, 0, 'the app shell does not install a second Escape handler');
  loaded.unmount();
  appShell.unmount();
});

function checkMarkup(tree: ReactNode) {
  function mountGuards(node: ReactNode): ReactNode {
    if (Array.isArray(node)) return node.map(mountGuards);
    if (!isValidElement<{children?: ReactNode}>(node)) return node;
    if (node.type === SavedStudyAnswer) {
      const guard = mount();
      const output = guard.render(SavedStudyAnswer, node.props);
      guard.unmount();
      return output;
    }
    return cloneElement(node, {}, mountGuards(node.props.children));
  }
  return renderToStaticMarkup(mountGuards(tree));
}

function openPractice(learning: Learning, id = original.id, chapter?: DeepChapter) {
  const renderer = mount();
  const onNavigate = test.mock.fn();
  const route = DeepPracticeView({id, learning, navigate: onNavigate});
  assert.equal(route.type, CheckRun);
  return {
    onNavigate,
    render(): ReactNode {
      const tree = renderer.render(route.type, chapter ? {...route.props, chapter} : route.props);
      renderer.commit();
      return tree;
    },
    unmount: renderer.unmount,
  };
}

function finishOpeningCard(render: () => ReactNode) {
  for (let i = 0; i < 10; i++) {
    const action = feedback(render());
    if (action.actionLabel !== 'Дальше' && action.actionLabel !== 'Понятно') return;
    action.onAction();
  }
  assert.fail('Opening card did not lead to practice');
}

test('the main lesson retries failed grammar inside word help and records the answer as assisted', async t => {
  storage();
  const {learning, sent, publish} = driver(original);
  const route = LessonRoute({chapterId: original.id, learning, navigate, onClose: navigate});
  const load = LessonFlow((Children.only(route.props.children) as ReactElement<Parameters<typeof LessonFlow>[0]>).props);
  assert.equal(typeof load.type, 'function');
  if (typeof load.type !== 'function') throw new Error('Expected the lesson loader');
  const loader = mount();
  const flow = mount();
  t.after(() => { flow.unmount(); loader.unmount(); });
  const fetchContent = globalThis.fetch;
  const requests: string[] = [];
  let a1Requests = 0;
  t.mock.method(globalThis, 'fetch', (path: Parameters<typeof fetch>[0]) => {
    requests.push(String(path));
    if (String(path).endsWith('/dict/A1.json') && ++a1Requests === 1) {
      return Promise.resolve(new Response(null, {status: 503}));
    }
    return fetchContent(path);
  });
  loader.render(load.type, load.props);
  loader.commit();
  await loadChapter(original.id);
  await Promise.resolve();
  const loaded = loader.render(load.type, load.props);
  assert.equal(loaded.type, LessonRun);
  const render = () => {
    const tree = flow.render(LessonRun, loaded.props);
    flow.commit();
    return tree;
  };
  finishOpeningCard(render);
  render();
  await loadLessonLanguage();
  await Promise.resolve();
  assert.equal(requests.filter(path => path.includes('/dict/')).length, 0);
  press(render(), 'Перевод');
  render();
  await Promise.resolve();
  assert.equal(requests.filter(path => path.includes('/dict/')).length, 4);
  await nextTurn();
  const helpCount = sent.filter(event => event.payload.action === 'help').length;
  assert.equal(helpCount, 1);
  press(render(), 'Повторить загрузку грамматики');
  render();
  await loadDictionaryWords();
  await Promise.resolve();
  const tree = render();
  const panel = find(tree, node => node.type === LessonLanguageHelp);
  assert.equal(a1Requests, 2);
  assert.equal(sent.filter(event => event.payload.action === 'help').length, helpCount);
  assert.match(renderToStaticMarkup(panel), /citește<\/span><\/dt><dd>[^]*cití · IV спр\./);
  const choice = find(tree, node => node.type === ChoiceOptions);
  (choice.props.onSelect as (index: number) => void)((choice.props.options as string[]).indexOf('Ana'));
  feedback(render()).onAction();
  assert.equal(sent.at(-1)?.payload.assisted, true);
  publish();
  assert.equal(chapterLearningState(original, learning.snapshot.study).independentObjectives, 0);
});

test('the student plural stays hidden in the grammar and word note for the actual gap exercise', async () => {
  const chapter = deepChapters.find(entry => entry.id === 'G.A1.04')!;
  const exercise = chapter.exercises.find(item => item.prompt.includes('un student') && item.answers.includes('studenți'))!;
  const help = lessonLanguageHelp(exercise, chapter.id, await loadLessonLanguage());
  assert(help);
  const dictionary = await loadDictionaryWords();
  const markup = renderToStaticMarkup(LessonLanguageHelp({help, dictionary, exercise}));
  assert.match(markup, /studént · м\. р\. · мн\. ч\. …/);
  assert.match(markup, /Формы: un student \/ doi …/);
  assert.doesNotMatch(markup, /studenți/iu);
});

test('choice word help masks notes for both Ana and citește', async () => {
  const exercise = original.exercises.find(item => item.id === 'G.A0.01.practice.intro.03')!;
  const help = lessonLanguageHelp(exercise, original.id, await loadLessonLanguage());
  assert(help);
  const dictionary = await loadDictionaryWords();
  const markup = renderToStaticMarkup(LessonLanguageHelp({help, dictionary, exercise}));
  const notes = [...markup.matchAll(/<p class="ro-lookup-note">(.*?)<\/p>/g)].map(match => match[1]);
  assert.equal(notes.length, 2);
  assert.match(notes[0], /Женское имя\. В … este aici именно …/u);
  assert.match(notes[1], /Dan … — Дан читает/u);
  assert.doesNotMatch(notes.join(' '), /\bAna\b|citește/iu);
  assert.equal(renderToStaticMarkup(LessonLanguageHelp({
    help, dictionary, exercise: {...exercise, answers: ['Ana']},
  })), markup);
});

// Only retired tasks need fresh IDs. Keep their wording, keys and families.
function playable(item: DeepExercise): DeepExercise {
  return isRetiredExercise(item.id) ? {...item, id: 'test.' + item.id} : item;
}

// Keep the pre-policy-5 pool for the timing and replay scenarios.
const checks = {
  ...original,
  exercises: original.exercises.filter(item => (item.sinceSchedulePolicy ?? 1) < 5).map(playable),
};
function exercise(suffix: string, chapter: DeepChapter = checks) {
  const id = chapter.id + '.' + suffix;
  const item = chapter.exercises.find(item => item.id === id || item.id === 'test.' + id);
  assert.ok(item, id);
  return item;
}

test('P1-1: submission across the deadline needs confirmation and a synced future answer cannot promote training', t => {
  storage();
  const due = Date.parse('2026-01-09T10:00:00Z');
  t.mock.timers.enable({apis: ['Date'], now: due - 1000});
  const c2 = exercise('control.02');
  const wrong = 'Ana este acolo.';
  assert.ok(c2.choices?.includes(wrong));
  const baseline = (suffix: string, time: number): LearningEvent => ({
    id: suffix, type: 'study', at: new Date(time).toISOString(),
    payload: {chapterId: original.id, action: 'attempt', exerciseId: exercise(suffix).id, answer: exercise(suffix).answers[0]},
  });
  const route = original.id + '~control~' + c2.objectiveId;
  for (const future of [false, true]) {
    const journal = [baseline('control.01', due - 8 * 86400000), baseline('retention.01', due - 7 * 86400000)];
    if (future) journal.push(baseline('control.02', due + 30000));
    const {learning, sent, publish} = driver(checks, journal);
    const study = learning.snapshot.study;
    const draft = readPracticeDraft(learning.accountScope, route, checks, 'control', study, c2.objectiveId);
    savePracticeDraft(learning.accountScope, route, {...draft, index: draft.ids.indexOf(c2.id), answer: wrong});
    const screen = openPractice(learning, route, checks);
    const submit = (tree: ReactNode) => {
      const form = find(tree, node => node.type === 'form');
      (form.props.onSubmit as (event: {preventDefault(): void}) => void)({preventDefault() {}});
    };
    const tree = screen.render();
    assert.equal(retentionAccess(checks, c2, study, Date.now()).role, 'training');
    assert.ok(find(tree, node => node.props.children === 'Только тренировка'));
    if (!future) t.mock.timers.tick(1000);
    submit(tree);
    if (!future) {
      assert.equal(sent.length, 0);
      const warning = screen.render();
      assert.match(String(find(warning, node => node.props.role === 'alert').props.children), /ещё раз/);
      submit(warning);
    }
    assert.equal(sent.length, 1);
    assert.equal(Date.parse(sent[0].at), future ? due + 30001 : due);
    assert.equal(sent[0].payload.status, 'incorrect');
    assert.equal(sent[0].payload.intent, future ? 'training' : undefined);
    assert.deepEqual(replayEvent(sent[0], withGradingData(lessonCatalog(checks)), learning.snapshot, true), sent[0]);
    publish();
    const goal = objectiveProgress(checks, learning.snapshot.study)[0];
    assert.equal(goal.retained, future);
    assert.equal(goal.evidence.some(e => e.id === sent[0].id), !future);
    screen.unmount();
  }
});

test('P1-2: a submitted receipt opens alongside the next check on the chapter and objective routes', async t => {
  storage();
  t.mock.timers.enable({apis: ['Date'], now: Date.parse('2026-01-09T10:00:00Z')});
  const r = exercise('retention.01');
  const z = exercise('o1.recovery');
  for (const goal of [undefined, r.objectiveId]) for (const wrong of [false, true]) {
    const journal = [exercise('control.01'), r].map((item, i): LearningEvent => ({
      id: item.id, type: 'study', at: `2026-01-0${i + 1}T10:00:00Z`,
      payload: {chapterId: original.id, action: 'attempt', exerciseId: item.id, answer: wrong && i ? 'eroare' : item.answers[0]},
    }));
    const {learning} = driver(checks, journal);
    const route = [original.id, 'retention', goal].filter(Boolean).join('~');
    const study = learning.snapshot.study;
    const saved = readPracticeDraft(learning.accountScope, route, checks, 'retention', study.slice(0,1), goal);
    savePracticeDraft(learning.accountScope, route, {...saved, receipt: r.id, answer: study[1].answer!});
    const screen = openPractice(learning, route, checks);
    const tree = screen.render();
    assert.ok(find(tree, node => node.type === 'h1' && Children.toArray(node.props.children as ReactNode).includes(z.prompt)));
    assert.ok(find(tree, node => node.type === 'summary' && Children.toArray(node.props.children as ReactNode).includes('Предыдущий разбор')));
    const opened = await openPreviousReview(tree, r);
    assert.ok(find(opened, node => node.type === 'p' && node.props.children === r.explanation));
    assert.ok(find(opened, node => node.type === 'p' && node.props.children === (wrong ? 'Неверно' : 'Верно')));
    screen.unmount();
  }
});

const practiceDay = (day: number) => Date.UTC(2026, 0, day, 10);
function contact(suffix: string, time: number, kind?: 'wrong' | 'help'): LearningEvent {
  const item = exercise(suffix);
  const fields = kind === 'help' ? {action: 'help', targetId: item.id}
    : {action: 'attempt', exerciseId: item.id, answer: kind === 'wrong' ? 'Ana este acolo.' : item.answers[0]};
  return {id: suffix + '.' + time, type: 'study', at: new Date(time).toISOString(), payload: {chapterId: original.id, ...fields}};
}

function credit(learning: Learning) {
  const {study} = learning.snapshot;
  const {evidence, retained, independent} = objectiveProgress(checks, study)[0];
  const {nominal} = objectiveReviewSchedules(checks, study)[0];
  return {evidence, retained, independent, nominal};
}

function submitPractice(screen: ReturnType<typeof openPractice>, answer?: string) {
  if (answer) {
    const field = find(screen.render(), node => node.type === 'textarea' || !!node.props.name);
    (field.props.onChange as (arg: unknown) => void)(field.type === 'textarea' ? {target: {value: answer}} : answer);
  }
  const form = find(screen.render(), node => node.type === 'form');
  (form.props.onSubmit as (event: {preventDefault(): void}) => void)({preventDefault() {}});
}

test('specific feedback appears only after confirmation, without adding any data to the attempt', () => {
  storage();
  const chapter = deepChapters.find(c => c.id === 'G.A1.01')!;
  const sample = {...chapter, exercises: chapter.exercises.filter(e => e.id === 'G.A1.01.practice.01')};
  const run = driver(sample);
  const flow = openLesson(sample, run.learning);
  finishOpeningCard(flow.render);
  edit(flow.render(), 'Eu este');
  const check = feedback(flow.render());
  assert.doesNotMatch(renderToStaticMarkup(check.body), /В твоём ответе/u);
  check.onAction();
  assert.doesNotMatch(renderToStaticMarkup(feedback(flow.render()).body), /В твоём ответе/u);
  const saved = run.sent.find(event => event.payload.action === 'attempt')!;
  run.publish({pending: true});
  assert.doesNotMatch(renderToStaticMarkup(feedback(flow.render()).body), /В твоём ответе/u);
  run.learning.pendingEventIds = new Set([saved.id]);
  assert.doesNotMatch(renderToStaticMarkup(feedback(flow.render()).body), /В твоём ответе/u);
  run.learning.pendingEventIds = new Set();
  run.publish();
  const result = feedback(flow.render());
  assert.match(renderToStaticMarkup(result.body), /Eu уже стоит перед пропуском/u);
  assert.equal(saved.payload.status, 'incorrect');
  assert.doesNotMatch(JSON.stringify(saved), /стоит перед пропуском|answerNote/u);
  flow.unmount();
});

test('a rejected queued answer never reveals a specific lesson diagnosis', () => {
  storage();
  const chapter = deepChapters.find(c => c.id === 'G.A1.01')!;
  const run = driver(chapter);
  const flow = openLesson(chapter, run.learning);
  finishOpeningCard(flow.render);
  edit(flow.render(), 'Eu este');
  feedback(flow.render()).onAction();
  const event = run.sent.at(-1)!;
  run.publish({pending: true});
  run.learning.pendingEventIds = new Set([event.id]);
  assert.doesNotMatch(renderToStaticMarkup(feedback(flow.render()).body), /В твоём ответе/u);
  run.publish({omit: [event.id]});
  run.learning.pendingEventIds = new Set();
  run.learning.conflicts = [{event, reason: 'Отклонено'}];
  const retry = flow.render();
  assert.equal(fieldValue(retry), 'Eu este');
  assert.doesNotMatch(renderToStaticMarkup(feedback(retry).body), /В твоём ответе/u);
  flow.unmount();
});

test('practice and short sessions guard individual feedback by attempt ID, including stale optimistic snapshots', () => {
  const chapter = deepChapters.find(c => c.id === 'G.A1.01')!;
  for (const short of [false, true]) {
    storage();
    const {learning, sent, publish} = driver(chapter);
    const renderer = mount();
    const memory = new ActiveStudySession();
    const practice = short ? undefined : openPractice(learning, chapter.id);
    if (practice) submitPractice(practice, 'Eu este');
    else {
      const round = startStudySession({id: chapter.id + '~5', source: chapter.id, size: 5}, [], learning.accountScope)!;
      const event = learning.send('study', {...round.items[0], action: 'attempt', answer: 'Eu este'});
      memory.remember(recordStudySessionAttempt(round, lessonEvidence(event)));
    }
    const session = LearningSession({learning, navigate, sessionMemory: memory});
    const details = () => {
      const tree = practice ? practice.render() : renderer.render(session.type, session.props);
      const detail = descendants(tree).find(node => node.type === AnswerDetail);
      if (!detail) {
        assert.ok(practice);
        assert.ok(!descendants(tree).some(node => node.props['data-grade']));
        assert.doesNotMatch(renderToStaticMarkup(tree), /Eu уже стоит перед пропуском/u);
        return '';
      }
      return renderToStaticMarkup(detail);
    };
    const event = sent.find(e => e.payload.action === 'attempt')!;
    publish({pending: true});
    learning.pendingEventIds = new Set([event.id]);
    assert.equal(details(), '');
    learning.pendingEventIds = new Set(['other']);
    assert.match(details(), /Eu уже стоит перед пропуском/u);
    publish();
    learning.pendingEventIds = new Set();
    assert.match(details(), /Eu уже стоит перед пропуском/u);
    learning.conflicts = [{event, reason: 'Отклонено'}];
    assert.equal(details(), '');
    practice?.unmount();
    renderer.unmount();
  }
});

test('CheckRun hides objective clues and shows the explanation only with its result', async t => {
  storage();
  t.mock.timers.enable({apis: ['Date'], now: Date.parse('2026-03-15T12:00:00Z')});
  for (const id of ['G.B2.18.control.05', 'G.B2.18.retention.04', 'G.A1.15.control.03',
    'G.A1.15.retention.lectura-aplicata']) {
    await t.test(id, () => {
      const chapter = deepChapters.find(c => id.startsWith(c.id + '.'))!;
      const item = chapter.exercises.find(e => e.id === id)!;
      const shown = plainTask(item);
      const goal = chapter.objectives.find(o => o.id === item.objectiveId)!;
      const prior = item.mode === 'control' ? [] : chapter.exercises.slice(0, chapter.exercises.indexOf(item))
        .filter(e => e.objectiveId === goal.id && e.mode !== 'practice');
      const {learning, publish} = driver(chapter, prior.map((e, i) => ({
        id: e.id, type: 'study', at: new Date(Date.UTC(2026, 0, 1 + i * 2)).toISOString(),
        payload: {chapterId: chapter.id, action: 'attempt', exerciseId: e.id, answer: e.answers[0]},
      })));
      const screen = openPractice(learning, [chapter.id, item.mode, goal.id].join('~'));
      const tree = screen.render();
      find(tree, node => node.type === 'h1' && Children.toArray(node.props.children as ReactNode).includes(shown.prompt));
      const text = checkMarkup(tree).replace(/<details\b[^]*?<\/details>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
      assert.doesNotMatch(text, /(?<!\p{L})(?:ceea ce|de)(?!\p{L})/iu, id);
      assert.doesNotMatch(text, /цель|Подсказка|Перевод|Правило|Не знаю|О режиме/iu, id);
      assert.ok(!text.includes(escaped(goal.label)), id);
      assert.ok(!text.includes(escaped(shown.explanation)), id);
      submitPractice(screen, item.answers[0]);
      publish();
      const result = find(screen.render(), node => node.props['data-grade'] === 'correct');
      // A long explanation opens with its main point, the rest is one click away.
      const said = renderToStaticMarkup(result).replace('Подробнее', '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
      assert.ok(said.includes(escaped(shown.explanation).replace(/\s+/g, ' ')), id);
      screen.unmount();
    });
  }
});

test('CheckRun lets the learner pick a reply in the first question of every phrase lesson', () => {
  storage();
  const lessons = deepChapters.filter(chapter => /^G\.A0\.(09|1\d|20)$/.test(chapter.id));
  assert.equal(lessons.length, 12);
  for (const chapter of lessons) {
    const item = chapter.exercises.find(exercise => exercise.id === chapter.id + '.control.01')!;
    const {learning, publish} = driver(chapter);
    const screen = openPractice(learning, chapter.id + '~control');
    const options = find(screen.render(), node => node.props.name === item.id);
    assert.deepEqual((options.props.choices as string[]).toSorted(), item.choices!.toSorted(), item.id);
    assert.ok(!descendants(screen.render()).some(node => node.type === 'textarea'), item.id);
    const submit = () => find(screen.render(), node => node.type === 'button' && node.props.type === 'submit').props.disabled;
    assert.equal(submit(), true);
    (find(screen.render(), node => node.type === LessonAudio).props.onPlayback as (ok: boolean) => void)(true);
    (options.props.onChange as (value: string) => void)(item.answers[0]);
    assert.equal(submit(), false);
    submitPractice(screen);
    publish();
    find(screen.render(), node => node.props['data-grade'] === 'correct');
    screen.unmount();
  }
});

async function openPreviousReview(tree: ReactNode, item: DeepExercise) {
  const panel = find(tree, node => node.type === 'details' &&
    descendants(node).some(child => child.type === 'summary' && child.props.children === 'Предыдущий разбор'));
  const guard = find(panel, node => node.type === SavedStudyAnswer && node.props.exerciseId === item.id);
  // The shallow harness includes the protected children even before the guard renders.
  const protectedNodes = new Set(descendants(guard));
  assert.ok(!descendants(tree).some(node => !protectedNodes.has(node) &&
    (node.props.children === item.explanation || (node.props.lang === 'ro' && node.props.children === item.answers[0]))), item.id);
  const renderer = mount();
  const render = () => renderer.render(SavedStudyAnswer, guard.props);
  const hidden = (output: ReactNode) => {
    assert.ok(!descendants(output).some(n => n.props.children === item.explanation ||
      (n.props.lang === 'ro' && n.props.children === item.answers[0])), item.id);
  };
  const initial = render();
  hidden(initial);
  press(initial, 'Открыть ответ (считается подсказкой)');
  hidden(render());
  await nextTurn();
  const opened = render();
  renderer.unmount();
  return opened;
}

test('F1d P1-1: skewed and equal-time local training leaves every known check and the nominal date intact', t => {
  storage();
  t.mock.timers.enable({apis: ['Date'], now: practiceDay(1)});
  const c2 = exercise('control.02');
  const route = original.id + '~control~' + c2.objectiveId;
  for (const short of [true, false]) for (const skew of [0, 30000, 60000]) for (const wrong of [false, true]) {
    const now = short ? practiceDay(1) + 144 * 60000 : practiceDay(9);
    t.mock.timers.setTime(now);
    const journal = [contact('control.01', practiceDay(1))];
    if (!short) journal.push(contact('retention.01', practiceDay(2)));
    journal.push(contact('control.02', now + skew, wrong ? 'wrong' : undefined));
    const {learning, sent, publish} = driver(checks, journal);
    const before = credit(learning);
    assert.equal(before.independent, !wrong);
    assert.equal(before.retained, !short && !wrong);
    const draft = readPracticeDraft(learning.accountScope, route, checks, 'control', learning.snapshot.study, c2.objectiveId);
    const answer = c2.choices!.find(choice => gradeDeepAnswer(choice, c2).status === 'incorrect')!;
    savePracticeDraft(learning.accountScope, route, {...draft, index: draft.ids.indexOf(c2.id), answer});
    const screen = openPractice(learning, route, checks);
    submitPractice(screen);
    if (skew === 60000) {
      assert.equal(sent.length, 0);
      assert.match(String(find(screen.render(), n => n.props.role === 'alert').props.children), /через минуту/);
      assert.equal(find(screen.render(), n => n.props.name === c2.id).props.answer, answer);
      t.mock.timers.tick(1);
      submitPractice(screen);
    }
    assert.equal(sent.length, 1);
    assert.equal(Date.parse(sent[0].at), now + skew + 1);
    assert.equal(sent[0].payload.intent, 'training');
    assert.equal(sent[0].payload.status, 'incorrect');
    publish();
    assert.deepEqual(credit(learning), before);
    screen.unmount();
  }
});

test('F1d P1-2: a later key is hidden until help is queued and cannot earn credit', async t => {
  storage();
  t.mock.timers.enable({apis: ['Date'], now: practiceDay(23)});
  const r = exercise('retention.01');
  for (const failure of ['send', 'queue', 'blocked', null]) {
    const {learning, sent, publish} = driver(checks, [contact('control.01', practiceDay(1)),
      contact('retention.01', practiceDay(2)), contact('o1.recovery', practiceDay(9), 'help')]);
    if (failure === 'send') learning.sendPrepared = () => { throw new Error('Ошибка записи'); };
    if (failure === 'queue') learning.whenQueued = async () => false;
    const before = credit(learning);
    const route = original.id + '~retention~' + r.objectiveId;
    const draft = readPracticeDraft(learning.accountScope, route, checks, 'retention', learning.snapshot.study, r.objectiveId);
    const previousReceipt = learning.snapshot.study.find(e => e.exerciseId === r.id)!.id;
    assert.deepEqual(draft.ids, [exercise('control.01').id, r.id]);
    // Without a saved assisted input both checks become unavailable after the reveal.
    const inputs = failure === null ? draft.ids.slice(1).map(id => ({
      mode: draft.mode, id, answer: '', help: true, wordHelp: false,
    })) : [];
    savePracticeDraft(learning.accountScope, route, {...draft, previousReceipt, inputs, help: failure === null});
    const screen = openPractice(learning, route, checks);
    const opened = await openPreviousReview(screen.render(), r);
    publish();
    const failed = failure === 'send' || failure === 'queue';
    assert.equal(descendants(opened).some(n => n.props.lang === 'ro' && n.props.children === r.answers[0]), !failed);
    if (failed) {
      find(opened, n => n.props.role === 'alert');
    } else {
      assert.equal(sent[0].payload.action, 'help');
      assert.equal(sent[0].payload.targetId, r.id);
      assert.equal(retentionAccess(checks, r, learning.snapshot.study, Date.now()).role, 'training');
      t.mock.timers.tick(60000);
      if (failure === 'blocked') {
        for (const label of ['Дальше', 'К итогу']) {
          const waiting = screen.render();
          assert.ok(!descendants(waiting).some(node => node.type === 'form'));
          find(waiting, node => String(node.props.children).startsWith('Проверка откроется'));
          press(waiting, label);
        }
        assert.equal(sent.length, 1);
        assert.deepEqual(credit(learning), before);
        screen.unmount();
        continue;
      }
      press(screen.render(), 'Продолжить с помощью');
      await nextTurn();
      publish();
      submitPractice(screen, 'Maria este aici');
      publish();
      const next = find(screen.render(), n => n.type === 'button' && n.props.children === 'Дальше');
      (next.props.onClick as () => void)();
      t.mock.timers.tick(60000);
      press(screen.render(), 'Продолжить с помощью');
      await nextTurn();
      publish();
      submitPractice(screen, r.answers[0]);
      publish();
      const last = sent.at(-1)!.payload;
      assert.equal(last.exerciseId, r.id);
      assert.equal(last.status, 'correct');
      assert.equal(last.assisted, true);
      assert.equal(last.explicitHelp, true);
      assert.deepEqual(credit(learning), before);
    }
    screen.unmount();
  }
});

test('F1d P1-2: historical answers in the atlas, journal and saved session require durable help', async t => {
  storage();
  t.mock.timers.enable({apis: ['Date'], now: practiceDay(23)});
  await checkHistoricalAnswer(checks);
  await checkHistoricalAnswer(original);
});

async function checkHistoricalAnswer(chapter: DeepChapter) {
  const r = exercise('retention.01', chapter);
  const journal = [exercise('control.01', chapter), r].map((item, index): LearningEvent => ({
    id: item.id, type: 'study', at: new Date(practiceDay(index + 1)).toISOString(),
    payload: {chapterId: chapter.id, action: 'attempt', exerciseId: item.id, answer: item.answers[0]},
  }));
  const {learning, sent, publish} = driver(chapter, journal);
  const renderer = mount();
  const render = () => renderer.render(SavedStudyAnswer, {
    chapter, exerciseId: r.id, learning, children: r.answers[0],
  });
  const button = 'Открыть ответ (считается подсказкой)';
  learning.whenQueued = async () => false;
  press(render(), button);
  await nextTurn();
  assert.ok(find(render(), n => n.props.role === 'alert'));
  assert.notEqual(render(), r.answers[0]);
  learning.whenQueued = async () => true;
  press(render(), button);
  assert.notEqual(render(), r.answers[0]);
  await nextTurn();
  publish();
  assert.equal(render(), r.answers[0]);
  assert.equal(sent.at(-1)?.payload.targetId, r.id);
  assert.equal(retentionAccess(chapter, r, learning.snapshot.study, Date.now()).available, false);
  renderer.unmount();
}

test('F1d P2-3: both routes offer an independent blank start or the intact assisted answer', async t => {
  storage();
  t.mock.timers.enable({apis: ['Date'], now: practiceDay(23)});
  const r = exercise('retention.01');
  for (const goal of [undefined, r.objectiveId]) for (const resume of [true, false]) {
    const {learning, sent, publish} = driver(checks, [contact('control.01', practiceDay(1)),
      contact('retention.01', practiceDay(2), 'help'), contact('o1.recovery', practiceDay(3), 'help'),
      contact('control.01', practiceDay(4), 'help'), contact('control.02', practiceDay(4), 'help')]);
    const route = [original.id, 'retention', goal].filter(Boolean).join('~');
    const read = () => readPracticeDraft(learning.accountScope, route, checks, 'retention', learning.snapshot.study, goal);
    savePracticeDraft(learning.accountScope, route, {...read(), ids: [r.id], answer: 'Ana', help: true});
    const screen = openPractice(learning, route, checks);
    const hidden = () => !descendants(screen.render()).some(n => n.props.children === 'Ana' || n.props.value === 'Ana' || n.props.text === r.hint);
    assert.ok(hidden());
    press(screen.render(), resume ? 'Продолжить с помощью' : 'Начать самостоятельно');
    await nextTurn();
    publish();
    const field = find(screen.render(), n => n.type === 'textarea' && n.props['aria-label'] === 'Твой ответ');
    assert.equal(field.props.value, resume ? 'Ana' : '');
    assert.equal(field.props.maxLength, 4000);
    if (!resume) {
      assert.ok(hidden());
      assert.equal(sent.length, 0);
      const old = read().inputs?.find(input => input.id === r.id);
      assert.equal(old?.answer, 'Ana');
      assert.equal(old.help, true);
      (field.props.onChange as (e: unknown) => void)({target: {value: 'a'.repeat(4001)}});
      assert.equal(find(screen.render(), n => n.type === 'textarea' && n.props['aria-label'] === 'Твой ответ').props.value, 'a'.repeat(4000));
    }
    submitPractice(screen, r.answers[0]);
    publish();
    assert.equal(sent.at(-1)!.payload.assisted, resume);
    assert.equal(credit(learning).retained, !resume);
    screen.unmount();
  }
});

test('F1e P1-1: only revealing the assisted control draft at 09:55 restarts the 21-day wait', async t => {
  storage();
  t.mock.timers.enable({apis: ['Date'], now: practiceDay(1)});
  const c1 = exercise('control.01');
  const route = original.id + '~control~' + c1.objectiveId;
  const answer = 'Maria este aici';
  const hidden = (tree: ReactNode) => {
    assert.ok(!descendants(tree).some(n => n.type === 'textarea' || n.props.text === c1.hint ||
      n.props.value === answer || n.props.children === answer));
  };
  for (const action of ['resume', 'leave', 'send error', 'queue error']) {
    t.mock.timers.setTime(practiceDay(1));
    const {learning, sent, publish} = driver(checks, [contact('practice.06', practiceDay(0))]);
    // A pre-P6 draft could contain a hint even in control mode.
    const saved = readPracticeDraft(learning.accountScope, route, checks, 'control', learning.snapshot.study, c1.objectiveId);
    assert.equal(saved.ids[saved.index], c1.id);
    learning.send('study', {chapterId: checks.id, action: 'help', targetId: c1.id});
    publish();
    savePracticeDraft(learning.accountScope, route, {...saved, answer, help: true});
    assert.equal(sent[0].payload.targetId, c1.id);

    t.mock.timers.setTime(practiceDay(2));
    const other = openPractice(learning, original.id + '~control', checks);
    submitPractice(other, 'Paul este aici.');
    publish();
    other.unmount();
    assert.equal(sent[1].payload.exerciseId, exercise('control.02').id);

    t.mock.timers.setTime(practiceDay(22) - 5 * 60000);
    const before = openPractice(learning, route, checks);
    hidden(before.render());
    assert.equal(sent.length, 2);
    if (action === 'leave') {
      (find(before.render(), n => n.props['aria-label'] === 'Закрыть').props.onClick as () => void)();
      assert.deepEqual(before.onNavigate.mock.calls.map(call => call.arguments), [['course', checks.level]]);
      hidden(before.render());
      assert.equal(sent.length, 2);
    } else {
      if (action === 'send error') learning.sendPrepared = () => { throw new Error('Ошибка записи'); };
      if (action === 'queue error') learning.whenQueued = async () => false;
      press(before.render(), 'Продолжить с помощью');
      hidden(before.render());
      await nextTurn();
      publish();
      if (action !== 'resume') {
        hidden(before.render());
        assert.ok(find(before.render(), n => n.props.role === 'alert'));
        before.unmount();
        continue;
      }
      assert.equal(sent[2].payload.action, 'help');
      assert.equal(sent[2].payload.targetId, c1.id);
      assert.equal(Date.parse(sent[2].at), Date.now());
      assert.equal(find(before.render(), n => n.type === 'textarea').props.value, answer);
      find(before.render(), n => n.props.children === 'Ответ с помощью · только тренировка');
      assert.ok(!checkMarkup(before.render()).includes(escaped(c1.hint)));
    }
    before.unmount();

    t.mock.timers.setTime(practiceDay(22) + 60000);
    const after = openPractice(learning, route, checks);
    hidden(after.render());
    press(after.render(), 'Начать самостоятельно');
    assert.equal(find(after.render(), n => n.type === 'textarea').props.value, '');
    submitPractice(after, answer);
    publish();
    const last = sent.at(-1)!.payload;
    assert.equal(last.exerciseId, c1.id);
    assert.equal(last.status, 'correct');
    assert.equal(last.explicitHelp, false);
    assert.equal(last.assisted, action === 'resume');
    assert.equal(credit(learning).independent, action === 'leave');
    assert.equal(credit(learning).evidence.some(e => e.exerciseId === c1.id), action === 'leave');
    after.unmount();
  }
});

test('CheckRun records an extra help on restore and otherwise matches LessonRun across changed receipts', async () => {
  storage();
  const lesson = driver(original);
  const legacy = driver(original);
  let flow = openLesson(original, lesson.learning);
  let practice = openPractice(legacy.learning);
  finishOpeningCard(flow.render);
  press(flow.render(), 'Подсказка');
  const targetId = original.exercises[0].id;
  legacy.learning.send('study', {chapterId: original.id, action: 'help', targetId});
  await loadLessonLanguage();
  await Promise.resolve();
  press(flow.render(), 'Перевод');
  legacy.learning.send('study', {chapterId: original.id, action: 'help', targetId});
  const choice = find(flow.render(), node => node.type === ChoiceOptions);
  (choice.props.onSelect as (index: number) => void)((choice.props.options as string[]).indexOf('Ana'));
  const legacyChoice = find(practice.render(), node => node.props.name === original.exercises[0].id);
  (legacyChoice.props.onChange as (value: string) => void)('Ana');
  practice.render();
  const saved = readPracticeDraft(legacy.learning.accountScope, original.id, original, 'practice', []);
  assert.equal(saved.answer, 'Ana');
  savePracticeDraft(legacy.learning.accountScope, original.id, {...saved, help: true, wordHelp: true});
  flow.unmount();
  practice.unmount();
  flow = openLesson(original, lesson.learning);
  practice = openPractice(legacy.learning);
  assert.equal(feedback(flow.render()).actionLabel, 'Проверить');
  feedback(flow.render()).onAction();
  const restoreIndex = legacy.sent.length;
  press(practice.render(), 'Продолжить с помощью');
  await nextTurn();
  assert.equal(legacy.sent.length, restoreIndex + 1);
  assert.equal(legacy.sent[restoreIndex].payload.action, 'help');
  assert.equal(legacy.sent[restoreIndex].payload.targetId, original.exercises[0].id);
  const form = find(practice.render(), node => node.type === 'form');
  (form.props.onSubmit as (event: {preventDefault: () => void}) => void)({preventDefault() {}});
  const sentAttempt = lesson.sent.at(-1)!;
  const legacyAttempt = legacy.sent.at(-1)!;
  assert.equal(legacyAttempt.payload.action, 'attempt');
  assert.equal(sentAttempt.payload.assisted, true);
  lesson.publish({pending: true});
  assert.equal(feedback(flow.render()).state, 'ok');
  legacy.publish({pending: true});
  find(practice.render(), node => node.props.children === 'Проверяем ответ…');
  assert.ok(!descendants(practice.render()).some(node => node.props['data-grade']));
  legacy.publish();
  find(practice.render(), node => node.props['data-grade'] === 'correct');

  flow.unmount();
  practice.unmount();
  flow = openLesson(original, lesson.learning);
  practice = openPractice(legacy.learning);
  assert.equal(feedback(flow.render()).actionLabel, 'Дальше');
  assert.ok(find(practice.render(), node => node.props['data-grade'] === 'correct'));
  assert.equal(lesson.sent.filter(event => event.payload.action === 'attempt').length, 1);
  assert.equal(legacy.sent.filter(event => event.payload.action === 'attempt').length, 1);

  const wrong = (event: LearningEvent): LearningEvent => ({...event, payload: {...event.payload, status: 'incorrect', canonical: 'Ana'}});
  lesson.publish({replacements: [wrong(sentAttempt)]});
  legacy.publish({replacements: [wrong(legacyAttempt)]});
  assert.equal(feedback(flow.render()).state, 'bad');
  const current = flow.render();
  const gradedChoice = find(current, node => node.type === ChoiceOptions);
  assert.notEqual(gradedChoice.props.correctIndex, gradedChoice.props.selectedIndex);
  assert.ok(descendants(feedback(current).body).some(node => node.props.children === 'Задание вернётся в конце урока.'));
  assert.ok(find(practice.render(), node => node.props['data-grade'] === 'incorrect'));
  for (const [render, label] of [[flow.render, saveQuestionLabel], [practice.render, 'Сохранить вопрос']] as const) {
    const notes = find(render(), node => node.type === 'textarea' && !node.props.id);
    (notes.props.onChange as (event: {target: {value: string}; currentTarget: {value: string}}) => void)({
      target: {value: 'Почему?'}, currentTarget: {value: 'Почему?'},
    });
    press(render(), label);
  }
  // CheckRun prepares the attempt with the exact instant used to show its role.
  assert.equal(legacyAttempt.payload.intent, 'training');
  const withoutIntent = (payload: LearningEvent['payload']) => {
    const copy = {...payload};
    delete copy.intent;
    return copy;
  };
  assert.deepEqual(lesson.raw.filter(payload => payload.action !== 'view' && payload.action !== 'review'),
    legacy.raw.filter((payload, i) => i !== restoreIndex && payload.action !== 'review').map(withoutIntent));
  assert.deepEqual(lesson.sent.filter(event => event.payload.action !== 'view').map(event => event.payload),
    legacy.sent.filter((_, i) => i !== restoreIndex).map(event => {
      if (event.payload.action !== 'review') return withoutIntent(event.payload);
      assert.equal(event.payload.answer, 'Вопрос к проверке: Почему?\nМой ответ: Ana');
      return {...event.payload, answer: lessonReportText('Ana', 'Почему?')};
    }));
  flow.unmount();
  practice.unmount();
});

const makeExercise = (id: string, answer: string, kind: DeepExercise['kind'] = 'gap'): DeepExercise => ({
  id, kind, answers: answer ? [answer] : [], objectiveId: original.objectives[0].id, familyId: id, mode: 'practice',
  prompt: 'Переведите Sunt la gară.', context: 'Ana citește.', hint: 'Подсказка для задания.',
  explanation: 'Объяснение для задания.',
});
const fixture = {
  ...original, sections: original.sections.slice(0, 2).map(section => ({...section, body: section.body.slice(0, 1)})), exercises: [
    makeExercise('x.fresh', 'aici'), {...makeExercise('x.assisted', 'gară'), translation: 'Авторский перевод'},
    makeExercise('x.familiar', 'azi'), makeExercise('x.pending', '', 'explain'),
    makeExercise('x.corrected', 'acum'), makeExercise('x.repair', 'mâine'),
  ],
};

function edit(tree: ReactNode, value: string) {
  const field = find(tree, node => node.type === TypedAnswer || node.props['aria-label'] === 'Объяснение своими словами');
  const change = field.props.onChange as (value: unknown) => void;
  change(field.type === TypedAnswer ? value : {currentTarget: {value}});
}

test('Не знаю shows the answer without a journal write and restores the assisted task last', () => {
  storage();
  const chapter = {...fixture, sections: fixture.sections.slice(0, 1), exercises: fixture.exercises.slice(0, 2)};
  const [first, second] = chapter.exercises;
  const {learning, sent, publish} = driver(chapter);
  let flow = openLesson(chapter, learning);
  finishOpeningCard(flow.render);
  publish();
  const count = sent.length;
  press(flow.render(), 'Не знаю');
  const review = flow.render();
  assert.equal(stepKey(review), first.id + ':answer');
  find(review, node => node.props.text === first.answers[0]);
  find(review, node => node.props.text === first.explanation);
  assert.equal(sent.length, count);
  feedback(review).onAction();
  assert.equal(stepKey(flow.render()), second.id);
  edit(flow.render(), second.answers[0]);
  feedback(flow.render()).onAction();
  assert.equal(sent.at(-1)?.payload.assisted, false);
  publish();
  feedback(flow.render()).onAction();
  assert.equal(stepKey(flow.render()), first.id);
  flow.unmount();
  flow = openLesson(chapter, learning);
  assert.equal(stepKey(flow.render()), first.id);
  edit(flow.render(), first.answers[0]);
  feedback(flow.render()).onAction();
  assert.equal(sent.at(-1)?.payload.exerciseId, first.id);
  assert.equal(sent.at(-1)?.payload.assisted, true);
  publish();
  feedback(flow.render()).onAction();
  assert.deepEqual(find(flow.render(), node => !!node.props.results).props.results, {firstRight: 1, total: 2, pending: 0});
  flow.unmount();
});

test('Правило records help once and keeps the answer assisted after reopening', () => {
  storage();
  const {learning, sent, publish} = driver(single);
  let flow = openLesson(single, learning);
  finishOpeningCard(flow.render);
  for (let i = 0; i < 2; i++) {
    press(flow.render(), 'Правило');
    find(flow.render(), node => node.props.children === 'Полное объяснение');
    press(flow.render(), 'Правило');
    assert.ok(!descendants(flow.render()).some(node => node.props.children === 'Полное объяснение'));
  }
  assert.deepEqual(sent.filter(e => e.payload.action === 'help').map(e => e.payload.targetId), [single.exercises[0].id]);
  publish();
  flow.unmount();
  flow = openLesson(single, learning);
  edit(flow.render(), single.exercises[0].answers[0]);
  feedback(flow.render()).onAction();
  assert.equal(sent.at(-1)?.payload.assisted, true);
  flow.unmount();
});

test('paging within the final theory step only acknowledges reading after the last screen', () => {
  storage();
  const first = 'Правило '.repeat(120).trim();
  const second = 'Продолжение правила.';
  const chapter = {...fixture, sections: [{...fixture.sections[0], body: [first, second]}]};
  const {learning, raw} = driver(chapter);
  const flow = openLesson(chapter, learning);
  const show = (text: string) => {
    const tree = flow.render();
    find(tree, node => node.type === 'p' && node.props.children === text);
    return tree;
  };
  const start = show(first);
  assert.equal(feedback(start).actionLabel, 'Дальше');
  feedback(start).onAction();
  press(show(second), 'Предыдущий шаг');
  feedback(show(first)).onAction();
  const end = show(second);
  assert.equal(feedback(end).actionLabel, 'Понятно');
  assert.deepEqual(raw.map(event => event.action), ['view']);
  feedback(end).onAction();
  assert.deepEqual(raw.map(event => event.action), ['view', 'read']);
  assert.equal(feedback(flow.render()).actionLabel, 'Проверить');
  flow.unmount();
});

test('short theory replaces long sections and acknowledges reading on its last visible screen', () => {
  storage();
  const [first, second] = fixture.sections;
  const screen = (title: string) => ({section: first.key, tasks: [], title, lines: [{ro: 'Am un bilet.', ru: 'У меня есть билет.'}]});
  // The second section has no screen, so its step stays in the queue but is never shown.
  const chapter = {...fixture, sections: [first, second], brief: [screen('Первая мысль'), screen('Вторая мысль')]};
  const {learning, raw} = driver(chapter);
  const flow = openLesson(chapter, learning);
  const titles = (tree: ReactNode) => descendants(tree).filter(node => node.type === LessonBrief)
    .map(node => (node.props.screen as {title: string}).title);
  const start = flow.render();
  assert.deepEqual(titles(start), ['Первая мысль']);
  assert.ok(!descendants(start).some(node => node.props.children === first.body[0]), 'long paragraphs stay in the full explanation');
  assert.equal(feedback(start).actionLabel, 'Дальше');
  feedback(start).onAction();
  const end = flow.render();
  assert.deepEqual(titles(end), ['Вторая мысль']);
  assert.equal(feedback(end).actionLabel, 'Понятно');
  feedback(end).onAction();
  assert.deepEqual(raw.map(event => event.action), ['view', 'read']);
  assert.equal(feedback(flow.render()).actionLabel, 'Проверить');
  flow.unmount();
});

test('short theory tables read only Romanian words aloud', () => {
  const tree = LessonBrief({screen: {section: 'formation', tasks: [], title: 'Окончания', table: {
    headers: ['Род', 'Какой-то', 'Тот самый'],
    rows: [['мужской: + ul', 'un bilet · билет', 'biletul'], ['женский', '-ă', 'замена буквы']],
  }}});
  const sounds = descendants(tree).filter(node => String(node.props.label).startsWith('Послушать')).map(node => node.props.text);
  assert.deepEqual(sounds, ['un bilet, biletul']);
});

test('the lesson journals opening and only the last theory acknowledgement, then reports accepted grades without unrelated XP', () => {
  storage();
  const familiar = fixture.exercises[2];
  const baseline: LearningEvent = {id: 'old', at: '2026-01-01T00:00:00.000Z', type: 'study',
    payload: {chapterId: fixture.id, action: 'attempt', exerciseId: familiar.id, answer: familiar.answers[0]}};
  const {learning, publish, sent, raw, append} = driver(fixture, [baseline]);
  const flow = openLesson(fixture, learning);
  let tree = flow.render();
  publish();
  assert.equal(chapterLearningState(fixture, learning.snapshot.study).theoryOpened, true);
  assert.equal(chapterLearningState(fixture, learning.snapshot.study).theoryRead, false);
  assert.deepEqual(raw, [{chapterId: fixture.id, action: 'view', viewIntent: 'study'}]);
  const steps = buildLessonSteps(fixture, []);
  let focused = 0;
  const replacements: LearningEvent[] = [];
  for (const [index, step] of steps.entries()) {
    if (step.kind === 'theory') {
      const last = !steps.slice(index + 1).some(item => item.kind === 'theory');
      assert.equal(feedback(tree).actionLabel, last ? 'Понятно' : 'Дальше');
      feedback(tree).onAction();
      publish({replacements});
      assert.equal(chapterLearningState(fixture, learning.snapshot.study).theoryRead, last);
    } else {
      const {id, answers} = step.exercise;
      if (id === 'x.assisted') {
        press(tree, 'Перевод');
        tree = flow.render();
        assert.equal((find(tree, node => node.type === LessonLanguageHelp).props.help as {translation: string}).translation,
          step.exercise.translation);
        assert.deepEqual(raw.at(-1), {chapterId: fixture.id, action: 'help', targetId: id});
      }
      edit(tree, id === 'x.corrected' || id === 'x.repair' ? 'greșit' : answers[0] ?? 'Объяснение по-русски');
      feedback(flow.render()).onAction();
      const sentAttempt = sent.at(-1)!;
      if (id === 'x.familiar') assert.equal(sentAttempt.payload.novel, false);
      if (id === 'x.assisted') assert.equal(sentAttempt.payload.assisted, true);
      if (id === 'x.corrected') {
        publish({replacements});
        assert.equal(feedback(flow.render()).state, 'bad');
        replacements.push({...sentAttempt, payload: {...sentAttempt.payload, status: 'correct', canonical: answers[0]}});
      }
      publish({replacements});
      const graded = flow.render(current => {
        const scene = descendants(current).find(node => node.type === 'section' && node.props.ref);
        if (scene) (scene.props.ref as {current: unknown}).current = {closest: () => ({
          querySelector: () => ({focus: () => { focused++; }}),
        })};
      });
      if (id === 'x.pending') {
        assert.equal(feedback(graded).actionLabel, 'Дальше');
        assert.equal(focused, 1);
      }
      feedback(graded).onAction();
    }
    tree = flow.render();
  }
  assert.deepEqual(raw.filter(payload => payload.action === 'read'), [{chapterId: fixture.id, action: 'read'}]);
  assert.equal(find(tree, node => typeof node.props.stepKey === 'string').props.stepKey, 'x.repair:repair');
  edit(tree, 'mâine');
  feedback(flow.render()).onAction();
  assert.equal(sent.at(-1)?.payload.assisted, true);
  append({id: 'other-finish', at: new Date().toISOString(), type: 'finish', payload: {lessonId: 'A1.01'}});
  publish({replacements});
  assert.equal(learning.snapshot.xp, 60);
  feedback(flow.render()).onAction();
  const summary = find(flow.render(), node => Boolean(node.props.results));
  assert.deepEqual(summary.props.results, {firstRight: 3, total: 5, pending: 1});
  const html = renderToStaticMarkup((summary.type as (props: Node['props']) => ReactNode)(summary.props));
  assert.match(html, /<b>3 из 5<\/b> верно с первого раза без помощи/);
  assert.doesNotMatch(html, /Очки за урок/);
  assert.match(html, /Самопроверка <b>1<\/b>/);
  assert.match(html, /Исправлено <b>1 из 1<\/b>/);
  assert.doesNotMatch(html, /Слов для повторения/);
  flow.unmount();
});

test('an optimistic correct grade receives no first-try credit until sync confirms it', () => {
  storage();
  const single = {...fixture, sections: fixture.sections.slice(0, 1), exercises: fixture.exercises.slice(0, 1)};
  const {learning, publish} = driver(single);
  const flow = openLesson(single, learning);
  feedback(flow.render()).onAction();
  edit(flow.render(), 'aici');
  feedback(flow.render()).onAction();
  publish({pending: true});
  assert.equal(feedback(flow.render()).state, 'ok');
  feedback(flow.render()).onAction();
  const result = () => find(flow.render(), node => Boolean(node.props.results)).props.results;
  assert.deepEqual(result(), {firstRight: 0, total: 0, pending: 0});
  publish();
  assert.deepEqual(result(), {firstRight: 1, total: 1, pending: 0});
  flow.unmount();
});

test('a missing snapshot receipt is restored by its exact ID and the checkpoint is isolated', async () => {
  const values = storage();
  const {learning, publish, sent, remote} = driver(fixture);
  let closed = 0;
  let flow = openLesson(fixture, learning, () => { closed++; });
  feedback(flow.render()).onAction();
  edit(flow.render(), 'aici');
  feedback(flow.render()).onAction();
  const attempt = sent.at(-1)!;
  publish({omit: [attempt.id]});
  (find(flow.render(), node => typeof node.props.onClose === 'function').props.onClose as () => void)();
  assert.equal(closed, 1);
  flow.unmount();
  remote.set(attempt.id, {...attempt, payload: {...attempt.payload, status: 'spelling'}});
  flow = openLesson(fixture, learning);
  assert.equal(feedback(flow.render()).actionLabel, 'Ожидает подтверждения');
  await Promise.resolve();
  assert.equal(feedback(flow.render()).state, 'warn');
  assert.equal(sent.filter(event => event.payload.action === 'attempt').length, 1);
  feedback(flow.render()).onAction();
  flow.unmount();

  const key = lessonStorageKey(learning.accountScope, fixture.id, bundleFor(fixture));
  const saved = JSON.parse(values.get(key)!);
  assert.deepEqual(saved, {index: 2, drafts: {},
    receipts: {'x.fresh': attempt.id}, repairIds: ['x.fresh']});
  const other = {...learning, accountScope: 'b'.repeat(64)};
  assert.equal(find(openLesson(fixture, other).render(), node => typeof node.props.stepKey === 'string').props.stepKey,
    `${fixture.id}:section:0`);
  const revised = {...fixture, summary: 'Новая редакция'};
  assert.equal(find(openLesson(revised, learning).render(), node => typeof node.props.stepKey === 'string').props.stepKey,
    `${fixture.id}:section:0`);
});

const single = {...fixture, sections: fixture.sections.slice(0, 1), exercises: fixture.exercises.slice(0, 1)};

function lessonJournal(chapter: DeepChapter) {
  const catalog = withGradingData(lessonCatalog(chapter));
  const store = new MemoryLearningStore();
  const user = 'learner';
  const transport: LearningTransportV2 = {
    load: async () => ({etag: null, envelope: (await getStateV2(store, user, catalog)).envelope}),
    save: (events, baseRevision) => postEventsV2(store, user, catalog, {baseRevision, events}, new Date().toISOString()),
    receipts: async ids => (await store.readByIds(user, ids)).map(row => row.event),
    exportPage: async () => { throw new Error('Unexpected export'); },
    importBatch: async () => { throw new Error('Unexpected import'); },
  };
  return {catalog, store, user, transport};
}

function prepareQuestion(run = driver(single), onRepair = false) {
  const flow = openLesson(single, run.learning);
  feedback(flow.render()).onAction();
  edit(flow.render(), 'nu');
  feedback(flow.render()).onAction();
  run.publish();
  if (onRepair) {
    feedback(flow.render()).onAction();
    edit(flow.render(), 'nu');
    feedback(flow.render()).onAction();
    run.publish();
  }
  editQuestion(flow.render(), questionText);
  return {run, flow};
}

function finishAfterQuestion(flow: ReturnType<typeof openLesson>, publish: ReturnType<typeof driver>['publish']) {
  feedback(flow.render()).onAction();
  edit(flow.render(), 'aici');
  feedback(flow.render()).onAction();
  publish();
  feedback(flow.render()).onAction();
  assert.equal(stepKey(flow.render()), 'summary');
}

test('v2 replays the identical question after absence and a late original leaves one journal row', async () => {
  const values = storage();
  const {run, flow} = prepareQuestion(driver(single), true);
  flow.unmount();
  const catalog = withGradingData(lessonCatalog(single));
  const store = new MemoryLearningStore();
  const user = 'learner';
  await postEventsV2(store, user, catalog, {baseRevision: 0, events: run.sent}, new Date().toISOString());
  const load = async () => ({etag: null, envelope: (await getStateV2(store, user, catalog)).envelope});
  const receipts = test.mock.fn(async (ids: string[]) => (await store.readByIds(user, ids)).map(row => row.event));
  let releaseOriginal = () => {};
  const originalWaiting = new Promise<void>(resolve => { releaseOriginal = resolve; });
  let originalStarted = () => {};
  const originalInFlight = new Promise<void>(resolve => { originalStarted = resolve; });
  let posts = 0;
  const save = test.mock.fn(async (events: LearningEvent[], baseRevision: number) => {
    if (++posts === 1) {
      originalStarted();
      await originalWaiting;
    }
    return postEventsV2(store, user, catalog, {baseRevision, events}, new Date().toISOString());
  });
  const transport: LearningTransportV2 = {
    load, receipts, save,
    exportPage: async () => { throw new Error('Unexpected export'); },
    importBatch: async () => { throw new Error('Unexpected import'); },
  };
  const sync = createLearningSyncV2(transport, catalog, () => undefined);
  await sync.initialize();
  const learning = {...run.learning, ...sync, ...sync.getState()};
  const sending = openLesson(single, learning);
  press(sending.render(), saveQuestionLabel);
  await originalInFlight;
  const [original] = save.mock.calls[0].arguments[0];
  assert.throws(() => sync.sendPrepared({...original, at: 'invalid'}));
  sync.sendPrepared(original);
  Object.assign(learning, sync.getState());
  assert.equal(sync.getState().pendingEventIds?.size, 1);
  assert.equal(questionButton(sending.render(), resendQuestionLabel).props.disabled, true);
  assert.ok(find(sending.render(), node => node.props.children === pendingQuestionLabel));
  feedback(sending.render()).onAction();
  assert.equal(stepKey(sending.render()), 'summary');
  sending.unmount();

  const reloaded = createLearningSyncV2(transport, catalog, () => undefined);
  await reloaded.initialize();
  const restored = {...learning, ...reloaded, ...reloaded.getState()};
  const reopened = openLesson(single, restored);
  assert.equal(stepKey(reopened.render()), 'summary');
  await new Promise(resolve => setImmediate(resolve));
  const summary = reopened.render();
  assert.deepEqual(receipts.mock.calls.map(call => call.arguments[0]), [[original.id]]);
  assert.ok(find(summary, node => node.type === 'h3' && node.props.children === questionsHeading));
  assert.equal(questionField(summary).props.value, questionText);
  assert.equal(questionButton(summary, resendQuestionLabel).props.disabled, false);
  press(summary, resendQuestionLabel);
  await reloaded.retry();
  releaseOriginal();
  await sync.retry();

  assert.deepEqual(save.mock.calls.map(call => call.arguments[0]), [[original], [original]]);
  assert.equal(await store.count(user), run.sent.length + 1);
  assert.equal((await store.readByIds(user, [original.id]))[0]?.event.payload.answer, lessonReportText('nu', questionText));
  Object.assign(restored, reloaded.getState());
  const confirmed = reopened.render();
  assert.ok(find(confirmed, node => node.props.role === 'status' && node.props.children === savedQuestionLabel));
  feedback(confirmed).onAction();
  assert.equal(values.has(lessonStorageKey(restored.accountScope, single.id, bundleFor(single))), false);
  reopened.unmount();
});

test('editing a sent question starts a new event while the original can still reach the journal', () => {
  storage();
  const {run, flow} = prepareQuestion();
  press(flow.render(), saveQuestionLabel);
  const original = run.sent.at(-1)!;
  run.publish({pending: true});
  editQuestion(flow.render(), 'Почему здесь другой ответ?');
  press(flow.render(), saveQuestionLabel);
  const edited = run.sent.at(-1)!;
  assert.notEqual(edited.id, original.id);
  assert.equal(original.payload.answer, lessonReportText('nu', questionText));
  assert.equal(edited.payload.answer, lessonReportText('nu', 'Почему здесь другой ответ?'));
  run.publish();
  assert.equal(run.learning.snapshot.study.filter(event => event.action === 'review').length, 2);
  assert.ok(find(flow.render(), node => node.props.children === savedQuestionLabel));
  flow.unmount();
});

test('the question quote and budget survive a later graded attempt on the same step', async () => {
  storage();
  const {run, flow} = prepareQuestion();
  const original = run.sent.find(event => event.payload.action === 'attempt')!;
  run.publish({omit: [original.id]});
  flow.render();
  await Promise.resolve();
  edit(flow.render(), 'aici');
  feedback(flow.render()).onAction();
  run.publish({omit: [original.id]});
  assert.equal(fieldValue(flow.render()), 'aici');
  assert.equal(questionField(flow.render()).props.maxLength, lessonReportBudget('nu'));
  feedback(flow.render()).onAction();
  const summary = flow.render();
  assert.equal(stepKey(summary), 'summary');
  press(summary, saveQuestionLabel);
  assert.equal(run.sent.at(-1)?.payload.answer, lessonReportText('nu', questionText));
  run.publish({omit: [original.id]});
  press(flow.render(), followUpLabel);
  assert.equal(questionField(flow.render()).props.maxLength, lessonReportBudget('aici'));
  editQuestion(flow.render(), questionText);
  press(flow.render(), saveQuestionLabel);
  assert.equal(run.sent.at(-1)?.payload.answer, lessonReportText('aici', questionText));
  flow.unmount();
});

test('a live receipt confirms the question and a follow-up gets a new id', async () => {
  storage();
  const {run, flow} = prepareQuestion();
  const submit = questionButton(flow.render()).props.onClick as () => void;
  submit();
  submit();
  const first = run.sent.at(-1)!;
  run.publish({pending: true});
  assert.ok(find(flow.render(), node => node.props.children === pendingQuestionLabel));
  run.remote.set(first.id, first);
  run.publish({omit: [first.id]});
  flow.render();
  await Promise.resolve();
  assert.ok(find(flow.render(), node => node.props.children === savedQuestionLabel));
  assert.equal(run.sent.filter(event => event.payload.action === 'review').length, 1);
  flow.unmount();

  const reopened = openLesson(single, run.learning);
  reopened.render();
  await Promise.resolve();
  press(reopened.render(), followUpLabel);
  assert.equal(questionField(reopened.render()).props.value, '');
  editQuestion(reopened.render(), 'А в разговоре?');
  press(reopened.render(), saveQuestionLabel);
  const second = run.sent.at(-1)!;
  assert.notEqual(second.id, first.id);
  assert.equal(second.payload.answer, lessonReportText('nu', 'А в разговоре?'));
  run.publish();
  assert.deepEqual(run.learning.snapshot.study.filter(event => event.action === 'review').map(event => event.id),
    [first.id, second.id]);
  press(reopened.render(), followUpLabel);
  editQuestion(reopened.render(), 'Черновик');
  press(reopened.render(), discardQuestionLabel);
  assert.equal(questionField(reopened.render()).props.value, '');
  assert.equal(run.sent.filter(event => event.payload.action === 'review').length, 2);
  reopened.unmount();
});

test('a reopened question can be resent with the same id after a sync failure', async () => {
  storage();
  const {run, flow} = prepareQuestion();
  press(flow.render(), saveQuestionLabel);
  const prepared = run.sent.at(-1)!;
  flow.unmount();

  run.publish({omit: [prepared.id]});
  const sendPrepared = test.mock.method(run.learning, 'sendPrepared');
  const reopened = openLesson(single, run.learning);
  reopened.render();
  await Promise.resolve();
  const ready = reopened.render();
  assert.equal(questionButton(ready, resendQuestionLabel).props.disabled, false);
  press(ready, resendQuestionLabel);
  assert.equal(sendPrepared.mock.callCount(), 1);

  run.publish({pending: true});
  assert.equal(questionButton(reopened.render(), resendQuestionLabel).props.disabled, true);
  await Promise.resolve();
  run.learning.status = 'error';
  const failed = reopened.render();
  assert.equal(questionButton(failed, resendQuestionLabel).props.disabled, false);
  press(failed, resendQuestionLabel);
  assert.deepEqual(sendPrepared.mock.calls.map(call => call.arguments[0].id), [prepared.id, prepared.id]);
  assert.deepEqual(sendPrepared.mock.calls[0].arguments[0], sendPrepared.mock.calls[1].arguments[0]);
  reopened.unmount();
});

test('discard after persistent lookup failures lets a finished lesson reopen as a fresh run', async () => {
  const values = storage();
  const {run, flow} = prepareQuestion();
  press(flow.render(), saveQuestionLabel);
  const question = run.sent.at(-1)!;
  finishAfterQuestion(flow, run.publish);
  flow.unmount();
  run.learning.lookupReceipts = async () => { throw new Error('offline'); };
  run.publish({omit: [question.id]});

  const reopened = openLesson(single, run.learning);
  reopened.render();
  await Promise.resolve();
  const failed = reopened.render();
  assert.equal(stepKey(failed), 'summary');
  assert.ok(find(failed, node => typeof node.props.retryLookup === 'function'));
  assert.ok(find(failed, node => node.props.children === 'Если вопрос уже дошёл до журнала, он там останется'));
  press(failed, discardQuestionLabel);
  // Even pending outbox work can finish independently of the checkpoint.
  run.publish({omit: [question.id], pending: true});
  run.learning.pendingEventIds = new Set([question.id]);
  feedback(reopened.render()).onAction();
  assert.equal(values.has(lessonStorageKey(run.learning.accountScope, single.id, bundleFor(single))), false);
  reopened.unmount();
  const fresh = openLesson(single, run.learning);
  assert.equal(stepKey(fresh.render()), single.id + ':section:0');
  assert.equal(run.sent.filter(event => event.payload.action === 'review').length, 1);
  fresh.unmount();
});

test('a guest keeps an unconfirmed question in memory and can discard it after sign-in is required', async () => {
  const values = storage();
  const signInRequired = async () => { throw Object.assign(new Error('Войдите'), {status: 401}); };
  const guest = v1LearningAdapter(createLearningSync({load: signInRequired, save: signInRequired}, lessonCatalog(single)));
  await guest.initialize();
  const learning = {...driver(single).learning, ...guest.getState(), ...guest, accountScope: null};
  const refresh = () => Object.assign(learning, guest.getState());
  const flow = openLesson(single, learning);
  feedback(flow.render()).onAction();
  edit(flow.render(), 'nu');
  feedback(flow.render()).onAction();
  refresh();
  editQuestion(flow.render(), questionText);
  press(flow.render(), saveQuestionLabel);
  await guest.retry();
  refresh();
  assert.equal(learning.status, 'signin');
  finishAfterQuestion(flow, refresh);
  feedback(flow.render()).onAction();
  flow.unmount();
  assert.equal(values.size, 0);

  const reopened = openLesson(single, learning);
  const summary = reopened.render();
  assert.equal(stepKey(summary), 'summary');
  assert.equal(questionField(summary).props.value, questionText);
  assert.equal(descendants(summary).some(node => node.props.children === savedQuestionLabel), false);
  press(summary, discardQuestionLabel);
  const withoutQuestion = reopened.render();
  assert.equal(descendants(withoutQuestion).some(node => node.props.children === questionsHeading), false);
  Object.assign(window, {confirm: () => true});
  press(withoutQuestion, restartLabel);
  assert.equal(stepKey(reopened.render()), single.id + ':section:0');
  reopened.unmount();
  assert.equal(readLessonSession(null, lessonStorageKey(null, single.id, bundleFor(single)), buildLessonSteps(single, []), single.id),
    undefined);
});

test('blank questions do not keep a finished lesson checkpoint', () => {
  const values = storage();
  const {run, flow} = prepareQuestion();
  editQuestion(flow.render(), ' \n ');
  finishAfterQuestion(flow, run.publish);
  const summary = flow.render();
  assert.equal(stepKey(summary), 'summary');
  assert.equal(descendants(summary).some(node => node.props.children === questionsHeading), false);
  feedback(summary).onAction();
  flow.unmount();
  assert.equal(values.has(lessonStorageKey(run.learning.accountScope, single.id, bundleFor(single))), false);
  assert.equal(run.sent.filter(event => event.payload.action === 'review').length, 0);
});

test('the v1 adapter sends the prepared event and confirms it during unrelated pending work', async () => {
  storage();
  const {run, flow} = prepareQuestion();
  press(flow.render(), saveQuestionLabel);
  const review = run.sent.at(-1)!;
  flow.unmount();

  const confirmed = run.sent.slice(0, -1);
  let releaseSave = () => {};
  const saveReady = new Promise<void>(resolve => { releaseSave = resolve; });
  const save = test.mock.fn(async (events: LearningEvent[]) => {
    await saveReady;
    confirmed.push(...events);
    return [...confirmed];
  });
  const v1 = v1LearningAdapter(createLearningSync({load: async () => confirmed, save}, lessonCatalog(single)));
  await v1.initialize();
  assert.throws(() => v1.sendPrepared({...review, at: 'invalid'}));
  const learning = {...run.learning, ...v1, ...v1.getState()};
  const live = openLesson(single, learning);
  live.render();
  await Promise.resolve();
  press(live.render(), resendQuestionLabel);
  Object.assign(learning, v1.getState());
  assert.ok(find(live.render(), node => node.props.children === pendingQuestionLabel));
  releaseSave();
  await v1.retry();
  Object.assign(learning, v1.getState());
  assert.ok(find(live.render(), node => node.props.children === savedQuestionLabel));
  assert.deepEqual(save.mock.calls.map(call => call.arguments[0]), [[review]]);
  v1.send('study', {chapterId: single.id, action: 'view', viewIntent: 'study'});
  Object.assign(learning, v1.getState());
  assert.equal(learning.hasPending, true);
  assert.ok(find(live.render(), node => node.props.children === savedQuestionLabel));
  await v1.retry();
  live.unmount();
});

test('the question field shows the remaining space and saves a payload at the exact limit', () => {
  storage();
  const {run, flow} = prepareQuestion();
  const field = questionField(flow.render());
  const limit = lessonReportBudget('nu');
  assert.equal(field.props.maxLength, limit);
  editQuestion(flow.render(), 'x'.repeat(limit - 1));
  assert.ok(find(flow.render(), node => node.type === 'p' && node.props.children === 'Осталось символов: 1'));
  editQuestion(flow.render(), 'x'.repeat(limit));
  press(flow.render(), saveQuestionLabel);
  assert.equal((run.sent.at(-1)?.payload.answer as string).length, 4000);
  flow.unmount();
});

test('the checkpoint decoder drops malformed prepared events and retains the question, attempt and position', () => {
  const values = storage();
  const scope = 'scope';
  const key = 'lesson';
  const steps = buildLessonSteps(single, []);
  const index = steps.findIndex(step => step.kind === 'practice');
  const step = steps[index];
  assert.equal(step.kind, 'practice');
  const id = step.id;
  const answer = {...emptyLessonDraft, answer: 'nu'};
  const checkpoint = {index, receipts: {[id]: 'attempt-1'}, repairIds: []};
  const reportContext = {answer: 'nu', attemptId: 'attempt-1'};
  const report = {report: questionText, reportContext};
  const prepared = prepareLessonReport({...answer, ...report}, single.id, step, reportContext)?.reportEvent;
  assert.ok(prepared);
  const cases = [
    {stored: {}, expected: {}},
    {stored: {report: questionText, reportSaved: true}, expected: {report: questionText}},
    {stored: {report: questionText, reportSaved: 'yes', reportReceipt: {id: 'bad'}}, expected: {report: questionText}},
    {stored: {report: questionText, reportReceipt: 'x'.repeat(101)}, expected: {report: questionText}},
    {stored: {report: questionText, reportReceipt: 'bad id'}, expected: {report: questionText}},
    {stored: {report: 'x'.repeat(4001), reportReceipt: 'review-1'}, expected: {}},
    {stored: {report: 123, reportReceipt: 'review-1'}, expected: {}},
    {stored: {report: ' ', reportReceipt: 'review-1'}, expected: {report: ' '}},
    {stored: {report: questionText, reportReceipt: 'review-1'}, expected: {report: questionText}},
    {stored: {...report, reportEvent: prepared}, expected: {...report, reportEvent: prepared}},
    {stored: {...report, reportEvent: {...prepared, id: 'bad id'}}, expected: report},
    {stored: {...report, reportEvent: {...prepared, at: '2026-02-31T12:00:00.000Z'}}, expected: report},
    {stored: {...report, reportEvent: {...prepared, at: new Date(Date.now() + 120_000).toISOString()}}, expected: report},
    {stored: {...report, reportEvent: {...prepared, type: 'word'}}, expected: report},
    {stored: {...report, reportEvent: {...prepared, payload: {...prepared.payload, chapterId: 'other'}}}, expected: report},
    {stored: {...report, reportEvent: {...prepared, payload: {...prepared.payload, targetId: 'other'}}}, expected: report},
    {stored: {...report, reportEvent: {...prepared, payload: {...prepared.payload, answer: 'x'.repeat(4001)}}}, expected: report},
    {stored: {...report, reportEvent: {...prepared, payload: {...prepared.payload, answer: lessonReportText('aici', questionText)}}}, expected: report},
    {stored: {...report, reportEvent: {...prepared, payload: {...prepared.payload, extra: true}}}, expected: report},
    {stored: {...report, reportContext: {answer: 'nu', attemptId: {}}, reportEvent: prepared}, expected: {report: questionText}},
  ];
  for (const {stored, expected} of cases) {
    values.set(key, JSON.stringify({...checkpoint, drafts: {[id]: {...answer, ...stored}}}));
    assert.deepEqual(readLessonSession(scope, key, steps, single.id), {...checkpoint, drafts: {[id]: {...answer, ...expected}}});
  }
});

test('the teacher question survives reload before and after sending it exactly once', () => {
  storage();
  const {learning, publish, sent} = driver(single);
  const reviews = () => sent.filter(event => event.payload.action === 'review');
  let flow = openLesson(single, learning);
  feedback(flow.render()).onAction();
  publish();
  edit(flow.render(), 'greșit');
  feedback(flow.render()).onAction();
  publish();
  const field = () => find(flow.render(), node => node.type === 'textarea');
  const question = 'Допустим ли мой вариант в разговоре?';
  const change = (value: string) =>
    (field().props.onChange as (event: {currentTarget: {value: string}}) => void)({currentTarget: {value}});
  const reopen = () => {
    flow.unmount();
    flow = openLesson(single, learning);
  };

  const limit = lessonReportBudget('greșit');
  assert.equal(field().props.maxLength, limit);
  change('ă'.repeat(limit));
  reopen();
  assert.equal(field().props.value, 'ă'.repeat(limit));
  change(question);
  assert.equal(reviews().length, 0);
  reopen();
  assert.equal(field().props.value, question);
  press(flow.render(), saveQuestionLabel);
  assert.equal(reviews().length, 1);
  assert.equal(reviews()[0].payload.answer, `Мой ответ: greșit\nВопрос к проверке: ${question}`);
  publish();
  reopen();
  assert.ok(find(flow.render(), node => node.props.children === savedQuestionLabel));
  assert.equal(reviews().length, 1);
  flow.unmount();
});
const stepKey = (tree: ReactNode) => find(tree, node => typeof node.props.stepKey === 'string').props.stepKey;
const fieldValue = (tree: ReactNode) => find(tree, node => node.type === TypedAnswer).props.value;

test('all 144 lesson packages retain the exact pre-edit draft identities and isolate unrelated changes', async () => {
  const keys: string[] = [];
  for (const chapter of deepChapters) {
    const bundle = await loadChapter(chapter.id);
    const key = lessonStorageKey(null, chapter.id, bundle);
    if (chapter.profile !== 'phrase') {
      if (learnerEditions.has(chapter.id)) {
        const checkpoint = lessonCheckpointKey(null, chapter.id, bundle);
        assert.ok(typeof checkpoint !== 'string', chapter.id);
        keys.push(checkpoint.previous);
      } else keys.push(key);
    }
    assert.notEqual(lessonStorageKey('other', chapter.id, bundle), key, chapter.id);
    const changed = structuredClone(bundle);
    const section = changed.chapter.sections[0];
    section.body[0] = '№' + section.body[0].slice(1);
    assert.notEqual(lessonStorageKey(null, chapter.id, changed), key, chapter.id);
  }
  assert.equal(keys.length, 144);
  assert.equal(createHash('sha256').update(JSON.stringify(keys)).digest('hex'),
    '6cfe658322f98145b0ce81815d8c4e8d0e03a667c645218f1931f84dbf3371ae');
});

test('an old assisted gap draft survives migration without exposing or assisting the next live task', async () => {
  const values = storage();
  const bundle = await loadChapter('G.A0.02');
  const {chapter, coverage} = bundle;
  const {learning, sent} = driver(chapter);
  const scope = learning.accountScope;
  const steps = buildLessonSteps(chapter, [], coverage);
  const key = lessonCheckpointKey(scope, chapter.id, bundle);
  assert.ok(typeof key !== 'string');
  const retired = 'G.A0.02.practice.08';
  const next = 'G.A0.02.practice.09';
  assert.equal(steps[11].id, retired);
  assert.ok(isRetiredExercise(retired));
  const draft = {...emptyLessonDraft, answer: 'Ș', hint: true, report: 'Здесь нужна прописная?'};
  values.set(key.previous, JSON.stringify({index: 11, drafts: {[retired]: draft}, receipts: {}, repairIds: []}));

  const renderer = mount();
  const render = () => renderer.render(LessonRun, {bundle, learning, onClose: navigate});
  const resumed = render();
  assert.equal(stepKey(resumed), next);
  assert.equal(fieldValue(resumed), '');
  assert.ok(values.has(key.previous));
  renderer.commit();
  assert.equal(values.has(key.previous), false);
  const migrated = readLessonSession(scope, key.current, steps, chapter.id);
  assert.deepEqual(migrated?.drafts, {[retired]: draft});
  assert.deepEqual([...readLessonExposure(scope, lessonExposureKey(scope, chapter.id), steps)], [retired]);
  assert.ok(sent.every(event => event.payload.action === 'view'));

  edit(render(), 'Bună ziua!');
  feedback(render()).onAction();
  const answer = sent.at(-1)!.payload;
  assert.equal(answer.exerciseId, next);
  assert.equal(answer.status, 'correct');
  assert.equal(answer.assisted, false);
  assert.deepEqual(readLessonSession(scope, key.current, steps, chapter.id)?.drafts[retired], draft);
  renderer.unmount();
});

test('the B2.12 retention wording change preserves the complete lesson and its exact draft key', async () => {
  const bundle = await loadChapter('G.B2.12');
  const before = structuredClone(bundle);
  const task = before.chapter.exercises.find(item => item.id === 'G.B2.12.retention.a207')!;
  assert.match(task.prompt, /пятью словами/u);
  assert.equal(task.answers[0].split(' ').length, 5);
  task.prompt = task.prompt.replace('пятью словами', 'четырьмя словами');
  assert.deepEqual(buildLessonSteps(before.chapter, [], before.coverage), buildLessonSteps(bundle.chapter, [], bundle.coverage));
  const key = (data: object) => lessonStorageKey('a', 'G.B2.12', data);
  // The earlier prompt paired with newly edited theory is not a published
  // bundle. The actual pre-edit pair is checked in the Stage 9 audit.
  assert.equal(key(bundle), 'romana-lesson-v2:' + JSON.stringify(['a', 'G.B2.12', '7d1b6c9c', 117549]));
  task.prompt = task.prompt.replace('четырьмя', 'двадцать');
  assert.notEqual(key(before), key(bundle));
});

test('the B2.12 lesson resumes the typed draft at step four from the 60bc5af bundle', async () => {
  const values = storage();
  const bundle = await loadChapter('G.B2.12');
  const {learning, sent} = driver(bundle.chapter);
  const old = 'romana-lesson-v2:' + JSON.stringify([learning.accountScope, 'G.B2.12', '2ba60e7e', 97934]);
  const id = 'G.B2.12.practice.03';
  const draft = {...emptyLessonDraft, answer: 'încâ', report: 'Мой вопрос'};
  values.set(old, JSON.stringify({index: 3, receipts: {}, drafts: {[id]: draft}, repairIds: []}));
  const renderer = mount();
  const tree = renderer.render(LessonRun, {bundle, learning, onClose: navigate});
  assert.equal(stepKey(tree), id);
  assert.equal(fieldValue(tree), draft.answer);
  assert.ok(values.has(old), 'a render alone must not remove data');
  renderer.commit();
  const stored = JSON.parse(values.get(lessonStorageKey(learning.accountScope, 'G.B2.12', bundle))!);
  assert.deepEqual(stored.drafts[id], draft);
  assert.equal(values.has(old), false);
  assert.ok(!sent.some(e => e.payload.action === 'attempt'));
  renderer.unmount();
});

test('only verified bundles in the same account inherit drafts and keep repairs after the extended queue', async () => {
  assert.equal(stageFourEditions.size, 14);
  assert.equal(stageFiveEditions.size, 37);
  for (const [id, [hash, length]] of lessonEditions) {
    const values = storage();
    const bundle = await loadChapter(id);
    const steps = buildLessonSteps(bundle.chapter, [], bundle.coverage);
    const key = lessonCheckpointKey('a', id, bundle);
    assert.ok(typeof key !== 'string', id);
    assert.equal(key.previous, 'romana-lesson-v2:' + JSON.stringify(['a', id, hash, length]));
    const item = steps.find(step => step.kind === 'practice')!;
    const repair = item.id + ':repair';
    const typed = steps.slice(0, key.oldSteps).find(step => step.kind === 'practice' && !step.choices && !step.exercise.tokens)!;
    const draft = {index: steps.indexOf(typed), drafts: {[typed.id]: {...emptyLessonDraft, answer: 'încă'}},
      repairIds: [], receipts: {}};
    values.set(key.previous, JSON.stringify(draft));
    assert.deepEqual(readLessonSession('a', key, steps, id), draft, id);
    const old = {index: key.oldSteps, drafts: {[repair]: {...emptyLessonDraft, report: 'На повторе'}},
      repairIds: [item.id], receipts: {[item.id]: 'answer-1'}};
    values.set(key.previous, JSON.stringify(old));
    const read = () => readLessonSession('a', key, steps, id);
    assert.deepEqual(read(), {...old, index: steps.length}, id);
    if (stageFourEditions.has(id) && stageFiveEditions.has(id)) {
      const first = key.ancestor;
      assert.ok(first && typeof first !== 'string', id);
      const earliest = {...old, index: first.oldSteps};
      values.set(first.previous, JSON.stringify(earliest));
      values.set(key.previous, JSON.stringify(draft));
      assert.deepEqual(read(), draft, id);
      values.delete(key.previous);
      assert.deepEqual(read(), {...old, index: steps.length}, id);
    }
    assert.equal(readLessonSession('b', lessonCheckpointKey('b', id, bundle), steps, id), undefined);
    assert.equal(readLessonSession('a', lessonCheckpointKey('a', id, {...bundle, changed: true}), steps, id), undefined);
    values.set(key.current, JSON.stringify({...old, index: 2}));
    assert.equal(read()?.index, 2, id);
    saveLessonSession('a', key);
    assert.equal(read(), undefined, id);
  }
});

test('expanded lessons keep old answers, finish repairs and revisit every new step before the summary', async () => {
  for (const id of lessonEditions.keys()) {
    const bundle = await loadChapter(id);
    const base = buildLessonSteps(bundle.chapter, [], bundle.coverage);
    const key = lessonCheckpointKey('a', id, bundle);
    assert.ok(typeof key !== 'string', id);
    const old = base.slice(0, key.oldSteps).filter(step => step.kind === 'practice');
    const added = base.slice(key.oldSteps).filter(step => step.kind === 'practice');
    assert.ok(added.length && old.length, id);
    for (const phase of ['answer', 'repair', 'summary']) {
      const values = storage();
      const {learning, sent} = driver(bundle.chapter);
      const receipts: Record<string, string> = {};
      const sample = (step: typeof old[number]) => step.exercise.answers[0] ?? 'Un răspuns liber.';
      function answer(step: typeof old[number], wrong = false) {
        const event = learning.send('study', {action: 'attempt', chapterId: id,
          exerciseId: step.exercise.id, answer: wrong ? 'eroare' : sample(step)});
        receipts[step.id] = event.id;
      }
      for (const step of old) answer(step, phase === 'repair' && step === old[0]);
      const last = old.at(-1)!;
      const question = 'Почему именно эта форма?';
      const repair = old[0].id + ':repair';
      const partial = old[0].choices ? {answer: old[0].choices[0], selected: [0]} : {answer: 'înc', selected: []};
      const drafts = phase === 'repair' ? {[repair]: {...emptyLessonDraft, ...partial}}
        : {[last.id]: {...emptyLessonDraft, answer: sample(last), report: question}};
      values.set(key.previous, JSON.stringify({index: phase === 'answer' ? base.indexOf(last) : key.oldSteps,
        receipts, drafts, repairIds: phase === 'repair' ? [old[0].exercise.id] : []}));
      const restored = readLessonSession('a', key, base, id)!;
      const reconcile = (session: LessonSession) => reconcileLessonSession(base, session, {
        chapterId: id, history: new Map(sent.map(e => [e.id, lessonEvidence(e)])), conflicts: new Map(), hasPending: false,
      });
      let run = reconcile(restored);
      assert.deepEqual(run.session.receipts, receipts, id);
      const answered = () => {
        const {total, pending} = lessonResults(base, run.attempts, run.unconfirmedAttempts);
        return total + pending;
      };
      assert.equal(answered(), old.length, id);
      assert.ok(shouldKeepLessonCheckpoint(run.steps, run.session, run), id);
      if (phase === 'repair') {
        const repeat = run.steps[run.session.index];
        assert.ok(repeat.kind === 'practice' && repeat.id === repair, id);
        assert.equal(run.session.drafts[repair].answer, partial.answer, id);
        assert.deepEqual(run.session.drafts[repair].selected, partial.selected, id);
        answer(repeat);
      } else if (phase === 'answer') {
        assert.equal(run.steps[run.session.index].id, last.id, id);
        assert.equal(run.attempts.get(last.id)?.answer, sample(last));
      }
      if (phase !== 'summary') run = reconcile({...run.session, index: run.session.index + 1, receipts: {...receipts}});
      while (!run.session.revisitId && run.steps[run.session.index]?.kind === 'theory') {
        run = reconcile({...run.session, index: run.session.index + 1});
      }
      for (const step of added) {
        assert.equal(run.session.revisitId ?? run.steps[run.session.index]?.id, step.id, id);
        assert.equal(run.attempts.has(step.id), false);
        answer(step);
        const {index, revisitId} = run.session;
        const advance = revisitId ? {revisitId: firstUnansweredLessonStep(run.steps.slice(0, index), receipts)}
          : {index: index + 1};
        run = reconcile({...run.session, ...advance, receipts: {...receipts}});
      }
      assert.equal(run.session.revisitId, undefined, id);
      assert.equal(run.session.index, run.steps.length, id);
      assert.equal(answered(), old.length + added.length, id);
      assert.deepEqual(run.session.receipts, receipts, id);
      if (phase !== 'repair') assert.equal(run.session.drafts[last.id].report, question);
      assert.equal(shouldKeepLessonCheckpoint(run.steps, run.session, run), phase !== 'repair', id);
    }
  }
});

test('a failed write during a lesson update leaves the original checkpoint readable', async () => {
  const values = storage();
  const bundle = await loadChapter('G.A1.11');
  const key = lessonCheckpointKey('a', bundle.chapter.id, bundle);
  assert.ok(typeof key !== 'string');
  const saved = {index: 2, drafts: {}, receipts: {}, repairIds: []};
  values.set(key.previous, JSON.stringify(saved));
  window.sessionStorage.setItem = () => { throw new Error('quota exceeded'); };
  saveLessonSession('a', key, saved);
  assert.equal(values.get(key.previous), JSON.stringify(saved));
  assert.equal(values.has(key.current), false);
});

test('an earlier conflict leaves a later draft and hint open until the learner finishes the queue', () => {
  storage();
  const chapter = {...single, exercises: fixture.exercises.slice(0, 2)};
  const {learning, sent, publish} = driver(chapter);
  const flow = openLesson(chapter, learning);
  feedback(flow.render()).onAction();
  edit(flow.render(), 'aici');
  feedback(flow.render()).onAction();
  const rejected = sent.at(-1)!;
  publish({pending: true});
  feedback(flow.render()).onAction();
  edit(flow.render(), 'gar');
  press(flow.render(), 'Подсказка');
  publish({omit: [rejected.id]});
  learning.conflicts = [{event: rejected, reason: 'Ответ отклонён сервером'}];

  const editing = flow.render();
  assert.equal(stepKey(editing), chapter.exercises[1].id);
  assert.equal(fieldValue(editing), 'gar');
  assert.ok(find(editing, node => node.props.className === 'rl-lesson-hint'));
  assert.deepEqual(find(editing, node => Boolean(node.props.feedback)).props.steps, ['done', 'pending', 'current']);

  edit(editing, 'gară');
  feedback(flow.render()).onAction();
  publish({omit: [rejected.id]});
  feedback(flow.render()).onAction();
  const revisit = flow.render();
  assert.equal(stepKey(revisit), chapter.exercises[0].id);
  assert.equal(fieldValue(revisit), 'aici');
  assert.ok(find(revisit, node => node.props.children === 'Этот ответ не сохранился на сервере — ответьте ещё раз'));
  flow.unmount();
});

test('retrying a rejected read restores the practice draft after the theory clamp', () => {
  storage();
  const {learning, sent, publish} = driver(single);
  let flow = openLesson(single, learning);
  feedback(flow.render()).onAction();
  publish({pending: true});
  edit(flow.render(), 'learner draft');
  press(flow.render(), 'Подсказка');
  const read = sent.find(event => event.payload.action === 'read')!;
  publish({omit: [read.id]});
  learning.conflicts = [{event: read, reason: 'Отклонено'}];
  flow.unmount();

  flow = openLesson(single, learning);
  assert.equal(stepKey(flow.render()), single.id + ':section:0');
  feedback(flow.render()).onAction();
  const practice = flow.render();
  assert.equal(fieldValue(practice), 'learner draft');
  const helps = sent.filter(event => event.payload.action === 'help').length;
  press(practice, 'Подсказка');
  find(flow.render(), node => node.props.className === 'rl-lesson-hint');
  assert.equal(sent.filter(event => event.payload.action === 'help').length, helps);
  assert.equal(sent.filter(event => event.payload.action === 'read').length, 2);
  flow.unmount();
});

test('closing a finished run keeps a queued final answer and a lost write can be retried on reopen', async () => {
  const values = storage();
  const {learning, sent, publish} = driver(single);
  const onClose = test.mock.fn();
  let flow = openLesson(single, learning, onClose);
  feedback(flow.render()).onAction();
  edit(flow.render(), 'aici');
  feedback(flow.render()).onAction();
  const attempt = sent.at(-1)!;
  publish({pending: true});
  learning.pendingEventIds = new Set([attempt.id]);
  feedback(flow.render()).onAction();
  const optimisticSummary = flow.render();
  assert.equal(stepKey(optimisticSummary), 'summary');
  assert.ok(find(optimisticSummary, node => node.props.children === restartLabel));
  feedback(optimisticSummary).onAction();
  assert.equal(onClose.mock.callCount(), 1);
  const key = lessonStorageKey(learning.accountScope, single.id, bundleFor(single));
  const saved = readLessonSession(learning.accountScope, key, buildLessonSteps(single, []), single.id);
  assert.equal(saved?.receipts[single.exercises[0].id], attempt.id);
  assert.equal(saved?.drafts[single.exercises[0].id]?.answer, 'aici');
  flow.unmount();

  publish({omit: [attempt.id]});
  learning.pendingEventIds = new Set();
  flow = openLesson(single, learning);
  const waiting = flow.render();
  assert.equal(stepKey(waiting), 'summary');
  await Promise.resolve();
  const revisit = flow.render();
  assert.equal(stepKey(revisit), single.exercises[0].id);
  const summary = find(waiting, node => Boolean(node.props.results));
  const html = renderToStaticMarkup((summary.type as (props: Node['props']) => ReactNode)(summary.props));
  assert.match(html, /Ждут подтверждения <b>1<\/b>/);
  assert.equal(fieldValue(revisit), 'aici');
  assert.equal(feedback(revisit).actionLabel, 'Проверить');
  flow.unmount();
  flow = openLesson(single, learning);
  assert.equal(stepKey(flow.render()), single.exercises[0].id);
  assert.equal(sent.filter(event => event.payload.action === 'attempt').length, 1);
  feedback(flow.render()).onAction();
  assert.equal(sent.at(-1)?.payload.answer, 'aici');
  assert.equal(sent.at(-1)?.payload.assisted, true);
  assert.notEqual(sent.at(-1)?.id, attempt.id);
  publish({omit: [attempt.id]});
  feedback(flow.render()).onAction();
  const confirmedSummary = flow.render();
  assert.equal(stepKey(confirmedSummary), 'summary');
  assert.equal(descendants(confirmedSummary).some(node => node.props.children === restartLabel), false);
  feedback(confirmedSummary).onAction();
  assert.equal(values.has(key), false);
  flow.unmount();
});

test('a shown ă correction survives a held IndexedDB write, reload, failed lookup and restart', async () => {
  storage();
  const source = deepChapters.find(chapter => chapter.id === 'G.A0.02')!;
  const exercise = playable(source.exercises.find(exercise => exercise.id === 'G.A0.02.practice.01')!);
  const chapter = {...source, sections: source.sections.slice(0, 1), exercises: [exercise]};
  const {catalog, transport} = lessonJournal(chapter);
  const queue = {pending: [], conflicts: []};
  const heldWrite = Promise.withResolvers<boolean>();
  const writeStarted = Promise.withResolvers<void>();
  const cache: LearningCache = {
    read: async () => ({...queue, base: null}), readQueue: async () => queue, readReceipts: async () => [],
    update: async ({add}) => {
      if (add?.some(event => event.payload.action === 'attempt')) {
        writeStarted.resolve();
        return heldWrite.promise;
      }
      return true;
    },
  };
  const first = createLearningSyncV2({...transport, save: (events, revision) => {
    if (events.some(event => event.payload.action === 'attempt')) {
      // The old tab leaves before its attempt can reach the server.
      throw Object.assign(new Error('Tab closed'), {status: 401});
    }
    return transport.save(events, revision);
  }}, catalog, () => cache);
  await first.initialize();
  const learning = {...driver(chapter).learning, ...first, ...first.getState()};
  let flow = openLesson(chapter, learning);
  try {
    feedback(flow.render()).onAction();
    await first.retry();
    Object.assign(learning, first.getState());
    edit(flow.render(), 'x');
    feedback(flow.render()).onAction();
    await writeStarted.promise;
    Object.assign(learning, first.getState());
    const shown = feedback(flow.render());
    assert.equal(shown.state, 'bad');
    assert.match(renderToStaticMarkup(shown.body), /ă/);
    flow.unmount();

    const receipts = test.mock.fn(async () => { throw new Error('Receipt lookup failed'); });
    const second = createLearningSyncV2({...transport, receipts}, catalog, () => cache);
    await second.initialize();
    Object.assign(learning, second, second.getState());
    flow = openLesson(chapter, learning);
    assert.equal(feedback(flow.render()).actionLabel, 'Ожидает подтверждения');
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(receipts.mock.callCount(), 1);
    const failed = flow.render();
    assert.equal(feedback(failed).actionLabel, 'Проверить снова');
    Object.assign(window, {confirm: () => true});
    press(failed, restartLabel);
    feedback(flow.render()).onAction();
    edit(flow.render(), 'ă');
    feedback(flow.render()).onAction();
    // Let the new tab finish writing. The first tab's request still cannot reach the journal.
    heldWrite.resolve(true);
    await second.retry();
    const key = lessonStorageKey(learning.accountScope, chapter.id, bundleFor(chapter));
    const checkpoint = readLessonSession(learning.accountScope, key, buildLessonSteps(chapter, []), chapter.id);
    assert.ok(checkpoint?.receipts[exercise.id]);
    const [stored] = await transport.receipts([checkpoint.receipts[exercise.id]]);
    assert.equal(stored.payload.status, 'correct');
    assert.equal(stored.payload.novel, true);
    assert.equal(stored.payload.assisted, true);
  } finally {
    heldWrite.resolve(false);
    await first.retry();
    flow.unmount();
  }
});

test('exposure survives reload, malformed checkpoints and content-hash changes', async t => {
  for (const reset of ['reload', 'malformed checkpoint', 'content edit']) {
    await t.test(reset, async () => {
      const values = storage();
      const before = {...single, exercises: [{...single.exercises[0], translation: 'Авторский перевод'}]};
      const {learning, publish, sent, raw} = driver(before);
      let flow = openLesson(before, learning);
      feedback(flow.render()).onAction();
      await loadLessonLanguage();
      await Promise.resolve();
      press(flow.render(), reset === 'content edit' ? 'Перевод' : 'Подсказка');
      flow.unmount();
      const key = lessonStorageKey(learning.accountScope, before.id, bundleFor(before));
      const chapter = reset === 'content edit' ? {...before, summary: 'Новая редакция'} : before;
      if (reset === 'malformed checkpoint') values.set(key, '{');

      // No help event made it to the journal. Make the persisted marker the only evidence of exposure.
      publish({omit: sent.filter(event => event.payload.action === 'help').map(event => event.id)});
      if (reset === 'reload') {
        const checkpoint = JSON.parse(values.get(key)!);
        checkpoint.drafts = {};
        values.set(key, JSON.stringify(checkpoint));
      }
      flow = openLesson(chapter, learning);
      if (reset !== 'reload') feedback(flow.render()).onAction();
      edit(flow.render(), 'aici');
      feedback(flow.render()).onAction();
      assert.equal(sent.at(-1)?.payload.action, 'attempt');
      assert.equal(raw.at(-1)?.assisted, true);
      flow.unmount();
    });
  }
});

test('same tab repeat counts only help in this run after restoring the summary', () => {
  storage();
  const {learning, publish, sent} = driver(single);
  const scope = learning.accountScope;
  const exposure = lessonExposureKey(scope, single.id);
  const steps = buildLessonSteps(single, []);
  for (const [run, hint] of [false, false, true, false].entries()) {
    if (run) assert.ok(readLessonExposure(scope, exposure, steps).has(single.exercises[0].id));
    if (run === 3) assert.ok(learning.snapshot.study.some(event => event.action === 'help'));
    const flow = openLesson(single, learning);
    feedback(flow.render()).onAction();
    if (hint) press(flow.render(), 'Подсказка');
    edit(flow.render(), 'aici');
    feedback(flow.render()).onAction();
    const attempt = sent.at(-1)!;
    assert.equal(attempt.payload.assisted, run > 0);
    publish();
    feedback(flow.render()).onAction();
    const expected = {firstRight: hint ? 0 : 1, total: 1, pending: 0};
    assert.deepEqual(find(flow.render(), node => Boolean(node.props.results)).props.results, expected);
    flow.unmount();
    const restored = openLesson(single, learning);
    const summary = restored.render();
    assert.deepEqual(find(summary, node => Boolean(node.props.results)).props.results, expected);
    (find(summary, node => typeof node.props.onClose === 'function').props.onClose as () => void)();
    restored.unmount();
  }
});

test('the exposure decoder keeps only distinct current exercise IDs from bounded storage', () => {
  const values = storage();
  const {learning: {accountScope}} = driver(single);
  const id = single.exercises[0].id;
  const key = lessonExposureKey(accountScope, single.id);
  const steps = buildLessonSteps(single, []);
  values.set(key, JSON.stringify([1, null, {}, [id], id + ':repair', 'other.exercise', id, id]));
  assert.deepEqual([...readLessonExposure(accountScope, key, steps)], [id]);
  for (const invalid of ['{', JSON.stringify({[id]: true}), JSON.stringify([id, 'x'.repeat(32_001)])]) {
    values.set(key, invalid);
    assert.equal(readLessonExposure(accountScope, key, steps).size, 0);
  }
});

test('a summary retains a cross-tab queued answer until its server grade is confirmed', async () => {
  const values = storage();
  const {learning: initial, sent, publish} = driver(single);
  const original = openLesson(single, initial);
  feedback(original.render()).onAction();
  edit(original.render(), 'aici');
  feedback(original.render()).onAction();
  publish();
  feedback(original.render()).onAction();
  const attempt = sent.at(-1)!;
  original.unmount();

  const {catalog, transport} = lessonJournal(single);
  const initialEvents = sent.filter(event => event.id !== attempt.id);
  await transport.save(initialEvents, 0);
  const saving = Promise.withResolvers<void>();
  const finishSave = Promise.withResolvers<void>();
  const shared: LearningEvent[] = [];
  const cache: LearningCache = {
    read: async () => ({pending: [], conflicts: [], base: null}),
    readQueue: async () => ({pending: [...shared], conflicts: []}),
    readReceipts: async () => [],
    update: async ({remove}) => {
      if (remove?.includes(attempt.id)) shared.length = 0;
      return true;
    },
  };
  const sync = createLearningSyncV2({...transport, save: async (events, revision) => {
    saving.resolve();
    await finishSave.promise;
    return transport.save(events, revision);
  }}, catalog, () => cache);
  await sync.initialize();
  const other = sync.send('study', {chapterId: single.id, action: 'view'});
  await saving.promise;
  const learning = {...initial, ...sync, ...sync.getState()};
  const key = lessonStorageKey(learning.accountScope, single.id, bundleFor(single));
  const steps = buildLessonSteps(single, []);
  let reopened = openLesson(single, learning);
  try {
    assert.deepEqual(learning.pendingEventIds, new Set([other.id]));
    assert.deepEqual(await transport.receipts([attempt.id]), []);
    shared.push(attempt);

    assert.equal(stepKey(reopened.render()), 'summary');
    await new Promise(resolve => setImmediate(resolve));
    const queued = reopened.render();
    assert.deepEqual(find(queued, node => Boolean(node.props.results)).props.results, {firstRight: 0, total: 0, pending: 0});
    assert.deepEqual(find(queued, node => Boolean(node.props.results)).props.waiting, 1);
    assert.deepEqual(find(queued, node => typeof node.props.stepKey === 'string').props.steps, ['done', 'ok']);
    feedback(queued).onAction();
    assert.equal(readLessonSession(learning.accountScope, key, steps, single.id)?.receipts[single.exercises[0].id], attempt.id);
    assert.ok(values.has(key));
    reopened.unmount();

    // Another tab settles the same ID with a different grade in the journal.
    await transport.save([{...attempt, payload: {...attempt.payload, assisted: true}}], initialEvents.length);
    reopened = openLesson(single, learning);
    reopened.render();
    await new Promise(resolve => setImmediate(resolve));
    const confirmed = reopened.render();
    assert.deepEqual(find(confirmed, node => Boolean(node.props.results)).props.results, {firstRight: 0, total: 1, pending: 0});
    feedback(confirmed).onAction();
    assert.equal(values.has(key), false);
  } finally {
    finishSave.resolve();
    await sync.retry();
    reopened.unmount();
  }
});

test('a persistent attempt lookup failure can be cleared by restarting the lesson', async t => {
  for (const fromSummary of [false, true]) {
    await t.test(fromSummary ? 'from the summary' : 'from the exercise', async () => {
      const values = storage();
      const {learning, sent, publish} = driver(single);
      const onClose = test.mock.fn();
      const flow = openLesson(single, learning, onClose);
      feedback(flow.render()).onAction();
      edit(flow.render(), 'aici');
      feedback(flow.render()).onAction();
      const attempt = sent.at(-1)!;
      if (fromSummary) {
        publish({pending: true});
        feedback(flow.render()).onAction();
      }

      const receipts = test.mock.fn(async () => { throw new Error('offline'); });
      learning.lookupReceipts = receipts;
      publish({omit: [attempt.id]});
      flow.render();
      await Promise.resolve();
      const failed = flow.render();
      const retryLookup = fromSummary ? find(failed, node => typeof node.props.retryLookup === 'function').props.retryLookup
        : feedback(failed).onAction;
      (retryLookup as () => void)();
      flow.render();
      await Promise.resolve();
      const failedAgain = flow.render();
      assert.equal(receipts.mock.callCount(), 2);

      const before = [...sent];
      const saved = Array.from(values);
      const snapshot = learning.snapshot;
      const confirm = test.mock.fn<(message: string) => boolean>(() => false);
      Object.assign(window, {confirm});
      press(failedAgain, restartLabel);
      assert.deepEqual(Array.from(values), saved);
      assert.equal(stepKey(flow.render()), fromSummary ? 'summary' : single.exercises[0].id);
      assert.match(confirm.mock.calls[0].arguments[0], /сохранённые в журнале, останутся там/);
      assert.match(confirm.mock.calls[0].arguments[0], /Неподтверждённые ответы и вопросы/);

      Object.assign(window, {confirm: () => true});
      press(flow.render(), restartLabel);
      const fresh = flow.render();
      assert.equal(stepKey(fresh), single.id + ':section:0');
      assert.equal(values.has(lessonStorageKey(learning.accountScope, single.id, bundleFor(single))), false);
      assert.equal(onClose.mock.callCount(), 0);
      assert.deepEqual(sent, before);
      assert.equal(learning.snapshot, snapshot);
      feedback(fresh).onAction();
      assert.equal(stepKey(flow.render()), single.exercises[0].id);
      assert.equal(fieldValue(flow.render()), '');
      flow.unmount();
    });
  }
});

test('a grade corrected to incorrect after optimistic advance adds the required repair', () => {
  storage();
  const {learning, sent, publish} = driver(single);
  const flow = openLesson(single, learning);
  feedback(flow.render()).onAction();
  edit(flow.render(), 'aici');
  feedback(flow.render()).onAction();
  const attempt = sent.at(-1)!;
  publish({pending: true});
  feedback(flow.render()).onAction();
  assert.equal(stepKey(flow.render()), 'summary');

  publish({replacements: [{...attempt, payload: {...attempt.payload, status: 'incorrect'}}]});
  const repair = flow.render();
  assert.equal(stepKey(repair), single.exercises[0].id + ':repair');
  edit(repair, 'aici');
  feedback(flow.render()).onAction();
  publish({replacements: [{...attempt, payload: {...attempt.payload, status: 'incorrect'}}]});
  feedback(flow.render()).onAction();
  assert.deepEqual(find(flow.render(), node => Boolean(node.props.results)).props.results,
    {firstRight: 0, total: 1, pending: 0});
  flow.unmount();
});

test('a fresh snapshot retries a failed receipt lookup with the same sync status', async () => {
  storage();
  const {learning, sent, publish} = driver(single);
  const flow = openLesson(single, learning);
  feedback(flow.render()).onAction();
  edit(flow.render(), 'aici');
  feedback(flow.render()).onAction();
  const attempt = sent.at(-1)!;
  let calls = 0;
  learning.lookupReceipts = async ids => {
    assert.deepEqual(ids, [attempt.id]);
    if (++calls === 1) throw new Error('Временный сбой');
    return foundReceipts([attempt]);
  };
  publish({omit: [attempt.id]});
  flow.render();
  await Promise.resolve();
  const failed = flow.render();
  publish({omit: [attempt.id]});
  flow.render();
  await Promise.resolve();
  assert.equal(calls, 2);
  assert.equal(feedback(flow.render()).state, 'ok');
  assert.equal(feedback(failed).actionLabel, 'Проверить снова');
  assert.ok(find(failed, node => node.props.children === 'Не удалось проверить ответ на сервере'));
  flow.unmount();
});

test('a v1 reopen before the server load keeps the saved receipt and never asks for a second attempt', async () => {
  storage();
  const {createLearningSync, v1LearningAdapter} = await import('../lib/course/sync.ts');
  const run = driver(single);
  let flow = openLesson(single, run.learning);
  feedback(flow.render()).onAction();
  edit(flow.render(), 'aici');
  feedback(flow.render()).onAction();
  run.publish();
  assert.equal(feedback(flow.render()).state, 'ok');
  flow.unmount();

  // The tab reopens from an older recovery copy while the first GET fails.
  const before = run.sent.filter(event => event.payload.action !== 'attempt');
  const all = [...run.sent];
  const catalog: Catalog = {studyChapters: new Map([[single.id, single]]), exercises: new Map(), lessonIds: new Set(),
    wordIds: new Set(), missions: new Map(), lessonExercises: new Map()};
  let online = false;
  const v1 = v1LearningAdapter(createLearningSync({
    load: async () => { if (!online) throw new Error('offline'); return all; },
    save: async () => all,
  }, catalog, {read: () => ({confirmed: before, pending: [], conflicts: []}), write() {}}));
  await v1.initialize();
  assert.equal(v1.getState().status, 'error');
  assert.equal(v1.getState().hasPending, false);
  let lookups = 0;
  const adopt = () => Object.assign(run.learning, v1.getState());
  adopt();
  run.learning.lookupReceipts = async ids => { lookups++; return v1.lookupReceipts(ids); };
  run.learning.retry = v1.retry;

  flow = openLesson(single, run.learning);
  flow.render();
  await new Promise(resolve => setTimeout(resolve, 0));
  const offline = flow.render();
  assert.equal(feedback(offline).actionLabel, 'Проверить снова');
  assert.ok(find(offline, node => node.props.children === 'Не удалось проверить ответ на сервере'));

  // The lesson's own «Проверить снова» reloads v1 history; no other action is needed.
  online = true;
  feedback(offline).onAction();
  for (let tick = 0; tick < 10 && v1.getState().status !== 'saved'; tick++) await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(v1.getState().status, 'saved');
  adopt();
  flow.render();
  await Promise.resolve();
  assert.equal(feedback(flow.render()).state, 'ok');
  assert.equal(run.sent.filter(event => event.payload.action === 'attempt').length, 1);
  assert.ok(lookups >= 1);
  flow.unmount();
});

test('a retry after a rejected or lost attempt is assisted, because its feedback was already shown', async () => {
  for (const loss of ['conflict', 'absent'] as const) {
    storage();
    const run = driver(single);
    const flow = openLesson(single, run.learning);
    feedback(flow.render()).onAction();
    edit(flow.render(), 'nu');
    feedback(flow.render()).onAction();
    const first = run.sent.at(-1)!;
    run.publish({pending: true});
    assert.equal(feedback(flow.render()).state, 'bad');
    if (loss === 'conflict') run.learning.conflicts = [{event: first, reason: 'Отклонено'}];
    run.publish({omit: [first.id]});
    flow.render();
    await Promise.resolve();
    assert.equal(feedback(flow.render()).actionLabel, 'Проверить', loss);
    edit(flow.render(), 'aici');
    feedback(flow.render()).onAction();
    const retry = run.sent.at(-1)!;
    assert.notEqual(retry.id, first.id);
    assert.equal(retry.payload.action, 'attempt');
    assert.equal(retry.payload.assisted, true, loss);
    flow.unmount();
  }
});

test('a later conflict on a confirmed step without a draft still makes the retry assisted', () => {
  storage();
  const run = driver(single);
  const flow = openLesson(single, run.learning);
  feedback(flow.render()).onAction();
  edit(flow.render(), 'nu');
  feedback(flow.render()).onAction();
  const first = run.sent.at(-1)!;
  run.publish();
  assert.equal(feedback(flow.render()).state, 'bad');
  run.learning.conflicts = [{event: first, reason: 'Отклонено'}];
  run.publish({omit: [first.id]});
  assert.equal(feedback(flow.render()).actionLabel, 'Проверить');
  assert.equal(fieldValue(flow.render()), 'nu');
  edit(flow.render(), 'aici');
  feedback(flow.render()).onAction();
  assert.equal(run.sent.at(-1)!.payload.assisted, true);
  flow.unmount();
});

test('a confirmed word-bank answer keeps its full spelling, or is shown as text when the tokens cannot spell it', () => {
  storage();
  const chapter = {...single, exercises: [{...single.exercises[0], answers: ['la mare'], tokens: ['la', 'la mare', 'Ana']}]};
  const run = driver(chapter);
  const flow = openLesson(chapter, run.learning);
  feedback(flow.render()).onAction();
  const bank = () => find(flow.render(), node => Array.isArray(node.props.selectedIndices));
  const tokens = bank().props.tokens as string[];
  (bank().props.onChange as (indices: number[]) => void)([tokens.indexOf('la mare')]);
  feedback(flow.render()).onAction();
  run.publish();
  assert.deepEqual((bank().props.selectedIndices as number[]).map(index => tokens[index]), ['la mare']);
  const attempt = run.sent.at(-1)!;
  run.publish({replacements: [{...attempt, payload: {...attempt.payload, answer: 'Ana pleacă'}}]});
  assert.deepEqual(bank().props.selectedIndices, []);
  assert.ok(find(flow.render(), node => node.props.className === 'rl-lesson-answer-verbatim' && node.props.children === 'Ana pleacă'));
  flow.unmount();
});

test('a round retry reloads history before looking up its receipts again', async () => {
  const {useRoundReceipts} = await import('../app/components/useRoundReceipts.ts');
  const raw = JSON.stringify({startedAt: Date.now(), eventIds: ['card-1']});
  Object.defineProperty(globalThis, 'sessionStorage', {configurable: true, value: {getItem: () => raw}});
  const order: string[] = [];
  let finishReload = () => {};
  const props = {
    receipts: async (ids: string[]) => { order.push('lookup ' + ids.join()); return []; },
    reload: () => new Promise<void>(resolve => { order.push('reload'); finishReload = resolve; }),
  };
  const Probe = (p: typeof props) => useRoundReceipts('round', 'eventIds', 60_000, 24, p.receipts, p.reload);
  const hook = mount();
  const settle = async () => { hook.commit(); await new Promise(resolve => setTimeout(resolve, 0)); };
  const first = hook.render(Probe, props);
  await settle();
  const retried = first.retry();
  // While history reloads, the round does not look its receipts up again.
  hook.render(Probe, props);
  await settle();
  assert.deepEqual(order, ['lookup card-1', 'reload']);
  finishReload();
  await retried;
  hook.render(Probe, props);
  await settle();
  assert.deepEqual(order, ['lookup card-1', 'reload', 'lookup card-1']);
  hook.unmount();
  Reflect.deleteProperty(globalThis, 'sessionStorage');
});

test('a confirmed word-bank answer stays visible in its tokens', () => {
  storage();
  const chapter = {...single, exercises: [{...single.exercises[0], answers: ['Ana vine'], tokens: ['Ana', 'vine']}]};
  const run = driver(chapter);
  const flow = openLesson(chapter, run.learning);
  feedback(flow.render()).onAction();
  const bank = () => find(flow.render(), node => Array.isArray(node.props.selectedIndices));
  const tokens = bank().props.tokens as string[];
  (bank().props.onChange as (indices: number[]) => void)(['Ana', 'vine'].map(word => tokens.indexOf(word)));
  feedback(flow.render()).onAction();
  run.publish({pending: true});
  assert.equal((bank().props.selectedIndices as number[]).length, 2);
  run.publish();
  assert.equal(feedback(flow.render()).state, 'ok');
  assert.deepEqual((bank().props.selectedIndices as number[]).map(index => tokens[index]), ['Ana', 'vine']);
  flow.unmount();
});

test('retrying a lookup on the waiting step sends no attempts', async () => {
  storage();
  const {learning, sent, publish} = driver(single);
  const flow = openLesson(single, learning);
  feedback(flow.render()).onAction();
  edit(flow.render(), 'aici');
  feedback(flow.render()).onAction();
  const attempt = sent.at(-1)!;
  const requested: string[][] = [];
  learning.lookupReceipts = async ids => {
    requested.push(ids);
    if (requested.length === 1) throw new Error('Временный сбой');
    return foundReceipts([attempt]);
  };
  publish({omit: [attempt.id]});
  flow.render();
  await Promise.resolve();
  const retry = feedback(flow.render());
  assert.equal(retry.actionLabel, 'Проверить снова');
  retry.onAction();
  assert.equal(feedback(flow.render()).actionLabel, 'Ожидает подтверждения');
  await Promise.resolve();
  assert.equal(feedback(flow.render()).state, 'ok');
  assert.deepEqual(requested, [[attempt.id], [attempt.id]]);
  assert.deepEqual(sent.filter(event => event.payload.action === 'attempt'), [attempt]);
  flow.unmount();
});

test('a reached repair keeps its draft and place after a corrected base grade and reopen', () => {
  storage();
  const {learning, sent, publish} = driver(single);
  let flow = openLesson(single, learning);
  feedback(flow.render()).onAction();
  edit(flow.render(), 'greșit');
  feedback(flow.render()).onAction();
  const attempt = sent.at(-1)!;
  publish({pending: true});
  feedback(flow.render()).onAction();
  const id = single.exercises[0].id + ':repair';
  assert.equal(stepKey(flow.render()), id);
  edit(flow.render(), 'draft for repair');
  publish({replacements: [{...attempt, payload: {...attempt.payload, status: 'correct'}}]});
  assert.equal(stepKey(flow.render()), id);
  flow.unmount();
  flow = openLesson(single, learning);
  assert.equal(stepKey(flow.render()), id);
  assert.equal(fieldValue(flow.render()), 'draft for repair');
  flow.unmount();
});

test('revisits follow base order and then repair order', () => {
  storage();
  const chapter = {...single, exercises: fixture.exercises.slice(0, 2)};
  const {learning, sent, publish} = driver(chapter);
  const flow = openLesson(chapter, learning);
  const [a, b] = chapter.exercises.map(exercise => exercise.id);
  const order = [a, b, a + ':repair', b + ':repair'];
  feedback(flow.render()).onAction();
  const submit = (id: string, value: string) => {
    const tree = flow.render();
    assert.equal(stepKey(tree), id);
    edit(tree, value);
    feedback(flow.render()).onAction();
    return sent.at(-1)!;
  };
  const attempts = order.map(id => {
    const attempt = submit(id, 'greșit');
    publish({pending: true});
    feedback(flow.render()).onAction();
    return attempt;
  });
  assert.equal(stepKey(flow.render()), 'summary');
  const omit = attempts.map(event => event.id);
  publish({omit});
  learning.conflicts = attempts.toReversed().map(event => ({event, reason: 'Отклонено'}));
  for (const id of order) {
    submit(id, id.startsWith(a) ? 'aici' : 'gară');
    publish({omit});
    feedback(flow.render()).onAction();
  }
  assert.equal(stepKey(flow.render()), 'summary');
  flow.unmount();
});

test('an old single-draft checkpoint migrates to the matching step with its help flags', () => {
  const values = storage();
  const {learning} = driver(single);
  const key = lessonStorageKey(learning.accountScope, single.id, bundleFor(single));
  const draft = {answer: 'aici', selected: [], hint: true, languageHelp: true, retryAssisted: true};
  values.set(key, JSON.stringify({index: 1, draft, receipts: {}, repairIds: []}));
  assert.deepEqual(readLessonSession(learning.accountScope, key, buildLessonSteps(single, []), single.id), {
    index: 1, drafts: {[single.exercises[0].id]: draft}, receipts: {}, repairIds: [],
  });
});

test('a late repair stays unreached while a base step is being revisited', () => {
  storage();
  const chapter = {...single, exercises: fixture.exercises.slice(0, 2)};
  const {learning, sent, publish} = driver(chapter);
  const flow = openLesson(chapter, learning);
  feedback(flow.render()).onAction();
  const [first, second] = chapter.exercises.map(exercise => {
    edit(flow.render(), exercise.answers[0]);
    feedback(flow.render()).onAction();
    const attempt = sent.at(-1)!;
    publish({pending: true});
    feedback(flow.render()).onAction();
    return attempt;
  });
  assert.equal(stepKey(flow.render()), 'summary');
  learning.conflicts = [{event: first, reason: 'Отклонено'}];
  const omit = [first.id];
  publish({omit, replacements: [{...second, payload: {...second.payload, status: 'incorrect'}}]});
  const revisit = flow.render();
  assert.equal(stepKey(revisit), chapter.exercises[0].id);
  assert.equal((find(revisit, node => Boolean(node.props.feedback)).props.steps as string[]).length, 4);
  publish({omit});
  assert.equal((find(flow.render(), node => Boolean(node.props.feedback)).props.steps as string[]).length, 3);
  feedback(flow.render()).onAction();
  publish({omit});
  feedback(flow.render()).onAction();
  assert.equal(stepKey(flow.render()), 'summary');
  flow.unmount();
});

test('opening on the first card survives an effect replay and reopen, and reading matches the legacy chapter', async () => {
  const values = storage();
  const {learning, sent, publish} = driver(single);
  let flow = openLesson(single, learning);
  flow.render();
  flow.replayEffects();
  assert.deepEqual(sent.map(event => event.payload.action), ['view']);
  assert.deepEqual(JSON.parse(values.get(lessonStorageKey(learning.accountScope, single.id, bundleFor(single)))!), {
    index: 0, drafts: {}, receipts: {}, repairIds: [],
  });
  publish();
  flow.unmount();
  flow = openLesson(single, learning);
  const acknowledge = feedback(flow.render()).onAction;
  acknowledge();
  acknowledge();
  flow.replayEffects();
  publish();
  assert.deepEqual(sent.map(event => event.payload.action), ['view', 'read']);
  const read = sent.at(-1)!;
  flow.unmount();

  const alreadyRead = driver(single, [read]);
  const legacy = driver(original, [read]);
  const legacyRenderer = mount();
  const textbook = legacyRenderer.render(DeepChapterView, {id: original.id + '~study', learning: legacy.learning, navigate});
  legacyRenderer.commit();
  assert.ok(await (find(textbook, node => typeof node.props.onMarkRead === 'function').props.onMarkRead as () => Promise<boolean>)());
  const revisit = openLesson(single, alreadyRead.learning);
  feedback(revisit.render()).onAction();
  assert.deepEqual(alreadyRead.raw, legacy.raw);
  assert.deepEqual(alreadyRead.raw.map(payload => payload.action), ['view']);
  revisit.unmount();
  legacyRenderer.unmount();
});

test('an explicit attempt conflict reopens the answer from the summary and keeps its assistance', async () => {
  storage();
  const {learning, sent, publish} = driver(single);
  let flow = openLesson(single, learning);
  feedback(flow.render()).onAction();
  flow.render();
  await loadLessonLanguage();
  await Promise.resolve();
  press(flow.render(), 'Перевод');
  edit(flow.render(), 'aici');
  feedback(flow.render()).onAction();
  const rejected = sent.at(-1)!;
  publish({pending: true});
  assert.equal(feedback(flow.render()).state, 'ok');
  feedback(flow.render()).onAction();
  assert.equal(stepKey(flow.render()), 'summary');
  publish({omit: [rejected.id]});
  learning.conflicts = [{event: rejected, reason: 'Ответ отклонён сервером'}];

  assert.equal(stepKey(flow.render()), single.exercises[0].id);
  assert.equal(feedback(flow.render()).state, 'idle');
  assert.equal(fieldValue(flow.render()), 'aici');
  assert.match(String(find(flow.render(), node => node.props.role === 'alert').props.children), /Ответ отклонён сервером/);
  const close = find(flow.render(), node => typeof node.props.onClose === 'function').props.onClose as () => void;
  close();
  flow.unmount();
  learning.conflicts = [];
  flow = openLesson(single, learning);
  assert.equal(fieldValue(flow.render()), 'aici');
  assert.ok(descendants(flow.render()).some(node => node.props.children === 'Подсказка'));
  assert.equal(sent.filter(event => event.payload.action === 'attempt').length, 1);
  feedback(flow.render()).onAction();
  assert.equal(sent.filter(event => event.payload.action === 'attempt').length, 2);
  assert.equal(sent.at(-1)?.payload.assisted, true);
  assert.notEqual(sent.at(-1)?.id, rejected.id);
  flow.unmount();
});

test('reopen without a read acknowledgement restores the last theory card', () => {
  storage();
  const chapter = {...fixture, exercises: []};
  const {learning, publish, sent} = driver(chapter);
  let flow = openLesson(chapter, learning);
  feedback(flow.render()).onAction();
  feedback(flow.render()).onAction();
  publish({omit: [sent.at(-1)!.id]});
  assert.equal(stepKey(flow.render()), 'summary');
  flow.unmount();
  flow = openLesson(chapter, learning);
  assert.equal(stepKey(flow.render()), `${chapter.id}:section:1`);
  assert.equal(feedback(flow.render()).actionLabel, 'Понятно');
  flow.unmount();
});

test('a guest restores an editable answer without writing to sessionStorage', () => {
  const values = storage();
  const chapter = {...single, summary: 'Гостевой урок'};
  const {learning, publish} = driver(chapter);
  learning.accountScope = null;
  let flow = openLesson(chapter, learning);
  feedback(flow.render()).onAction();
  publish();
  edit(flow.render(), 'aici');
  flow.unmount();
  flow = openLesson(chapter, learning);
  assert.equal(fieldValue(flow.render()), 'aici');
  assert.equal(values.size, 0);
  flow.unmount();
});

test('malformed checkpoints start a fresh run; a damaged draft alone is recovered', async t => {
  const values = storage();
  const {learning} = driver(single);
  const flow = openLesson(single, learning);
  feedback(flow.render()).onAction();
  edit(flow.render(), 'aici');
  feedback(flow.render()).onAction();
  flow.unmount();
  const steps = buildLessonSteps(single, []);
  const key = lessonStorageKey(learning.accountScope, single.id, bundleFor(single));
  const saved = JSON.parse(values.get(key)!);
  const id = single.exercises[0].id;
  assert.ok(readLessonSession(learning.accountScope, key, steps, single.id));
  const damaged = {
    'legacy skipped exercise': {receipts: {}, repairIds: [], draft: {answer: '', selected: [], hint: false, languageHelp: false},
      index: steps.length},
    'unknown repair': {...saved, repairIds: ['nonexistent']},
    'duplicate repair': {...saved, repairIds: [id, id]},
    'unknown step': {...saved, receipts: {'other.exercise': 'other-event'}},
    'bad receipt ID': {...saved, receipts: {[id]: 'space in id'}},
    'receipt object': {...saved, receipts: {[id]: {status: 'correct'}}},
    'duplicate receipt ID': {...saved, repairIds: [id], receipts: {[id]: 'same', [id + ':repair']: 'same'}},
    'persisted grade': {...saved, grade: 'correct'},
    'unknown draft step': {...saved, drafts: {'invalid': saved.drafts[id]}},
  };
  // A damaged draft is recovered on its own: the session, its receipts and position survive, and the
  // next attempt for that step counts as assisted.
  const recoverable = {
    'invalid draft indices': {...saved, drafts: {[id]: {...saved.drafts[id], selected: [1, 1]}}},
    'nonboolean assistance': {...saved, drafts: {[id]: {...saved.drafts[id], hint: 'false'}}},
  };
  for (const [name, value] of Object.entries(recoverable)) {
    await t.test(name, () => {
      values.set(key, JSON.stringify(value));
      const restored = readLessonSession(learning.accountScope, key, steps, single.id);
      assert.ok(restored);
      assert.equal(restored.index, saved.index);
      assert.deepEqual(restored.receipts, saved.receipts);
      assert.equal(restored.drafts[id]?.retryAssisted, true);
      assert.equal(restored.drafts[id]?.hint, false);
    });
  }
  for (const [name, value] of Object.entries(damaged)) {
    await t.test(name, () => {
      values.set(key, JSON.stringify(value));
      const reopened = openLesson(single, learning);
      assert.equal(readLessonSession(learning.accountScope, key, steps, single.id), undefined);
      assert.equal(stepKey(reopened.render()), `${single.id}:section:0`);
      reopened.unmount();
    });
  }
});

test('CheckRun and LessonFlow restore the same answer and distinguish pending from confirmed grades', async t => {
  for (const state of ['pending', 'confirmed', 'conflicted', 'absent'] as const) {
    await t.test(state, async () => {
      const values = storage();
      const read: LearningEvent = {id: 'history-read', at: '2026-01-01T00:00:00.000Z', type: 'study',
        payload: {action: 'read', chapterId: original.id}};
      const lesson = driver(original, [read]);
      const legacy = driver(original);
      let flow = openLesson(original, lesson.learning);
      let practice = openPractice(legacy.learning);
      const first = original.exercises[0];
      const answer = first.answers[0];
      // This fixture enters first practice after acknowledging the opening card.
      finishOpeningCard(flow.render);
      const choice = find(flow.render(), node => node.type === ChoiceOptions);
      (choice.props.onSelect as (index: number) => void)((choice.props.options as string[]).indexOf(answer));
      (find(practice.render(), node => node.props.name === first.id).props.onChange as (value: string) => void)(answer);
      const legacyForm = find(practice.render(), node => node.type === 'form');
      (legacyForm.props.onSubmit as (event: {preventDefault: () => void}) => void)({preventDefault() {}});
      practice.render();
      feedback(flow.render()).onAction();
      const key = lessonStorageKey(lesson.learning.accountScope, original.id, bundleFor(original));
      assert.equal(JSON.parse(values.get(key)!).receipts[first.id], lesson.sent.at(-1)!.id,
        'the ID is stored before the next render');
      flow.unmount();
      practice.unmount();

      for (const run of [lesson, legacy]) {
        const receipt = run.sent.at(-1)!;
        if (state === 'pending') run.publish({pending: true});
        if (state === 'confirmed') run.publish({replacements: [{...receipt, payload: {...receipt.payload, status: 'spelling'}}]});
        if (state === 'conflicted' || state === 'absent') {
          // A different journal receipt for the same answer must not surface a grade.
          run.append({...receipt, id: 'other-tab', at: new Date(Date.parse(receipt.at) + 1000).toISOString()});
          run.publish({omit: [receipt.id]});
        }
        if (state === 'conflicted') run.learning.conflicts = [{event: receipt, reason: 'Ответ отклонён сервером'}];
      }
      flow = openLesson(original, lesson.learning);
      practice = openPractice(legacy.learning);
      const initial = flow.render();
      if (state === 'absent') assert.equal(feedback(initial).actionLabel, 'Ожидает подтверждения');
      await Promise.resolve();
      const resumed = flow.render();
      const legacyTree = practice.render();
      const grade = descendants(legacyTree).find(node => node.props['data-grade']);
      assert.equal(grade?.props['data-grade'], state === 'confirmed' ? 'spelling' : undefined);
      if (state === 'absent' || state === 'conflicted') {
        press(legacyTree, 'Вернуться к ответу');
        find(practice.render(), node => node.type === 'button' && node.props.type === 'submit' && !node.props.disabled);
      }
      if (state === 'pending') find(legacyTree, node => node.props.children === 'Проверяем ответ…');
      const expected = state === 'confirmed' ? 'warn' : state === 'pending' ? 'ok' : 'idle';
      assert.equal(feedback(resumed).state, expected);
      assert.equal(feedback(resumed).actionLabel, expected === 'idle' ? 'Проверить' : 'Дальше');
      const resumedChoice = find(resumed, node => node.type === ChoiceOptions);
      assert.equal((resumedChoice.props.options as string[])[resumedChoice.props.selectedIndex as number], answer);
      if (state !== 'confirmed') {
        assert.ok(!descendants(legacyTree).some(node => node.props.name === first.id));
        if (state === 'pending') legacy.publish();
      }
      assert.equal(find(practice.render(), node => node.props.name === first.id).props.answer, answer);
      assert.equal(lesson.sent.filter(event => event.payload.action === 'attempt').length, 1);
      assert.equal(legacy.sent.length, 1);
      flow.unmount();
      practice.unmount();
    });
  }
});

test('a submitted receipt absent from an optimistic snapshot waits for sync', async () => {
  storage();
  const {learning, sent, publish} = driver(single);
  let flow = openLesson(single, learning);
  feedback(flow.render()).onAction();
  edit(flow.render(), 'aici');
  feedback(flow.render()).onAction();
  const id = sent.at(-1)!.id;
  flow.unmount();
  publish({pending: true, omit: [id]});
  flow = openLesson(single, learning);
  flow.render();
  await Promise.resolve();
  const tree = flow.render();
  assert.equal(feedback(tree).actionLabel, 'Ожидает подтверждения');
  assert.equal(fieldValue(tree), 'aici');
  feedback(tree).onAction();
  assert.equal(sent.filter(event => event.payload.action === 'attempt').length, 1);
  publish();
  assert.equal(feedback(flow.render()).state, 'ok');
  flow.unmount();
});

test('LessonFlow hides Перевод when language help is empty', async () => {
  storage();
  const chapter = deepChapters.find(chapter => chapter.id === 'G.A0.02')!;
  const exercise = playable(chapter.exercises.find(exercise => exercise.id === 'G.A0.02.practice.02')!);
  const narrowed = {...chapter, sections: chapter.sections.slice(0, 1), exercises: [exercise]};
  const {learning, sent} = driver(narrowed);
  const flow = openLesson(narrowed, learning);
  feedback(flow.render()).onAction();
  flow.render();
  await loadLessonLanguage();
  await Promise.resolve();
  const tree = flow.render();
  assert.ok(!descendants(tree).some(node => node.props.children === 'Перевод'), exercise.id);
  const choice = descendants(tree).find(node => node.type === ChoiceOptions);
  if (choice) (choice.props.onSelect as (index: number) => void)(0);
  else edit(tree, 'răspuns');
  feedback(flow.render()).onAction();
  assert.equal(sent.at(-1)?.payload.assisted, false);
  assert.ok(sent.every(event => event.payload.action !== 'help'));
  flow.unmount();
});

// Membership from 2a77045 (content/romanian-glossary.json). Keep the actual entries
// under test even when new dialogue forms are inserted anywhere in the glossary.
const stage11Words = new Set(`
  țară student mulțumesc aici cheie cafea carte masă telefon copil nou nevoie mâine an zi stradă parc pâine ceai
  măr cuvânt dimineața seara eu tu el ea noi voi ei ele sunt ești este e suntem sunteți am ai are avem aveți au
  citi citesc citești citește citim citiți nu da bună bun ziua acolo acasă o un Ana Paul Irina Dan Maria Ștefan
  România București apoi afară și în cu pe la de fără lângă iar a doi două trei cinci șase șapte toți amândoi
  alte prima primul numără arată caută scrie spune spun merge merg vine vin ia reîncepe repetă închide întreabă
  învață răspunde verifică desenează cere ară ce cei caiet caietul curs cuvântul cuvinte cuvintele litera litere
  nor numele pagină profesoara tablă geantă mărul pomi pom pâinea hotel hotelul job joc joi mere numărul sare sud
  taxi cer chitară chitara cină ciorbă creioane cărți gel gheață ghete ghid ghidul ghiocel girafă copii copiii
  copilul desenul nesilabic silabică studenți studenții transport vocală școală casă normal rar ajutor corectare
  exemple exemplele fișe fișele greșeală pronunțare reluare scriere scrierea sens încercare
`.trim().split(/\s+/u));
// Older definitions did not yet distinguish infinitives or the cash desk.
const earlierMeanings = new Map([
  ['scrie', {ru: 'пишет; пиши', note: '3-е лицо единственного числа настоящего времени; в инструкции Scrie! — Пиши!'}],
  ['merge', {ru: 'идёт; едет', note: '3-е лицо единственного числа настоящего времени: el/ea merge.'}],
  ['casă', {ru: 'дом', note: 'Существительное женского рода: o casă / două case.'}],
]);
const stage11Glossary = romanianGlossary.filter(entry => stage11Words.has(entry.word))
  .map(entry => ({...entry, ...earlierMeanings.get(entry.word)}));

test('the pre-phrase glossary still reproduces the Stage 11 practice snapshot, including retired prompts', () => {
  const phraseIds = new Set(deepChapters.filter(chapter => chapter.profile === 'phrase').map(chapter => chapter.id));
  assert.equal(phraseIds.size, 12);
  assert.equal(stage11Glossary.length, 181);
  assert.deepEqual(new Set(stage11Glossary.map(entry => entry.word)), stage11Words);
  // Both sources add matches even in older chapters. Reconstruct the old
  // vocabulary for this snapshot only, then exercise the full index below.
  const addedBatches = new Set(['A1-05', 'A1-06', 'A2-07', 'A2-08', 'B1-09', 'B1-10'].map(id => 'content/lexicon/' + id + '.json'));
  const previous = createGlossaryMatcher(stage11Glossary, {
    words: languageIndex.words.filter(entry => !addedBatches.has(entry.source)),
    phrases: languageIndex.phrases.filter(entry => !addedBatches.has(entry.source) &&
      entry.source !== 'content/lexicon/phrases/A0.json' && !phraseIds.has(entry.scope ?? '')),
  }, segments => segments); // This edition did not yet have phrase-specific readings.
  const legacyOutput = [];
  let authored = 0;
  let empty = 0;
  for (const {id: chapterId, exercises} of deepChapters) {
    // A1 prompts are being rewritten. The live matcher parity test below still covers all A1 exercises.
    if (phraseIds.has(chapterId) || chapterId.startsWith('G.A1.')) continue;
    for (const {id, mode, sinceSchedulePolicy, prompt, context, choices, translation} of exercises) {
      if (mode !== 'practice' || sinceSchedulePolicy === 5) continue;
      const texts = [prompt, context ?? '', ...choices ?? []];
      const support = previous.visibleLanguageSupport(texts, chapterId);
      if (support.phrases.length) authored++;
      if (!support.phrases.length && !support.words.length && !translation) empty++;
      legacyOutput.push([id, support, texts.map(text => previous.romanianTextSegments(text, {chapterId})),
        texts.map(text => previous.findRomanianPhraseMatches(text, chapterId))]);
    }
  }
  assert.equal(legacyOutput.length, 1874);
  assert.equal(empty, 223);
  assert.equal(authored, 587);
  assert.equal(createHash('sha256').update(JSON.stringify(legacyOutput)).digest('hex'),
    // Rules 13 reworded 30 of these tasks and corrected 15 word translations. Rules 14 reworded 6 tasks of A2–B1,
    // and «voi merge» in G.A2.11.practice.a045-voi is an authored phrase. The other output is unchanged.
    'a7f1702a4bd973422fa43b30f99ecd5b4318a44235f34b11536a6b13f3032e3b');
});

test('all practice help triggers match the glossary and the panel shows authored phrases and word notes', async () => {
  const matcher = await loadLessonLanguage();
  const beforeDialogueWords = createGlossaryMatcher(stage11Glossary, languageIndex);
  const dialogueWords = new Set(romanianGlossary.filter(entry => !stage11Words.has(entry.word)).map(entry => entry.word));
  let total = 0;
  let retired = 0;
  let originalAuthored = 0;
  let phraseChapterAuthored = 0;
  let newlyCovered = 0;
  let empty = 0;
  for (const chapter of deepChapters) {
    for (const exercise of chapter.exercises.filter(exercise => exercise.mode === 'practice')) {
      const {id, prompt, context, choices, translation} = exercise;
      const texts = [prompt, context ?? '', ...choices ?? []];
      const legacy = visibleLanguageSupport(texts, chapter.id);
      const segments = texts.map(text => romanianTextSegments(text, {chapterId: chapter.id}));
      const phrases = texts.map(text => findRomanianPhraseMatches(text, chapter.id));
      total++;
      assert.deepEqual(matcher.visibleLanguageSupport(texts, chapter.id), legacy, id);
      assert.deepEqual(texts.map(text => matcher.romanianTextSegments(text, {chapterId: chapter.id})), segments, id);
      assert.deepEqual(texts.map(text => matcher.findRomanianPhraseMatches(text, chapter.id)), phrases, id);
      const legacyMarkup = renderToStaticMarkup(createElement(ExerciseLanguageHelp, {
        texts, chapterId: chapter.id, translation, onHelp: navigate, matcher,
      }));
      const legacyOffersHelp = legacyMarkup.includes('<summary>Слова и перевод задания</summary>');
      assert.equal(legacyOffersHelp, Boolean(translation || legacy.phrases.length || legacy.words.length), id);
      if (!translation && !legacy.phrases.length) {
        const previous = beforeDialogueWords.visibleLanguageSupport(texts, chapter.id);
        if (previous.words.length) assert.ok(legacyOffersHelp, id);
        else if (legacyOffersHelp) {
          assert.ok(legacy.words.some(({entry}) => dialogueWords.has(entry.word)), id);
          newlyCovered++;
        }
      }
      if (!legacyOffersHelp) empty++;

      storage();
      const active = playable(exercise);
      if (active.id !== id) retired++;
      const narrowed = {...chapter, sections: chapter.sections.slice(0, 1), exercises: [active]};
      const run = driver(narrowed);
      const flow = openLesson(narrowed, run.learning);
      finishOpeningCard(flow.render);
      flow.render();
      await loadLessonLanguage();
      await Promise.resolve();
      const tree = flow.render();
      assert.equal(stepKey(tree), active.id, id);
      assert.equal(descendants(tree).some(node => node.props.children === 'Перевод'), legacyOffersHelp, id);
      const help = lessonLanguageHelp(exercise, chapter.id, matcher);
      const markup = help ? renderToStaticMarkup(LessonLanguageHelp({help})) : '';
      const wordList = markup.match(/aria-label="Значения слов">([\s\S]*?)<\/dl>/)?.[1] ?? '';
      const definitions = [...wordList.matchAll(/<dd>([\s\S]*?)<\/dd>/g)];
      assert.equal(definitions.length, legacy.words.length, id);
      for (const [position, {entry}] of legacy.words.entries()) {
        const note = definitions[position][1].match(/<p class="ro-lookup-note">([\s\S]*?)<\/p>/)?.[1];
        const shown = shownNote(entry.note);
        assert.equal(note, shown ? escaped(shown) : undefined, `${id} · ${legacy.words[position].surface}`);
      }
      if (legacy.phrases.length) {
        if (chapter.profile === 'phrase') phraseChapterAuthored++;
        else originalAuthored++;
      }
      if (id === 'G.A0.18.practice.10') {
        // The pharmacy rewrite replaced the only prompt that lost a phrase match since 7072179.
        const oldPrompt = 'Mă doare gâtul. Узнай, есть ли средство без рецепта.';
        assert.deepEqual(visibleLanguageSupport([oldPrompt], chapter.id).phrases,
          [{ro: 'Mă doare gâtul.', ru: 'У меня болит горло.'}], id);
        assert.match(prompt, /^Medicament pentru răceală\./u);
        assert.deepEqual(legacy.phrases, [], id);
        assert.ok(legacy.words.some(({surface}) => surface === 'răceală'), id);
      }
      if (legacyOffersHelp) {
        press(tree, 'Перевод');
        const helps = run.sent.filter(event => event.payload.action === 'help');
        assert.deepEqual(helps.map(event => event.payload.targetId), [active.id], id);
        if (exercise.audio) {
          assert.ok(!descendants(flow.render()).some(node => node.type === LessonLanguageHelp), id);
          await Promise.resolve();
        }
        const panel = find(flow.render(), node => node.type === LessonLanguageHelp);
        assert.deepEqual(panel.props.help, {...legacy, translation}, id);
        if (id === 'G.A0.01.practice.cine-citeste') {
          assert.match(markup, /Ana citește\..*Ана читает\./);
        }
      }
      flow.unmount();
    }
  }
  assert.equal(total, 2425);
  assert.equal(retired, 71);
  // A1.05.practice.15 now has a glossary entry. The simpler A1 instructions
  // introduce five phrase matches and remove two dictionary labels.
  assert.equal(empty, 238 - newlyCovered);
  assert.equal(originalAuthored, 750);
  assert.equal(phraseChapterAuthored, 46);
});

const escaped = (value: string) => renderToStaticMarkup(createElement('span', null, value)).slice(6, -7);

test('related links use the textbook destinations in their rendered URLs and click handlers', async () => {
  await checkArticleLinks('related');
});

test('every chapter drawer shows the textbook objective labels and prerequisite chapter links', async () => {
  await checkArticleLinks('objectives');
});

async function checkArticleLinks(section: 'related' | 'objectives') {
  storage();
  const chapterTitles = new Map((await loadIndex()).deep.map(({id, title}) => [id, title]));
  const click = () => ({button: 0, preventDefault() {}});
  let links = 0;
  let phraseLinks = 0;
  for (const chapter of deepChapters) {
    const expected: [string, string][] = [];
    const actual: [string, string][] = [];
    const legacy = mount().render(TextbookChapter, {
      chapter, accountScope: null, studying: false, footer: null, error: '', theoryRead: true,
      navigate: (page: string, id: string) => expected.push([page, id]), onMarkRead: async () => true,
    });
    const output = LessonArticle({
      chapter, visuals: [], sources: Object.fromEntries(chapter.sourceIds.map(id => [id, deepSources[id]])),
      chapterTitles, navigate: (page, id) => actual.push([page, id!]),
    });
    const group = section === 'related' ? 'Связанные уроки и источники' : 'Чему ты научишься';
    const textbook = find(legacy, node => node.type === 'details'
      && Children.toArray(node.props.children as ReactNode).some(child =>
        isValidElement<{children: ReactNode}>(child) && child.type === 'summary' && child.props.children === group));
    const article = descendants(output).find(node => node.type === 'section'
      && descendants(node.props.children as ReactNode).some(child => child.type === 'h4'
        && child.props.children === (section === 'related' ? 'Связанные уроки и темы' : 'Чему ты научишься')));
    const legacyLinks = descendants(textbook).filter(node => node.type === 'button' && typeof node.props.onClick === 'function');
    for (const node of legacyLinks) (node.props.onClick as () => void)();
    const anchors = descendants(article).filter(node => node.type === 'a');
    for (const node of anchors) (node.props.onClick as (event: ReturnType<typeof click>) => void)(click());
    assert.deepEqual(actual, expected, chapter.id);
    const html = article ? renderToStaticMarkup(article) : '';
    assert.deepEqual([...html.matchAll(/href="([^"]+)"/g)].map(match => match[1]),
      expected.map(([page, id]) => escaped(pageHref(page, id))), chapter.id);
    if (section === 'objectives') {
      assert.deepEqual(descendants(article).filter(node => node.type === 'li' && typeof node.props.children === 'string')
        .map(node => node.props.children), descendants(textbook).filter(node => node.type === 'li').map(node => node.props.children),
      chapter.id);
      assert.deepEqual(anchors.map(node => node.props.children), legacyLinks.map(node => node.props.children), chapter.id);
    }
    if (chapter.profile === 'phrase') {
      if (section === 'related') assert.deepEqual(actual, [['theory', chapter.legacyLessonIds[0]]], chapter.id);
      phraseLinks += expected.length;
    } else links += expected.length;
  }
  assert.equal(links, section === 'related' ? 827 : 254);
  assert.equal(phraseLinks, section === 'related' ? 12 : 0);
}
