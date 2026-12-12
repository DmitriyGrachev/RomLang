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

test('reading a vote, an activity log or a mediation note requires identifying the relevant groups and evidence', () => {
  for (const [id, correct, incomplete, mistaken] of [
    ['G.B2.36.control.t45', '31, majoritatea', '31', '31, toți'],
    ['G.B2.36.retention.t45', '75, votanților, locuitorilor', '75', '75, locuitorilor, votanților'],
    ['G.B1.35.control.t42', 'încărcarea, calitatea', 'nu', 'calitatea, încărcarea'],
    ['G.B1.35.retention.t42', 'ultima căutare, media lunară', 'da', 'media lunară, ultima căutare'],
    ['G.B2.37.retention.f60', 'orchestra, corul, miercuri', 'corul, orchestra, joi', 'corul, orchestra, miercuri'],
  ]) {
    const task = deepChapterMap.get(id.split('.').slice(0, 3).join('.'))!.exercises.find(t => t.id === id)!;
    assert.equal(gradeDeepAnswer(correct, task).status, 'correct', id);
    for (const answer of [incomplete, mistaken]) assert.equal(gradeDeepAnswer(answer, task).status, 'incorrect', id);
  }
});

test('direct replies from the recordings preserve their role, date and agreement', () => {
  for (const [id, position, correct, wrong] of [
    ['G.A1.25', 6, 'Ea-i Silvia.', 'Ea-i Diana.'],
    ['G.A1.26', 5, 'Mingea albastră e pentru copii.', 'Mingea neagră e pentru copii.'],
    ['G.A1.26', 6, 'Mingea neagră e pentru adulți.', 'Mingea albastră e pentru adulți.'],
    ['G.A2.35', 6, 'Repetiția de marți se mută miercuri.', 'Repetiția de miercuri se mută marți.'],
    ['G.B1.31', 3, 'Vlad e hotărât să aducă o chitară de acasă.', 'Vlad e hotărât să aducă un pian de acasă.'],
    ['G.B2.39', 3, 'Avea semințe de dovleac într-o cutie de ceai.', 'Avea ceai într-o cutie de semințe.'],
    ['G.B2.40', 7, 'Înăuntru erau boabe de orez.', 'Înăuntru era boabe de orez.'],
  ] as const) {
    const {questions, transferQuestions} = deepChapterMap.get(id)!.listening;
    const key = listeningAnswerKey([...questions, ...transferQuestions][position - 1]);
    assert.equal(gradeDeepAnswer(correct, key).status, 'correct', id);
    assert.equal(gradeDeepAnswer(wrong, key).status, 'incorrect', id);
  }
});

test('A2 accepts alternative dative forms and the future with ai să', () => {
  for (const [id, ...answers] of [
    ['G.A2.33.practice.f31', 'Mi-este dor'],
    ['G.A2.33.practice.f32', 'Mi-este teamă', 'Mi-este frică'],
    ['G.A2.33.control.f32', 'Mi-este teamă', 'Mi-este frică'],
    ['G.A2.33.retention.f31', 'Mi-este dor de'],
    ['G.A2.34.retention.f24', 'ai să pierzi'],
  ]) {
    const task = deepChapterMap.get(id.split('.').slice(0, 3).join('.'))!.exercises.find(t => t.id === id)!;
    for (const answer of answers) assert.equal(gradeDeepAnswer(answer, task).status, 'correct', id);
  }
});
