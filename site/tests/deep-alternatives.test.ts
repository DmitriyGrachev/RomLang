import assert from 'node:assert/strict';
import test from 'node:test';
import {deepChapterMap, deepExerciseMap} from '../lib/course/deep.ts';
import {DEEP_VERSION, gradeDeepAnswer} from '../lib/course/deep-grading.ts';
import {objectiveProgress} from '../lib/course/deep-progress.ts';
import type {StudyEvidence} from '../lib/course/deep-types.ts';
import {exercisePresentation} from '../lib/course/exercise-presentation.ts';
import {SCHEDULE_POLICY} from '../lib/course/retention-schedule.ts';

function exercise(id: string) {
  const item = deepExerciseMap.get('G.' + id);
  assert.ok(item, id);
  return item;
}

test('B2 recovery hints guide the choice without naming the missing forms', () => {
  for (const [id, forms] of [
    ['B2.03.o2.recovery', /(?:că|să)(?!\p{L})/u],
    ['B2.03.o3.recovery', /ar fi/u],
    ['B2.09.o2.recovery', /căruia|căreia|cărora/u],
  ] as const) {
    const item = exercise(id);
    assert.ok(item.hint);
    assert.doesNotMatch(item.hint, forms);
    assert.equal(exercisePresentation(item).input, 'short');
  }
});

test('a valid alternative in B2.25 recovery preserves a retained objective', () => {
  const chapter = deepChapterMap.get('G.B2.25')!;
  const recovery = exercise('B2.25.o2.recovery');
  const alternative = 'în cazul în care';
  assert.ok(recovery.prompt.includes('Argumentul rămâne valabil numai ___ eșantionul nu se schimbă.'));
  assert.equal(gradeDeepAnswer('in cazul in care', recovery).status, 'spelling');
  assert.equal(gradeDeepAnswer('numai dacă', recovery).status, 'incorrect');

  function attempt(key: string, day: string, answer?: string): StudyEvidence {
    const item = exercise('B2.25.' + key);
    const status = gradeDeepAnswer(answer ?? item.answers[0], item).status;
    return {
      id: item.id, chapterId: chapter.id, chapterVersion: DEEP_VERSION, action: 'attempt',
      exerciseId: item.id, objectiveId: item.objectiveId, familyId: item.familyId, mode: item.mode,
      at: day + 'T12:00:00Z', skill: 'reading', status, assisted: false, novel: true,
      schedulePolicy: SCHEDULE_POLICY,
    };
  }
  const history = [
    attempt('control.02', '2026-11-01', alternative),
    attempt('control.10', '2026-11-02'),
    attempt('retention.06', '2026-11-04'),
  ];
  const progress = (events: StudyEvidence[]) =>
    objectiveProgress(chapter, events).find(o => o.id === recovery.objectiveId)!;
  assert.equal(progress(history).retained, true);
  for (const answer of ['dacă', alternative, 'pentru că']) {
    const result = progress([...history, attempt('o2.recovery', '2026-11-12', answer)]);
    assert.equal(result.evidence.length, 4);
    assert.equal(result.retained, answer !== 'pentru că', answer);
  }
});

test('equivalent gaps accept the same forms while respecting the fixed frame', () => {
  const cases: [string[], string[], string[]][] = [
    [['B1.17.retention.o1.1', 'B1.17.o1.recovery'], ['întrucât', 'căci', 'dat fiind că'], ['ca să']],
    [['B2.14.control.05', 'B2.14.retention.01', 'B2.14.control.09', 'B2.14.o1.recovery'],
      ['dacă', 'de'], ['că']],
    [['B2.14.control.02', 'B2.14.retention.03'], ['să', 'ca noi să'], ['ca voi să', 'că']],
    [['B2.19.control.02', 'B2.19.o2.recovery'], ['spre exemplu', 'spre pildă'], ['deci']],
    [['B2.20.control.07', 'B2.20.o3.recovery'], ['dacă', 'în cazul în care'], ['deși']],
    [['B2.20.retention.07'], ['dacă'], ['în cazul în care']],
  ];
  for (const [ids, accepted, rejected] of cases) {
    for (const id of ids) {
      const item = exercise(id);
      assert.equal(exercisePresentation(item).input, 'short', id);
      for (const answer of accepted) assert.equal(gradeDeepAnswer(answer, item).status, 'correct', id + ' ' + answer);
      for (const answer of rejected) assert.equal(gradeDeepAnswer(answer, item).status, 'incorrect', id + ' ' + answer);
    }
  }
});
