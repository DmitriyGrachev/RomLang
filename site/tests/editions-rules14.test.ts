import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {deepChapterMap, deepChapters} from '../lib/course/deep.ts';
import {gradeDeepAnswer, type DeepAnswerKey} from '../lib/course/deep-grading.ts';
import {addRecoveryChecks} from '../lib/course/deep-recovery.ts';
import type {DeepChapter, StudyEvidence} from '../lib/course/deep-types.ts';
import {
  attemptReview, importAnswerKey, previousEditionNote, previousExercise, previousExerciseText, type ChapterEditions,
} from '../lib/course/editions.ts';
import {GRADING_RULES} from '../lib/course/grading-rules.ts';
import {spacePracticeAnswers} from '../lib/course/exercise-order.ts';

const archive: ChapterEditions = JSON.parse(readFileSync(new URL('../content/deep/editions.json', import.meta.url), 'utf8'));
const sourceOrder = new Map((JSON.parse(readFileSync(new URL('../content/deep/B2.json', import.meta.url), 'utf8')) as DeepChapter[])
  .flatMap(chapter => chapter.exercises).map((item, index) => [item.id, index]));
const earlierRules = [undefined, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];
const gradingKey = (item: DeepAnswerKey | null) => item && JSON.parse(JSON.stringify({
  kind: item.kind, answers: item.answers, caseSensitive: item.caseSensitive,
  punctuationSensitive: item.punctuationSensitive, acceptMissingMarks: item.acceptMissingMarks,
}));

test('rules 14 accept natural answers that were rejected before', () => {
  const accepted: Record<string, string> = {
    'G.A0.14.retention.01': 'Da, am rezervare. Sunt Elena.',
    'G.A0.17.retention.01': 'E ora 4.',
    'G.A0.16.practice.05': 'Aș vrea un ceai, vă rog.',
    'G.A1.03.practice.15': 'N-avem timp.',
    'G.A1.05.practice.16': 'El e profesor.',
    'G.A2.23.control.o2.1': 'Biblioteca e deschisă până la ora șapte.',
  };
  for (const [id, answer] of Object.entries(accepted)) {
    const chapter = deepChapterMap.get(id.split('.').slice(0, 3).join('.'))!;
    const item = chapter.exercises.find(exercise => exercise.id === id)!;
    assert.equal(gradeDeepAnswer(answer, item).status, 'correct', id);
    // An answer given earlier keeps its own key, and its review says that the task has changed.
    const earlier = importAnswerKey(chapter, item, 13)!;
    assert.equal(gradeDeepAnswer(answer, {...earlier, id}, 13).status, 'incorrect', id);
    const receipt = {rules: 13, answer, status: 'incorrect', canonical: earlier.answers[0]} as StudyEvidence;
    const review = attemptReview(item, receipt, archive);
    assert.deepEqual(review.exercise.answers, earlier.answers, id);
    assert.equal(review.note, previousEditionNote);
    assert.equal(review.result.status, 'incorrect');
    assert.equal(previousExerciseText(chapter, id, 13), true);
    assert.equal(previousExercise(chapter, id, 13), false, 'a typed draft stays');
    assert.equal(importAnswerKey(chapter, item, GRADING_RULES), item);
    assert.equal(attemptReview(item, {...receipt, rules: GRADING_RULES}, archive).note, undefined);
    assert.equal(previousExerciseText(chapter, id, GRADING_RULES), false);
  }
});

test('every answer given before rules 14 reads the same task and key as in c2fc887', t => {
  const cwd = new URL('../', import.meta.url);
  try {
    execFileSync('git', ['cat-file', '-e', 'c2fc887^{commit}'], {cwd, stdio: 'ignore'});
  } catch {
    return t.skip('Git history unavailable for c2fc887');
  }
  const read = (file: string) => JSON.parse(execFileSync('git', ['show', 'c2fc887:site/' + file + '.json'],
    {cwd, encoding: 'utf8', maxBuffer: 32 << 20}));
  const oldArchive: ChapterEditions = read('content/deep/editions');
  const index = read('lib/course/edition-index');
  const recovery = read('content/deep/recovery');
  const revised = new Set(deepChapters.flatMap(({exercises}) => exercises).map(({id}) => id)
    .filter(id => archive.exercises[id]?.before14));
  assert.ok(revised.size > 100, String(revised.size));
  let checked = 0;
  for (const raw of ['A0', 'A1', 'A2', 'B1', 'B2'].flatMap(level => read('content/deep/' + level)) as DeepChapter[]) {
    const old: DeepChapter = {...addRecoveryChecks(raw, recovery), editionIndex: index[raw.id]};
    const chapter = deepChapterMap.get(raw.id)!;
    const oldItems = new Map(old.exercises.map(item => [item.id, item]));
    assert.deepEqual(chapter.exercises.map(({id}) => id).sort(), [...oldItems.keys()].sort());
    for (const item of chapter.exercises) {
      const oldItem = oldItems.get(item.id)!;
      if (!revised.has(item.id)) {
        assert.deepEqual(item, oldItem, item.id);
        continue;
      }
      for (const rules of earlierRules) {
        const label = item.id + ' rules ' + rules;
        assert.deepEqual(gradingKey(importAnswerKey(chapter, item, rules)), gradingKey(importAnswerKey(old, oldItem, rules)), label);
        assert.equal(previousExercise(chapter, item.id, rules), previousExercise(old, item.id, rules), label);
        const receipt = {rules, answer: oldItem.answers[0] ?? 'text', status: 'correct', canonical: 'saved'} as StudyEvidence;
        const text = (review: ReturnType<typeof attemptReview>) => {
          const {answers, prompt, context, translation, choices, explanation, hint} = review.exercise;
          return JSON.stringify({answers, prompt, context, translation, choices, explanation, hint});
        };
        assert.equal(text(attemptReview(item, receipt, archive)), text(attemptReview(oldItem, receipt, oldArchive)), label);
        checked += 1;
      }
    }
  }
  assert.equal(checked, revised.size * earlierRules.length);
});

test('the added answers do not move a task, so a saved lesson resumes at the same step', () => {
  // B2 practice is spaced by its accepted answers.
  for (const chapter of deepChapters.filter(({level}) => level === 'B2')) {
    for (const revision of new Set(chapter.exercises.map(item => item.practiceRevision ?? 1))) {
      const series = chapter.exercises.filter(item => item.mode === 'practice' && (item.practiceRevision ?? 1) === revision);
      const authored = [...series].sort((a, b) => sourceOrder.get(a.id)! - sourceOrder.get(b.id)!);
      const before = spacePracticeAnswers(authored, item => archive.exercises[item.id]?.before14?.answers ?? item.answers);
      assert.deepEqual(series.map(({id}) => id), before.map(({id}) => id), chapter.id);
    }
  }
});
