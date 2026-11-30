import assert from 'node:assert/strict';
import test from 'node:test';
import {catalog} from '../lib/course/data.ts';
import {endingCards} from '../lib/course/ending-cards.ts';
import {gradeEndingAnswer} from '../lib/course/ending-grading.ts';
import {grade} from '../lib/course/engine.ts';
import {examPaperMap} from '../lib/course/exams.ts';
import {InvalidEventError} from '../lib/course/learning-errors.ts';
import {importEvents} from '../lib/course/learning-io.ts';
import {MemoryLearningStore} from '../lib/course/learning-store.ts';
import {getStateV2, postEventsV2} from '../lib/course/learning-sync-v2.ts';
import * as compact from '../lib/course/record-engine.ts';
import * as original from '../lib/course/records.ts';
import {serverCatalog} from '../lib/course/server-catalog.ts';
import type {LearningEvent} from '../lib/course/types.ts';
import {generate} from '../scripts/bench-event-log.mjs';
import {supplementalEvents} from './fixtures/learning-events.ts';

test('learning API operations return byte-identical results with the compact catalog', async () => {
  const user = 'catalog-parity';
  const now = '2025-12-01T15:00:00.000Z';
  const size = 2200;
  const rawEvents: LearningEvent[] = [];
  const {batch, rejections} = generate(size, 1, (raw: LearningEvent) => rawEvents.push(raw));
  assert.deepEqual(rejections, {});
  const history = rawEvents.slice(0, size);
  const invalid = {id: 'invalid-chapter', at: now, type: 'study', payload: {
    action: 'attempt', chapterId: 'unknown.catalog-parity', exerciseId: 'unknown', answer: 'Da',
  }} satisfies LearningEvent;
  const valid = {id: 'uncommitted', at: now, type: 'preference', payload: {minutes: 75}} satisfies LearningEvent;

  async function exercise(c: compact.GradingCatalog) {
    const store = new MemoryLearningStore();
    const imported = await importEvents(store, user, c, [...history, history[0]], now);
    assert.deepEqual(imported, {accepted: size, skipped: 1});
    const before = await getStateV2(store, user, c);
    const receipt = await postEventsV2(store, user, c, {
      baseRevision: before.revision, events: [history[0], ...batch],
    }, now);
    assert.equal(receipt.accepted.length, batch.length);
    assert.equal(receipt.revision, size + batch.length);
    const after = await getStateV2(store, user, c);

    const errors: {eventId: string | null; message: string}[] = [];
    for (const operation of [
      () => postEventsV2(store, user, c, {baseRevision: after.revision, events: [valid, invalid]}, now),
      () => importEvents(store, user, c, [valid, invalid], now),
    ]) {
      await assert.rejects(operation, error => {
        assert.ok(error instanceof InvalidEventError);
        assert.equal(error.eventId, invalid.id);
        errors.push({eventId: error.eventId, message: error.message});
        return true;
      });
      assert.equal(await store.count(user), after.revision);
    }

    return JSON.stringify({imported, before, receipt, after, errors});
  }

  assert.equal(await exercise(serverCatalog()), await exercise(catalog));
});

test('the compact catalog preserves recording chapter and exam scope IDs', () => {
  const server = serverCatalog();
  assert.deepEqual(new Set(server.studyChapters.keys()), new Set(catalog.studyChapters.keys()));
  assert.deepEqual(new Set([...server.examPapers.values()].map(paper => paper.id)), new Set(examPaperMap.keys()));
});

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
