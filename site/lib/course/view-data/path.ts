import type { ContentIndex, loadRoute, loadSearch } from '../content-client.ts';
import { DEEP_VERSION, objectiveProgress } from '../deep-engine.ts';
import type { DeepChapter, StudyEvidence, StudyLevel } from '../deep-types.ts';
import { normalizeTextbookSearch } from '../textbook.ts';
import type { LifeUnit } from '../types.ts';

type ChapterSummary = ContentIndex['deep'][number];
type Route = Awaited<ReturnType<typeof loadRoute>>;
type SearchIndex = Awaited<ReturnType<typeof loadSearch<'textbook'>>>;
type SearchCatalog = Pick<ContentIndex, 'lessons' | 'academy' | 'life' | 'studyLevels'>;
type ChapterLinks = Pick<DeepChapter, 'id' | 'strand' | 'legacyLessonIds' | 'academyIds'>;
type SituationLink = Pick<LifeUnit, 'id' | 'title' | 'anchorLessonId'>;
export type PathStatus = 'done' | 'in-progress' | 'available' | 'locked';
export type PathChapter = ChapterSummary & {
  status: PathStatus;
  position: number;
  missing: ChapterSummary[];
};

export const pathStatusLabels: Record<PathStatus, string> = {
  done: 'Зачтена',
  'in-progress': 'В процессе',
  available: 'Доступна',
  locked: 'Закрыта',
};

export function pathProgress(index: Pick<ContentIndex, 'deep' | 'studyLevels'>, history: StudyEvidence[]) {
  const activity = new Map<string, StudyEvidence[]>();
  const startedAt = new Map<string, string>();
  for (const event of history) {
    if (event.chapterVersion !== DEEP_VERSION) continue;
    const chapterEvents = activity.get(event.chapterId) ?? [];
    chapterEvents.push(event);
    activity.set(event.chapterId, chapterEvents);
    const started = event.action === 'attempt' || event.action === 'read' ||
      (event.action === 'view' && event.viewIntent !== 'reference');
    if (started && event.at > (startedAt.get(event.chapterId) ?? '')) startedAt.set(event.chapterId, event.at);
  }

  const ordered = [...index.deep].sort((a, b) => a.order - b.order);
  const byId = new Map(ordered.map(chapter => [chapter.id, chapter]));
  const confirmed = new Set(ordered.filter(chapter => {
    const attempts = activity.get(chapter.id);
    if (!attempts || !chapter.objectiveIds.length) return false;
    // objectiveProgress reads only the chapter ID and objective IDs/labels.
    const projection = {
      id: chapter.id,
      objectives: chapter.objectiveIds.map(id => ({ id, label: id })),
    } as DeepChapter;
    return objectiveProgress(projection, attempts).every(goal => goal.independent);
  }).map(chapter => chapter.id));

  const levels = index.studyLevels.map(id => {
    const chapters: PathChapter[] = ordered.filter(chapter => chapter.level === id).map((chapter, i) => {
      const missing = chapter.prerequisites.flatMap(prerequisite => {
        const required = byId.get(prerequisite);
        return required && !confirmed.has(prerequisite) ? [required] : [];
      });
      const status = confirmed.has(chapter.id) ? 'done'
        : startedAt.has(chapter.id) ? 'in-progress'
        : missing.length ? 'locked' : 'available';
      return { ...chapter, position: i + 1, missing, status };
    });
    return { id, chapters, completed: chapters.filter(chapter => chapter.status === 'done').length };
  });
  const chapters = levels.flatMap(level => level.chapters);
  const next = chapters.filter(chapter => chapter.status === 'in-progress')
    .sort((a, b) => (startedAt.get(b.id) ?? '').localeCompare(startedAt.get(a.id) ?? ''))[0]
    ?? chapters.find(chapter => chapter.status === 'available');
  return { levels, next };
}

export type PathAction = { title: string; page: string; id?: string };
export type PathRow = {
  key: string;
  title: string;
  label?: string;
  detail?: string;
  actions: PathAction[];
};

function actionRow(key: string, title: string, page: string, id?: string, label?: string, detail?: string): PathRow {
  return { key, title, label, detail, actions: [{ title, page, id }] };
}

