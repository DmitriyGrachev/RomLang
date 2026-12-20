import assert from 'node:assert/strict';
import test from 'node:test';
import {catalog} from '../lib/course/data.ts';
import {DEEP_VERSION, gradeDeepAnswer, punctuationSlip, studyAnswerFeedback} from '../lib/course/deep-grading.ts';
import type {DeepExercise} from '../lib/course/deep-types.ts';
import {objectiveProgress} from '../lib/course/deep-progress.ts';
import {attemptReview} from '../lib/course/editions.ts';
import {GRADING_RULES} from '../lib/course/grading-rules.ts';
import {emptySnapshot, reduceEvents, validateEvent} from '../lib/course/record-engine.ts';
import {serverCatalog} from '../lib/course/server-catalog.ts';
import type {LearningEvent} from '../lib/course/types.ts';
import {gradingExerciseKey} from '../scripts/build-content-bundles.mjs';

const chapterId = 'G.A0.09';
const answer = 'As dori o paine.';
const canonical = 'Aș dori o pâine.';

function phrase(mode: DeepExercise['mode']): DeepExercise {
  return {
    id: chapterId + '.' + mode + '.01', objectiveId: chapterId + '.o1', familyId: 'bread',
    kind: 'transform', mode, prompt: 'Попроси хлеб.', answers: ['O pâine, vă rog.', canonical],
    explanation: 'Вежливая просьба.', hint: 'Начни с Aș.', acceptMissingMarks: true,
  };
}

function attempt(item: DeepExercise, fields: LearningEvent['payload']): LearningEvent {
  return {
    id: 'bread', type: 'study', at: '2026-12-12T12:00:00.000Z',
    payload: {action: 'attempt', chapterId, exerciseId: item.id, answer, ...fields},
  };
}

function sources(item: DeepExercise) {
  const chapter = {
    ...catalog.studyChapters.get('G.A0.01')!, id: chapterId,
    objectives: [{id: item.objectiveId, skill: 'grammar' as const}], exercises: [item],
    editionIndex: {[item.id]: {published: null, base: null}},
  };
  const compact = {...chapter, exercises: [JSON.parse(JSON.stringify(gradingExerciseKey(item)))]};
  return [
    {...catalog, studyChapters: new Map([[chapterId, chapter]])},
    {...serverCatalog(), studyChapters: new Map([[chapterId, compact]])},
  ];
}

test('a compact answer key preserves the explicit flag and leaves older keys untouched', () => {
  const {acceptMissingMarks, ...old} = phrase('practice');
  assert.equal(Object.hasOwn(gradingExerciseKey(old), 'acceptMissingMarks'), false);
  for (const flag of [acceptMissingMarks, false]) {
    assert.equal(gradingExerciseKey({...old, acceptMissingMarks: flag}).acceptMissingMarks, flag);
  }
});

test('live, queued and imported attempts use the catalog flag and return the matched spelling', () => {
  assert.equal(GRADING_RULES, 12);
  for (const mode of ['practice', 'control', 'retention'] as const) {
    const item = phrase(mode);
    for (const source of sources(item)) {
      for (const context of [false, 'receipt', 'import'] as const) {
        const input = attempt(item, {
          rules: context === 'import' ? 7 : 5, status: 'incorrect', canonical: 'forged', acceptMissingMarks: false,
        });
        const saved = validateEvent(input, source, emptySnapshot(), context);
        assert.equal(saved.payload.rules, context === 'import' ? 7 : GRADING_RULES);
        assert.equal(saved.payload.mode, mode);
        assert.equal(saved.payload.status, 'correct');
        assert.equal(saved.payload.canonical, canonical);
        assert.equal(Object.hasOwn(saved.payload, 'acceptMissingMarks'), false);
        const [receipt] = reduceEvents([saved], source).study;
        assert.equal(receipt.answer, answer);
        assert.deepEqual(studyAnswerFeedback(answer, item, receipt), {status: 'correct', canonical});
        const wrong = attempt(item, {rules: 7, answer: 'Aș dori o păine.', status: 'correct', canonical});
        const rejected = validateEvent(wrong, source, emptySnapshot(), context);
        assert.equal(rejected.payload.status, 'incorrect');
        assert.equal(Object.hasOwn(rejected.payload, 'canonical'), false);
      }
      const stale = attempt(item, {rules: 7, chapterVersion: '1.0.0', status: 'correct', canonical});
      const pending = validateEvent(stale, source, emptySnapshot(), 'import');
      assert.equal(pending.payload.status, 'pending');
      assert.equal(Object.hasOwn(pending.payload, 'canonical'), false);
      for (const rules of [undefined, 4]) {
        const early = attempt(item, {rules, status: 'correct', canonical});
        const saved = validateEvent(early, source, emptySnapshot(), 'import');
        assert.equal(saved.payload.status, 'pending');
        assert.equal(Object.hasOwn(saved.payload, 'canonical'), false);
        assert.equal(Object.hasOwn(saved.payload, 'rules'), rules !== undefined);
      }
    }
  }
});

