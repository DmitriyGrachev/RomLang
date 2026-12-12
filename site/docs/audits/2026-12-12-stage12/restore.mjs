// Из site/ — node --experimental-strip-types docs/audits/2026-12-12-stage12/restore.mjs
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {buildProgressFile} from '../../../lib/course/backup.ts';
import {catalog} from '../../../lib/course/data.ts';
import {objectiveProgress} from '../../../lib/course/deep-engine.ts';
import {GRADING_RULES} from '../../../lib/course/grading-rules.ts';
import {exportPage, importEvents} from '../../../lib/course/learning-io.ts';
import {MemoryLearningStore} from '../../../lib/course/learning-store.ts';
import {getStateV2, postEventsV2} from '../../../lib/course/learning-sync-v2.ts';
import {readProgressFile} from '../../../lib/course/progress-file.ts';
import {reduceEvents} from '../../../lib/course/records.ts';
import {serverCatalog} from '../../../lib/course/server-catalog.ts';
import {wordReviewKey} from '../../../lib/course/word-memory.ts';

function published(path) {
  return execFileSync('git', ['show', '6476988:site/' + path], {
    cwd: import.meta.dirname, encoding: 'utf8', maxBuffer: 8 * 1024 * 1024,
  });
}

// 6476988, ProgressView.download и records.validateEvent. В v17 ещё нет поля rules.
const courseVersion = '3.0.0';
assert.match(published('lib/course/version.ts'), /courseVersion='3\.0\.0'/);
const lessonId = 'A1.01';
const chapterId = 'G.A1.22';
const exercises = JSON.parse(published('content/A1.json')).lessons.find(l => l.id === lessonId).exercises;
const original = JSON.parse(published('content/deep/A1.json')).find(c => c.id === chapterId);
const control = original.exercises.find(e => e.id === 'G.A1.22.control.04');
const objective = original.objectives.find(o => o.id === control.objectiveId);
const chapter = catalog.studyChapters.get(chapterId);
const current = chapter.exercises.find(e => e.id === control.id);
assert.deepEqual(catalog.lessonExercises.get(lessonId), exercises.map(e => e.id));
assert.equal(current.objectiveId, objective.id);
assert.equal(current.familyId, control.familyId);
assert.deepEqual(control.answers, ['Ana']);
assert.deepEqual(current.answers, ['Îmi']);

const history = [];
function record(type, payload) {
  const at = new Date(Date.UTC(2026, 10, 28, 8, history.length)).toISOString();
  history.push({id: 'v17.' + history.length, at, type, payload: {...payload, courseVersion}});
}

const wordId = 'custom.country';
const ro = '🙂 țară';
record('customCard', {action: 'upsert', cardId: wordId, ro, ru: 'страна', example: ''});
record('study', {
  action: 'attempt', chapterId, chapterVersion: '3.0.0', exerciseId: control.id,
  objectiveId: objective.id, skill: objective.skill, familyId: control.familyId, mode: control.mode,
  answer: 'Ana', assisted: false, novel: true, status: 'correct',
});
for (const [index, item] of exercises.slice(0, -1).entries()) {
  const answer = item.answers[0];
  record('attempt', {
    exerciseId: item.id, answer, assisted: false, skill: item.skill, tag: item.tag,
    result: {correct: true, spelling: false, canonical: answer},
  });
  record('cursor', {lessonId, index: index + 1});
}
// В v17 omitsRomanianMarks сравнивал кодовые точки с индексами UTF-16 после эмодзи.
record('wordReview', {
  wordId, mode: 'recall', answer: '🙂 tara', assisted: false, source: 'checked',
  result: {correct: false, spelling: false, canonical: ro},
});
const backup = new Blob([JSON.stringify({
  format: 'romana-progress', version: 1, courseVersion, exportedAt: '2026-11-28T09:00:00.000Z',
  events: history, conflicts: [],
})], {type: 'application/json'});
const events = await readProgressFile(backup);
assert.deepEqual(events, history);

