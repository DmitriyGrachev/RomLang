import assert from 'node:assert/strict';
import {stressMarker} from '../lib/course/exercise-presentation.ts';
import test from 'node:test';
import retiredIds from '../content/deep/retired.json' with {type: 'json'};
import {deepChapterMap, deepChapters} from '../lib/course/deep.ts';
import {DEEP_VERSION, gradeDeepAnswer} from '../lib/course/deep-grading.ts';
import {
  controlSeries, objectiveProgress, retentionAccess, retentionSeries,
} from '../lib/course/deep-progress.ts';
import type {DeepChapter, DeepExercise, StudyEvidence} from '../lib/course/deep-types.ts';
import {isRetiredExercise} from '../lib/course/learner-path.ts';
import {practiceItems} from '../lib/course/practice-draft.ts';
import {chapterPracticeProgress, currentPracticeRevision} from '../lib/course/practice-progress.ts';
import {DAY_MS, FAMILIAR_CHECK_DAYS} from '../lib/course/review-schedules.ts';
import {validateStudyPayload} from '../lib/course/study-validation.ts';

// Берём банк после addRecoveryChecks. Новые уроки фраз проверяются по своему профилю.
const original = deepChapters.filter(c => c.level === 'A1' || /^G\.A0\.0[1-8]$/.test(c.id));
const retired = new Set(retiredIds);
const recognitionOnly = new Set(['G.A0.01.o2', 'G.A0.02.o3', 'G.A0.08.o1', 'G.A0.08.o2']);
const startTime = Date.UTC(2026, 11, 1, 10);