test('a queued answer without Romanian marks stays assisted on delivery and replay in both catalogs', () => {
  const item = phrase('control');
  const chapter = {...catalog.studyChapters.get('G.A0.09')!, exercises: [item]};
  for (const source of sources(item)) {
    const hint = validateEvent({
      id: 'help-bread', type: 'study', at: '2026-12-12T11:59:59.000Z',
      payload: {action: 'help', chapterId, targetId: item.id},
    }, source, emptySnapshot());
    const before = reduceEvents([hint], source);
    const queued = validateEvent(attempt(item, {}), source, before);
    assert.ok(queued.payload.courseVersion);
    assert.equal(queued.payload.chapterVersion, DEEP_VERSION);
    const delivered = validateEvent(JSON.parse(JSON.stringify(queued)), source, before, 'receipt');
    const replay = validateEvent(delivered, source, before, true);
    for (const event of [queued, delivered, replay]) {
      assert.equal(event.payload.status, 'correct');
      assert.equal(event.payload.canonical, canonical);
      assert.equal(event.payload.assisted, true);
      const {study} = reduceEvents([hint, event], source);
      const goal = objectiveProgress(chapter, study).find(o => o.id === item.objectiveId)!;
      assert.equal(goal.independent, false);
    }
  }
});

test('v17 already contains second-revision practice in G.A1.06 even when the imported answer has no stamp', () => {
  for (const source of [catalog, serverCatalog()]) {
    const event: LearningEvent = {id: 'plant', type: 'study', at: '2026-12-01T10:00:00Z',
      payload: {action: 'attempt', chapterId: 'G.A1.06', exerciseId: 'G.A1.06.practice.planta-bunicii', answer: 'o plantă, planta'}};
    const imported = validateEvent(event, source, emptySnapshot(), 'import');
    assert.equal(imported.payload.practiceRevision, 2);
    assert.equal(imported.payload.schedulePolicy, 4);
    assert.equal(imported.payload.status, 'correct');
    assert.deepEqual(validateEvent(imported, source, emptySnapshot(), 'import').payload, imported.payload);
    event.payload.practiceRevision = 1;
    assert.throws(() => validateEvent(event, source, emptySnapshot(), 'import'), /версия тренировки/);
  }
});

test('trusted attempts keep their grade and canonical while imports recheck the original key', () => {
  const id = 'G.A0.02.retention.02';
  const chapter = catalog.studyChapters.get('G.A0.02')!;
  const item = chapter.exercises.find(exercise => exercise.id === id)!;
  for (const source of [catalog, serverCatalog()]) {
    for (const rules of [undefined, 5, 6, 7, 8, 9, GRADING_RULES]) {
      const event = attempt(item, {
        chapterId: chapter.id, chapterVersion: DEEP_VERSION, answer: 'Buna, Stefan!',
        ...(rules === undefined ? {} : {rules}), status: 'correct', canonical: 'stored', acceptMissingMarks: true,
      });
      const replay = validateEvent(event, source, emptySnapshot(), true);
      const [stored] = reduceEvents([replay], source).study;
      assert.deepEqual(studyAnswerFeedback(stored.answer!, item, stored), {status: 'correct', canonical: 'stored'});
      assert.equal(stored.rules, rules);
      const imported = validateEvent(event, source, emptySnapshot(), 'import');
      assert.equal(imported.payload.rules, rules);
      assert.equal(Object.hasOwn(imported.payload, 'rules'), rules !== undefined);
      assert.equal(imported.payload.status, 'spelling');
      assert.equal(imported.payload.canonical, 'Bună, Ștefan!');
      assert.equal(Object.hasOwn(imported.payload, 'acceptMissingMarks'), false);
    }
  }
});