// Подтверждённый журнал воспроизводится со старыми оценками и датой повтора.
const key = wordReviewKey(wordId, 'recall');
const replay = reduceEvents(events, catalog);
assert.equal(replay.wordAttempts[wordId][0].correct, false);
assert.equal(replay.wordAttempts[wordId][0].spelling, false);
assert.equal(replay.wordReviews[key].due, history.at(-1).at);
assert.equal(replay.wordReviews[key].streak, 0);
assert.equal(replay.study[0].status, 'correct');
assert.equal(replay.xp, 35);

const store = new MemoryLearningStore();
const user = 'synthetic';
const now = '2026-12-01T10:00:00.000Z';
const server = serverCatalog();
const existing = new MemoryLearningStore();
const rows = structuredClone(history).map(event => ({
  event, key: {at: event.at, createdAt: event.at, id: event.id},
}));
assert.deepEqual(await existing.commit(user, 0, rows), {inserted: history.map(e => e.id)});
const confirmed = await getStateV2(existing, user, server);
assert.equal(confirmed.revision, history.length);
assert.deepEqual(confirmed.envelope.state.wordReviews[key], replay.wordReviews[key]);
assert.deepEqual(confirmed.envelope.state.wordAttempts[wordId], replay.wordAttempts[wordId]);
assert.equal(confirmed.envelope.state.xp, replay.xp);
assert.deepEqual(await importEvents(existing, user, server, await readProgressFile(backup), now),
  {accepted: 0, skipped: history.length});
assert.deepEqual(await getStateV2(existing, user, server), confirmed);
const load = () => getStateV2(store, user, catalog);
const goal = state => objectiveProgress(chapter, state.study).find(o => o.id === objective.id);
const readJournal = async () => {
  const page = await exportPage(store, user, {limit: 100});
  assert.equal(page.next, null);
  return structuredClone(page.events);
};
async function repeatImport(expected) {
  const result = await importEvents(store, user, catalog, await readProgressFile(backup), now);
  assert.deepEqual(result, {accepted: 0, skipped: history.length});
  assert.deepEqual(await load(), expected);
}

// Импорт заново проверяет ответы. Для старого контроля берётся ключ опубликованной редакции.
assert.deepEqual(await importEvents(store, user, catalog, events, now), {accepted: history.length, skipped: 0});
const restored = await load();
const state = restored.envelope.state;
const journal = await readJournal();
assert.equal(restored.revision, history.length);
for (const [index, old] of history.entries()) {
  const {id, at, type, payload} = journal[index];
  assert.deepEqual({id, at, type}, {id: old.id, at: old.at, type: old.type});
  for (const [field, value] of Object.entries(old.payload)) {
    if (type !== 'wordReview' || field !== 'result') assert.deepEqual(payload[field], value, id + '.' + field);
  }
}
assert.deepEqual(state.attempts, replay.attempts);
assert.deepEqual(state.reviews, replay.reviews);
assert.equal(state.xp, 35);
assert.equal(state.cursors[lessonId], 7);
assert.equal(state.completed[lessonId], undefined);
assert.deepEqual(state.customCards, replay.customCards);
assert.deepEqual(journal.at(-1).payload.result, {correct: true, spelling: true, canonical: ro});
assert.equal(journal.at(-1).payload.rules, GRADING_RULES);
assert.equal(state.wordReviews[key].streak, 1);
assert.ok(state.wordReviews[key].due > history.at(-1).at);
assert.equal(state.study[0].rules, undefined);
assert.equal(state.study[0].canonical, 'Ana');
assert.equal(goal(state).evidence.length, 1);
assert.equal(goal(state).independent, false);
await repeatImport(restored);

