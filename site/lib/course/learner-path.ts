import {retiredIds} from './retired-ids.ts';

export function isRetiredExercise(id: string, policy = 5) {
  return policy >= 5 && retiredIds.has(id);
}

export function isOptionalChapter(id: string) {
  return /^G\.A0\.0[1-8]$/.test(id);
}

type Chapter = {id: string};

// The catalog keeps its published order. Move only the temporary entry lesson.
export function pathOrder<T extends Chapter>(chapters: readonly T[]): readonly T[] {
  if (chapters.some(chapter => chapter.id === 'G.A0.09')) return chapters;
  const entry = chapters.findIndex(chapter => chapter.id === 'G.A1.25');
  return entry > 0 ? [chapters[entry], ...chapters.slice(0, entry), ...chapters.slice(entry + 1)] : chapters;
}

export function requiredPath<T extends Chapter>(chapters: readonly T[]) {
  return pathOrder(chapters).filter(chapter => !isOptionalChapter(chapter.id));
}

export function pathPrerequisites(chapter: Chapter & {prerequisites: string[]}, firstId: string) {
  if (chapter.id === 'G.A1.25' && chapter.id === firstId) return [];
  return chapter.prerequisites.filter(id => !isOptionalChapter(id));
}

export type SpeakingRoute = 'fast' | 'full';

export function preferredRoute(preferences?: {route?: unknown; minutes?: unknown}): SpeakingRoute {
  return preferences?.route === 'full' ? 'full' : 'fast';
}

/** Navigation in an already ordered route. Extra chapters remain accessible separately. */
export function lessonNeighbours(ids: readonly string[], chapterId: string) {
  const required = ids.filter(id => !isOptionalChapter(id));
  const index = required.indexOf(chapterId);
  if (index < 0) return undefined;
  return {previous: required[index - 1], next: required[index + 1], position: index + 1, total: required.length};
}
