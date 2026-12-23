import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {GRADING_RULES} from '../lib/course/grading-rules.ts';
import {catalog, courseVersion} from '../lib/course/data.ts';
import {deepChapterMap, deepChapters} from '../lib/course/deep.ts';
import {DEEP_VERSION, gradeDeepAnswer} from '../lib/course/deep-grading.ts';
import {answerSentence} from '../lib/course/exercise-feedback.ts';
import {exercisePresentation} from '../lib/course/exercise-presentation.ts';
import {addRecoveryChecks} from '../lib/course/deep-recovery.ts';
import type {DeepChapter, StudyEvidence} from '../lib/course/deep-types.ts';
import {
  attemptReview, importAnswerKey, previousEditionNote, previousExercise, previousExerciseText, type ChapterEditions,
} from '../lib/course/editions.ts';
import {importEvents} from '../lib/course/learning-io.ts';
import {MemoryLearningStore} from '../lib/course/learning-store.ts';
import {getStateV2, postEventsV2} from '../lib/course/learning-sync-v2.ts';
import {emptySnapshot, reduceEvents, validateEvent} from '../lib/course/record-engine.ts';
import {SCHEDULE_POLICY} from '../lib/course/retention-schedule.ts';
import {serverCatalog} from '../lib/course/server-catalog.ts';
import {readPracticeDraft} from '../lib/course/practice-draft.ts';
import {advanceStudySession, recordStudySessionAttempt, restoreStudySession, startStudySession} from '../lib/course/study-session-core.ts';
import type {LearningEvent} from '../lib/course/types.ts';

const root = new URL('../', import.meta.url);
const editions: ChapterEditions = JSON.parse(readFileSync(new URL('content/deep/editions.json', root), 'utf8'));
const chapterId = 'G.A1.24';
const chapter = deepChapterMap.get(chapterId)!;
const at = '2026-12-12T12:00:00.000Z';
const comma = 'Nu vin, pentru că lucrez.';
const cases = [
  {
    number: 12,
    old: ['Nu vin pentru că lucrez.', 'Nu vin fiindcă lucrez.', 'Nu vin deoarece lucrez.'],
    added: [comma, 'Nu vin, fiindcă lucrez.', 'Nu vin, deoarece lucrez.'],
  },
  {
    number: 14,
    old: ['Nu vin pentru că lucrez', 'Pentru că lucrez, nu vin'],
    added: ['Nu vin, pentru că lucrez'],
  },
];

function attempt(exerciseId: string, rules: number | undefined, answer: string): LearningEvent {
  return {
    type: 'study', at, id: 'attempt',
    payload: {
      chapterId, exerciseId, action: 'attempt', answer, status: 'correct', canonical: 'stored',
      ...(rules === undefined ? {} : {rules}),
    },
  };
}

test('A1.24 keeps the three rule-9 answers on import and offline sync until rule 10', () => {
  const id = chapterId + '.practice.04';
  const item = chapter.exercises.find(exercise => exercise.id === id)!;
  const old = ['apoi', 'după aceea', 'pe urmă'];
  const answer = 'după care';
  assert.deepEqual(item.answers, [...old, answer]);
  for (const source of [catalog, serverCatalog()]) {
    const live = validateEvent(attempt(id, 9, answer), source, emptySnapshot(), false);
    assert.deepEqual([live.payload.rules, live.payload.status, live.payload.canonical], [GRADING_RULES, 'correct', answer]);
    for (const rules of [undefined, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13]) {
      const expected = rules === undefined ? ['apoi'] : rules >= 10 ? item.answers : old;
      for (const candidate of item.answers) {
        const raw = attempt(id, rules, candidate);
        const queued = {...raw, payload: {...raw.payload, courseVersion, chapterVersion: DEEP_VERSION}};
        for (const context of ['import', 'receipt'] as const) {
          const saved = validateEvent(queued, source, emptySnapshot(), context);
          const accepted = expected.includes(candidate);
          assert.deepEqual([saved.payload.rules, saved.payload.status, saved.payload.canonical],
            [rules, accepted ? 'correct' : 'incorrect', accepted ? candidate : undefined]);
          const review = attemptReview(item, reduceEvents([saved], source).study[0], editions);
          assert.deepEqual(review.exercise.answers, expected);
          assert.equal(review.note, rules !== undefined && rules >= 10 ? undefined : previousEditionNote);
          if (rules === 9) assert.deepEqual(review.exercise, {...item, answers: old});
        }
      }
    }
    const trusted = attempt(id, 9, answer);
    const [receipt] = reduceEvents([validateEvent(trusted, source, emptySnapshot(), true)], source).study;
    assert.deepEqual(attemptReview(item, receipt, editions).result, {status: 'correct', canonical: 'stored'});
  }
});

