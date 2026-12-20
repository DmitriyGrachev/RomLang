import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {isDeepStrictEqual} from 'node:util';
import {deepChapterMap} from '../lib/course/deep.ts';
import {addRecoveryChecks} from '../lib/course/deep-recovery.ts';
import type {DeepChapter, StudyEvidence} from '../lib/course/deep-types.ts';
import {
  attemptReview, importAnswerKey, previousExercise, previousExerciseText, productiveEdition,
  productiveHelp, workTask, writingDraft, type ChapterEditions,
} from '../lib/course/editions.ts';
import {writingAssignment} from '../lib/course/deep-writing.ts';

test('A2 feedback changes preserve drafts, keys and recorded grades through rules 10', () => {
  const chapter = deepChapterMap.get('G.A2.02')!;
  const item = chapter.exercises[0];
  const before11 = {hint: 'Старая подсказка', explanation: 'Старый разбор'};
  const owner = {...chapter, editionIndex: {[item.id]: {before11: true as const}}};
  const archive = {exercises: {[item.id]: {before11}}, productive: {}};
  for (const rules of [undefined, 2, 4, 5, 6, 7, 8, 9, 10, 11, 12]) {
    const receipt = {rules, answer: item.answers[0], status: 'incorrect', canonical: 'saved'} as StudyEvidence;
    const review = attemptReview(item, receipt, archive);
    const current = rules === 11 || rules === 12;
    assert.deepEqual(review.exercise, current ? item : {...item, ...before11});
    assert.deepEqual(review.result, {status: 'incorrect', canonical: 'saved'});
    assert.equal(previousExerciseText(owner, item.id, rules), !current);
    assert.equal(previousExercise(owner, item.id, rules), false);
    assert.equal(importAnswerKey(owner, item, rules), item);
  }
});

test('writing help and drafts stay with their own assignment across three editions', () => {
  const chapter = deepChapterMap.get('G.A2.04')!;
  const id = chapter.id + '.writing.transfer';
  const owner = {...chapter, editionIndex: {[id]: {edition: 3}}};
  const current = writingAssignment(chapter, 'transfer');
  const base = {...current, prompt: 'First'};
  const previous = {...current, prompt: 'Second'};
  const archive = {productive: {[id]: {edition: 3, base, previous}}, exercises: {}};
  const draft = {action: 'draft', chapterId: chapter.id, skill: 'writing', scenario: 'transfer', edition: 2} as StudyEvidence;
  const help = {...draft, targetId: id, action: 'help'} as StudyEvidence;
  for (const edition of [undefined, 1, 2, 3]) {
    const work = {...draft, edition};
    assert.deepEqual(workTask(owner, work, archive), edition === 3 ? current : edition === 2 ? previous : base);
    assert.equal(productiveHelp(owner, [help], 'writing', 'transfer', work), edition === 2);
    assert.equal(writingDraft(owner, [work], 'transfer'), edition === 3 ? work : undefined);
  }
});

test('A1 and A2 retain all previous assignments and A2 feedback from 68e3813', t => {
  const cwd = new URL('../', import.meta.url);
  try {
    execFileSync('git', ['cat-file', '-e', '68e3813^{commit}'], {cwd, stdio: 'ignore'});
  } catch {
    return t.skip('Git history unavailable for 68e3813');
  }
  const read = (file: string) => JSON.parse(execFileSync('git', ['show', '68e3813:site/' + file + '.json'],
    {cwd, encoding: 'utf8', maxBuffer: 32 << 20}));
  const oldArchive: ChapterEditions = read('content/deep/editions');
  const archive: ChapterEditions = JSON.parse(readFileSync(new URL('content/deep/editions.json', cwd), 'utf8'));
  const index = read('lib/course/edition-index');
  const recovery = read('content/deep/recovery');
  for (const raw of [...read('content/deep/A1'), ...read('content/deep/A2')] as DeepChapter[]) {
    const old: DeepChapter = {...addRecoveryChecks(raw, recovery), editionIndex: index[raw.id]};
    const current = deepChapterMap.get(raw.id)!;
    for (const [skill, scenario] of [['speaking', 'main'], ['writing', 'main'], ['writing', 'transfer']] as const) {
      const last = productiveEdition(old, skill, scenario);
      const task = (chapter: DeepChapter) => skill === 'speaking' ? chapter.speaking : writingAssignment(chapter, scenario);
      const changed = !isDeepStrictEqual(task(old), task(current));
      assert.equal(productiveEdition(current, skill, scenario), last + Number(changed), raw.id);
      for (const edition of [undefined, 1, last]) {
        const work = {skill, scenario, edition, at: '2026-11-28T12:00:00Z'} as StudyEvidence;
        assert.deepEqual(workTask(current, work, archive), workTask(old, work, oldArchive), raw.id);
      }
    }
    if (raw.level !== 'A2') continue;
    assert.deepEqual(current.exercises.map(e => e.id), old.exercises.map(e => e.id));
    for (const [i, item] of current.exercises.entries()) {
      for (const rules of [undefined, 2, 4, 5, 6, 7, 8, 9, 10]) {
        const receipt = {rules, answer: '', status: 'incorrect'} as StudyEvidence;
        assert.equal(previousExercise(current, item.id, rules), previousExercise(old, item.id, rules), item.id);
        const key = importAnswerKey(old, old.exercises[i], rules);
        assert.deepEqual(importAnswerKey(current, item, rules)?.answers, key?.answers, item.id);
        if (!key) continue;
        const expected = attemptReview(old.exercises[i], receipt, oldArchive);
        const review = attemptReview(item, receipt, archive);
        for (const field of ['hint', 'explanation', 'answers', 'prompt'] as const) {
          assert.deepEqual(review.exercise[field], expected.exercise[field], item.id);
        }
      }
    }
  }
});
