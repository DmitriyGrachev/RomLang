import assert from 'node:assert/strict';
import test from 'node:test';
import {deepChapterMap, deepChapters} from '../lib/course/deep.ts';
import {isOptionalChapter, pathOrder, requiredPath} from '../lib/course/learner-path.ts';
import {buildLessonSteps} from '../lib/course/lesson-steps.ts';
import {courseContinuation} from '../lib/course/next-action.ts';
import {chapterNextAction} from '../lib/course/study-navigation.ts';
import {startStudySession} from '../lib/course/study-session-core.ts';
import {DEEP_VERSION} from '../lib/course/deep-grading.ts';
import type {StudyEvidence} from '../lib/course/deep-types.ts';

test('D3 keeps optional drafts accessible without resuming them on the main path', () => {
  const sounds = deepChapterMap.get('G.A0.01')!;
  const started = deepChapterMap.get('G.A0.02')!;
  assert.equal(deepChapters.filter(c => isOptionalChapter(c.id)).length, 8);
  for (const id of ['G.A0.00', 'G.A0.09', 'G.A0.1', 'G.A0.01.extra', 'G.A1.01']) assert.ok(!isOptionalChapter(id));
  const now = Date.parse('2026-02-01T10:00:00Z');
  const at = new Date(now).toISOString();
  const study: StudyEvidence[] = sounds.exercises.filter(x => x.mode === 'practice' && x.sinceSchedulePolicy !== 5)
    .map(x => ({chapterId: sounds.id, chapterVersion: DEEP_VERSION, exerciseId: x.id, id: x.id,
      at, action: 'attempt', mode: 'practice', status: 'correct', skill: 'grammar', assisted: false}));
  const route = {source: started.id, id: started.id + '~5', size: 5 as const};
  const session = startStudySession(route, [], 'owner', {chapters: deepChapters, now})!;
  session.draft = 'Încă';
  session.hintOpen = true;
  study.push({...study[0], chapterId: started.id, action: 'help', targetId: session.items[0].exerciseId, id: 'help'});
  const state = {study, session, accountScope: 'owner', bookmark: {chapterId: started.id, at: now}};
  assert.equal(chapterNextAction(sounds, study).label, 'Проверить себя');
  const without = deepChapters.filter(c => !c.id.startsWith('G.A0.') || isOptionalChapter(c.id));
  const phrase = {...sounds, id: 'G.A0.09', prerequisites: []};
  for (const [first, chapters] of [['G.A1.25', without], [phrase.id, [phrase, ...without]]] as const) {
    const projection = {chapters: pathOrder(chapters).map((chapter, order) => ({...chapter, order}))};
    assert.equal(projection.chapters[0].id, first);
    assert.equal(requiredPath(chapters).length, chapters.length - 8);
    assert.equal(courseContinuation(state, projection)?.id, first + '~study');
    const read = {...study[0], action: 'read' as const, chapterId: 'G.B2.01', id: 'read'};
    assert.equal(courseContinuation({...state, study: [...study, read]}, projection)?.id, 'G.B2.01~10');
  }
  assert.equal(session.draft, 'Încă');
  assert.equal(session.hintOpen, true);
});

test('phrase cards present authored examples and exercises in 2, 3, 3, 2 groups', () => {
  const source = deepChapterMap.get('G.A2.01')!;
  const examples = Array.from({length: 9}, (_, i) => ({ro: String(i), ru: String(i), why: ''}));
  const exercises = source.exercises.filter(x => x.mode === 'practice').slice(0, 10).reverse();
  const chapter = {...source, id: 'G.A0.09', profile: 'phrase' as const, examples, exercises, sections: source.sections.slice(0, 4)};
  const steps = buildLessonSteps(chapter, []);
  const cards = steps.filter(x => x.kind === 'theory');
  assert.deepEqual(cards.map(x => steps.indexOf(x)), [0, 3, 7, 11]);
  assert.deepEqual(cards.map(x => x.examples.length), [2, 2, 2, 3]);
  assert.deepEqual(cards.flatMap(x => x.examples), examples);
  assert.deepEqual(steps.filter(x => x.kind === 'practice').map(x => x.id), exercises.map(x => x.id));
  assert.deepEqual(cards.map(x => x.paragraphs), chapter.sections.map(x => x.body));
});