for (const {number, old, added} of cases) {
  const id = chapterId + '.practice.' + number;
  const item = chapter.exercises.find(exercise => exercise.id === id)!;

  test(id + ' accepts both punctuation variants under rules 7 and the current rules and keeps the requested conjunction', () => {
    assert.deepEqual(new Set(item.answers), new Set([...old, ...added]));
    assert.match(editions.exercises[id].before9?.explanation ?? item.explanation, /Nu vin, pentru că lucrez/);
    for (const source of [catalog, serverCatalog()]) {
      for (const answer of [...old, ...added]) {
        const raw = attempt(id, 5, answer);
        for (const context of [false, 'receipt'] as const) {
          const {payload} = validateEvent(raw, source, emptySnapshot(), context);
          assert.deepEqual([payload.rules, payload.status, payload.canonical], [GRADING_RULES, 'correct', answer]);
        }
      }
      const saved = validateEvent(attempt(id, 7, comma), source, emptySnapshot(), 'import');
      assert.equal(saved.payload.rules, 7);
      assert.equal(saved.payload.status, 'correct');
      assert.equal(saved.payload.canonical, added[0]);
      const review = attemptReview(item, reduceEvents([saved], source).study[0], editions);
      assert.deepEqual(review.exercise, {...item, ...editions.exercises[id].before9});
      assert.deepEqual(review.result, {status: 'correct', canonical: added[0]});
    }
    assert.equal(gradeDeepAnswer('Nu vin, pentru ca lucrez.', item).status, 'spelling');
    assert.equal(gradeDeepAnswer('Nu vin pentru, că lucrez.', item).status, 'incorrect');
    assert.equal(previousExercise(chapter, id, 7), false);
  });

  test(id + ' keeps the published, local and pre-7 keys separate from the live key', () => {
    for (const rules of [undefined, 2, 3, 4, 5, 6]) {
      const answers = rules === undefined ? old.slice(0, 1) : old;
      assert.equal(previousExercise(chapter, id, rules), true);
      for (const source of [catalog, serverCatalog()]) {
        for (const answer of [...old, ...added]) {
          const raw = attempt(id, rules, answer);
          const imported = validateEvent(raw, source, emptySnapshot(), 'import');
          const accepted = answers.includes(answer);
          assert.equal(imported.payload.rules, rules);
          assert.equal(imported.payload.status, accepted ? 'correct' : 'incorrect');
          assert.equal(imported.payload.canonical, accepted ? answer : undefined);
          const [receipt] = reduceEvents([imported], source).study;
          const review = attemptReview(item, receipt, editions);
          assert.equal(review.note, previousEditionNote);
          assert.deepEqual(review.exercise.answers, answers);
          assert.doesNotMatch(review.exercise.explanation, /Nu vin,/);
          assert.equal(review.result.canonical, accepted ? answer : answers[0]);
        }
        const trusted = attempt(id, rules, comma);
        const replay = validateEvent(trusted, source, emptySnapshot(), true);
        const [stored] = reduceEvents([replay], source).study;
        assert.equal(stored.rules, rules);
        assert.deepEqual(attemptReview(item, stored, editions).result, {status: 'correct', canonical: 'stored'});
      }
    }
  });

  test(id + ' rechecks normalized queues and imports, then replays the original edition', async () => {
    for (const rules of [undefined, 4, 5, 6]) {
      const store = new MemoryLearningStore();
      const raw = attempt(id, rules, comma);
      const queued = {
        ...raw, payload: {...raw.payload, courseVersion, chapterVersion: DEEP_VERSION, schedulePolicy: 4},
      };
      const server = serverCatalog();
      const local = validateEvent(queued, catalog, emptySnapshot(), 'receipt');
      assert.equal(local.payload.schedulePolicy, SCHEDULE_POLICY);
      assert.equal(local.payload.rules, rules);
      assert.equal(local.payload.status, 'incorrect');
      await postEventsV2(store, 'user', server, {baseRevision: 0, events: [queued]}, at);
      await importEvents(store, 'user', server, [{...queued, id: 'import'}], at);
      const {study} = (await getStateV2(store, 'user', server)).envelope.state;
      assert.equal(study.length, 2);
      for (const receipt of study) {
        assert.equal(receipt.rules, rules);
        assert.equal(receipt.status, 'incorrect');
        assert.equal(receipt.canonical, undefined);
        assert.equal(receipt.schedulePolicy, receipt.id === 'import' ? 4 : SCHEDULE_POLICY);
        assert.equal(attemptReview(item, receipt, editions).note, previousEditionNote);
      }
    }
  });
}

