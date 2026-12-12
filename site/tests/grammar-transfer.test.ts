import assert from 'node:assert/strict';
import test from 'node:test';
import {deepChapterMap} from '../lib/course/deep.ts';
import {gradeDeepAnswer, objectiveProgress, validateStudyPayload} from '../lib/course/deep-engine.ts';
import type {StudyEvidence} from '../lib/course/deep-types.ts';

function task(chapterId: string, suffix: string) {
  const item = deepChapterMap.get(chapterId)!.exercises.find(e => e.id === chapterId + '.' + suffix);
  assert.ok(item, chapterId + '.' + suffix);
  return item;
}

test('spelling, commas and adverbs alone do not certify another skill', () => {
  for (const [chapterId, series, partial, incomplete] of [
    ['G.A2.16', 'a097', 'nicio, nici un', 'nici un, niciun'],
    ['G.B1.05', 'a286', 'Trenurile, care le așteptăm, ajung după miezul nopții.',
      'Cutiile pe care s-au udat se întorc la depozit.'],
    ['G.B1.01', 'a161', 'cu voce tare, de multe ori', 'Zi de zi, în grabă'],
  ]) {
    const chapter = deepChapterMap.get(chapterId)!;
    const control = task(chapterId, 'control.' + series);
    const delayed = task(chapterId, 'retention.' + series);
    assert.equal(delayed.objectiveId, control.objectiveId);
    function grade(first: string, second: string) {
      const history: StudyEvidence[] = [];
      for (const [i, item] of [control, delayed].entries()) {
        const at = '2026-01-0' + (i + 1) + 'T10:00:00.000Z';
        const payload = validateStudyPayload({
          action: 'attempt', chapterId, exerciseId: item.id, answer: i ? second : first,
        }, deepChapterMap, history, at);
        history.push({...payload, at, id: item.id} as StudyEvidence);
      }
      return objectiveProgress(chapter, history).find(o => o.id === control.objectiveId)!;
    }
    const wrong = grade(partial, incomplete);
    assert.equal(wrong.independent, false, series);
    assert.equal(wrong.retained, false, series);
    assert.equal(grade(control.answers[0], incomplete).retained, false, series);
    assert.equal(grade(control.answers[0], delayed.answers[0]).retained, true, series);
  }
});

test('targeted checks require the specified expression and open transfer accepts synonyms', () => {
  for (const [chapter, series, target, alternate] of [
    ['G.B2.10', 'a176', 'împotriva', 'contra'],
    ['G.B2.35', 'a185', 'odată cu', 'simultan cu'],
    ['G.B2.35', 'a185', 'odată cu', 'concomitent cu'],
    ['G.B2.35', 'a214', 'ca urmare a', 'drept urmare a'],
    ['G.B1.02', 'a229', 'imediat ce', 'îndată ce'],
  ]) {
    for (const mode of ['control', 'retention']) {
      const item = task(chapter, mode + '.' + series);
      assert.ok(item.answers.every(key => key.includes(target)), item.id);
      assert.equal(gradeDeepAnswer(item.answers[0].replace(target, alternate), item).status, 'incorrect', item.id);
    }
    const free = task(chapter, 'control.' + series + '-transfer');
    assert.equal(gradeDeepAnswer(free.answers[0].replace(target, alternate), free).status, 'correct', free.id);
  }
});

test('the example and inference markers cannot trade places, and eu is optional in a recommendation', () => {
  for (const [suffix, first, second] of [
    ['a213', 'De exemplu', 'Așadar'],
    ['a215', 'Drept urmare', 'De exemplu'],
  ]) {
    const item = task('G.B2.19', 'retention.' + suffix);
    assert.equal(gradeDeepAnswer(first + ' / ' + second, item).status, 'correct');
    assert.equal(gradeDeepAnswer(second + ' / ' + first, item).status, 'incorrect');
  }
  for (const suffix of ['practice.a293', 'control.a293', 'retention.a293', 'control.a293-transfer']) {
    const item = task('G.B2.31', suffix);
    assert.equal(gradeDeepAnswer('eu ' + item.answers[0], item).status, 'correct');
  }
});
