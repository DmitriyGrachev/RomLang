import assert from 'node:assert/strict';
import { register } from 'node:module';
import { test } from 'node:test';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';
import type { Learning } from '../app/components/useLearning';
import type { ContentIndex } from '../lib/course/content-client.ts';
import { DEEP_VERSION, objectiveProgress } from '../lib/course/deep-engine.ts';
import type { DeepChapter, StudyEvidence } from '../lib/course/deep-types.ts';
import { levelRows, pathProgress, pathSections, pathTargetId, resolvePathTarget, searchPath } from '../lib/course/view-data/path.ts';

const first = { id: 'G.A0.01', title: 'Буквы', level: 'A0', order: 1, prerequisites: [], objectiveIds: ['a'] } as const;
const index = {
  studyLevels: ['A0', 'A1', 'B2'],
  deep: [
    { ...first, prerequisites: [], objectiveIds: ['a'] },
    { id: 'G.A1.01', title: 'Знакомство', level: 'A1', order: 2, prerequisites: [first.id], objectiveIds: ['b'] },
    { id: 'G.B2.01', title: 'Аргументация', level: 'B2', order: 3, prerequisites: ['G.A1.01'], objectiveIds: ['c'] },
  ],
  modules: [{
    id: 'A1.1', title: 'Первые разговоры', level: 'A1', order: 1, goal: '',
    lexical_coverage: { domains: '', seed: '', patterns: [] },
  }],
  lessons: [{ id: 'A1.01', title: 'Гостиница', level: 'A1', moduleId: 'A1.1', order: 1, moduleOrder: 1, goal: '' }],
  academy: [{ id: 'ACA.A1.01', title: 'Анкета', level: 'A1' }],
} satisfies Pick<ContentIndex, 'studyLevels' | 'deep' | 'modules' | 'lessons' | 'academy'>;

function attempt(familyId: string, extra: Partial<StudyEvidence> = {}): StudyEvidence {
  return {
    id: familyId, familyId, chapterId: first.id, objectiveId: 'a',
    at: '2026-11-30T09:00:00Z', action: 'attempt', chapterVersion: DEEP_VERSION,
    mode: 'control', status: 'correct', novel: true, assisted: false, skill: 'grammar', ...extra,
  };
}

test('new learner sees the first available chapter and unfinished prerequisites', () => {
  const path = pathProgress(index, []);
  assert.equal(path.next?.id, first.id);
  assert.deepEqual(path.levels.map(level => level.completed), [0, 0, 0]);
  assert.deepEqual(path.levels.flatMap(level => level.chapters.map(chapter => chapter.status)),
    ['available', 'locked', 'locked']);
  assert.equal(path.levels[1].chapters[0].missing[0].id, first.id);
});

test('reference views, assisted answers and repeated families preserve the existing evidence rules', () => {
  const reference = attempt('ref', { action: 'view', viewIntent: 'reference' });
  assert.equal(pathProgress(index, [reference]).next?.status, 'available');

  const history = [
    attempt('one'),
    attempt('two', { assisted: true }),
    attempt('one', { id: 'repeat' }),
    attempt('three', { mode: 'retention', at: '2026-11-30T13:00:00Z' }),
  ];
  assert.equal(pathProgress(index, history).next?.status, 'in-progress');
  assert.equal(pathProgress(index, history).levels[1].chapters[0].status, 'locked');

  history.push(attempt('four'));
  const engineChapter = { id: first.id, objectives: [{ id: 'a', label: 'Буквы', skill: 'grammar' }] } as DeepChapter;
  assert.equal(objectiveProgress(engineChapter, history)[0].independent, true);
  const completed = pathProgress(index, history);
  assert.equal(completed.levels[0].completed, 1);
  assert.equal(completed.levels[0].chapters[0].status, 'done');
  assert.equal(completed.next?.id, 'G.A1.01');
  assert.equal(completed.next?.status, 'available');
});

test('existing practice can resume out of order, and a completed course has no next chapter', () => {
  const started = attempt('practice', { mode: 'practice', chapterId: 'G.B2.01', objectiveId: 'c' });
  assert.equal(pathProgress(index, [started]).next?.id, 'G.B2.01');
  const history = index.deep.flatMap(chapter => ['one', 'two'].map(familyId =>
    attempt(familyId, { id: chapter.id + familyId, chapterId: chapter.id, objectiveId: chapter.objectiveIds[0] })));
  const path = pathProgress(index, history);
  assert.deepEqual(path.levels.map(level => level.completed), [1, 1, 1]);
  assert.equal(path.next, undefined);
});

