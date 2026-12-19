import {bucharestDay, shiftCalendarDay} from './daily-event.ts';
import {lessonCompletions, lessonWordIds} from './lesson-words.ts';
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

const newWordLimit = 10;

// Find the first instant of the local date even across a 23- or 25-hour day.
function midnight(day: string): number {
  let high = Date.parse(day);
  let low = high - DAY_MS;
  while (high - low > 1) {
    const middle = Math.floor((high + low) / 2);
    if (bucharestDay(middle)! < day) low = middle;
    else high = middle;
  }
  return high;
}

export function lessonWordSchedules(snapshot: Snapshot, catalog: Pick<PhraseCatalog, 'wordIds'>, now: number) {
  const today = bucharestDay(now);
  const items: {id: string; key: string; due: string}[] = [];
  if (!today) return {items, nextDue: Infinity};

  const seen = new Set<string>();
  const pending: {id: string; day: string}[] = [];
  let slots = newWordLimit;
  let nextDay: string | undefined;
  const completed = [...lessonCompletions(snapshot)].sort(([a, x], [b, y]) => x - y || a.localeCompare(b));
  for (const [chapterId, time] of completed) {
    const day = shiftCalendarDay(bucharestDay(time)!, 1);
    if (!day) continue;
    for (const id of lessonWordIds(chapterId)) {
      if (seen.has(id) || !catalog.wordIds.has(id) || id.startsWith('phrase.A0.') || snapshot.customCards[id]) continue;
      seen.add(id);
      // Either direction already has its own schedule. Only the first contact
      // can consume a slot, even after an error, a retry or a page reload.
      const recognition = snapshot.wordReviews[wordReviewKey(id, 'recognition')];
      const recall = snapshot.wordReviews[wordReviewKey(id, 'recall')];
      const attempts = snapshot.wordAttempts[id];
      if (recognition || recall || attempts?.length) {
        if (day > today) continue;
        let first = Infinity;
        for (const attempt of attempts ?? []) first = Math.min(first, Date.parse(attempt.at));
        if (!attempts?.length) {
          for (const state of [recognition, recall]) {
            if (state) first = Math.min(first, Date.parse(state.lastAt));
          }
        }
        if (bucharestDay(first) === today) slots--;
      } else if (day > today) {
        if (!nextDay || day < nextDay) nextDay = day;
      } else {
        pending.push({id, day});
      }
    }
  }

  const available = Math.max(0, slots);
  if (pending.length > available) nextDay = shiftCalendarDay(today, 1);
  const dates = new Map<string, string>();
  for (const {id, day} of pending.slice(0, available)) {
    const due = dates.get(day) ?? new Date(midnight(day)).toISOString();
    dates.set(day, due);
    items.push({id, key: wordReviewKey(id, 'recognition'), due});
  }
  return {items, nextDue: nextDay ? midnight(nextDay) : Infinity};
}
