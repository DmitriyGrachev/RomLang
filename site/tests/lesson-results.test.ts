import assert from 'node:assert/strict';
import test from 'node:test';
import {deepChapterMap} from '../lib/course/deep.ts';
import type {StudyEvidence} from '../lib/course/deep-types.ts';
import {emptyLessonSession, lessonResults, reconcileLessonSession} from '../lib/course/lesson-session.ts';
import {buildLessonSteps, isVisibleLessonStep, lessonPracticePayload} from '../lib/course/lesson-steps.ts';
import {validateStudyPayload} from '../lib/course/study-validation.ts';

for (const [chapterId, total, families] of [['G.A1.10', 24, 14], ['G.A1.03', 15, 9]] as const) {
  test(`${chapterId}: знакомые семьи и новый проход без помощи не снижают итог`, () => {
    const chapter = deepChapterMap.get(chapterId)!;
    const base = buildLessonSteps(chapter, []);
    const history: StudyEvidence[] = [];

    function run(missFirst = false) {
      const receipts: Record<string, string> = {};
      for (const step of base) {
        if (step.kind !== 'practice' || !isVisibleLessonStep(step)) continue;
        const answer = missFirst ? '???' : step.exercise.answers[0] ?? 'Răspuns liber.';
        missFirst = false;
        const id = 'attempt-' + history.length;
        const at = new Date(Date.UTC(2026, 11, 19, 10, 0, history.length)).toISOString();
        const payload = validateStudyPayload(lessonPracticePayload(chapterId, step, answer, false),
          deepChapterMap, history, at, () => undefined);
        history.push({...payload, id, at} as StudyEvidence);
        receipts[step.id] = id;
      }
      const result = reconcileLessonSession(base, {...emptyLessonSession, index: base.length, receipts}, {
        chapterId, history: new Map(history.map(event => [event.id, event])), conflicts: new Map(), hasPending: false,
      });
      return result;
    }

    for (const expectedNovel of [families, 0]) {
      const {steps, attempts, unconfirmedAttempts} = run();
      assert.equal([...attempts.values()].filter(item => item.novel && item.status === 'correct').length, expectedNovel);
      assert.deepEqual(lessonResults(steps, attempts, unconfirmedAttempts, {chapter, history}),
        {firstRight: total, total, pending: 1});
    }

    const {steps, attempts, unconfirmedAttempts} = run(true);
    const repair = steps.find(step => step.kind === 'practice' && step.repair);
    assert.ok(repair?.kind === 'practice');
    attempts.set(repair.id, {...attempts.get(repair.exercise.id)!, id: 'repair', assisted: true, status: 'correct'});
    assert.deepEqual(lessonResults(steps, attempts, unconfirmedAttempts, {chapter, history}),
      {firstRight: total - 1, total, pending: 1});
  });
}
