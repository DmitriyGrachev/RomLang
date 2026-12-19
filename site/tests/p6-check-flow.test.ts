import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {checkReplyMeaning, needsSavedReview, writtenAlternatives} from '../lib/course/check-flow.ts';
import {validateStudyPayload} from '../lib/course/study-validation.ts';
import {needsDraftChoice} from '../lib/course/practice-draft.ts';
import {awaitingCheck, checkChoices, completedReceipts, nextCheckExample, previousCheck, checkFeedback, checkMode, checkRoute, checkSummary} from '../lib/course/check-flow.ts';
import {DEEP_VERSION} from '../lib/course/deep-grading.ts';
import {objectiveProgress, retentionAccess} from '../lib/course/deep-progress.ts';
import {unfinishedCheckMode, changePracticeItem, savePracticeDraft, preparePracticeAttempt, readPracticeDraft, practiceSelection} from '../lib/course/practice-draft.ts';
import type {DeepChapter, DeepExercise, StudyEvidence} from '../lib/course/deep-types.ts';

const now = Date.UTC(2026, 8, 1, 10);
function chapters(level: string): DeepChapter[] {
  return JSON.parse(readFileSync(new URL('../content/deep/' + level + '.json', import.meta.url), 'utf8'));
}
const chapterId = 'G.TEST.P6';
const objectiveId = chapterId + '.o1';
const exercises = (['practice', 'control', 'retention'] as const).map(mode => ({
  mode, objectiveId, id: chapterId + '.' + mode + '.01', familyId: mode,
  kind: 'transform', answers: ['bună'],
})) as DeepExercise[];
const chapter = {id: chapterId, objectives: [{id: objectiveId, label: 'Приветствие', skill: 'grammar'}],
  exercises} as DeepChapter;
const [, item] = exercises;
const event: StudyEvidence = {
  id: 'one', chapterId, chapterVersion: DEEP_VERSION, action: 'attempt', skill: 'grammar',
  mode: 'control', objectiveId, exerciseId: item.id, familyId: item.familyId, schedulePolicy: 5,
  at: new Date(now).toISOString(), novel: true, assisted: false, status: 'correct',
  answer: 'salut', canonical: 'Salut!',
};

test('P6 · доступность, срок и старые адреса', () => {
  const legacy = checkRoute(chapterId, true);
  assert.equal(legacy.requested, 'practice');
  assert.equal(legacy.draftKey('practice'), chapterId);
  assert.equal(checkRoute(chapterId).requested, undefined);
  assert.equal(checkRoute(chapterId).draftKey('control'), chapterId + '~control');
  assert.equal(checkRoute(chapterId + '~retention', true).requested, 'retention');
  assert.equal(checkMode(chapter, [], now), 'control');
  assert.equal(checkMode(chapter, [event], now), 'practice');
  assert.equal(checkMode(chapter, [event], now + 86400000), 'retention');
  for (const mode of ['practice', 'control', 'retention']) {
    assert.equal(checkMode(chapter, [], now, mode, objectiveId), mode);
  }
  assert.equal(practiceSelection(chapter, 'retention', [], objectiveId, now).mode, 'practice');
  assert.deepEqual(practiceSelection(chapter, 'control', [], 'unknown', now).ids, []);
});

test('P6 · помощь и знакомый пример остаются тренировкой', () => {
  const attempt = preparePracticeAttempt(chapter, item, [], now, 'evidence', 'bună', true);
  assert.equal(attempt?.intent, 'training');
  assert.equal(attempt?.assisted, true);
  assert.equal(retentionAccess(chapter, item, [event], now).role, 'training');
  const assisted = {...event, assisted: true, intent: 'training' as const};
  assert.equal(objectiveProgress(chapter, [assisted])[0].evidence.length, 0);
  assert.equal(checkMode(chapter, [assisted], now + 86400000), 'practice');
  assert.equal(preparePracticeAttempt(chapter, item, [], now, 'training', 'bună', false), undefined);
});

test('P6 · показывается только сохранённая оценка именно этого ответа', () => {
  const draft = {...readPracticeDraft(null, chapterId, chapter, 'control', [], objectiveId, now),
    receipt: event.id, answer: 'salut'};
  assert.equal(checkFeedback(item, draft, [event], chapterId, true), undefined);
  assert.equal(checkFeedback(item, {...draft, answer: 'bună'}, [event], chapterId, false), undefined);
  assert.equal(checkFeedback(item, draft, [{...event, status: undefined}], chapterId, false), undefined);
  const result = checkFeedback(item, draft, [event], chapterId, false);
  assert.equal(result?.status, 'correct');
  assert.equal(result?.canonical, 'Salut!');
});

test('P6 · итог не смешивает старые ответы, помощь и ожидающие проверки работы', () => {
  const other = {...event, id: 'old'};
  const help = {...event, id: 'help', assisted: true};
  const pending = {...event, id: 'pending', status: 'pending' as const};
  assert.deepEqual(checkSummary([event, other, help, pending], ['one','help','pending']),
    {total: 3, correct: 2, training: 1, pending: 1});
});

