import { loadChapter, loadIndex, loadToday } from '../content-client.ts';
import { readingPlace, readingStorage } from '../reading-place.ts';
import { buildDailyQueue, endingSource, objectiveSource, wordSource } from '../review-queue.ts';
import type { Snapshot } from '../types.ts';
import { continuationChapterIds, todayLesson } from './today.ts';

export async function loadTodayContent(history: Snapshot['study'], accountScope: string | null) {
  const storage = readingStorage();
  const bookmark = readingPlace(storage, accountScope);
  const saved = storage && accountScope
    ? import('../study-session.ts').then(({ readStoredStudySession }) => readStoredStudySession(storage, accountScope, history))
    : Promise.resolve(null);
  const [projection, session] = await Promise.all([loadToday(), saved]);
  const index = await loadIndex();
  const order = [...index.deep].sort((a, b) => a.order - b.order);
  const needed = new Set(continuationChapterIds(order, history, bookmark));
  if (session) needed.add(session.route.source);

  const loadChapters = (ids: readonly string[]) => Promise.all(ids.map(async id => (await loadChapter(id)).chapter));
  const candidates = await loadChapters(order.filter(chapter => needed.has(chapter.id)).map(chapter => chapter.id));
  const lesson = todayLesson(candidates, history, bookmark, session, accountScope);
  const chapterMap = new Map(candidates.map(chapter => [chapter.id, chapter]));
  if (lesson && index.modules.some(module => module.level === lesson.chapter.level)) {
    const sectionCandidates = order.filter(chapter => chapter.level === lesson.chapter.level && !chapterMap.has(chapter.id));
    for (const chapter of await loadChapters(sectionCandidates.map(chapter => chapter.id))) {
      chapterMap.set(chapter.id, chapter);
    }
  }
  return {
    index, projection, lesson,
    chapters: order.flatMap(({ id }) => {
      const chapter = chapterMap.get(id);
      return chapter ? [chapter] : [];
    }),
    reviewCatalog: {
      studyChapters: chapterMap,
      wordIds: new Set(projection.wordIds),
      exercises: new Map(),
      lessonIds: new Set<string>(),
      missions: new Map(),
      lessonExercises: new Map(),
    },
  };
}

export function todayQueue(content: Awaited<ReturnType<typeof loadTodayContent>>, snapshot: Snapshot, now: Date, scope: string | null) {
  return buildDailyQueue([wordSource, endingSource, objectiveSource], snapshot, content.reviewCatalog, now.getTime(), 5, scope);
}
