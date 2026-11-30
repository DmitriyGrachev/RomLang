import test from 'node:test';
import assert from 'node:assert/strict';
import {
  advanceStudySession,
  parseStudySessionRoute,
  readStoredStudySession,
  reconcileStudySession,
  recordStudySessionAttempt,
  restoreStudySession,
  selectStudyMistakes,
  selectStudySessionItems,
  startStudySession,
  studySessionPreparation,
  studySessionReport,
  studySessionStep,
  studySessionStorageKey,
} from '../lib/course/study-session.ts';
import type {StudySessionState} from '../lib/course/study-session.ts';
import {DEEP_VERSION, objectiveProgress, validateStudyPayload} from '../lib/course/deep-engine.ts';
import type {DeepChapter, DeepExercise, StudyEvidence} from '../lib/course/deep-types.ts';

const now = Date.parse('2026-11-06T12:00:00.000Z');
const scopeA = 'a'.repeat(64);
const scopeB = 'b'.repeat(64);
const chapterId = 'G.A0.TEST';
const exercise = (suffix: string, kind: DeepExercise['kind'], answers: string[], mode: DeepExercise['mode'] = 'practice'): DeepExercise => ({
  id: `${chapterId}.${suffix}`, objectiveId: `${chapterId}.o1`, familyId: suffix, mode, kind,
  prompt: `Задание ${suffix}`, answers, explanation: 'Сверь форму с правилом.', hint: 'Прочитай условие.',
  ...(kind === 'choice' ? {choices: ['sunt', 'este']} : {}),
});
const chapter = {
  id: chapterId, level: 'A0', title: 'Начальная тема',
  objectives: [{id: `${chapterId}.o1`, label: 'Выбрать форму', skill: 'grammar'}],
  exercises: [exercise('edit', 'edit', ['Bună ziua!']), exercise('choice', 'choice', ['sunt']), exercise('gap', 'gap', ['ești']), exercise('explain', 'explain', []), exercise('control', 'gap', ['sunt'], 'control')],
} as DeepChapter;
const advanced = {
  ...chapter, id: 'G.B2.TEST', level: 'B2', title: 'Продвинутая тема',
  exercises: [{...exercise('advanced', 'gap', ['totuși']), id: 'G.B2.TEST.gap', objectiveId: 'G.B2.TEST.o1'},
    {...exercise('advanced-control', 'gap', ['totuși'], 'control'), id: 'G.B2.TEST.control', objectiveId: 'G.B2.TEST.o1'}],
  objectives: [{id: 'G.B2.TEST.o1', label: 'Связать доводы', skill: 'grammar'}],
} as DeepChapter;
const chapters = [chapter, advanced];
const chapterMap = new Map(chapters.map(value => [value.id, value]));
const options = {chapters, now};
const view = (id = chapterId, at = now - 1000): StudyEvidence => ({id: `view.${id}`, at: new Date(at).toISOString(), chapterId: id, chapterVersion: DEEP_VERSION, action: 'view', assisted: false, skill: 'grammar'});

function attempt(id: string, answer: string, history: StudyEvidence[], tick: number, extra: Record<string, unknown> = {}): StudyEvidence {
  const owner = chapters.find(value => value.exercises.some(item => item.id === id))!;
  const at = new Date(now + tick * 1000).toISOString();
  const payload = validateStudyPayload({chapterId: owner.id, action: 'attempt', exerciseId: id, answer, ...extra}, chapterMap, history, at);
  return {id: `attempt.${tick}.${id}`, at, ...payload} as StudyEvidence;
}

function start(history: StudyEvidence[] = [view()], source = `${chapterId}~5`): StudySessionState {
  const route = parseStudySessionRoute(source, history, chapters)!;
  return startStudySession(route, history, scopeA, {...options, id: 'round.test'})!;
}

function answerCurrent(round: StudySessionState, answer: string, history: StudyEvidence[], tick: number, assisted = false): StudySessionState {
  const step = studySessionStep(round)!;
  const evidence = attempt(step.item.exerciseId, answer, history, tick, {assisted});
  history.push(evidence);
  return recordStudySessionAttempt(round, evidence, chapters);
}