test('the current flag cannot leak into a previous edition', () => {
  const item = phrase('practice');
  const {acceptMissingMarks, ...published} = item;
  const editions = {exercises: {[item.id]: {published}}, productive: {}};
  const [receipt] = reduceEvents([attempt(item, {status: 'spelling', canonical})], catalog).study;
  const review = attemptReview(item, receipt, editions);
  assert.equal(Object.hasOwn(review.exercise, 'acceptMissingMarks'), false);
  assert.equal(item.acceptMissingMarks, acceptMissingMarks);
  assert.deepEqual(review.result, {status: 'spelling', canonical});
});

test('A0 allows missing commas only at authored word boundaries', () => {
  const item = {...phrase('practice'), answers: ['Da, una, vă rog.']};
  for (const answer of ['Da una, vă rog', 'Da, una vă rog', 'Da una va rog']) {
    assert.deepEqual(gradeDeepAnswer(answer, item), {status: 'correct', canonical: item.answers[0]});
  }
  for (const answer of ['Da una vă, rog', 'Da,, una vă rog', 'Dauna vă rog', 'Da una vă rog,', 'Da ună vă rog']) {
    assert.equal(gradeDeepAnswer(answer, item).status, 'incorrect', answer);
  }
  for (const strict of [{id: 'G.A1.01.practice.01'}, {kind: 'choice' as const}, {punctuationSensitive: true}]) {
    assert.equal(gradeDeepAnswer('Da una vă rog.', {...item, ...strict}).status, 'incorrect');
  }
  const price = {...item, answers: ['Da, 2,50 lei.']};
  assert.equal(gradeDeepAnswer('Da 250 lei', price).status, 'incorrect');
  assert.equal(gradeDeepAnswer('Da 2,50 lei', price).status, 'correct');
  const strict = {...item, acceptMissingMarks: false};
  assert.equal(gradeDeepAnswer('Da una vă rog', strict).status, 'correct');
  assert.equal(gradeDeepAnswer('Da una va rog', strict).status, 'spelling');
  const literal = 'Da una vă rog.';
  assert.equal(gradeDeepAnswer(literal, {...item, answers: [...item.answers, literal]}).canonical, literal);
});

test('missing commas get feedback on new A0 attempts while stored grades survive replay', () => {
  const item = catalog.studyChapters.get(chapterId)!.exercises.find(e => e.id === 'G.A0.09.practice.10')!;
  const answer = 'La revedere Dan!';
  for (const source of [catalog, serverCatalog()]) {
    const event = attempt(item, {answer, chapterVersion: DEEP_VERSION, rules: 8, status: 'incorrect'});
    const replay = validateEvent(event, source, emptySnapshot(), true);
    const [old] = reduceEvents([replay], source).study;
    assert.equal(studyAnswerFeedback(answer, item, old).status, 'incorrect');
    assert.equal(punctuationSlip(answer, item, old), undefined);
    const imported = validateEvent(event, source, emptySnapshot(), 'import');
    assert.equal(imported.payload.status, 'correct');
    assert.equal(imported.payload.rules, 8);
    const saved = validateEvent(attempt(item, {answer}), source, emptySnapshot());
    const [receipt] = reduceEvents([saved], source).study;
    assert.equal(receipt.status, 'correct');
    assert.equal(receipt.canonical, 'La revedere, Dan!');
    assert.equal(punctuationSlip(answer, item, receipt), 'Пропущена запятая.');
    const [rechecked] = reduceEvents([imported], source).study;
    assert.equal(punctuationSlip(answer, item, rechecked), 'Пропущена запятая.');
    assert.equal(punctuationSlip(receipt.canonical, item, receipt), undefined);
  }
});

test('an imported archived A0 key still uses the current comma policy', () => {
  const chapterId = 'G.A0.02';
  const item = catalog.studyChapters.get(chapterId)!.exercises.find(e => e.id === 'G.A0.02.retention.02')!;
  for (const source of [catalog, serverCatalog()]) {
    const event = attempt(item, {chapterId, answer: 'Bună Ștefan!', status: 'incorrect'});
    const imported = validateEvent(event, source, emptySnapshot(), 'import');
    assert.equal(imported.payload.status, 'correct');
    assert.equal(imported.payload.canonical, 'Bună, Ștefan!');
  }
});
