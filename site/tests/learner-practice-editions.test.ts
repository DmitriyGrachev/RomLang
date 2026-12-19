import assert from 'node:assert/strict';
import test from 'node:test';
import {createContentClient} from '../lib/course/content-client.ts';
import {deepChapterMap} from '../lib/course/deep.ts';
import {DEEP_VERSION} from '../lib/course/deep-grading.ts';
import type {StudyEvidence} from '../lib/course/deep-types.ts';
import {isRetiredExercise} from '../lib/course/learner-path.ts';
import {assistedInput, needsDraftChoice, readPracticeDraft, savePracticeDraft} from '../lib/course/practice-draft.ts';
import {chapterPracticeProgress} from '../lib/course/practice-progress.ts';
import {emptySnapshot} from '../lib/course/record-engine.ts';
import {
  readOptionalStudySession, readStoredStudySession, restoreStudySession, saveStoredStudySession,
  startStudySession, studySessionStep, studySessionStorageKey,
} from '../lib/course/study-session-core.ts';
import {validateStudyPayload} from '../lib/course/study-validation.ts';
import {chapterRows, pathDestination, type PathChapter} from '../lib/course/view-data/path.ts';
import {loadTodayContent} from '../lib/course/view-data/today-content.ts';

const fifth = deepChapterMap.get('G.A0.05')!;
const prior = fifth.exercises.filter(x => x.mode === 'practice' && x.sinceSchedulePolicy !== 5);
const last = 'G.A0.05.practice.16';
const added = 'G.A0.05.practice.cer';

test('Офлайн-квитанция политики 5 остаётся в истории, не завершает старую серию и не отменяет прежний зачёт', () => {
  const at = '2026-01-02T10:00:00.000Z';
  const study: StudyEvidence[] = prior.slice(0, -1).map(item => ({
    id: item.id, chapterId: fifth.id, chapterVersion: DEEP_VERSION, at, exerciseId: item.id, action: 'attempt',
    mode: 'practice', status: 'correct', skill: 'grammar', assisted: false,
  }));
  const payload = validateStudyPayload({chapterId: fifth.id, action: 'attempt', exerciseId: last,
    courseVersion: '17', answer: 'chi'}, deepChapterMap, study, at, () => undefined, undefined, 'receipt');
  assert.deepEqual([payload.schedulePolicy, payload.intent, payload.practiceRevision], [5, 'training', 1]);
  const late = {at, id: 'late', ...payload} as StudyEvidence;
  const progress = (events: StudyEvidence[]) => chapterPracticeProgress(fifth, events, DEEP_VERSION);
  assert.deepEqual(progress([...study, late]), {practiceAnswered: 5, practiceTotal: 6, practiceComplete: false});
  assert.equal(progress([...study, late, {...late, id: 'new', exerciseId: added, practiceRevision: 2}]).practiceComplete, true);
  for (const schedulePolicy of [undefined, 1, 2, 3, 4]) {
    const earlier = {...late, schedulePolicy, id: 'earlier'};
    assert.deepEqual(progress([late, ...study, earlier]), {practiceAnswered: 16, practiceTotal: 16, practiceComplete: true});
  }
});

for (const help of [false, true]) test('После .16 открывается .cer без переноса ввода, помощь ' + help, () => {
  const route = fifth.id + '~practice.' + help;
  const ids = prior.map(x => x.id);
  assert.equal(ids[15], last);
  savePracticeDraft(null, route, {version: DEEP_VERSION, mode: 'practice', ids, index: 15,
    answer: 'vechi', help, wordHelp: help, retrying: help, receipt: '',
    inputs: [{id: ids[0], mode: 'practice', answer: 'altul', help: false, wordHelp: false}]});
  const read = () => readPracticeDraft(null, route, fifth, 'practice', []);
  const saved = read();
  assert.equal(saved.index, 5);
  assert.equal(saved.ids[saved.index], added);
  assert.equal(saved.answer, '');
  assert.equal(assistedInput(saved), false);
  assert.equal(needsDraftChoice(saved), false);
  assert.deepEqual(saved.inputs?.filter(input => !input.archived), []);
  savePracticeDraft(null, route, saved);
  const reopened = read();
  assert.deepEqual(reopened, saved);
  assert.equal(reopened.inputs?.length, 2);
  assert.deepEqual(reopened.inputs?.find(input => input.id === last),
    {mode: 'practice', id: last, archived: true, answer: 'vechi', help, wordHelp: help, retrying: help});
});