test('выведенные ID существуют в прежнем банке, новые серии не меняют старые семьи', () => {
  assert.equal(retired.size, retiredIds.length);
  const all = new Map(original.flatMap(c => c.exercises.map(e => [e.id, e] as const)));
  for (const id of retired) {
    const item = all.get(id);
    assert.ok(item && (item.sinceSchedulePolicy ?? 1) < 5, id);
  }
  for (const chapter of original) {
    for (const item of chapter.exercises) {
      assert.equal(isRetiredExercise(item.id), retired.has(item.id), item.id);
      assert.equal(isRetiredExercise(item.id, 4), false, item.id);
    }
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

test('выведенные задания сохраняют оценку при воспроизведении, а при поздней отправке идут в тренировку', () => {
  const at = new Date(startTime).toISOString();
  for (const chapter of original) {
    for (const item of chapter.exercises.filter(e => retired.has(e.id))) {
      const saved = {
        chapterId: chapter.id, action: 'attempt', exerciseId: item.id, schedulePolicy: 4,
        answer: 'răspuns vechi', status: 'correct', canonical: 'cheie veche',
      };
      const replay = validateStudyPayload(saved, deepChapterMap, [], at, () => undefined, undefined, true);
      assert.equal(replay.status, saved.status, item.id);
      assert.equal(replay.canonical, saved.canonical, item.id);
      assert.equal(replay.schedulePolicy, 4, item.id);
      assert.equal(replay.intent, undefined, item.id);
      const late = validateStudyPayload(saved, deepChapterMap, [], at, () => undefined, undefined, 'receipt');
      assert.equal(late.schedulePolicy, 5, item.id);
      assert.equal(late.intent, 'training', item.id);
      assert.equal(retentionAccess(chapter, item, [], startTime).available, false, item.id);
    }
  }
});

test('все активные семьи практики и контроля доступны через отбор урока', () => {
  for (const chapter of original) {
    for (const mode of ['practice', 'control'] as const) {
      const expected = chapter.exercises.filter(e => e.mode === mode && !retired.has(e.id));
      const selected = practiceItems(chapter, mode, [], undefined, startTime);
      assert.deepEqual(selected.map(e => e.id).sort(), expected.map(e => e.id).sort(), chapter.id);
    }
  }
});

function independentChecks(chapter: DeepChapter, id: string, history: StudyEvidence[], now: number) {
  const practice = practiceItems(chapter, 'practice', history, id, now);
  const known = new Set(chapter.exercises.filter(e => e.mode === 'practice').map(e => e.familyId));
  assert.ok(practice.some(e => e.kind !== 'explain'), id);
  const checks = controlSeries(chapter, history, now).filter(e =>
    e.objectiveId === id && e.kind !== 'explain' && !known.has(e.familyId));
  const productive = checks.find(e => e.kind !== 'choice' && !e.tokens);
  const goal = chapter.objectives.find(o => o.id === id);
  assert.ok(productive || (goal?.skill === 'reading' && recognitionOnly.has(id)), id);
  const first = productive ?? checks[0];
  assert.ok(first, id);
  const second = checks.find(e => e.familyId !== first.familyId);
  assert.ok(second, id);
  return [first, second];
}

function attempt(chapter: DeepChapter, history: StudyEvidence[], item: DeepExercise, now: number,
  answer = item.answers[0], expected = 'correct') {
  assert.ok(!retired.has(item.id), item.id);
  if (item.mode !== 'practice') {
    const helped = history.some(e => e.action === 'help' && e.targetId === item.id);
    assert.equal(retentionAccess(chapter, item, history, now).available, !helped, item.id);
  }
  const at = new Date(now).toISOString();
  const payload = validateStudyPayload({
    chapterId: chapter.id, action: 'attempt', exerciseId: item.id, answer,
  }, deepChapterMap, history, at, () => undefined);
  assert.equal(payload.status, expected, item.id);
  assert.equal(payload.schedulePolicy, 5, item.id);
  if (item.mode === 'practice' && item.sinceSchedulePolicy === 5) {
    assert.equal(payload.practiceRevision, item.practiceRevision, item.id);
  }
  history.push({...payload, at, id: 'bank.' + history.length} as StudyEvidence);
}

test('подсказка на первом контроле и один самостоятельный ответ не закрывают цель', () => {
  for (const chapter of original) {
    for (const {id} of chapter.objectives) {
      const history: StudyEvidence[] = [];
      const [first, second] = independentChecks(chapter, id, history, startTime);
      const at = new Date(startTime).toISOString();
      const help = validateStudyPayload({
        chapterId: chapter.id, action: 'help', targetId: first.id,
      }, deepChapterMap, history, at, () => undefined);
      history.push({...help, at, id: 'help'} as StudyEvidence);
      attempt(chapter, history, first, startTime + 1);
      assert.equal(history.at(-1)?.assisted, true, first.id);
      attempt(chapter, history, second, startTime + 2);
      assert.equal(history.at(-1)?.assisted, false, second.id);
      assert.equal(objectiveProgress(chapter, history).find(o => o.id === id)?.independent, false, id);
    }
  }
});

test('G.A0.06.o1 готовит к сравнению двух звучаний конечного i до контроля', () => {
  const chapter = deepChapterMap.get('G.A0.06')!;
  const item = practiceItems(chapter, 'practice', [], 'G.A0.06.o1', startTime)
    .find(e => e.sinceSchedulePolicy === 5 && e.audio === 'Studenți. Taxi.');
  assert.ok(item);
  assert.equal(item.kind, 'transform');
  assert.match(item.prompt, /конечное i не образует слога/);
  assert.equal(gradeDeepAnswer('studenți', item).status, 'correct');
  assert.equal(gradeDeepAnswer('taxi', item).status, 'incorrect');
  assert.equal(gradeDeepAnswer('i', item).status, 'incorrect');
  assert.equal(gradeDeepAnswer('studenti', item).status, 'spelling');

  const previous = chapter.exercises.filter(e => e.mode === 'practice' && (e.sinceSchedulePolicy ?? 1) < 5);
  const revision = currentPracticeRevision({exercises: previous});
  assert.equal(item.practiceRevision, revision + 1);
  const history: StudyEvidence[] = previous.map(e => ({
    id: e.id, at: new Date(startTime).toISOString(), action: 'attempt', mode: 'practice',
    chapterId: chapter.id, chapterVersion: DEEP_VERSION, exerciseId: e.id,
    practiceRevision: revision, schedulePolicy: 4, skill: 'reading', assisted: false,
  }));
  assert.deepEqual(chapterPracticeProgress(chapter, history, DEEP_VERSION), {
    practiceComplete: true, practiceAnswered: previous.length, practiceTotal: previous.length,
  });
});

test('G.A1.07.o2 проверяет одну форму цвета у двух существительных разного рода', () => {
  const chapter = deepChapterMap.get('G.A1.07')!;
  const id = 'G.A1.07.o2';
  const history: StudyEvidence[] = [];
  let now = startTime;
  for (const item of independentChecks(chapter, id, history, now)) attempt(chapter, history, item, now++);
  const item = retentionSeries(chapter, history, now + DAY_MS).find(e => e.objectiveId === id);
  assert.ok(item && !item.recovery);
  assert.match(item.prompt, /un pom ___/i);
  assert.match(item.prompt, /o carte ___/i);
  assert.match(item.prompt, /одно слово.*в оба пропуска/u);
  assert.equal(gradeDeepAnswer('verzi', item).status, 'incorrect');
  assert.equal(gradeDeepAnswer('verde verdă', item).status, 'incorrect');
  attempt(chapter, history, item, now + DAY_MS, 'verde');
  assert.ok(objectiveProgress(chapter, history).find(o => o.id === id)?.retained);
});

test('G.A0.07.o1 требует прочитать выделение на каждом шаге, включая резерв после ошибки', () => {
  const chapter = deepChapterMap.get('G.A0.07')!;
  const id = 'G.A0.07.o1';
  const history: StudyEvidence[] = [];
  let now = startTime;
  const progress = () => objectiveProgress(chapter, history).find(o => o.id === id)!;
  const practice = practiceItems(chapter, 'practice', history, id, now);
  const controls = practiceItems(chapter, 'control', history, id, now);
  assert.equal(practice.length, 1);
  assert.equal(controls.length, 2);
  assert.ok(controls.some(e => e.kind === 'transform' && !e.tokens && !e.choices));

  // В каждой паре при снятии выделения остаются два возможных образца.
  // В записи звучат только варианты. Ключи и отвлекающие слова заданы независимо от банка.
  function compare(item: DeepExercise, samples: string, audio: string, correct: string, wrong: string) {
    assert.ok(item.prompt.includes('«' + samples + '»'), item.id);
    const rest = item.prompt.replace('«' + samples + '»', '').toLowerCase();
    for (const word of samples.split(', ')) assert.ok(!rest.includes(word.toLowerCase()), item.id);
    const marked = samples.split(', ').find(word => /[A-ZĂÎÂȘȚ]/u.test(word))!;
    const syllable = marked.match(/[A-ZĂÎÂȘȚ]+/u)![0];
    assert.equal(stressMarker(item), 'В слове ' + marked.toLowerCase() + ' выделен слог ' + syllable.toLowerCase() + '.');
    assert.equal(stressMarker({...item, prompt: item.prompt.toLowerCase()}), undefined);
    assert.doesNotMatch(item.prompt, /[○●]|перв|втор|трет|последн|начал|конц|середин|предпосл|\d/iu);
    assert.equal(item.audio, audio, item.id);
    assert.deepEqual(item.answers, [correct], item.id);
    assert.equal(gradeDeepAnswer(wrong, item).status, 'incorrect', item.id);
    if (item.kind === 'choice') assert.deepEqual(new Set(item.choices), new Set([correct, wrong]));
  }
  compare(practice[0], 'luCREZ, bună', 'Casă. Cafea.', 'cafea', 'casă');
  attempt(chapter, history, practice[0], now++, 'cafea');
  const first = controls.find(e => e.id === 'G.A0.07.control.masina')!;
  const second = controls.find(e => e.id === 'G.A0.07.control.accent-final')!;
  compare(first, 'lecție, ciTEȘte', 'Sâmbătă. Mașină.', 'mașină', 'sâmbătă');
  compare(second, 'fruMOS, masă', 'Copil. Carte.', 'copil', 'carte');
  attempt(chapter, history, first, now++, 'mașină');
  assert.equal(progress().independent, false);
  attempt(chapter, history, second, now++, 'copil');
  assert.ok(progress().independent);
  now += DAY_MS;
  const delayed = () => retentionSeries(chapter, history, now).find(e => e.objectiveId === id)!;
  const regular = delayed();
  assert.ok(regular && !regular.recovery);
  compare(regular, 'normal, LUcru', 'Oraș. Sunet.', 'sunet', 'oraș');
  attempt(chapter, history, regular, now++, 'oraș', 'incorrect');
  assert.equal(progress().independent, false);
  const reserve = delayed();
  assert.ok(reserve.recovery);
  compare(reserve, 'cuvintele, farmaCIe', 'România. Familie.', 'România', 'familie');
  attempt(chapter, history, reserve, now, 'România');
  assert.ok(progress().retained);
});

function checkRetention(chapter: DeepChapter, id: string, history: StudyEvidence[], now: number) {
  const delayed = (time: number) => retentionSeries(chapter, history, time)
    .find(e => e.objectiveId === id && e.mode === 'retention');
  assert.equal(delayed(now), undefined, id);
  now += DAY_MS;
  const first = delayed(now);
  assert.ok(first && !first.recovery, id);
  for (const item of chapter.exercises) {
    if (item.objectiveId !== id || item.mode !== 'retention') continue;
    assert.equal(retentionAccess(chapter, item, history, now).available, !retired.has(item.id), item.id);
  }
  attempt(chapter, history, first, now, 'eroare', 'incorrect');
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
  attempt(chapter, failed, reserve, now, 'eroare', 'incorrect');
  now += FAMILIAR_CHECK_DAYS * DAY_MS;
  for (const item of retentionSeries(chapter, failed, now).filter(e => e.objectiveId === id)) {
    attempt(chapter, failed, item, now++);
  }
  assert.ok(objectiveProgress(chapter, failed).find(o => o.id === id)?.retained, id);
}

test('после двух ошибок на контроле остаётся путь к самостоятельному зачёту и отсрочке', () => {
  for (const chapter of original) {
    for (const {id} of chapter.objectives) {
      const history: StudyEvidence[] = [];
      let now = startTime;
      const checks = independentChecks(chapter, id, history, now);
      for (const item of checks) attempt(chapter, history, item, now++, 'eroare', 'incorrect');
      assert.equal(retentionAccess(chapter, checks[0], history, now).available, false, id);
      now += FAMILIAR_CHECK_DAYS * DAY_MS;
      for (const item of independentChecks(chapter, id, history, now)) attempt(chapter, history, item, now++);
      assert.ok(objectiveProgress(chapter, history).find(o => o.id === id)?.independent, id);
      assert.ok(retentionSeries(chapter, history, now + DAY_MS).some(e => e.objectiveId === id), id);
    }
  }
});

test('все цели доступны после практики, ошибки на отсрочке и ошибки на резерве', () => {
  for (const chapter of original) {
    const practice: StudyEvidence[] = [];
    let start = startTime;
    for (const item of practiceItems(chapter, 'practice', [], undefined, start)) {
      if (item.kind !== 'explain') attempt(chapter, practice, item, start++);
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