test('short chapter rounds use only practice, prefer unseen items, and gently order recognition before production', () => {
  const route = parseStudySessionRoute(`${chapterId}~5`, [], chapters)!;
  assert.deepEqual(selectStudySessionItems(route, [], chapters).map(item => item.exerciseId), [
    `${chapterId}.choice`, `${chapterId}.gap`, `${chapterId}.edit`, `${chapterId}.explain`,
  ]);
  const seen = [attempt(`${chapterId}.choice`, 'sunt', [], -2)];
  const many = {...chapter, exercises: [...chapter.exercises, exercise('extra1', 'gap', ['a']), exercise('extra2', 'gap', ['b'])]};
  const selected = selectStudySessionItems(route, seen, [many, advanced]);
  assert.equal(selected.length, 5);
  assert.ok(selected.every(item => item.chapterId === chapterId));
  assert.ok(!selected.some(item => item.exerciseId.endsWith('.choice') || item.exerciseId.endsWith('.control')));
});

test('automatic entry starts at A0 and uses a genuinely visited chapter without falling forward to unseen grammar', () => {
  assert.equal(parseStudySessionRoute(undefined, [], chapters)?.source, chapterId);
  assert.equal(parseStudySessionRoute(undefined, [view(advanced.id)], chapters)?.source, advanced.id);
  assert.equal(parseStudySessionRoute(undefined, [view('unknown')], chapters)?.source, chapterId);
  assert.equal(parseStudySessionRoute('unknown~5', [], chapters), null);
  assert.equal(parseStudySessionRoute(`${chapterId}~99`, [], chapters)?.size, 10);
  assert.equal(parseStudySessionRoute(`${chapterId}~5~extra`, [], chapters), null);
});

test('an advanced diagnostic alone never selects advanced practice for an automatic session', () => {
  const diagnostic = attempt('G.B2.TEST.control', 'totuși', [], 1);
  assert.equal(parseStudySessionRoute(undefined, [diagnostic], chapters)?.source, chapterId);
  assert.equal(parseStudySessionRoute('G.B2.TEST~5', [diagnostic], chapters)?.source, advanced.id);
});

test('reviewing an older topic does not move the automatic session away from the deliberate learning frontier', () => {
  const history = [view(advanced.id, now - 2000), view(chapterId, now - 1000)];
  assert.equal(parseStudySessionRoute(undefined, history, chapters)?.source, advanced.id);
});

test('mistake selection uses the latest current practice result, not every historical error or another chapter’s exercise', () => {
  const history = [view()];
  const fixed = attempt(`${chapterId}.choice`, 'este', history, -4);
  history.push(fixed, attempt(`${chapterId}.choice`, 'sunt', history, -3));
  history.push(attempt(`${chapterId}.gap`, 'esti', history, -2));
  history.push(attempt(`${chapterId}.edit`, 'greșit', history, -1, {chapterVersion: '2.0.0'}));
  history.push(attempt(`${chapterId}.explain`, 'Моё объяснение', history, 0));
  history.push(attempt(`${chapterId}.control`, 'este', history, 1));
  history.push({...fixed, id: 'foreign', chapterId: advanced.id, at: new Date(now + 2000).toISOString()});
  history.reverse();
  const unresolved=[{chapterId,exerciseId:`${chapterId}.control`},{chapterId,exerciseId:`${chapterId}.gap`}];
  assert.deepEqual(selectStudyMistakes(history, chapters), unresolved);
  assert.deepEqual(selectStudySessionItems(parseStudySessionRoute('mistakes~15', history, chapters)!, history, chapters), unresolved);
});