const route = { modules: [{ id: 'A1.1', lessonIds: ['A1.01'], checkpointId: 'A1.CP1' }] };
const links = [{ id: 'G.A1.01', strand: 'Грамматика', legacyLessonIds: ['A1.01'], academyIds: ['ACA.A1.01'] }];
const life = [{ id: 'LIFE.A1.TRAVEL', title: 'Бронь', anchorLessonId: 'A1.01' }];
const current = pathProgress(index, [attempt('one'), attempt('two')]).levels[1];
const sections = pathSections('A1', current.chapters, index, route, links, life);

test('a chapter is assigned via legacy lesson membership and gets the correct composition and section end', () => {
  const [section] = sections;
  assert.equal(section.title, index.modules[0].title);
  const rows = section.entries[0].rows;
  assert.deepEqual(rows.map(row => [row.label, row.actions[0].page, row.actions[0].id]), [
    ['обязательно', 'learn', 'G.A1.01'],
    ['для зачёта', 'deep-practice', 'G.A1.01~control'],
    ['если трудно', 'lesson', 'A1.01'],
    ['по желанию', 'academy', 'ACA.A1.01'],
  ]);
  assert.match(rows[2].detail ?? '', /три ошибки/);
  assert.deepEqual(section.end.map(row => row.actions[0]), [
    { title: 'Ситуация · Бронь', page: 'life', id: life[0].id },
    { title: 'Проверка раздела', page: 'lesson', id: 'A1.CP1' },
  ]);
});

test('unmapped chapters retain the course strand and upper levels label reading for the section', () => {
  const level = pathProgress(index, []).levels[2];
  const [section] = pathSections(level.id, level.chapters, index, route,
    [{ ...links[0], id: level.chapters[0].id, legacyLessonIds: [] }], []);
  assert.equal(section.title, 'Грамматика');
  assert.deepEqual(section.entries[0].rows.map(row => row.label), ['обязательно', 'для зачёта', 'для раздела']);
  assert.deepEqual(levelRows('A0').map(row => row.actions[0].page), ['diagnostic']);
  assert.deepEqual(levelRows('B2').map(row => row.actions[0].page), ['diagnostic', 'exam-lab']);
});

test('search jumps to chapters in other levels, sections and material rows', () => {
  const search = {
    sources: {},
    chapters: [
      { ...index.deep[2], strand: 'argument', summary: '', fields: [
        { normalized: 'in concluzie', label: 'Пример', value: 'în concluzie', weight: 4 },
      ] },
    ],
  };
  assert.equal(searchPath('În concluzie', search, 'A1', sections)[0].target, pathTargetId('G.B2.01'));
  assert.equal(searchPath('разговоры', search, 'A1', sections)[0].target, pathTargetId('section-A1.1'));
  assert.equal(searchPath('гостиница', search, 'A1', sections)[0].target, pathTargetId('G.A1.01', 'practice'));
  assert.equal(searchPath('бронь', search, 'A1', sections)[0].target, pathTargetId('A1.1', 'life-' + life[0].id));
  const [material] = searchPath('гостиница', search, 'B2', [], { ...index, life: [] });
  assert.equal(material.level, 'A1');
  assert.equal(material.fallbackLevel, 'A0');
  assert.equal(resolvePathTarget(material, sections).target, pathTargetId('G.A1.01', 'practice'));
});

register('./fixtures/path-jsx-loader.mjs', import.meta.url);
const [{ default: PathPage }, { PathLevel }] = await Promise.all([
  import('../app/screens/PathPage.tsx'),
  import('../app/screens/path-level.tsx'),
]);

test('PathPage and a loaded section render on the server', () => {
  const navigate = () => {};
  const pending = renderToString(createElement(PathPage, { learning: {} as Learning, navigate }));
  assert.match(pending, /Путь/);
  assert.match(pending, /Загружаем путь курса/);
  const loaded = renderToString(createElement(PathLevel, {
    level: 'A1', sections, nextId: 'G.A1.01', navigate,
    onJump: () => {}, onManualExpand: () => {},
  }));
  assert.match(loaded, /aria-current="step"/);
  assert.match(loaded, /Ещё практика по теме/);
  assert.match(loaded, /Чтение и письмо/);
  assert.match(loaded, /Проверка раздела/);
  assert.match(loaded, /Проверка уровня A1/);
});
