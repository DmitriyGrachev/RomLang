import assert from 'node:assert/strict';
import {register} from 'node:module';
import b2 from '../../content/deep/B2.json' with {type: 'json'};
import {catalog} from '../../lib/course/data.ts';
import {deepChapterMap} from '../../lib/course/deep.ts';
import {importAnswerKey} from '../../lib/course/editions.ts';
import {spacePracticeAnswers} from '../../lib/course/exercise-order.ts';
import * as practice from '../../lib/course/practice-draft.ts';
import {reduceEvents} from '../../lib/course/records.ts';
import * as sessions from '../../lib/course/study-session.ts';
import {generate} from '../../scripts/bench-event-log.mjs';
import {validateStudyPayload} from './retention-9fd259e.ts';

export const selectionTime = Date.UTC(2026, 0, 30, 12);

// Use the same selectors with the pre-withdrawal roster. Only imports carrying
// this query see the empty list. Ordinary imports always use the real bank.
const loader = `
  export async function resolve(name, context, next) {
    const result = await next(name, context);
    if (!context.parentURL?.endsWith('?beforeRetirement')) return result;
    if (result.url.endsWith('/retired-ids.ts')) {
      return {shortCircuit: true, url: 'data:text/javascript,' + encodeURIComponent('export const retiredIds = new Set()')};
    }
    if (result.url.includes('/lib/course/') && result.url.endsWith('.ts')) {
      return {...result, url: result.url + '?beforeRetirement'};
    }
    return result;
  }`;
register('data:text/javascript,' + encodeURIComponent(loader));
const previousPractice = await import('../../lib/course/practice-draft.ts?beforeRetirement');
const previousSessions = await import('../../lib/course/study-session.ts?beforeRetirement');
export const beforeRetirement = {
  ...await import('../../lib/course/deep-progress.ts?beforeRetirement'),
  ...await import('../../lib/course/next-action.ts?beforeRetirement'),
};

/** @param {4} [rules] */
export function archivedChapters(rules) {
  const chapters = new Map();
  for (const [id, chapter] of deepChapterMap) {
    if (chapter.sinceSchedulePolicy >= 5) continue;
    const exercises = [];
    for (const item of chapter.exercises) {
      if (item.sinceSchedulePolicy >= 5) continue;
      const key = importAnswerKey(chapter, item, rules);
      if (key) exercises.push({...item, answers: key.answers, kind: key.kind,
        caseSensitive: key.caseSensitive, punctuationSensitive: key.punctuationSensitive,
        acceptMissingMarks: key.acceptMissingMarks});
    }
    if (!exercises.length) continue;
    // B2 order depends on the answers. Start from authored order, before
    // deep.ts spaces today's answers and appends later practice revisions.
    if (chapter.level === 'B2') {
      const byId = new Map(exercises.map(item => [item.id, item]));
      const authored = b2.find(c => c.id === id).exercises
        .filter(item => item.mode === 'practice' && byId.has(item.id)).map(item => byId.get(item.id));
      const ordered = spacePracticeAnswers(authored, item => item.answers);
      let index = 0;
      exercises.forEach((item, i) => {
        if (item.mode === 'practice') exercises[i] = ordered[index++];
      });
    }
    chapters.set(id, {...chapter, exercises});
  }
  assert.equal(chapters.size, 120);
  assert.equal([...chapters.values()].flatMap(c => c.exercises).length, 3686);
  return chapters;
}

export function selectionHistory(size) {
  const studyChapters = archivedChapters();
  const raw = [];
  const {events, rejections} = generate(size, 1, e => raw.push(e), {...catalog, studyChapters});
  assert.deepEqual(rejections, {});
  assert.equal(events.length, size);
  // Never feed today's training flags, grades or admission policy to the
  // historical comparison. Replay the same persisted log on both rosters.
  const history = [];
  const saved = events.map((event, i) => {
    if (event.type !== 'study') return event;
    const {id, at} = event;
    assert.equal(raw[i].id, id);
    const payload = validateStudyPayload(raw[i].payload, studyChapters, history, at, () => undefined);
    history.push({...payload, id, at});
    return {...event, payload};
  });
  const {study} = reduceEvents(saved, catalog);
  assert.deepEqual(study, history);
  return {study, studyChapters};
}

export function serializePracticeSelection({study, studyChapters}, live = false) {
  const {practiceItems, readPracticeDraft} = live ? practice : previousPractice;
  const {parseStudySessionRoute, startStudySession} = live ? sessions : previousSessions;
  const bank = live ? deepChapterMap : studyChapters;
  const chapters = [...bank.values()];
  const chapterId = 'G.A0.01';
  const chapter = bank.get(chapterId);
  const rows = [];
  for (const mode of ['practice', 'control', 'retention']) {
    for (const objectiveId of [undefined, ...chapter.objectives.map(goal => goal.id)]) {
      const route = [chapterId, mode, objectiveId].filter(Boolean).join('~');
      rows.push({route, ids: practiceItems(chapter, mode, study, objectiveId).map(item => item.id)});
      rows.push({route, draft: readPracticeDraft(null, route, chapter, mode, study, objectiveId)});
    }
  }
  for (const source of [chapterId, 'mistakes']) {
    for (const count of [5, 10, 15]) {
      const route = parseStudySessionRoute(`${source}~${count}`, study, chapters);
      const session = startStudySession(route, study, null, {id: 'selection-baseline', chapters});
      assert.equal(session.items.length, live && source === chapterId && count === 15 ? 13 : count);
      rows.push({route: route.id, items: session.items});
    }
  }
  return rows.map(row => JSON.stringify(row)).join('\n') + '\n';
}