test('P6 · гость видит местную оценку, вход требует подтверждения именно этой попытки', () => {
  const pending = new Set([event.id]);
  assert.equal(awaitingCheck(null, event.id, pending, true), false);
  assert.equal(awaitingCheck('scope', event.id, pending, true), true);
  assert.equal(awaitingCheck('scope', 'other', pending, true), false);
  assert.equal(awaitingCheck('scope', event.id, undefined, true), true);
});

test('P6 · клавиатура без ответа, составные варианты остаются отдельными', () => {
  const choice: DeepExercise = {...item, prompt: 'Сравни пары', kind: 'choice', choices: ['A / B', 'B / A']};
  const audio: DeepExercise = {...choice, template: 'T2', audio: 'Bună!'};
  for (const mode of ['control', 'retention'] as const) {
    assert.equal(checkChoices(audio, mode, ''), undefined);
    assert.equal(writtenAlternatives(audio, mode), undefined);
    assert.equal(checkChoices(choice, mode, ''), undefined);
    assert.deepEqual(writtenAlternatives(choice, mode), choice.choices);
    assert.deepEqual(writtenAlternatives({...choice, prompt: 'A / B или B / A?'}, mode), []);
    assert.deepEqual(writtenAlternatives({...choice, prompt: 'a / b или b / a?'}, mode), choice.choices);
    assert.equal(checkChoices(choice, mode, 'B /'), undefined);
  }
  assert.deepEqual(checkChoices(audio, 'practice', ''), audio.choices);
  assert.equal(checkChoices(choice, 'practice', 'B /'), undefined);
  assert.equal(writtenAlternatives(choice, 'practice'), undefined);
});

test('P6 · A1–B2 требуют письменного ответа и сохраняют условие с вариантами', () => {
  const items = ['A1', 'A2', 'B1', 'B2'].flatMap(chapters).flatMap(c => c.exercises)
    .filter(e => e.mode !== 'practice' && e.kind === 'choice');
  for (const e of items) {
    assert.equal(checkChoices(e, e.mode, ''), undefined, e.id);
    assert.equal(checkChoices(e, e.mode, e.answers[0]), undefined, e.id);
    const alternatives = writtenAlternatives(e, e.mode);
    assert.ok(alternatives, e.id);
    for (const value of e.choices!) {
      assert.ok(alternatives.includes(value) || e.prompt.includes(value), e.id);
    }
  }
  const story = items.find(e => e.id === 'G.B1.33.control.c12')!;
  assert.deepEqual(writtenAlternatives(story, 'control'), story.choices);
});

test('P6 · разбор сохраняет ошибку и показывает образец даже без canonical', () => {
  const wrong = {...event, status: 'incorrect' as const, answer: 'bună', canonical: undefined};
  const result = previousCheck(chapter, [wrong], event.id);
  assert.equal(result?.status, 'incorrect');
  assert.equal(result?.canonical, 'bună');
  assert.equal(previousCheck(chapter, [{...wrong, chapterId: 'other'}], event.id), undefined);
  assert.equal(previousCheck(chapter, [{...wrong, status: 'submitted'}], event.id), undefined);
});

test('P6 · исправление и восстановление не теряют первую попытку', () => {
  const route = chapterId + '~control';
  const wrong = {...event, status: 'incorrect' as const};
  const fixed = {...event, id: 'fixed', assisted: true};
  const draft = readPracticeDraft(null, route, chapter, 'control', [], objectiveId, now);
  const retry = {...draft, previousReceipt: wrong.id, retrying: true,
    runReceipts: completedReceipts({...draft, receipt: wrong.id})};
  savePracticeDraft(null, route, retry);
  const restored = readPracticeDraft(null, route, chapter, 'control', [wrong], objectiveId, now);
  assert.equal(restored.previousReceipt, wrong.id);
  const answered = {...restored, automatic: true, answer: 'salut', receipt: fixed.id};
  savePracticeDraft(null, route, answered);
  assert.equal(unfinishedCheckMode(null, chapter), 'control');
  const history = [wrong, fixed];
  const result = readPracticeDraft(null, route, chapter, 'control', history, objectiveId, now);
  assert.equal(result.receipt, fixed.id);
  assert.deepEqual(checkSummary(history, completedReceipts(result)), {total: 2, correct: 1, training: 1, pending: 0});
  savePracticeDraft(null, route, changePracticeItem(result, {...result, index: result.ids.length}));
  assert.equal(unfinishedCheckMode(null, chapter), undefined);
  assert.equal(readPracticeDraft(null, route, chapter, 'control', history, objectiveId, now).runReceipts, undefined);
});