test('wrong and spelling answers return exactly once after the first pass, then the round ends with finite deferral', () => {
  const history = [view()];
  let round = start(history);
  round = answerCurrent(round, 'este', history, 1);
  assert.equal(studySessionStep(round)?.feedback?.status, 'incorrect');
  round = advanceStudySession(round, now + 1100);
  round = answerCurrent(round, 'esti', history, 2);
  round = advanceStudySession(round, now + 2100);
  round = answerCurrent(round, 'Bună ziua!', history, 3);
  round = advanceStudySession(round, now + 3100);
  round = answerCurrent(round, 'Назову форму и объясню её смысл.', history, 4);
  assert.equal(studySessionStep(round)?.feedback?.status, 'pending');
  round = advanceStudySession(round, now + 4100);
  assert.equal(round.phase, 'repair');
  assert.equal(studySessionStep(round)?.item.exerciseId, `${chapterId}.choice`);
  round = answerCurrent(round, 'sunt', history, 5);
  round = advanceStudySession(round, now + 5100);
  round = answerCurrent(round, 'esti', history, 6);
  round = advanceStudySession(round, now + 6100);
  assert.equal(round.phase, 'complete');
  assert.equal(studySessionStep(round), null);
  assert.equal(round.attempts.length, 6);
  assert.deepEqual(studySessionReport(round), {
    total: 4, answered: 4, attempts: 6, independent: 1, assisted: 0, assistedFirst: 0,
    repaired: 1, deferred: 1, pending: 1, repairRemaining: 0,
  });
  assert.strictEqual(advanceStudySession(round), round);
  assert.ok(objectiveProgress(chapter, history).every(value => !value.independent && !value.retained));
});

test('a confirmed first-pass correction keeps the answered repair attached to its exercise', () => {
  const history = [view()];
  let round = start(history);
  for (const [index, answer] of ['este', 'esti', 'Bună ziua!', 'Explicație'].entries()) {
    round = answerCurrent(round, answer, history, index + 1);
    round = advanceStudySession(round, now + (index + 1) * 1000 + 100);
  }
  round = answerCurrent(round, 'sunt', history, 5, true);
  history[1] = {...history[1], status: 'correct'};
  const reconciled = reconcileStudySession(round, history, chapters);
  const restored = restoreStudySession(JSON.stringify(round), scopeA, history, {...options, now: now + 6000});
  assert.ok(restored);
  for (const current of [reconciled, restored]) {
    assert.equal(studySessionStep(current)?.feedback?.eventId, history[5].id);
    assert.equal(studySessionStep(current)?.item.exerciseId, `${chapterId}.choice`);
    const next = advanceStudySession(current, now + 6000);
    assert.equal(studySessionStep(next)?.item.exerciseId, `${chapterId}.gap`);
    assert.equal(studySessionStep(next)?.feedback, undefined);
    assert.equal(studySessionReport(next).repairRemaining, 1);
    assert.equal(advanceStudySession(next), next);
    const resumed = restoreStudySession(JSON.stringify(next), scopeA, history, {...options, now: now + 6000});
    assert.deepEqual(resumed && studySessionStep(resumed), studySessionStep(next));
  }
});

test('validated sticky help remains separate from independent first answers and successful repairs', () => {
  const history: StudyEvidence[] = [view(), {...view(), id: 'help.choice', action: 'help', targetId: `${chapterId}.choice`, assisted: true}];
  let round = start(history);
  round = answerCurrent(round, 'sunt', history, 1);
  assert.equal(studySessionStep(round)?.feedback?.assisted, true);
  assert.equal(studySessionReport(round).independent, 0);
  assert.equal(studySessionReport(round).assisted, 1);
  assert.equal(studySessionReport(round).assistedFirst, 1);
  const saved = restoreStudySession(JSON.stringify(round), scopeA, history, {...options, now: now + 2000})!;
  assert.equal(studySessionStep(saved)?.feedback?.assisted, true);
});

