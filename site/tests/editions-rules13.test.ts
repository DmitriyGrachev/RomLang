import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {deepChapterMap, deepChapters} from '../lib/course/deep.ts';
import type {DeepAnswerKey} from '../lib/course/deep-grading.ts';
import {addRecoveryChecks} from '../lib/course/deep-recovery.ts';
import type {DeepChapter, StudyEvidence} from '../lib/course/deep-types.ts';
import {
  attemptReview, importAnswerKey, previousEditionNote, previousExercise, type ChapterEditions,
} from '../lib/course/editions.ts';
import {GRADING_RULES} from '../lib/course/grading-rules.ts';

const archive: ChapterEditions = JSON.parse(readFileSync(new URL('../content/deep/editions.json', import.meta.url), 'utf8'));
const earlierRules = [undefined, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12];
const gradingKey = (item: DeepAnswerKey | null) => item && JSON.parse(JSON.stringify({
  kind: item.kind, answers: item.answers, caseSensitive: item.caseSensitive,
  punctuationSensitive: item.punctuationSensitive, acceptMissingMarks: item.acceptMissingMarks,
}));

test('rules 13 keep the earlier text and key for old answers and never take an answer away', () => {
  const chapter = deepChapterMap.get('G.A2.34')!;
  const item = chapter.exercises.find(({id}) => id === 'G.A2.34.practice.f24')!;
  const earlier = archive.exercises[item.id].before13!;
  assert.ok(item.answers.length > earlier.answers.length);
  for (const rules of [7, 8, 9, 10, 11, 12]) {
    assert.deepEqual(importAnswerKey(chapter, item, rules)?.answers, earlier.answers, String(rules));
    assert.equal(previousExercise(chapter, item.id, rules), false, 'a typed draft stays with the clarified task');
    const review = attemptReview(item, {rules, answer: earlier.answers[0], status: 'correct'} as StudyEvidence, archive);
    assert.equal(review.exercise.prompt, earlier.prompt);
    assert.equal(review.note, previousEditionNote);
    assert.equal(review.result.status, 'correct');
  }
  assert.equal(importAnswerKey(chapter, item, GRADING_RULES), item);
  const review = attemptReview(item, {rules: GRADING_RULES, answer: item.answers[0], status: 'correct'} as StudyEvidence, archive);
  assert.equal(review.exercise, item);
  assert.equal(review.note, undefined);

  let revised = 0;
  for (const exercise of deepChapters.flatMap(({exercises}) => exercises)) {
    const before = archive.exercises[exercise.id]?.before13;
    if (!before) continue;
    revised += 1;
    assert.equal(before.kind, exercise.kind, exercise.id);
    assert.ok(before.answers.every(answer => exercise.answers.includes(answer)), exercise.id);
  }
  assert.ok(revised > 40, String(revised));
});

test('every answer given before rules 13 reads the same task and key as in 29b421a', t => {
  const cwd = new URL('../', import.meta.url);
  try {
    execFileSync('git', ['cat-file', '-e', '29b421a^{commit}'], {cwd, stdio: 'ignore'});
  } catch {
    return t.skip('Git history unavailable for 29b421a');
  }
  const read = (file: string) => JSON.parse(execFileSync('git', ['show', '29b421a:site/' + file + '.json'],
    {cwd, encoding: 'utf8', maxBuffer: 32 << 20}));
  const oldArchive: ChapterEditions = read('content/deep/editions');
  const index = read('lib/course/edition-index');
  const recovery = read('content/deep/recovery');
  let checked = 0;
  for (const raw of ['A0', 'A1', 'A2', 'B1', 'B2'].flatMap(level => read('content/deep/' + level)) as DeepChapter[]) {
    const old: DeepChapter = {...addRecoveryChecks(raw, recovery), editionIndex: index[raw.id]};
    const chapter = deepChapterMap.get(raw.id)!;
    // Some chapters are put in teaching order when they load, so the tasks are matched by ID.
    const oldItems = new Map(old.exercises.map(item => [item.id, item]));
    assert.deepEqual(chapter.exercises.map(({id}) => id).sort(), [...oldItems.keys()].sort());
    for (const item of chapter.exercises) {
      const oldItem = oldItems.get(item.id)!;
      for (const rules of earlierRules) {
        const label = item.id + ' rules ' + rules;
        assert.deepEqual(gradingKey(importAnswerKey(chapter, item, rules)), gradingKey(importAnswerKey(old, oldItem, rules)), label);
        assert.equal(previousExercise(chapter, item.id, rules), previousExercise(old, item.id, rules), label);
        const receipt = {rules, answer: item.answers[0] ?? 'text', status: 'correct', canonical: 'saved'} as StudyEvidence;
        const text = (review: ReturnType<typeof attemptReview>) => {
          const {prompt, context, translation, choices, explanation, hint} = review.exercise;
          return JSON.stringify({prompt, context, translation, choices, explanation, hint});
        };
        assert.equal(text(attemptReview(item, receipt, archive)), text(attemptReview(oldItem, receipt, oldArchive)), label);
        checked += 1;
      }
    }
  }
  assert.ok(checked > 30_000, String(checked));
});
