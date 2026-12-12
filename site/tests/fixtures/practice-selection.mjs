import assert from 'node:assert/strict';
import {catalog} from '../../lib/course/data.ts';
import {deepChapterMap} from '../../lib/course/deep.ts';
import {importAnswerKey} from '../../lib/course/editions.ts';
import {practiceItems, readPracticeDraft} from '../../lib/course/practice-draft.ts';
import {reduceEvents} from '../../lib/course/records.ts';
import {parseStudySessionRoute, startStudySession} from '../../lib/course/study-session.ts';
import {generate} from '../../scripts/bench-event-log.mjs';

export const selectionTime = Date.UTC(2026, 0, 30, 12);

export function serializePracticeSelection(size) {
  // Keep the original sampling population. Otherwise the seeded random indices
  // select different exercises, even in chapters whose content never changed.
  const studyChapters = new Map();
  for (const [id, chapter] of catalog.studyChapters) {
    const exercises = chapter.exercises.filter(item => importAnswerKey(chapter, item, 4) !== null);
    if (exercises.length) studyChapters.set(id, {...chapter, exercises});
  }
  const {events, rejections} = generate(size, 1, undefined, {...catalog, studyChapters});
  assert.deepEqual(rejections, {});
  assert.equal(events.length, size);
  const {study} = reduceEvents(events, catalog);
  const chapterId = 'G.A0.01';
  const chapter = deepChapterMap.get(chapterId);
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
      const route = parseStudySessionRoute(`${source}~${count}`, study);
      const session = startStudySession(route, study, null, {id: 'selection-baseline'});
      assert.equal(session.items.length, count);
      rows.push({route: route.id, items: session.items});
    }
  }
  return rows.map(row => JSON.stringify(row)).join('\n') + '\n';
}