test('P6 · после ошибки доступен только открытый новый пример той же темы', () => {
  const delayed = exercises[2];
  const extra = {...delayed, id: delayed.id + '.extra', familyId: 'extra', recovery: true};
  const extended = {...chapter, exercises: [...exercises, extra]};
  const due = now + 86400000;
  const wrong = {...event, id: 'failed', mode: 'retention', exerciseId: delayed.id,
    familyId: delayed.familyId, status: 'incorrect' as const, at: new Date(due).toISOString()};
  assert.equal(nextCheckExample(extended, delayed, [event], now), undefined);
  assert.equal(nextCheckExample(extended, delayed, [event, wrong], due + 1000)?.id, extra.id);
  assert.equal(nextCheckExample(chapter, delayed, [event, wrong], due + 1000), undefined);
});

test('P6 · A0 без выбора, для 12 реплик дан только русский смысл', () => {
  const meanings = new Set<string>();
  for (const c of chapters('A0')) {
    for (const e of c.exercises.filter(e => e.mode !== 'practice')) {
      assert.equal(checkChoices(e, e.mode, ''), undefined, e.id);
      assert.equal(writtenAlternatives(e, e.mode), undefined, e.id);
      if (e.template !== 'T2') continue;
      const meaning = checkReplyMeaning(e, e.mode);
      assert.ok(meaning, e.id);
      assert.doesNotMatch(meaning, /\p{Script=Latin}/u);
      assert.equal(checkReplyMeaning(e, 'retention'), meaning);
      assert.equal(checkReplyMeaning(e, 'practice'), undefined);
      if (c.id === 'G.A0.20') assert.equal(meaning, 'Сейчас я вас хорошо слышу.');
      meanings.add(meaning);
    }
  }
  assert.equal(meanings.size, 12);
});

test('P6 · восстановленный разбор через 22 дня закрыт, после открытия ответ с помощью', () => {
  const c = chapters('A1').find(c => c.id === 'G.A1.03')!;
  const e = c.exercises.find(e => e.id === 'G.A1.03.control.01')!;
  const catalog = new Map([[c.id, c]]);
  const route = c.id + '~control';
  const draft = readPracticeDraft(null, route, c, 'control', [], undefined, now);
  const input = preparePracticeAttempt(c, e, [], now, 'evidence', 'ei', false)!;
  const first = {...validateStudyPayload(input, catalog, [], event.at, () => undefined),
    id: 'first', at: event.at} as StudyEvidence;
  savePracticeDraft(null, route, {...draft, index: draft.ids.indexOf(e.id), receipt: first.id,
    answer: 'ei', runReceipts: []});
  const later = now + 22 * 86400000;
  const restored = readPracticeDraft(null, route, c, 'control', [first], undefined, later);
  const result = checkFeedback(e, restored, [first], c.id, false)!;
  assert.equal(result.status, 'correct');
  assert.equal(needsSavedReview(e, result.receipt, '', now), true);
  assert.equal(needsSavedReview(e, result.receipt, first.id, now), false);
  assert.equal(needsSavedReview(e, result.receipt, first.id, later), true);
  assert.equal(needsDraftChoice(readPracticeDraft(null, route, c, 'control', [], undefined, later)), true);
  assert.equal(retentionAccess(c, e, [first], later).role, 'evidence');
  const help = {...first, id: 'hint', at: new Date(later).toISOString(), action: 'help' as const,
    targetId: e.id, exerciseId: undefined, assisted: true};
  const history = [first, help];
  const retry = preparePracticeAttempt(c, e, history, later + 1, 'evidence', 'ei', false)!;
  assert.equal(retry.intent, 'training');
  const saved = validateStudyPayload(retry, catalog, history, new Date(later + 1).toISOString(), () => undefined);
  assert.equal(saved.assisted, true);
  assert.ok(!saved.reassessment);
  savePracticeDraft(null, route, {...restored, index: restored.ids.length});
});

test('P6 · G.A1.18 все вопросы принимаются с первого раза при обновлении времени на переходе', () => {
  const c = chapters('A1').find(c => c.id === 'G.A1.18')!;
  const history: StudyEvidence[] = [];
  const catalog = new Map([[c.id, c]]);
  const {ids} = practiceSelection(c, 'control', history, undefined, now);
  assert.equal(ids.length, 6);
  for (const [i, id] of ids.entries()) {
    const e = c.exercises.find(e => e.id === id)!;
    const shownAt = now + i * 5000;
    const at = new Date(shownAt + 3000).toISOString();
    const role = retentionAccess(c, e, history, shownAt).role;
    assert.equal(role, 'evidence', id);
    const input = preparePracticeAttempt(c, e, history, Date.parse(at), role, e.answers[0], false);
    assert.ok(input, id);
    if (i % 2) {
      const stale = retentionAccess(c, e, history, now).role;
      assert.equal(preparePracticeAttempt(c, e, history, Date.parse(at), stale, e.answers[0], false), undefined);
    }
    history.push({...validateStudyPayload(input, catalog, history, at, () => undefined), id, at} as StudyEvidence);
  }
});