// Если в копии изменили ответы, оставив положительные оценки, они не дают зачёта.
const edited = await readProgressFile(backup);
const lessonAttempt = edited.find(e => e.type === 'attempt');
const chapterAttempt = edited.find(e => e.type === 'study');
lessonAttempt.payload.answer = 'nu știu';
chapterAttempt.payload.answer = 'Îmi'; // верно только для новой формулировки
const probe = new MemoryLearningStore();
await importEvents(probe, user, catalog, [chapterAttempt, lessonAttempt], now);
const checked = (await getStateV2(probe, user, catalog)).envelope.state;
assert.equal(checked.attempts[lessonAttempt.payload.exerciseId][0].correct, false);
assert.equal(checked.xp, 0);
assert.equal(checked.study[0].status, 'incorrect');
assert.equal(goal(checked).independent, false);

// Повтор знакомых заданий с новыми ID сохраняется, но не даёт второй зачёт.
const next = exercises[state.cursors[lessonId]];
const other = chapter.exercises.find(e => e.mode === 'control' && e.objectiveId === objective.id && e.id !== current.id);
const work = [
  ['attempt', {exerciseId: next.id, answer: next.answers[0]}],
  ['finish', {lessonId}],
  ['cursor', {lessonId, index: exercises.length}],
  ['attempt', {exerciseId: exercises[0].id, answer: exercises[0].answers[0]}],
  ['study', {action: 'attempt', chapterId, exerciseId: current.id, answer: 'Îmi'}],
  ['study', {action: 'attempt', chapterId, exerciseId: other.id, answer: other.answers[0]}],
].map(([type, payload], i) => ({
  id: 'new.' + i, at: new Date(Date.UTC(2026, 11, 1, 9, i)).toISOString(), type, payload,
}));
const receipt = await postEventsV2(store, user, catalog, {baseRevision: restored.revision, events: work}, now);
assert.deepEqual(receipt.accepted.map(e => e.id), work.map(e => e.id));
const continued = await load();
const after = continued.envelope.state;
assert.equal(continued.revision, history.length + work.length);
assert.equal(after.completed[lessonId], work[1].at);
assert.equal(after.attempts[exercises[0].id].length, 2);
assert.equal(after.xp, 60); // 8 разных заданий × 5 и 20 за завершение
assert.deepEqual(after.wordReviews, state.wordReviews);
assert.deepEqual(after.study[0], state.study[0]);
assert.equal(after.study[1].rules, GRADING_RULES);
assert.equal(after.study[1].status, 'correct');
assert.equal(after.study[1].novel, false);
assert.deepEqual(goal(after).evidence.map(e => e.id), [state.study[0].id, work.at(-1).id]);
assert.equal(goal(after).independent, true);
assert.equal(goal(after).retained, false);
await repeatImport(continued);
const saved = buildProgressFile({events: await readJournal(), conflicts: []}, new Date(now));
const reread = await readProgressFile(new Blob([JSON.stringify(saved)]));
assert.deepEqual(reread.slice(0, history.length), journal);
const {events: log, ...snapshot} = reduceEvents(reread, catalog);
assert.equal(log.length, continued.revision);
assert.deepEqual(JSON.parse(JSON.stringify(snapshot)), after);
// Повторное восстановление уже смешанной копии по собранным серверным ключам.
const mixed = new MemoryLearningStore();
assert.deepEqual(await importEvents(mixed, user, server, reread, now), {accepted: log.length, skipped: 0});
const imported = await getStateV2(mixed, user, server);
assert.equal(imported.revision, continued.revision);
const reloaded = imported.envelope.state;
assert.deepEqual(reloaded.study.slice(0, 2).map(e => [e.exerciseId, e.rules, e.canonical, e.status]), [
  [current.id, undefined, 'Ana', 'correct'], [current.id, GRADING_RULES, 'Îmi', 'correct'],
]);
assert.deepEqual(goal(reloaded), goal(after));
assert.equal(reloaded.xp, after.xp);
assert.deepEqual(reloaded, after);
assert.deepEqual(await importEvents(mixed, user, server, reread, now), {accepted: 0, skipped: log.length});
assert.deepEqual(await getStateV2(mixed, user, server), imported);
console.log(`v17 · принято ${history.length}, новых событий ${work.length}, XP 35 → 60. Восстановлены обе редакции. Четыре повторных импорта по 0.`);