test('a later exercise cannot earn credit in a pre-7 import or normalized queue', () => {
  const owner = deepChapters.find(ch => ch.exercises.some(e => e.sinceSchedulePolicy === 5 && e.mode === 'control'))!;
  const item = owner.exercises.find(e => e.sinceSchedulePolicy === 5 && e.mode === 'control')!;
  for (const rules of [5, 6]) {
    const raw = attempt(item.id, rules, item.answers[0]);
    const queued = {...raw, payload: {...raw.payload, chapterId: owner.id, chapterVersion: DEEP_VERSION, courseVersion}};
    for (const source of [catalog, serverCatalog()]) {
      for (const context of ['import', 'receipt'] as const) {
        const {payload} = validateEvent(queued, source, emptySnapshot(), context);
        assert.deepEqual([payload.rules, payload.status, payload.canonical], [rules, 'pending', undefined]);
      }
    }
  }
});

test('A1 preserves wording, grading and draft compatibility from 57393dc across all historical rules', t => {
  try {
    execFileSync('git', ['cat-file', '-e', '57393dc^{commit}'], {cwd: root, stdio: 'ignore'});
  } catch {
    return t.skip('Git history unavailable for 57393dc');
  }
  const read = (file: string) => JSON.parse(execFileSync('git', ['show', '57393dc:site/content/deep/' + file + '.json'],
    {cwd: root, encoding: 'utf8', maxBuffer: 32 << 20}));
  const recovery = read('recovery');
  const scope = 'a'.repeat(64);
  const indexBefore9 = JSON.parse(execFileSync('git', ['show', '57393dc:site/lib/course/edition-index.json'],
    {cwd: root, encoding: 'utf8', maxBuffer: 32 << 20}));
  for (const raw of read('A1') as DeepChapter[]) {
    const earlier = {...addRecoveryChecks(raw, recovery), editionIndex: indexBefore9[raw.id]};
    const current = deepChapterMap.get(raw.id)!;
    const server = serverCatalog().studyChapters.get(raw.id)!;
    assert.deepEqual(current.exercises.map(e => e.id), earlier.exercises.map(e => e.id));
    for (const [index, latest] of current.exercises.entries()) {
      const old = earlier.exercises[index];
      // Rules 14 only added answers and clarified a few tasks; tests/editions-rules14.test.ts covers that change.
      const {before14} = editions.exercises[latest.id] ?? {};
      const item = {...latest, ...before14};
      if (exercisePresentation(old).task) assert.ok(exercisePresentation(item).task, item.id);
      if (answerSentence(old, 'X') !== 'X') assert.notEqual(answerSentence(item, 'X'), 'X', item.id);
      const compact = server.exercises.find(key => key.id === item.id)!;
      const translated = old.translation !== item.translation;
      if (translated) {
        assert.ok(['G.A1.10.control.vorba-cu-sora', 'G.A1.19.retention.a279'].includes(item.id), item.id);
        assert.ok(old.translation?.trim() && item.translation?.trim(), item.id);
      }
      assert.equal(editions.exercises[item.id]?.before9?.translation, translated ? old.translation : undefined, item.id);
      const changed = translated || old.prompt !== item.prompt || old.hint !== item.hint || old.explanation !== item.explanation;
      for (const rules of [undefined, 2, 3, 4, 5, 6]) {
        assert.equal(previousExercise(current, item.id, rules), previousExercise(earlier, item.id, rules),
          `${item.id} rules ${rules}`);
      }
      for (const rules of [7, 8]) {
        const receipt = {rules, answer: old.answers[0], status: 'incorrect'} as StudyEvidence;
        const review = attemptReview(latest, receipt, editions);
        assert.deepEqual(review.exercise, old, item.id);
        assert.equal(review.note, changed || before14 ? previousEditionNote : undefined, item.id);
        assert.equal(previousExerciseText(current, item.id, rules), changed || Boolean(before14), item.id);
        assert.equal(previousExercise(current, item.id, rules), false, item.id);
        const priorKey = editions.exercises[item.id]?.before10;
        assert.deepEqual(importAnswerKey(current, item, rules), priorKey ?? item, item.id);
        assert.deepEqual(importAnswerKey(server, compact, rules),
          priorKey ?? {...compact, ...before14?.answers && {answers: before14.answers}}, item.id);
      }
    }
    const route = {source: raw.id, id: raw.id + '~15', size: 15} as const;
    const saved = startStudySession(route, [], scope, {chapters: [earlier]});
    assert.ok(saved, raw.id);
    const resumed = restoreStudySession({...saved, draft: 'Bun'}, scope, [], {
      chapters: [current], archive: new Map([[raw.id, editions]]),
    });
    assert.equal(resumed?.draft, 'Bun', raw.id);

    const short = startStudySession({source: raw.id, id: raw.id + '~5', size: 5}, [], scope, {chapters: [earlier]})!;
    const first = earlier.exercises.find(item => item.id === short.items[0].exerciseId)!;
    const receipt = {
      id: 'attempt', action: 'attempt', chapterId: raw.id, exerciseId: first.id, mode: first.mode,
      chapterVersion: DEEP_VERSION, rules: 6, at: short.createdAt, status: 'correct', answer: first.answers[0],
    } as StudyEvidence;
    const next = advanceStudySession(recordStudySessionAttempt(short, receipt, [earlier]));
    const round = restoreStudySession({...next, draft: 'Salut'}, scope, [receipt], {
      chapters: [current], archive: new Map([[raw.id, editions]]),
    });
    assert.equal(round?.draft, 'Salut', first.id);
    assert.equal(round?.attempts[0].eventId, receipt.id);

    const draft = readPracticeDraft(null, raw.id, earlier, 'practice', []);
    const sessionStorage = {getItem: () => JSON.stringify({...draft, answer: 'Bun', rules: 6})};
    Object.defineProperty(globalThis, 'window', {configurable: true, value: {sessionStorage}});
    try {
      const restored = readPracticeDraft(scope, raw.id, current, 'practice', []);
      assert.equal(restored.answer, 'Bun', raw.id);
      assert.equal(restored.droppedDraft, undefined, raw.id);
    } finally {
      Reflect.deleteProperty(globalThis, 'window');
    }
  }
});

