import {normalizeCourseSearch} from '../course-search.ts';
import type {WorkbookLesson} from '../workbook.ts';
import {pathCaption, pathGroups} from './path.ts';

export function workbookRows(lessons: WorkbookLesson[], route: 'fast' | 'full') {
  const chapters = lessons.map(lesson => ({id: lesson.chapter, lesson}));
  const {main, later, sounds} = pathGroups(chapters, route);
  return [...main, ...later, ...sounds].map(({id, lesson}, index) => {
    const group = index < main.length ? (later.length ? 'Быстрый путь' : '')
      : index < main.length + later.length ? 'Остальные уроки перед B1' : 'Звуки и чтение · по желанию';
    const {title, hint} = pathCaption({id, level: lesson.level, title: lesson.title});
    const number = index + 1;
    const {cue, translation, sample, meaning} = lesson.talk;
    const search = normalizeCourseSearch([id, title, hint, lesson.title, lesson.topic, lesson.rule,
      ...lesson.examples.flatMap(line => [line.ro, line.ru]),
      ...lesson.tasks.flatMap(line => [line.ro, line.ru]), cue, translation, sample, meaning].join(' '));
    return {lesson, number, group, title, search};
  });
}

export function searchWorkbook<T extends {number: number; search: string}>(rows: T[], query: string) {
  const text = normalizeCourseSearch(query);
  if (!text) return rows;
  if (/^\d+$/.test(text)) return rows.filter(row => row.number === Number(text));
  const terms = text.split(' ');
  return rows.filter(row => terms.every(term => row.search.includes(term)));
}
