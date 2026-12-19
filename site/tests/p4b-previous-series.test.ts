import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {DEEP_VERSION} from '../lib/course/deep-grading.ts';
import type {DeepChapter, StudyEvidence} from '../lib/course/deep-types.ts';
import {lessonCompletions, lessonWordIds} from '../lib/course/lesson-words.ts';
import {lessonWordSchedules} from '../lib/course/phrase-schedules.ts';
import {emptySnapshot} from '../lib/course/record-engine.ts';

test('G.A1.10 keeps the original completion and deadline after a policy 4 reimport', () => {
  const chapters: DeepChapter[] = JSON.parse(readFileSync(new URL('../content/deep/A1.json', import.meta.url), 'utf8'));
  const chapter = chapters.find(item => item.id === 'G.A1.10')!;
  const practice = chapter.exercises.filter(item => item.mode === 'practice');
  const original = practice.filter(item => (item.practiceRevision ?? 1) === 1);
  assert.equal(original.length, 19);
  const at = '2026-03-28T15:00:00.000Z';
  const due = '2026-03-28T22:00:00.000Z';
  const snapshot = emptySnapshot();
  const catalog = {wordIds: new Set(lessonWordIds(chapter.id)), phraseChapters: [chapter]};
  const attempts = original.map(({id}): StudyEvidence => ({
    id, exerciseId: id, chapterId: chapter.id, chapterVersion: DEEP_VERSION, at,
    action: 'attempt', mode: 'practice', schedulePolicy: 4, skill: 'grammar', assisted: true,
  }));
  snapshot.study = attempts.slice(1);
  const completion = () => lessonCompletions(snapshot, chapter.id, [chapter]).get(chapter.id);
  assert.equal(completion(), undefined);
  snapshot.study.push(attempts[0]);
  const schedule = () => lessonWordSchedules(snapshot, catalog, Date.parse(due)).items;
  const first = schedule();
  assert.ok(first.length > 0);
  assert.ok(first.every(item => item.due === due));
  snapshot.study.unshift(...practice.map(({id}) => ({
    ...attempts[0], id, exerciseId: id, practiceRevision: 3, at: '2026-04-03T10:00:00.000Z',
  })), ...structuredClone(attempts));
  assert.equal(completion(), Date.parse(at));
  assert.deepEqual(schedule(), first);
});