test('rules 5 and 6 match the entire 2a77045 bank in both catalogs, including reserves and absent IDs', t => {
  try {
    execFileSync('git', ['cat-file', '-e', '2a77045^{commit}'], {cwd: root, stdio: 'ignore'});
  } catch {
    return t.skip('Git history unavailable for 2a77045');
  }
  const read = (file: string) => JSON.parse(execFileSync('git', ['show', '2a77045:site/content/deep/' + file + '.json'],
    {cwd: root, encoding: 'utf8', maxBuffer: 32 << 20}));
  const recovery = read('recovery');
  const levels = ['A0', 'A1', 'A2', 'B1', 'B2'];
  const original = new Map(levels.flatMap(level => (read(level) as DeepChapter[]).flatMap(raw =>
    addRecoveryChecks(raw, recovery).exercises.map(item => [item.id, item] as const))));
  for (const chapter of deepChapters) {
    const server = serverCatalog().studyChapters.get(chapter.id)!;
    for (const item of chapter.exercises) {
      const prior = original.get(item.id);
      const compact = server.exercises.find(key => key.id === item.id)!;
      for (const rules of [5, 6]) {
        const keys = [importAnswerKey(chapter, item, rules), importAnswerKey(server, compact, rules)];
        if (!prior) {
          assert.deepEqual(keys, [null, null], item.id);
          continue;
        }
        const receipt = {rules, answer: prior.answers[0], status: 'incorrect'} as StudyEvidence;
        const {exercise} = attemptReview(item, receipt, editions);
        for (const field of ['answers', 'kind', 'caseSensitive', 'punctuationSensitive', 'acceptMissingMarks'] as const) {
          for (const key of [...keys, exercise]) assert.deepEqual(key?.[field], prior[field], item.id + ' ' + field);
        }
        for (const field of ['prompt', 'explanation', 'hint', 'context', 'translation', 'choices'] as const) {
          assert.deepEqual(exercise[field], prior[field], item.id + ' ' + field);
        }
      }
      original.delete(item.id);
    }
  }
  assert.deepEqual([...original.keys()], []);
});