test('reloading preserves submitted feedback and the next unfinished draft without counting the accepted event twice', () => {
  const history = [view()];
  let round = start(history);
  round = answerCurrent(round, 'sunt', history, 1);
  const saved = restoreStudySession(JSON.stringify(round), scopeA, history, {...options, now: now + 2000})!;
  assert.ok(saved);
  assert.equal(studySessionStep(saved)?.feedback?.answer, 'sunt');
  assert.equal(saved.acknowledged, 0);
  assert.equal(studySessionReport(saved).independent, 1);
  assert.strictEqual(recordStudySessionAttempt(saved, history.at(-1)!, chapters), saved);
  assert.equal(reconcileStudySession(saved, [...history, history.at(-1)!], chapters).attempts.length, 1);
  round = {...advanceStudySession(saved, now + 2100), draft: 'eș', hintOpen: true, helpedExerciseIds: [`${chapterId}.gap`]};
  const resumed = restoreStudySession(JSON.stringify(round), scopeA, history, {...options, now: now + 3000})!;
  assert.equal(studySessionStep(resumed)?.item.exerciseId, `${chapterId}.gap`);
  assert.equal(resumed.draft, 'eș');
  assert.equal(resumed.hintOpen, true);
  assert.equal(studySessionStep(resumed)?.feedback, undefined);
});

test('history reconciliation recovers the exact current submitted answer after a crash between send and cursor storage', () => {
  const history = [view(), attempt(`${chapterId}.choice`, 'sunt', [], -1)];
  const route = parseStudySessionRoute(`${chapterId}~5`, history, chapters)!;
  let round = startStudySession(route, history, scopeA, {...options, id: 'round.crash'})!;
  // The previously seen choice is still in this four-item chapter, but remains first by task type.
  assert.equal(studySessionStep(round)?.item.exerciseId, `${chapterId}.choice`);
  round = {...round, draft: 'sunt'};
  const baselineOnly = reconcileStudySession(round, history, chapters);
  assert.equal(baselineOnly.attempts.length, 0);
  history.push(attempt(`${chapterId}.gap`, 'ești', history, 1));
  assert.equal(reconcileStudySession(round, history, chapters).attempts.length, 0);
  history.push(attempt(`${chapterId}.choice`, 'sunt', history, 2));
  const restored = restoreStudySession(JSON.stringify(round), scopeA, history, {...options, now: now + 3000})!;
  assert.equal(restored.attempts.length, 1);
  assert.equal(studySessionStep(restored)?.feedback?.eventId, history.at(-1)!.id);
  assert.equal(restored.acknowledged, 0);
  assert.equal(reconcileStudySession(restored, history, chapters).attempts.length, 1);
});

test('a completed mistake round still restores after its selected error is repaired in history', () => {
  const history = [view(), attempt(`${chapterId}.gap`, 'esti', [], -1)];
  let round = start(history, 'mistakes~5');
  round = answerCurrent(round, 'ești', history, 1);
  round = advanceStudySession(round, now + 1100);
  assert.equal(selectStudyMistakes(history, chapters).length, 0);
  const restored = restoreStudySession(JSON.stringify(round), scopeA, history, {...options, now: now + 2000})!;
  assert.equal(restored.phase, 'complete');
  assert.equal(studySessionReport(restored).independent, 1);
});

test('storage cannot invent answers, skip feedback, bind foreign exercises, or promote a cached grade', () => {
  const history = [view()];
  let round = start(history);
  round = answerCurrent(round, 'este', history, 1);
  const restore = (raw: unknown) => restoreStudySession(JSON.stringify(raw), scopeA, history, {...options, now: now + 2000});
  assert.equal(restore({...round, attempts: [{...round.attempts[0], eventId: 'invented'}]}), null);
  assert.equal(restore({...round, acknowledged: 2}), null);
  assert.equal(restore({...round, items: [round.items[0], round.items[0]]}), null);
  assert.equal(restore({...round, items: [{chapterId, exerciseId: `${chapterId}.control`}]}), null);
  assert.equal(restore({...round, items: [{chapterId, exerciseId: 'G.B2.TEST.gap'}]}), null);
  assert.equal(restore({...round, route: {...round.route, source: 'mistakes', id: 'mistakes~5'}}), null);
  const honest = restore({...round, attempts: [{...round.attempts[0], status: 'correct', assisted: false}], phase: 'complete'})!;
  assert.equal(studySessionStep(honest)?.feedback?.status, 'incorrect');
  assert.equal(studySessionReport(honest).independent, 0);
  assert.equal(honest.phase, 'first');
});

