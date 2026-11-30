import assert from 'node:assert/strict';
import test from 'node:test';
import {publishedCoverage} from '../lib/course/coverage-material.ts';
import {deepChapters} from '../lib/course/deep.ts';
import {objectiveProgress} from '../lib/course/deep-engine.ts';
import type {DeepChapter, DeepExercise, StudyEvidence} from '../lib/course/deep-types.ts';
import {GRADING_RULES} from '../lib/course/grading-rules.ts';
import {buildLessonSteps, lessonFeedback, lessonPracticePayload, lessonRepair, theoryWordLimit, type LessonStep} from '../lib/course/lesson-steps.ts';
import {practiceItems} from '../lib/course/practice-draft.ts';
import {createAccumulator, validateEvent, type Catalog} from '../lib/course/records.ts';
import {advanceStudySession, parseStudySessionRoute, recordStudySessionAttempt, startStudySession, studySessionStep} from '../lib/course/study-session.ts';
import type {LearningEvent} from '../lib/course/types.ts';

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

    const groups = Map.groupBy(original, item => item.objectiveId);
    for (let index = 0; index < cards.length - 1; index++) {
      const gap = steps.slice(steps.indexOf(cards[index]) + 1, steps.indexOf(cards[index + 1]));
      const exercises = gap.filter(step => step.kind === 'practice').map(step => step.exercise);
      assert.equal(exercises.length, gap.length);
      assert.ok(exercises.length >= 1 && exercises.length <= 3, cards[index].id);
      assert.ok(exercises.every(exercise => exercise.objectiveId === exercises[0].objectiveId), cards[index].id);
      if (exercises.length === 1) assert.equal(groups.get(exercises[0].objectiveId)?.length, 1);
    }
  }
  assert.ok(overflow > 0);
});

const chapter = deepChapters[0];
const objectiveId = chapter.exercises[0].objectiveId;
const exercise = (id: string, kind: DeepExercise['kind'], answers: string[]): DeepExercise => ({
  id, kind, answers, objectiveId, familyId: id, mode: 'practice', prompt: 'Задание',
  hint: 'Подсказка', explanation: 'Разбор',
});
const fixture: DeepChapter = {
  ...chapter,
  sections: chapter.sections.slice(0, 1),
  exercises: [
    exercise('x.1', 'gap', ['țară']),
    exercise('x.2', 'gap', ['școală']),
    exercise('x.3', 'gap', ['aici']),
    exercise('x.4', 'explain', []),
  ],
};

test('a long opening paragraph is cut at a sentence and its complete source remains available', () => {
  const sentence = 'Это законченная мысль.';
  const body = [sentence + ' ' + 'слово '.repeat(125), 'Последний абзац.'];
  const [first] = buildLessonSteps({...fixture, sections: [{...fixture.sections[0], body}]}, []);
  assert.equal(first.kind, 'theory');
  assert.deepEqual(first.paragraphs, [sentence]);
  assert.deepEqual(first.section.body, body);
});

test('the flow produces the chapter practice events and preserves stored grading and assistance', () => {
  const catalog: Catalog = {studyChapters: new Map([[fixture.id, fixture]]), exercises: new Map(), lessonIds: new Set(),
    wordIds: new Set(), missions: new Map(), lessonExercises: new Map()};
  const flow = createAccumulator(catalog);
  const legacy = createAccumulator(catalog);
  let tick = Date.parse('2026-11-30T10:00:00Z');
  const nextMeta = () => ({id: `event-${tick}`, at: new Date(tick++).toISOString(), type: 'study' as const});
  const answers = ['tara', 'alt răspuns', 'aici', 'Моё объяснение', 'țară', 'școală'];
  const expectedStatuses = ['spelling', 'incorrect', 'correct', 'pending', 'correct', 'correct'];
  const expectedAssisted = [false, false, true, false, true, true];
  const queue = buildLessonSteps(fixture, []);
  const assistedId = 'x.3';
  const repairs: string[] = [];
  const route = parseStudySessionRoute(`${fixture.id}~5`, [], [fixture])!;
  let shortSession = startStudySession(route, [], null, {chapters: [fixture], now: tick, id: 'round'})!;
  let cursor = 0;

  for (const step of queue) {
    if (step.kind === 'theory') continue;
    const {exercise: item} = step;
    const hinted = item.id === assistedId;
    if (hinted) {
      const help: LearningEvent = {...nextMeta(), payload: {chapterId: fixture.id, action: 'help', targetId: item.id}};
      flow.append(validateEvent(help, catalog, flow.snapshot));
      legacy.append(validateEvent(help, catalog, legacy.snapshot));
    }
    const answer = answers[cursor];
    const meta = nextMeta();
    const sent = validateEvent({...meta, payload: lessonPracticePayload(fixture.id, step, answer, hinted)}, catalog, flow.snapshot);
    // PracticeRun.check uses these fields and ORs help, word help and retry state.
    const previous = validateEvent({...meta, payload: {
      chapterId: fixture.id, action: 'attempt', exerciseId: item.id, answer, assisted: hinted || step.repair,
    }}, catalog, legacy.snapshot);
    flow.append(sent);
    legacy.append(previous);
    const received = lessonFeedback(sent, item);
    assert.equal(received.status, expectedStatuses[cursor]);
    assert.equal(sent.payload.assisted, expectedAssisted[cursor]);
    assert.equal(sent.payload.rules, GRADING_RULES);
    const repair = lessonRepair(step, received.status);
    if (repair) queue.push(repair);
    if (step.repair) repairs.push(item.id);

    const evidence = {...sent.payload, id: sent.id, at: sent.at} as StudyEvidence;
    assert.equal(studySessionStep(shortSession)?.item.exerciseId, item.id);
    assert.equal(studySessionStep(shortSession)?.pass, step.repair ? 'repair' : 'first');
    shortSession = advanceStudySession(recordStudySessionAttempt(shortSession, evidence, [fixture]), tick);
    cursor++;
  }
  assert.deepEqual(flow.snapshot.events, legacy.snapshot.events);
  assert.deepEqual(repairs, ['x.1', 'x.2']);
  assert.equal(studySessionStep(shortSession), null);
  assert.ok(objectiveProgress(fixture, flow.snapshot.study).every(goal => !goal.independent && !goal.retained));
});

test('repairs never requeue a second miss and feedback uses a stored verdict', () => {
  const step = buildLessonSteps(fixture, []).find((entry): entry is Extract<LessonStep, {kind: 'practice'}> => entry.kind === 'practice')!;
  const repair = lessonRepair(step, 'incorrect')!;
  assert.equal(lessonRepair(repair, 'spelling'), undefined);
  assert.equal(lessonRepair(step, 'pending'), undefined);
  const stored = {id: 'stored', type: 'study', at: '2026-11-30T12:00:00Z', payload: {answer: 'țară', status: 'incorrect'}} as const;
  assert.equal(lessonFeedback(stored, step.exercise).status, 'incorrect');
});