export function chapterRows(
  chapter: PathChapter,
  links: ChapterLinks,
  index: Pick<ContentIndex, 'lessons' | 'academy'>,
): PathRow[] {
  const rows = [
    actionRow('lesson', 'Урок', 'learn', chapter.id, 'обязательно'),
    actionRow('check', 'Проверка главы', 'deep-practice',
      chapter.id + (chapter.status === 'done' ? '~retention' : '~control'), 'для зачёта', 'Без подсказок.'),
  ];
  const practice = links.legacyLessonIds.flatMap(id => index.lessons.filter(lesson => lesson.id === id));
  if (practice.length) {
    rows.push({
      key: 'practice',
      title: 'Ещё практика по теме',
      label: 'если трудно',
      detail: 'Если в главе три ошибки или больше, начни с первого урока ниже.',
      actions: practice.map(lesson => ({ title: lesson.title, page: 'lesson', id: lesson.id })),
    });
  }
  const reading = links.academyIds.flatMap(id => index.academy.filter(unit => unit.id === id));
  if (reading.length) {
    rows.push({
      key: 'reading',
      title: 'Чтение и письмо',
      label: chapter.level === 'B1' || chapter.level === 'B2' ? 'для раздела' : 'по желанию',
      actions: reading.map(unit => ({ title: unit.title, page: 'academy', id: unit.id })),
    });
  }
  return rows;
}

export function levelRows(level: StudyLevel): PathRow[] {
  const rows = [actionRow('level-check', 'Проверка уровня ' + level, 'diagnostic', level, undefined,
    'Короткая проверка опорных тем.')];
  if (level === 'B2') rows.push(actionRow('mock-exam', 'Пробный экзамен', 'exam-lab'));
  return rows;
}

export type PathSection = {
  id: string;
  title: string;
  entries: { chapter: PathChapter; rows: PathRow[] }[];
  end: PathRow[];
};

export function pathSections(
  level: StudyLevel,
  chapters: PathChapter[],
  index: Pick<ContentIndex, 'modules' | 'lessons' | 'academy'>,
  route: Pick<Route, 'modules'>,
  links: ChapterLinks[],
  situations: SituationLink[],
): PathSection[] {
  const byChapter = new Map(links.map(link => [link.id, link]));
  const routeModules = new Map(route.modules.map(module => [module.id, module]));
  const modules = index.modules.filter(module => module.level === level).sort((a, b) => a.order - b.order);
  const lessonModules = new Map(modules.flatMap(module =>
    (routeModules.get(module.id)?.lessonIds ?? []).map(lessonId => [lessonId, module.id] as const),
  ));
  const sections = new Map<string, PathSection>(modules.map(module => [module.id, {
    id: module.id, title: module.title, entries: [], end: [],
  }]));
  for (const chapter of chapters) {
    const link = byChapter.get(chapter.id);
    if (!link) continue;
    // A chapter can reinforce several modules. Its first same-level link owns its place on the path.
    const moduleId = link.legacyLessonIds.map(id => lessonModules.get(id)).find(Boolean);
    const sectionId = moduleId ?? level;
    const section = sections.get(sectionId) ?? { id: sectionId, title: link.strand, entries: [], end: [] };
    section.entries.push({ chapter, rows: chapterRows(chapter, link, index) });
    sections.set(sectionId, section);
  }
  for (const situation of situations) {
    const moduleId = lessonModules.get(situation.anchorLessonId);
    const relatedSection = [...sections.values()].find(section =>
      section.entries.some(({ chapter }) => byChapter.get(chapter.id)?.legacyLessonIds.includes(situation.anchorLessonId)),
    );
    const section = (moduleId && sections.get(moduleId)?.entries.length ? sections.get(moduleId) : undefined)
      ?? relatedSection;
    section?.end.push(actionRow('life-' + situation.id, 'Ситуация · ' + situation.title, 'life', situation.id));
  }
  for (const section of sections.values()) {
    const checkpointId = routeModules.get(section.id)?.checkpointId;
    if (checkpointId) {
      section.end.push(actionRow('section-check', 'Проверка раздела', 'lesson', checkpointId, 'можно досрочно'));
    }
  }
  return [...sections.values()].filter(section => section.entries.length);
}

