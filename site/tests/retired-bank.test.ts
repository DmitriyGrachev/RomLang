import assert from 'node:assert/strict';
import test from 'node:test';
import retiredIds from '../content/deep/retired.json' with {type: 'json'};
import {deepChapters} from '../lib/course/deep.ts';
import {
  controlSeries, objectiveProgress, retentionAccess, retentionSeries,
} from '../lib/course/deep-progress.ts';
import type {DeepChapter, DeepExercise, StudyEvidence} from '../lib/course/deep-types.ts';
import {currentPracticeRevision} from '../lib/course/practice-progress.ts';
import {DAY_MS, FAMILIAR_CHECK_DAYS} from '../lib/course/review-schedules.ts';
import {validateStudyPayload} from '../lib/course/study-validation.ts';

// Берём банк после addRecoveryChecks. Новые уроки фраз проверяются по своему профилю.
const original = deepChapters.filter(c => c.level === 'A1' || /^G\.A0\.0[1-8]$/.test(c.id));
const retired = new Set(retiredIds);
const active = original.map(c => ({...c, exercises: c.exercises.filter(e => !retired.has(e.id))}));
const recognitionOnly = new Set(['G.A0.01.o2', 'G.A0.02.o3', 'G.A0.08.o1', 'G.A0.08.o2']);

test('выведенные ID существуют в прежнем банке, новые серии не меняют старые семьи', () => {
  assert.equal(retired.size, retiredIds.length);
  const all = new Map(original.flatMap(c => c.exercises.map(e => [e.id, e] as const)));
  for (const id of retired) {
    const item = all.get(id);
    assert.ok(item && (item.sinceSchedulePolicy ?? 1) < 5, id);
  }
  for (const chapter of original) {
    const prior = chapter.exercises.filter(e => (e.sinceSchedulePolicy ?? 1) < 5);
    const revision = currentPracticeRevision({exercises: prior}) + 1;
    const families = new Set(prior.map(e => e.familyId));
    for (const item of chapter.exercises.filter(e => e.sinceSchedulePolicy === 5)) {
      assert.ok(!families.has(item.familyId), item.id);
      families.add(item.familyId);
      if (item.mode === 'practice') assert.equal(item.practiceRevision, revision, item.id);
    }
  }
});

function independentChecks(chapter: DeepChapter, id: string, history: StudyEvidence[], now: number) {
  const practice = chapter.exercises.filter(e => e.mode === 'practice');
  const known = new Set(practice.map(e => e.familyId));
  assert.ok(practice.some(e => e.objectiveId === id && e.kind !== 'explain'), id);
  const checks = controlSeries(chapter, history, now).filter(e =>
    e.objectiveId === id && e.kind !== 'explain' && !known.has(e.familyId));
  const productive = checks.find(e => e.kind !== 'choice');
  const goal = chapter.objectives.find(o => o.id === id);
  assert.ok(productive || (goal?.skill === 'reading' && recognitionOnly.has(id)), id);
  const first = productive ?? checks[0];
  assert.ok(first, id);
  const second = checks.find(e => e.familyId !== first.familyId);
  assert.ok(second, id);
  return [first, second];
}

function attempt(chapter: DeepChapter, history: StudyEvidence[], item: DeepExercise, now: number, wrong = false) {
  if (item.mode !== 'practice') {
    assert.ok(retentionAccess(chapter, item, history, now).available, item.id);
  }
  const at = new Date(now).toISOString();
  const payload = validateStudyPayload({
    chapterId: chapter.id, action: 'attempt', exerciseId: item.id,
    answer: wrong ? 'eroare' : item.answers[0],
  }, new Map([[chapter.id, chapter]]), history, at, () => undefined);
  assert.equal(payload.status, wrong ? 'incorrect' : 'correct', item.id);
  // Синтетическая история именно для пула 5, включая его новые семьи отсрочки.
  history.push({...payload, schedulePolicy: 5, at, id: 'bank.' + history.length} as StudyEvidence);
}

function checkRetention(chapter: DeepChapter, id: string, history: StudyEvidence[], now: number) {
  const delayed = (time: number) => retentionSeries(chapter, history, time)
    .find(e => e.objectiveId === id && e.mode === 'retention');
  assert.equal(delayed(now), undefined, id);
  now += DAY_MS;
  const first = delayed(now);
  assert.ok(first && !first.recovery, id);
  attempt(chapter, history, first, now, true);
  assert.equal(objectiveProgress(chapter, history).find(o => o.id === id)?.independent, false, id);
  const reserve = delayed(++now);
  assert.ok(reserve?.recovery, id);
  assert.notEqual(first.familyId, reserve.familyId, id);
  for (const item of [first, reserve]) {
    assert.ok(!chapter.exercises.some(e => e.mode !== 'retention' && e.familyId === item.familyId), item.id);
  }
  const failed = history.slice();
  attempt(chapter, history, reserve, now);
  assert.ok(objectiveProgress(chapter, history).find(o => o.id === id)?.retained, id);

  // Даже после ошибки на резерве ученик сможет пройти повторную проверку.
  attempt(chapter, failed, reserve, now, true);
  now += FAMILIAR_CHECK_DAYS * DAY_MS;
  for (const item of retentionSeries(chapter, failed, now).filter(e => e.objectiveId === id)) {
    attempt(chapter, failed, item, now++);
  }
  assert.ok(objectiveProgress(chapter, failed).find(o => o.id === id)?.retained, id);
}

test('после двух ошибок на контроле остаётся путь к самостоятельному зачёту и отсрочке', () => {
  for (const chapter of active) {
    for (const {id} of chapter.objectives) {
      const history: StudyEvidence[] = [];
      let now = Date.UTC(2026, 11, 1, 10);
      const checks = independentChecks(chapter, id, history, now);
      for (const item of checks) attempt(chapter, history, item, now++, true);
      assert.equal(retentionAccess(chapter, checks[0], history, now).available, false, id);
      now += FAMILIAR_CHECK_DAYS * DAY_MS;
      for (const item of checks) attempt(chapter, history, item, now++);
      assert.ok(objectiveProgress(chapter, history).find(o => o.id === id)?.independent, id);
      assert.ok(retentionSeries(chapter, history, now + DAY_MS).some(e => e.objectiveId === id), id);
    }
  }
});

test('все цели доступны после практики, ошибки на отсрочке и ошибки на резерве', () => {
  for (const chapter of active) {
    const practice: StudyEvidence[] = [];
    let start = Date.UTC(2026, 11, 1, 10);
    for (const item of chapter.exercises) {
      if (item.mode === 'practice' && item.kind !== 'explain') attempt(chapter, practice, item, start++);
    }
    assert.ok(objectiveProgress(chapter, practice).every(o => !o.independent), chapter.id);
    for (const {id} of chapter.objectives) {
      const history = practice.slice();
      let now = start;
      for (const item of independentChecks(chapter, id, history, now)) attempt(chapter, history, item, now++);
      assert.ok(objectiveProgress(chapter, history).find(o => o.id === id)?.independent, id);
      checkRetention(chapter, id, history, now);
    }
  }
});
