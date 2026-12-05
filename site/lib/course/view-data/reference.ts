import type { ContentIndex, RouteProjection, loadSearch } from '../content-client.ts';
import { normalizeCourseSearch, preferredCourseChapter } from '../course-search.ts';
import type { StudyLevel } from '../deep-types.ts';
import { textbookAnchor } from '../textbook.ts';

type TextbookShard = Awaited<ReturnType<typeof loadSearch<'textbook'>>>;
type TextbookChapter = TextbookShard['chapters'][number];

export function referenceSearchIndex(shard: TextbookShard) {
  return shard.chapters.map(chapter => ({
    chapter,
    normalized: chapter.fields.map(field => field.normalized).join(' '),
  }));
}

type ReferenceResult = {
  chapter: TextbookChapter;
  score: number;
  matchedIn?: string;
  snippet?: string;
  anchor?: string;
};

export function searchReference(
  index: ReturnType<typeof referenceSearchIndex>,
  query: string,
  level: StudyLevel | 'all' = 'all',
): ReferenceResult[] {
  const truncated = query.slice(0, 200);
  const terms = normalizeCourseSearch(truncated).split(' ').filter(Boolean);
  const preferred = preferredCourseChapter(truncated);
  const results: ReferenceResult[] = [];

  for (const { chapter, normalized } of index) {
    if (level !== 'all' && chapter.level !== level) continue;
    if (!terms.length) {
      results.push({ chapter, score: 0 });
      continue;
    }
    if (chapter.id === preferred?.id) {
      results.push({
        chapter, score: 1000, matchedIn: preferred.label,
        snippet: preferred.explanation, anchor: textbookAnchor(preferred.key),
      });
      continue;
    }
    if (!terms.every(term => normalized.includes(term))) continue;

    let best: TextbookChapter['fields'][number] | undefined;
    let score = 0;
    for (const field of chapter.fields) {
      const hits = terms.filter(term => field.normalized.includes(term)).length;
      const rank = hits * 20 + field.weight;
      if (hits && rank > score) {
        best = field;
        score = rank;
      }
    }
    if (!best) continue;
    const first = terms.find(term => best.normalized.includes(term)) ?? terms[0];
    const start = Math.max(0, best.normalized.indexOf(first) - 45);
    const end = start + 220;
    const snippet = (start ? '…' : '') + best.value.slice(start, end) + (best.value.length > end ? '…' : '');
    results.push({
      chapter, score, matchedIn: best.label, snippet,
      anchor: best.key ? textbookAnchor(best.key) : undefined,
    });
  }
  return results.sort((a, b) => b.score - a.score);
}

export function referenceResultId({ chapter, anchor }: ReferenceResult) {
  // An explicit anchor keeps title and summary matches on the full article too.
  return chapter.id + '~' + (anchor ?? textbookAnchor('meaning'));
}

export type ReferenceMaterial = {
  id: string;
  title: string;
  level: string;
} & (
  | { page: 'lesson' | 'academy'; chapter: { id: string; title: string; sectionId: string } }
  | { page: 'life'; section: { id: string; title: string } }
);

export function referenceMaterials(index: ContentIndex, route: RouteProjection): ReferenceMaterial[] {
  const chapters = new Map(index.deep.map(chapter => [chapter.id, chapter]));
  const lessons = new Map(index.lessons.map(lesson => [lesson.id, lesson]));
  const academy = new Map(index.academy.map(unit => [unit.id, unit]));
  const situations = new Map(index.life.map(unit => [unit.id, unit]));
  const sections = new Map(route.sections.map(section => [section.id, section]));
  const materials: ReferenceMaterial[] = [];

  for (const { id, sectionId, legacyLessonIds, academyIds } of route.chapters.toSorted((a, b) => a.order - b.order)) {
    const summary = chapters.get(id);
    if (!summary) continue;
    const chapter = { id, title: summary.title, sectionId };
    for (const lessonId of legacyLessonIds) {
      const lesson = lessons.get(lessonId);
      if (!lesson) continue;
      materials.push({ id: lesson.id, title: lesson.title, level: lesson.level, page: 'lesson', chapter });
      lessons.delete(lessonId);
    }
    for (const unitId of academyIds) {
      const unit = academy.get(unitId);
      if (!unit) continue;
      materials.push({ ...unit, page: 'academy', chapter });
      academy.delete(unitId);
    }
  }
  for (const { id, sectionId } of route.life) {
    const unit = situations.get(id);
    const section = sections.get(sectionId);
    if (unit && section) materials.push({ ...unit, page: 'life', section: { id: section.id, title: section.title } });
  }
  return materials;
}