export const pathTargetId = (id: string, row?: string) => 'path-' + id + (row ? '-' + row : '');

export type PathSearchResult = {
  level: StudyLevel;
  title: string;
  context?: string;
  sectionId?: string;
  chapterId?: string;
  actionId?: string;
  fallbackLevel?: StudyLevel;
  target: string;
};

export function resolvePathTarget(result: PathSearchResult, sections: PathSection[]): PathSearchResult {
  if (!result.actionId) return result;
  const matches = (row: PathRow) => row.actions.some(action => action.id === result.actionId);
  for (const section of sections) {
    for (const { chapter, rows } of section.entries) {
      const row = rows.find(matches);
      if (row) return { ...result, sectionId: section.id, chapterId: chapter.id, target: pathTargetId(chapter.id, row.key) };
    }
    const row = section.end.find(matches);
    if (row) return { ...result, sectionId: section.id, target: pathTargetId(section.id, row.key) };
  }
  return { ...result, target: pathTargetId('level-' + result.level) };
}

export function searchPath(
  query: string,
  search: SearchIndex,
  level: StudyLevel,
  sections: PathSection[],
  catalog?: SearchCatalog,
): PathSearchResult[] {
  const terms = normalizeTextbookSearch(query).split(' ').filter(Boolean);
  if (!terms.length) return [];
  const matches = (text: string) => {
    const normalized = normalizeTextbookSearch(text);
    return terms.every(term => normalized.includes(term));
  };

  const rows = (items: PathRow[], context: string, ownerId: string, sectionId?: string, chapterId?: string) =>
    items.filter(row => matches([row.title, ...row.actions.flatMap(action => [action.title, action.id])].join(' ')))
      .map(row => ({ level, sectionId, chapterId, title: row.title, context, target: pathTargetId(ownerId, row.key) }));

  const local = sections.flatMap(section => [
    ...(matches(section.title) ? [{
      level, title: section.title, sectionId: section.id, target: pathTargetId('section-' + section.id),
    }] : []),
    ...section.entries.flatMap(({ chapter, rows: items }) => rows(items, chapter.title, chapter.id, section.id, chapter.id)),
    ...rows(section.end, section.title, section.id, section.id),
  ]);
  const chapters = search.chapters.map(chapter => ({
    chapter,
    titleMatch: matches(chapter.title + ' ' + chapter.id),
  })).filter(({ chapter, titleMatch }) =>
    titleMatch || terms.every(term => chapter.fields.some(field => field.normalized.includes(term))),
  ).sort((a, b) => Number(b.chapter.level === level) - Number(a.chapter.level === level));
  const chapterResults = (titleMatch: boolean) => chapters.filter(match => match.titleMatch === titleMatch)
    .map(({ chapter }) => ({
      level: chapter.level, title: chapter.title, chapterId: chapter.id, target: pathTargetId(chapter.id),
    }));

  const visibleIds = new Set(sections.flatMap(section =>
    [...section.entries.flatMap(entry => entry.rows), ...section.end]
      .flatMap(row => row.actions.map(action => action.id)),
  ));
  const materials = catalog ? [...catalog.lessons, ...catalog.academy, ...catalog.life]
    .filter(item => !visibleIds.has(item.id) && !item.id.startsWith('CHECK.') && matches(item.title + ' ' + item.id))
    .flatMap(item => {
      const destination = catalog.studyLevels.find(candidate => candidate === item.level);
      if (!destination) return [];
      // A0 links to legacy lessons catalogued under A1.
      const fallbackLevel = destination === 'A1' && 'moduleId' in item ? 'A0' as const : undefined;
      return [{ level: destination, title: item.title, actionId: item.id, fallbackLevel, target: pathTargetId(item.id) }];
    }) : [];

  return [...chapterResults(true),
    ...local, ...rows(levelRows(level), level, level),
    ...materials, ...chapterResults(false)].slice(0, 18);
}
