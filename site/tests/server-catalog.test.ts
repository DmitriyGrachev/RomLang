import assert from 'node:assert/strict';
import test from 'node:test';
import {catalog} from '../lib/course/data.ts';
import {coverageLink} from '../lib/course/coverage-material.ts';
import {endingCards} from '../lib/course/ending-cards.ts';
import {gradeEndingAnswer} from '../lib/course/ending-grading.ts';
import {grade} from '../lib/course/engine.ts';
import * as compact from '../lib/course/record-engine.ts';
import * as original from '../lib/course/records.ts';
import {serverCatalog} from '../lib/course/server-catalog.ts';
import type {LearningEvent} from '../lib/course/types.ts';
import {generate} from '../scripts/bench-event-log.mjs';

type AddEvent = (type: LearningEvent['type'], payload: LearningEvent['payload']) => string;

function supplementalEvents(add: AddEvent) {
  const wordId = catalog.wordIds.values().next().value!;
  const chapter = catalog.studyChapters.values().next().value!;
  const lessonId = catalog.lessonExercises.keys().next().value!;
  const exerciseId = catalog.lessonExercises.get(lessonId)![0];
  add('assist', {key: lessonId});
  for (const exerciseId of catalog.lessonExercises.get(lessonId)!) {
    add('attempt', {exerciseId, answer: catalog.exercises.get(exerciseId)!.answers[0]});
  }
  add('cursor', {lessonId, index: 1});
  add('production', {lessonId, text: 'Am mers la piață.', criteria: [0]});
  add('finish', {lessonId});
  add('report', {exerciseId, text: 'Sample'});
  add('word', {wordId, saved: true});
  add('note', {wordId, text: 'Sample'});
  add('wordExposure', {wordId, mode: 'recall'});
  add('wordReview', {wordId, mode: 'recall', answer: catalog.wordRecall.get(wordId)!.answers[0]});
  add('checkpointExposure', {exerciseId: catalog.checkpointIds.values().next().value!});
  for (const [missionId, mission] of catalog.missions) {
    for (const [variant, {nodes}] of mission.variants.entries()) {
      const choices = [];
      let node: (typeof nodes)[number] | undefined = nodes[0];
      while (node) {
        assert(choices.length < 20, `Cyclic first-choice path for ${missionId}`);
        choices.push(0);
        const next: string = node.options[0].next;
        node = next === 'done' ? undefined : nodes.find(candidate => candidate.id === next);
      }
      add('mission', {missionId, variant, choices});
    }
    add('realLife', {missionId, text: 'Am mers la piață.'});
  }
  for (const paper of catalog.examPapers.values()) {
    add('exam', {
      action: 'start', sessionId: `check-${paper.id}-${paper.version}`,
      paperId: paper.id, paperVersion: paper.version, mode: 'learning',
    });
  }
  for (const {id: chapterId, objectives} of catalog.studyChapters.values()) {
    for (const {id: objectiveId} of objectives) {
      if (coverageLink(objectiveId).transferPrompt) {
        add('study', {chapterId, objectiveId, action: 'review', answer: 'Am mers la piață.'});
      }
    }
  }
  for (const scenario of ['main', 'transfer']) {
    const questions = scenario === 'main' ? chapter.listening.questions : chapter.listening.transferQuestions;
    add('study', {
      chapterId: chapter.id, action: 'listening', scenario, answers: questions.map(item => item.answers[0]),
    });
    for (const action of ['writing', 'speaking'] as const) {
      const targetId = add('study', {chapterId: chapter.id, action, scenario, answer: 'Am mers la piață.'});
      const task = chapter[action];
      const rubric = action === 'writing' && scenario === 'transfer'
        ? chapter.writing.transferRubric ?? task.rubric : task.rubric;
      const scores = Object.fromEntries(rubric.map(({key}) => [key, 2]));
      add('study', {
        chapterId: chapter.id, action: 'feedback', targetId, evaluation: {source: 'self', scores, comment: ''},
      });
    }
  }
}


