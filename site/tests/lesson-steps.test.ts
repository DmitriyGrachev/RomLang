import assert from 'node:assert/strict';
import test from 'node:test';
import {publishedCoverage} from '../lib/course/coverage-material.ts';
import {deepChapters} from '../lib/course/deep.ts';
import {normalizeDeep} from '../lib/course/deep-grading.ts';
import type {DeepExercise} from '../lib/course/deep-types.ts';
import {emptyLessonDraft, emptyLessonSession, lessonReportBudget, lessonReportText, shouldKeepLessonCheckpoint} from '../lib/course/lesson-session.ts';
import {buildLessonSteps, lessonEvidence, lessonFeedback, lessonRepair, theoryWordLimit, type LessonStep} from '../lib/course/lesson-steps.ts';
import {practiceItems} from '../lib/course/practice-draft.ts';
import {validateStudyPayload} from '../lib/course/study-validation.ts';

test('the teacher question budget accounts for the complete review payload', () => {
  const chapter = deepChapters[0];
  const targetId = chapter.exercises[0].id;
  const answer = 'Bună! 🙂\n';
  const question = 'x'.repeat(lessonReportBudget(answer));
  const payload = lessonReportText(answer, question);
  const validate = (answer: string) => validateStudyPayload({chapterId: chapter.id, action: 'review', targetId, answer},
    new Map([[chapter.id, chapter]]), [], '2026-11-30T12:00:00Z', () => undefined);
  assert.equal(payload, `Мой ответ: ${answer}\nВопрос к проверке: ${question}`);
  assert.equal(payload.length, 4000);
  assert.equal(validate(payload).answer, payload);
  assert.throws(() => validate(payload + 'x'), /Проверьте текст ответа/);
  assert.equal(lessonReportBudget('x'.repeat(4000)), 0);
});

test('finished checkpoints keep unconfirmed attempts and undiscarded questions', () => {
  const chapter = deepChapters[0];
  const step = buildLessonSteps(chapter, []).find(step => step.kind === 'practice')!;
  const receipt = lessonEvidence({id: 'answer', at: '2026-01-01T00:00:00.000Z', type: 'study',
    payload: {chapterId: chapter.id, action: 'attempt', exerciseId: step.exercise.id, status: 'pending'}});
  const session = {...emptyLessonSession, index: 1, receipts: {[step.id]: receipt.id}};
  const journal = {attempts: new Map([[step.id, receipt]]), savedReports: new Set<string>(),
    unconfirmedAttempts: new Set([step.id])};
  const steps = [step];

  assert.equal(shouldKeepLessonCheckpoint(steps, session, journal), true, 'optimistic grade in the queue');
  const unrelatedPending = {...journal, unconfirmedAttempts: new Set<string>()};
  assert.equal(shouldKeepLessonCheckpoint(steps, session, unrelatedPending), false, 'confirmed self-check');
  assert.equal(shouldKeepLessonCheckpoint(steps, session, {...unrelatedPending, attempts: new Map()}), true,
    'receipt lookup unresolved');
  assert.equal(shouldKeepLessonCheckpoint(steps, {...session, receipts: {}}, unrelatedPending), true,
    'missing or rejected receipt removed during reconciliation');

  const withQuestion = {...session, drafts: {[step.id]: {...emptyLessonDraft, report: 'Есть вопрос'}}};
  assert.equal(shouldKeepLessonCheckpoint(steps, withQuestion, unrelatedPending), true);
  assert.equal(shouldKeepLessonCheckpoint(steps, withQuestion, {...unrelatedPending, savedReports: new Set([step.id])}), false);
  const discarded = {...withQuestion, drafts: {[step.id]: {...emptyLessonDraft, report: ''}}};
  assert.equal(shouldKeepLessonCheckpoint(steps, discarded, unrelatedPending), false);
});

test('all 120 chapters keep every section and practice task, in engine order within each objective', () => {
  assert.equal(deepChapters.length, 120);
  let overflow = 0;
  for (const chapter of deepChapters) {
    const steps = buildLessonSteps(chapter, [], publishedCoverage);
    assert.deepEqual(steps, buildLessonSteps(chapter, [], publishedCoverage), chapter.id);
    const cards = steps.filter(step => step.kind === 'theory');
    const practice = steps.filter(step => step.kind === 'practice');
    const original = practiceItems(chapter, 'practice', []);
    assert.deepEqual(cards.map(card => card.section), chapter.sections, chapter.id);
    assert.equal(new Set(steps.map(step => step.id)).size, steps.length, chapter.id);
    assert.equal(practice.length, original.length, chapter.id);
    for (const {id} of chapter.objectives) {
      assert.deepEqual(practice.filter(step => step.exercise.objectiveId === id).map(step => step.exercise),
        original.filter(exercise => exercise.objectiveId === id), id);
    }
    for (const card of cards) {
      assert.ok(card.paragraphs.join(' ').trim().split(/\s+/u).length <= theoryWordLimit, card.id);
      assert.equal(card.examples.length, 2, card.id);
      assert.ok(card.examples.every(example => chapter.examples.includes(example) && example.ro), card.id);
      if (card.paragraphs.join(' ') !== card.section.body.join(' ')) overflow++;
    }

    const authoredOrder = practice.every((step, index) => step.exercise === original[index]);
    for (let index = 0; index < cards.length - 1; index++) {
      const gap = steps.slice(steps.indexOf(cards[index]) + 1, steps.indexOf(cards[index + 1]));
      const exercises = gap.filter(step => step.kind === 'practice').map(step => step.exercise);
      assert.equal(exercises.length, gap.length);
      assert.ok(exercises.length >= 1 && exercises.length <= 3, cards[index].id);
      if (!authoredOrder) assert.ok(exercises.every(exercise => exercise.objectiveId === exercises[0].objectiveId), cards[index].id);
    }
  }
  assert.ok(overflow > 0);
});

test('lesson scheduling introduces no adjacent shared answers in any chapter', () => {
  const overlaps = (items: readonly DeepExercise[]) => items.flatMap((item, index) => {
    const next = items[index + 1];
    const keys = new Set(item.answers.map(normalizeDeep));
    return next?.answers.some(answer => keys.has(normalizeDeep(answer))) ? [`${item.id} → ${next.id}`] : [];
  });
  for (const chapter of deepChapters) {
    const authored = new Set(overlaps(practiceItems(chapter, 'practice', [])));
    const scheduled = buildLessonSteps(chapter, [], publishedCoverage)
      .flatMap(step => step.kind === 'practice' ? [step.exercise] : []);
    assert.deepEqual(overlaps(scheduled).filter(pair => !authored.has(pair)), [], chapter.id);
  }
});

test('repairs never requeue a second miss and feedback uses a stored verdict', () => {
  const step = buildLessonSteps(deepChapters[0], []).find((entry): entry is Extract<LessonStep, {kind: 'practice'}> => entry.kind === 'practice')!;
  const repair = lessonRepair(step, 'incorrect')!;
  assert.equal(lessonRepair(repair, 'spelling'), undefined);
  assert.equal(lessonRepair(step, 'pending'), undefined);
  const stored = {id: 'stored', type: 'study', at: '2026-11-30T12:00:00Z', payload: {answer: 'țară', status: 'incorrect'}} as const;
  assert.equal(lessonFeedback(lessonEvidence(stored), step.exercise).status, 'incorrect');
});
