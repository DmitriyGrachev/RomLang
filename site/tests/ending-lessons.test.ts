import assert from 'node:assert/strict';
import test from 'node:test';
import {deepChapterMap, deepExerciseMap} from '../lib/course/deep.ts';
import {DEEP_VERSION, gradeDeepAnswer, retentionSeries} from '../lib/course/deep-engine.ts';
import type {StudyEvidence} from '../lib/course/deep-types.ts';
import {selectStudySessionItems} from '../lib/course/study-session.ts';

test('article and present-tense transfer reaches a five-item practice round, control and the first review', () => {
  for (const source of ['G.A1.05','G.A1.06','G.A1.10','G.A1.11']) {
    const chapter = deepChapterMap.get(source)!;
    const round = selectStudySessionItems({source, size:5, id:source+'~5'}, []);
    assert.ok(round.some(row => deepExerciseMap.get(row.exerciseId)?.context), source);
    const firstControl = chapter.exercises.find(item => item.mode === 'control')!;
    assert.ok(firstControl.context && firstControl.translation, firstControl.id);
    const controls = chapter.exercises.filter(item => item.mode === 'control').map((item): StudyEvidence => ({
      id: item.id, chapterId: source, chapterVersion: DEEP_VERSION, action: 'attempt', skill: 'grammar',
      objectiveId: item.objectiveId, familyId: item.familyId, mode: item.mode, exerciseId: item.id,
      at: '2026-01-01T10:00:00Z', assisted: false, status: 'correct', novel: true,
    }));
    assert.deepEqual(retentionSeries(chapter, []), []);
    const freshReview = retentionSeries(chapter, controls, Date.parse('2026-01-02T10:00:00Z'));
    assert.deepEqual(freshReview.map(item => item.objectiveId), chapter.objectives.map(goal => goal.id));
    for (const item of freshReview) {
      assert.ok(item.context && item.translation, item.id);
      assert.ok(chapter.exercises.filter(e => e.mode !== 'retention').every(e => e.familyId !== item.familyId));
    }
  }
});

test('article responses distinguish first mention, a visible referent and a previously identified plural', () => {
  for (const [id, correct, incorrect] of [
    ['G.A1.06.control.rucsac-in-vitrina','un rucsac, rucsacul','rucsacul, un rucsac'],
    ['G.A1.06.retention.banca-din-statie','Banca','O bancă'],
    ['G.A1.06.retention.cutii-pentru-cadouri','cutiile albe','cutii albe'],
    ['G.A1.05.control.papetarie-creion','un creion','o creion'],
    ['G.A1.05.retention.otet-in-salata','niște oțet','niște oțeturi'],
  ]) {
    const exercise = deepExerciseMap.get(id)!;
    assert.equal(gradeDeepAnswer(correct,exercise).status,'correct',id);
    assert.equal(gradeDeepAnswer(incorrect,exercise).status,'incorrect',id);
  }
});

test('independent verb responses require the person and model of each verb, including previously unseen lemmas', () => {
  for (const [id, correct, incorrect] of [
    ['G.A1.10.control.solisti-si-ora','cântă, hotărăsc','cântă, hotărăște'],
    ['G.A1.10.control.grup-la-parter','coborâți, cerem','coboară, cerem'],
    ['G.A1.10.retention.eticheta-pentru-colet','lipesc, vorbesc','lipesc, vorbește'],
    ['G.A1.10.retention.autobuz-statie','Nu coborâți aici?','Nu coborâți aici.'],
    ['G.A1.11.control.vizita-duminica','vin, văd','vine, văd'],
    ['G.A1.11.control.apa-la-casa','luăm, bei','luăm, bea'],
    ['G.A1.11.retention.filmul-din-nou','revedem, vedeți','revedem, vedem'],
  ]) {
    const exercise = deepExerciseMap.get(id)!;
    assert.equal(gradeDeepAnswer(correct,exercise).status,'correct',id);
    assert.equal(gradeDeepAnswer(incorrect,exercise).status,'incorrect',id);
  }
});

test('the routine and speech checks accept natural alternatives and ask learners to supply the time expression', () => {
  const routine = deepExerciseMap.get('G.A1.10.control.motor-in-fiecare-zi')!;
  assert.doesNotMatch([routine.context,routine.prompt,routine.hint].join(' '),/în fiecare dimineață/i);
  assert.equal(gradeDeepAnswer('pornim, în fiecare dimineață',routine).status,'correct');
  const habit = deepExerciseMap.get('G.A1.10.retention.ziua-pentru-film')!;
  for (const adverb of ['De obicei','De regulă','În general']) {
    assert.equal(gradeDeepAnswer(adverb+', hotărăsc',habit).status,'correct');
  }
  const language = deepExerciseMap.get('G.A1.10.control.vorba-cu-sora')!;
  for (const answer of ['Nu vorbești franceză?','Tu nu vorbești în franceză?']) {
    assert.equal(gradeDeepAnswer(answer,language).status,'correct');
  }
});
