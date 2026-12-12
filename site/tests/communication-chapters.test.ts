import assert from 'node:assert/strict';
import test from 'node:test';
import {buildCoverage} from '../lib/course/coverage.ts';
import {deepChapterMap} from '../lib/course/deep.ts';
import {gradeDeepAnswer} from '../lib/course/deep-grading.ts';
import {listeningAnswerKey} from '../lib/course/listening-answers.ts';
import {communicationChapters} from './fixtures/communication-chapters.ts';

test('each communication topic has translated examples and three separate exercise families on one objective', () => {
  const seen = new Set<string>();
  for (const [id, {topics}] of communicationChapters) {
    const chapter = deepChapterMap.get(id)!;
    assert.equal(chapter.sinceSchedulePolicy, 4, id);
    assert.equal(chapter.objectives.length, 3, id);
    assert.ok((chapter.vocabulary?.length ?? 0) >= topics.length, id);
    const tasks = new Map(chapter.exercises.map(item => [item.id, item]));
    for (const [i, topic] of topics.entries()) {
      assert.ok(!seen.has(topic), topic);
      seen.add(topic);
      const examples = chapter.examples.slice(i * 2, i * 2 + 2);
      assert.equal(new Set(examples.map(ex => ex.ro)).size, 2, topic);
      assert.ok(examples.every(ex => ex.ro.trim() && ex.ru.trim() && ex.why.trim()), topic);
      const objectives = new Set<string>();
      for (const mode of ['practice', 'control', 'retention']) {
        const taskId = [id, mode, topic.toLowerCase()].join('.');
        const task = tasks.get(taskId);
        assert.ok(task, taskId);
        assert.equal(task.mode, mode, taskId);
        assert.equal(task.familyId, taskId, taskId);
        assert.notEqual(task.kind, 'explain', taskId);
        objectives.add(task.objectiveId);
      }
      assert.equal(objectives.size, 1, topic);
    }
    for (const row of buildCoverage(chapter, [])) {
      assert.equal(row.editorial, 'available', row.objective.id + ' ' + [...row.gaps, ...row.unlinked]);
    }
  }
  assert.equal(seen.size, 130);
});

test('both listening scenarios take short and full answers without duplicating prepositions', () => {
  for (const id of communicationChapters.keys()) {
    const {listening} = deepChapterMap.get(id)!;
    for (const group of [listening.questions, listening.transferQuestions]) {
      assert.equal(group.length, 4, id);
      for (const question of group) {
        const key = listeningAnswerKey(question);
        assert.ok(question.frames?.length || question.format === 'full', id + ' ' + question.prompt);
        for (const answer of key.answers) {
          assert.doesNotMatch(answer, /(?:^|\s)(la|în|din|cu|pe|pentru|spre|până|de)\s+\1(?=\s|$)/iu, id);
          assert.equal(gradeDeepAnswer(answer, key).status, 'correct', id + ' ' + answer);
        }
      }
    }
  }
});
