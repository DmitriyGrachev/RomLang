import assert from 'node:assert/strict';
import test from 'node:test';
import {DEEP_VERSION} from '../lib/course/deep-grading.ts';
import type {DeepChapter, DeepExercise, StudyEvidence} from '../lib/course/deep-types.ts';
import {GRADING_RULES} from '../lib/course/grading-rules.ts';
import {restoreStudySession, sessionArchiveIds, startStudySession} from '../lib/course/study-session-core.ts';
import {validateStudyPayload} from '../lib/course/study-validation.ts';

const chapterId = 'G.A2.02';
const id = chapterId + '.practice.01';
const targetId = chapterId + '.writing.transfer';
const item: DeepExercise = {
  id, objectiveId: chapterId + '.o1', familyId: 'sequence', mode: 'practice', kind: 'gap',
  prompt: 'Mai întâi citesc, ___ scriu.', answers: ['apoi', 'după care'],
  hint: 'Подумай о порядке.', explanation: 'Apoi значит «потом».',
};
const before11 = {hint: 'Старая подсказка', explanation: 'Старый разбор'};
const chapter = {
  id: chapterId, level: 'A2', objectives: [{id: item.objectiveId, skill: 'grammar', label: 'Порядок'}],
  exercises: [item], editionIndex: {[id]: {before11: true}, [targetId]: {edition: 3}},
} as DeepChapter;

test('rules 10 short rounds retain the draft and the expanded key when only feedback changes', () => {
  const scope = 'a'.repeat(64);
  const route = {source: chapterId, id: chapterId + '~5', size: 5} as const;
  const start = (exercise: DeepExercise) => startStudySession(route, [], scope,
    {chapters: [{...chapter, exercises: [exercise]}]})!;
  const saved = {...start({...item, ...before11}), draft: 'după'};
  const chapters = [chapter];
  const archive = new Map([[chapterId, {exercises: {[id]: {before11}}, productive: {}}]]);
  assert.deepEqual(sessionArchiveIds({getItem: () => JSON.stringify(saved)}, scope, chapters), [chapterId]);
  assert.equal(restoreStudySession(saved, scope, [], {chapters}), null);
  const restored = restoreStudySession(saved, scope, [], {chapters, archive});
  assert.equal(restored?.draft, 'după');
  assert.equal(restored?.contentKey, start(item).contentKey);
  const unknown = {...start({...item, ...before11, answers: ['apoi']}), draft: 'du'};
  assert.equal(restoreStudySession(unknown, scope, [], {chapters, archive}), null);
});

const stamp = {chapterId, chapterVersion: DEEP_VERSION, courseVersion: 'old'};
const at = '2026-12-19T12:00:00Z';
function validate(payload: Record<string, unknown>, context: 'receipt' | 'import' | false, history: StudyEvidence[] = []) {
  return validateStudyPayload(payload, new Map([[chapterId, chapter]]), history, at, () => undefined, undefined, context);
}

test('queued and imported rules 10 answers preserve the stamp and use the unchanged keys', () => {
  assert.equal(GRADING_RULES, 12);
  const attempt = {...stamp, action: 'attempt', exerciseId: id, rules: 10, answer: 'după care', status: 'incorrect'};
  for (const context of ['receipt', 'import'] as const) {
    const saved = validate(attempt, context);
    assert.deepEqual([saved.rules, saved.status, saved.canonical], [10, 'correct', 'după care']);
  }
});

test('queued writing submissions, drafts and help preserve the stamp, fresh events use the live task', () => {
  const base = {...stamp, scenario: 'transfer', skill: 'writing', answer: 'Bună!', edition: 2};
  const help = {...base, action: 'help', targetId};
  const saved = validate(help, 'receipt');
  assert.equal(saved.edition, 2);
  assert.equal(validate(help, false).edition, 3);
  const prior = [{...saved, at} as StudyEvidence];
  for (const action of ['draft', 'writing']) {
    const queued = validate({...base, action}, 'receipt', prior);
    assert.deepEqual([queued.edition, queued.assisted], [2, true]);
    const live = validate({...base, action}, false, prior);
    assert.deepEqual([live.edition, live.assisted], [3, false]);
    assert.throws(() => validate({...base, action, edition: 4}, 'receipt'));
  }
});