const chapter = deepChapterMap.get('G.A0.02')!;
const other = deepChapterMap.get('G.A1.25')!;
const chapters = [chapter, other];
const scope = 'a'.repeat(64);
const now = Date.now();
const options = {chapters, now};

test('Черновик без номера редакции сохраняет снятый ввод отдельно от доступного вопроса', () => {
  const route = chapter.id + '~practice';
  const ids = chapter.exercises.filter(x => x.mode === 'practice' && x.sinceSchedulePolicy !== 5).map(x => x.id);
  const value = JSON.stringify({version: DEEP_VERSION, mode: 'practice', ids, index: 0, receipt: '',
    answer: 'vechi', help: true, wordHelp: false});
  const sessionStorage = {getItem: () => value};
  Object.defineProperty(globalThis, 'window', {configurable: true, value: {sessionStorage}});
  try {
    const saved = readPracticeDraft(scope, route, chapter, 'practice', []);
    assert.equal(saved.ids[saved.index], ids[8]);
    assert.equal(saved.answer, '');
    assert.equal(saved.help, false);
    assert.equal(saved.inputs?.[0].id, ids[0]);
    assert.equal(saved.inputs?.[0].archived, true);
    assert.equal(saved.inputs?.[0].answer, 'vechi');
    assert.equal(saved.inputs?.[0].help, true);
  } finally {
    Reflect.deleteProperty(globalThis, 'window');
  }
});

function previousRound(size: 5 | 10) {
  const route = {source: chapter.id, id: chapter.id + '~' + size, size};
  const round = startStudySession(route, [], scope, options)!;
  const exercises = chapter.exercises.filter(e => e.mode === 'practice' && e.sinceSchedulePolicy !== 5).slice(0, size);
  const items = exercises.map(({id}) => ({chapterId: chapter.id, exerciseId: id}));
  const text = JSON.stringify(exercises.map(item => [chapter.id, item]));
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return {...round, items, contentKey: (hash >>> 0).toString(16), draft: 'încă', hintOpen: true};
}

for (const size of [5, 10] as const) test('Раунд ~' + size + ' сохраняет подсказку и ввод на снятом ID после перезапуска', () => {
  const before = previousRound(size);
  const run = restoreStudySession(before, scope, [], options)!;
  const step = studySessionStep(run)!;
  assert.equal(step.position, 1);
  assert.equal(step.item.exerciseId, chapter.id + '.practice.09');
  assert.ok(run.items.every(item => !isRetiredExercise(item.exerciseId)));
  assert.equal(run.items.length, size === 5 ? 5 : 2);
  assert.equal(run.draft, '');
  assert.equal(run.hintOpen, false);
  assert.deepEqual(run.helpedExerciseIds, []);
  assert.deepEqual(run.retiredInputs?.[0], {...before.items[0], draft: 'încă', hintOpen: true, helped: true, pass: 'first'});
  const edited = {...run, draft: 'acum', hintOpen: true, helpedExerciseIds: [step.item.exerciseId]};
  assert.deepEqual(restoreStudySession(JSON.stringify(edited), scope, [], options), edited);
  const foreign = {...run.retiredInputs![0], chapterId: other.id};
  assert.equal(restoreStudySession({...edited, retiredInputs: [foreign]}, scope, [], options), null);
  assert.equal(restoreStudySession({...before, contentKey: 'wrong'}, scope, [], options), null);
});