test('server catalog matches validation and replay across seeded history and all event types', () => {
  const rebuilt = serverCatalog();
  assert.strictEqual(serverCatalog(), rebuilt);

  const rawEvents: LearningEvent[] = [];
  const {events, rejections} = generate(5000, 1, (raw: LearningEvent) => rawEvents.push(raw));
  assert.deepEqual(rejections, {});
  assert.equal(events.length, 5000);
  supplementalEvents((type, payload) => {
    const id = `check.${rawEvents.length}`;
    rawEvents.push({id, at: '2025-12-01T15:00:00.000Z', type, payload});
    return id;
  });
  assert.equal(new Set(rawEvents.map(event => event.type)).size, 20);

  const full = original.createAccumulator(catalog);
  const server = compact.createAccumulator(rebuilt);
  for (const raw of rawEvents) {
    const expected = original.validateEvent(raw, catalog, full.snapshot);
    const actual = compact.validateEvent(raw, rebuilt, server.snapshot);
    assert.equal(JSON.stringify(actual), JSON.stringify(expected), `Validation for ${raw.type}/${raw.id}`);
    full.append(expected);
    server.append(actual);
  }
  assert.equal(JSON.stringify(server.snapshot), JSON.stringify(full.snapshot));
  const assertReplay = (history: LearningEvent[]) => {
    assert.equal(
      JSON.stringify(compact.reduceEvents(history, rebuilt)),
      JSON.stringify(original.reduceEvents(history, catalog)),
    );
  };
  assertReplay(full.snapshot.events);

  // Old rows without a stored grade exercise the replay fallback.
  assertReplay(full.snapshot.events.map(event => {
    if (!['attempt', 'wordReview', 'endingReview'].includes(event.type)) return event;
    const {result, tag, skill, ...payload} = event.payload;
    return {...event, payload};
  }));
});

const answersToTry = (answers: string[]) => [
  ...answers, '', 'nu știu', answers[0]?.normalize('NFD').replace(/\p{M}/gu, '') ?? '',
];

test('server catalog preserves writing schemas and rejects two ratings for one criterion', () => {
  const rebuilt = serverCatalog();
  assert.deepEqual(rebuilt.writingTasks, catalog.writingTasks);
  const scaledTask = [...catalog.writingTasks].find(([, schema]) => schema.scaled);
  assert.ok(scaledTask);
  const event: LearningEvent = {
    id: 'duplicate-dimension', at: '2025-12-01T15:00:00.000Z', type: 'writing',
    payload: {taskId: scaledTask[0], action: 'draft', scenario: 'main', text: '', criteria: [0, 1], modelViewed: false},
  };
  const snapshot = original.emptySnapshot();
  const rejection = /Выберите одну оценку для каждого критерия/;
  assert.throws(() => original.validateEvent(event, catalog, snapshot), rejection);
  assert.throws(() => compact.validateEvent(event, rebuilt, snapshot), rejection);
});

test('server catalog preserves legacy grading and every ending answer key', () => {
  const rebuilt = serverCatalog();
  for (const [id, item] of [...catalog.exercises, ...catalog.wordRecall]) {
    const candidate = rebuilt.exercises.get(id) ?? rebuilt.wordRecall?.get(id);
    assert.ok(candidate, id);
    for (const answer of answersToTry(item.answers)) {
      assert.deepEqual(grade(answer, candidate), grade(answer, item), id);
    }
  }
  assert.equal(rebuilt.endingCards.size, endingCards.length);
  for (const card of endingCards) {
    const candidate = rebuilt.endingCards.get(card.id);
    assert.ok(candidate, card.id);
    const punctuated = card.answers.map(answer => `  ${answer.toLocaleUpperCase('ro')}!  `);
    for (const answer of [...answersToTry(card.answers), ...punctuated]) {
      assert.deepEqual(gradeEndingAnswer(answer, candidate), gradeEndingAnswer(answer, card), card.id);
    }
  }
});
