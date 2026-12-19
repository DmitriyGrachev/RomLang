import assert from 'node:assert/strict';
import {register} from 'node:module';
import test from 'node:test';
import {renderToStaticMarkup} from 'react-dom/server';
import {deepChapterMap} from '../lib/course/deep.ts';
import {DEEP_VERSION} from '../lib/course/deep-grading.ts';
import type {StudyEvidence} from '../lib/course/deep-types.ts';
import {buildLessonSteps} from '../lib/course/lesson-steps.ts';
import {
  emptyLessonSession, lessonCheckpointKey, lessonResults, reconcileLessonSession, saveLessonSession,
} from '../lib/course/lesson-session.ts';
import {emptySnapshot} from '../lib/course/record-engine.ts';
import {mount} from './fixtures/lesson-hook-harness.mjs';

register('./fixtures/jsx-loader.mjs', import.meta.url, {data: {lessonInteractions: true}});
const {LessonRun} = await import('../app/screens/LessonFlow.tsx');

const chapter = deepChapterMap.get('G.A0.09')!;
const steps = buildLessonSteps(chapter, []);
const read: StudyEvidence = {
  id: 'read', chapterId: chapter.id, chapterVersion: DEEP_VERSION, rules: 7,
  at: '2026-12-19T10:00:00Z', action: 'read', assisted: false, skill: 'grammar',
};
const answers = chapter.exercises.filter(item => item.mode === 'practice').map((item, index): StudyEvidence => ({
  ...read, id: 'answer-' + index, at: new Date(Date.parse(read.at) + (index + 1) * 10000).toISOString(),
  action: 'attempt', schedulePolicy: 5, mode: item.mode, exerciseId: item.id,
  familyId: item.familyId, objectiveId: item.objectiveId, explicitHelp: false, novel: true,
  status: 'correct', answer: item.answers[0], canonical: item.answers[0],
}));
const target = answers.find(answer => answer.exerciseId === 'G.A0.09.practice.06')!;
const help: StudyEvidence = {
  ...read, id: 'hint', action: 'help', assisted: true, targetId: target.exerciseId,
  at: new Date(Date.parse(target.at) - 1000).toISOString(),
};

test('поздняя доставка помощи меняет открытый итог G.A0.09 с 10 на 9 из 10', t => {
  const bundle = {chapter, coverage: {}, sources: {}, visuals: []};
  const key = lessonCheckpointKey(null, chapter.id, bundle);
  const receipts = Object.fromEntries(answers.map(answer => [answer.exerciseId!, answer.id]));
  saveLessonSession(null, key, {...emptyLessonSession, index: steps.length, receipts});
  const screen = mount();
  t.after(() => {
    screen.unmount();
    saveLessonSession(null, key);
  });
  const learning = {
    accountScope: null, status: 'saved', hasPending: false, conflicts: [],
    snapshot: {...emptySnapshot(), study: [read, ...answers]},
  };
  const summary = () => renderToStaticMarkup(screen.render(LessonRun, {bundle, learning, onClose() {}}).props.children);
  const saved = {...target};
  assert.match(summary(), /<b>10 из 10<\/b> верно с первого раза без помощи<\/span>/);
  learning.snapshot = {...learning.snapshot, study: [...learning.snapshot.study, help]};
  assert.match(summary(), /<b>9 из 10<\/b> верно с первого раза без помощи<\/span>/);
  assert.deepEqual(target, saved);
});

function restoredResult(receipt: StudyEvidence, history: StudyEvidence[]) {
  const id = receipt.exerciseId!;
  const base = steps.filter(step => step.id === id);
  const saved = {...emptyLessonSession, index: base.length, receipts: {[id]: receipt.id}};
  const run = reconcileLessonSession(base, saved, {
    chapterId: chapter.id, history: new Map(history.map(event => [event.id, event])),
    remote: new Map([[receipt.id, receipt]]), conflicts: new Map(), hasPending: false,
  });
  assert.equal(run.attempts.get(id), receipt);
  return lessonResults(base, run.attempts, run.unconfirmedAttempts, {chapter, history});
}

test('для восстановленной квитанции учитывается помощь, а попытки других проходов не снижают итог', () => {
  const later = {...target, id: 'repeat', at: '2026-12-19T11:00:00Z', novel: false};
  const earlier = {...target, id: 'first', at: help.at};
  assert.equal(restoredResult(target, [later]).firstRight, 1);
  assert.equal(restoredResult(target, [later, earlier]).firstRight, 1);
  assert.deepEqual(restoredResult(target, [{...help, at: target.at}]), {firstRight: 0, total: 1, pending: 0});
});

test('подсказка после ответа не подтверждает ошибочную отметку помощи, явная помощь сохраняется', () => {
  const laterHelp = {...help, at: '2026-12-19T11:00:00Z'};
  const inferred = {...target, assisted: true, explicitHelp: false};
  assert.equal(restoredResult(inferred, [laterHelp]).firstRight, 1);
  assert.equal(restoredResult({...inferred, explicitHelp: true}, [laterHelp]).firstRight, 0);
});

test('поздняя помощь не меняет исторические результаты и сохранённую оценку', () => {
  assert.equal(restoredResult({...target, rules: 6}, [help]).firstRight, 1);
  for (const rules of [7, 8]) assert.equal(restoredResult({...target, rules}, [help]).firstRight, 0);
  assert.equal(restoredResult({...target, schedulePolicy: 1}, [help]).firstRight, 1);
  const spelling = {...target, status: 'spelling' as const, canonical: 'Сохранённая форма'};
  assert.deepEqual(restoredResult(spelling, []), {firstRight: 0, total: 1, pending: 0});
  assert.equal(spelling.canonical, 'Сохранённая форма');
});