test('После сверки восьми снятых ответов остаётся фактический девятый вопрос со своим вводом и помощью', () => {
  const before = previousRound(10);
  const answered = before.items.slice(0, 8);
  const at = new Date(now).toISOString();
  const history: StudyEvidence[] = answered.map(item => ({
    ...item, at, id: item.exerciseId, chapterVersion: DEEP_VERSION, action: 'attempt', mode: 'practice',
    assisted: false, status: 'correct', skill: 'grammar', answer: 'vechi', schedulePolicy: 4, rules: 6,
  }));
  const attempts = answered.map(item => ({...item, eventId: item.exerciseId, pass: 'first'}));
  const saved = {...before, attempts, acknowledged: 8, helpedExerciseIds: [before.items[0].exerciseId]};
  const run = restoreStudySession(saved, scope, history, options)!;
  assert.equal(run.acknowledged, 0);
  assert.deepEqual(studySessionStep(run)?.item, before.items[8]);
  assert.equal(run.draft, before.draft);
  assert.equal(run.hintOpen, true);
  assert.deepEqual(run.helpedExerciseIds, [before.items[8].exerciseId]);
  assert.equal(run.retiredInputs?.[0].helped, true);
  assert.equal(run.retiredInputs?.[0].draft, '');
  assert.equal(run.attempts.length, 0);
  assert.deepEqual(restoreStudySession(JSON.stringify(run), scope, history, options), run);
  assert.equal(restoreStudySession(saved, scope, history.slice(1), options), null);
});

test('«Сегодня» и другой раунд сохраняют ручной возврат через «Путь» с размером и вводом прежнего подхода', async () => {
  const before = previousRound(5);
  const key = studySessionStorageKey(scope)!;
  const values = new Map([[key, JSON.stringify(before)]]);
  const storage = {
    getItem: (id: string) => values.get(id) ?? null,
    setItem: (id: string, value: string) => { values.set(id, value); },
    removeItem: (id: string) => { values.delete(id); },
  };
  const bundle = 'deep/' + chapter.id + '.json';
  const client = createContentClient(async path => {
    if (path === '/content/index.json') return Response.json({contentHash: 'test',
      bundlePaths: {'today.json': 'today.json', [bundle]: bundle}, lessonExercises: {}, fragmentOwners: {exerciseBundles: {}}});
    if (path === '/content/today.json') return Response.json({sections: [], chapters: chapters.map((item, order) => ({...item, order}))});
    assert.equal(path, '/content/' + bundle);
    return Response.json({chapter});
  });
  const result = await loadTodayContent({storage, accountScope: scope, sessionMemory: null, snapshot: emptySnapshot()}, client);
  assert.equal(result?.continuation?.chapter.id, other.id);
  assert.equal(storage.getItem(key), JSON.stringify(before));
  const next = startStudySession({source: other.id, id: other.id + '~10', size: 10}, [], scope, options)!;
  saveStoredStudySession(storage, next, now);
  assert.equal(readStoredStudySession(storage, scope, [], options)?.id, next.id);
  const rows = chapterRows({id: chapter.id, optional: true, legacyLessonIds: [], academyIds: []} as unknown as PathChapter,
    {lessons: [], academy: []});
  const action = rows.find(row => row.key === 'session')!.actions[0];
  const target = pathDestination(action, {lessonExercises: {}}, emptySnapshot(), now);
  assert.deepEqual(target, {page: 'session', id: chapter.id});
  const resume = () => readOptionalStudySession(storage, scope, target.id!, [], options)!;
  const parked = resume();
  assert.equal(parked.route.id, before.route.id);
  assert.equal(parked.retiredInputs?.[0].draft, before.draft);
  assert.equal(readOptionalStudySession(storage, 'b'.repeat(64), chapter.id, [], options), null);
  saveStoredStudySession(storage, {...parked, draft: 'новый ввод'}, now);
  saveStoredStudySession(storage, next, now);
  assert.equal(resume().draft, 'новый ввод');
  assert.equal(resume().retiredInputs?.[0].helped, true);
});
