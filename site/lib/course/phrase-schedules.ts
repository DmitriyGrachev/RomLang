import {DEEP_VERSION} from './deep-grading.ts';
import type {DeepChapter, StudyEvidence} from './deep-types.ts';
import {chapterPracticeProgress} from './practice-progress.ts';
import {DAY_MS} from './review-schedules.ts';
import type {Snapshot} from './types.ts';
import {wordReviewKey} from './word-memory.ts';

type Chapter = Parameters<typeof chapterPracticeProgress>[0] & {phraseIds?: string[]};
type PhraseCatalog = {
  wordIds: ReadonlySet<string>;
  phraseChapters?: readonly Chapter[];
  studyChapters?: ReadonlyMap<string, DeepChapter>;
  chapterPhraseIds?: (id: string) => string[];
};

function firstCompletion(chapter: Chapter, study: StudyEvidence[]) {
  const events = study.filter(e => e.chapterId === chapter.id && e.mode === 'practice' && e.action === 'attempt')
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  const history: StudyEvidence[] = [];
  const revisions = new Map<string, number>();
  for (const event of events) {
    if (!event.exerciseId || event.chapterVersion !== DEEP_VERSION) continue;
    const revision = event.practiceRevision ?? 1;
    if ((revisions.get(event.exerciseId) ?? Infinity) <= revision) continue;
    revisions.set(event.exerciseId, revision);
    history.push(event);
    if (chapterPracticeProgress(chapter, history, DEEP_VERSION).practiceComplete) return Date.parse(event.at);
  }
}

export function phraseSchedules(snapshot: Snapshot, catalog: PhraseCatalog) {
  const first = new Map<string, number>();
  const chapters: Iterable<Chapter> = catalog.phraseChapters ?? catalog.studyChapters?.values() ?? [];
  for (const chapter of chapters) {
    const ids = chapter.phraseIds ?? catalog.chapterPhraseIds?.(chapter.id);
    if (!ids?.length) continue;
    const completed = firstCompletion(chapter, snapshot.study);
    if (completed === undefined) continue;
    for (const id of ids) {
      if (catalog.wordIds.has(id)) first.set(id, Math.min(first.get(id) ?? Infinity, completed + DAY_MS));
    }
  }
  return [...first].flatMap(([id, start]) => (['recognition', 'recall'] as const).map(mode => {
    const key = wordReviewKey(id, mode);
    const state = snapshot.wordReviews[key];
    const due = state && Date.parse(state.due) >= start ? state.due : new Date(start).toISOString();
    return {id, key, mode, state, due};
  }));
}