test('stale content, old schema, expired or future timestamps, and malformed drafts cannot resume a round', () => {
  const round = start();
  const history = [view()];
  const restore = (raw: unknown, override = {}) => restoreStudySession(JSON.stringify(raw), scopeA, history, {...options, ...override});
  assert.equal(restore({...round, version: 99}), null);
  assert.equal(restore({...round, chapterVersion: '2.0.0'}), null);
  assert.equal(restore({...round, draft: 'x'.repeat(4001)}), null);
  assert.equal(restore({...round, helpedExerciseIds: ['unknown']}), null);
  assert.equal(restore(round, {now: now + 8 * 86_400_000}), null);
  assert.equal(restore({...round, createdAt: new Date(now + 120_000).toISOString()}), null);
  const changed = {...chapter, exercises: chapter.exercises.map(item => item.kind === 'choice' ? {...item, answers: ['este']} : item)};
  assert.equal(restore(round, {chapters: [changed, advanced]}), null);
  assert.equal(restoreStudySession('{broken', scopeA, history, options), null);
});

test('browser storage uses the verified account only and fails safely when unavailable', () => {
  const data = new Map<string, string>();
  const storage = {getItem: (key: string) => data.get(key) ?? null};
  const round = start();
  data.set(studySessionStorageKey(scopeA)!, JSON.stringify(round));
  assert.ok(readStoredStudySession(storage, scopeA, [view()], options));
  assert.equal(readStoredStudySession(storage, scopeB, [view()], options), null);
  assert.equal(restoreStudySession(JSON.stringify(round), scopeB, [view()], options), null);
  assert.equal(studySessionStorageKey(null), null);
  assert.equal(studySessionStorageKey('unknown'), null);
  assert.equal(readStoredStudySession(storage, null, [view()], options), null);
  assert.equal(readStoredStudySession({getItem() {throw new Error('Storage blocked');}}, scopeA, [view()], options), null);
});

test('a round can start in an HTTP preview where randomUUID is unavailable', () => {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'crypto')!;
  const getRandomValues = crypto.getRandomValues.bind(crypto);
  Object.defineProperty(globalThis, 'crypto', {value: {getRandomValues}, configurable: true});
  try {
    const route = parseStudySessionRoute(`${chapterId}~5`, [view()], chapters)!;
    const round = startStudySession(route, [view()], scopeA, options)!;
    assert.ok(round.items.length);
    assert.match(round.id, /^[a-f0-9]{32}$/);
    assert.ok(restoreStudySession(JSON.stringify(round), scopeA, [view()], options));
  } finally {
    Object.defineProperty(globalThis, 'crypto', descriptor);
  }
});

test('preparation uses authored translations while withholding the current task’s accepted answer', () => {
  const preparedChapter = {...chapter,
    vocabulary: [{ro: 'sunt', ru: 'я есть'}, {ro: 'carte', ru: 'книга'}, {ro: 'citește', ru: 'читает'}, {ro: 'acasă', ru: 'дома'}, {ro: 'Ana', ru: 'Ана'}, {ro: 'aici', ru: 'здесь'}],
    examples: [{ro: 'Eu sunt aici.', ru: 'Я здесь.', why: 'Sunt соответствует eu.'}, {ro: 'Ana citește.', ru: 'Ана читает.', why: 'В предложении есть участник и действие.'}],
  };
  const support = studySessionPreparation(preparedChapter, chapter.exercises[1], ['Ana citește o carte.']);
  assert.equal(support.vocabulary.length, 4);
  assert.ok(!support.vocabulary.some(word => word.ro === 'sunt'));
  assert.equal(support.example?.ro, 'Ana citește.');
  assert.equal(support.example?.ru, 'Ана читает.');
  assert.ok(support.vocabulary.some(word => word.ro === 'carte' && word.ru === 'книга'));
  assert.equal(studySessionPreparation({...preparedChapter, examples: [preparedChapter.examples[0]]}, chapter.exercises[1]).example, undefined);
});
