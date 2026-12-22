import {bucharestDay, shiftCalendarDay} from './daily-event.ts';
import {lessonCompletions, lessonWordIds, preferredWord, wordAliases} from './lesson-words.ts';
import {DEEP_VERSION} from './deep-grading.ts';
import type {DeepChapter, StudyEvidence} from './deep-types.ts';
import {chapterPracticeProgress} from './practice-progress.ts';
import {DAY_MS} from './review-schedules.ts';
import type {Snapshot} from './types.ts';
import {pairedPhraseExposure, wordReviewKey} from './word-memory.ts';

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

/**
 * Every answer shows the whole phrase, so its two cards take turns: one card per Bucharest study day, and never
 * while the other card still counts as help. The card that has waited longer goes first. The other one is left out
 * until that answer. By then it has the older deadline, so it goes next.
 */
export function phraseSchedules(snapshot: Snapshot, catalog: PhraseCatalog, now: number) {
  const today = bucharestDay(now);
  if (!today) return [];
  const tomorrow = midnight(shiftCalendarDay(today, 1)!);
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
  return [...first].flatMap(([id, start]) => {
    const [next, other] = (['recognition', 'recall'] as const).map(mode => {
      const key = wordReviewKey(id, mode);
      const state = snapshot.wordReviews[key];
      const due = state && Date.parse(state.due) >= start ? state.due : new Date(start).toISOString();
      return {id, key, mode, state, due, availableAt: undefined as string | undefined};
    }).sort((a, b) => Date.parse(a.due) - Date.parse(b.due));
    const answered = other.state && bucharestDay(other.state.lastAt) === today ? other.state : undefined;
    const shownAt = pairedPhraseExposure(snapshot, id, next.mode, next.state?.lastAt);
    const opensAt = Math.max(shownAt + DAY_MS, answered || bucharestDay(shownAt) === today ? tomorrow : -Infinity);
    if (opensAt > Date.parse(next.due)) next.availableAt = new Date(opensAt).toISOString();
    // Only a wrong answer is due at the moment it was given. It still comes back today, the next card waits.
    const failed = answered && Date.parse(answered.due) <= Date.parse(answered.lastAt);
    return failed ? [next, other] : [next];
  });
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

export function lessonWordSchedules(snapshot: Snapshot, catalog: PhraseCatalog, now: number, includeFuture = false) {
  const today = bucharestDay(now);
  const items: {id: string; key: string; due: string}[] = [];
  if (!today) return {items, nextDue: Infinity};

  const seen = new Set<string>();
  const pending: {id: string; day: string}[] = [];
  let slots = newWordLimit;
  let nextDay: string | undefined;
  const completed = [...lessonCompletions(snapshot, undefined, catalog.phraseChapters ?? catalog.studyChapters?.values())].sort(([a, x], [b, y]) => x - y || a.localeCompare(b));
  for (const [chapterId, time] of completed) {
    const day = shiftCalendarDay(bucharestDay(time)!, 1);
    if (!day) continue;
    for (const original of lessonWordIds(chapterId)) {
      const group = wordAliases(original);
      if (seen.has(group[0])) continue;
      const available = group.filter(id => catalog.wordIds.has(id) && !id.startsWith('phrase.A0.') && !snapshot.customCards[id]);
      if (!available.length) continue;
      seen.add(group[0]);
      // A schedule on any spelling belongs to that original card. Never move
      // its deadline or create a second schedule under another dictionary ID.
      let first = Infinity;
      for (const id of group) {
        const attempts = snapshot.wordAttempts[id];
        if (attempts?.length) {
          for (const attempt of attempts) first = Math.min(first, Date.parse(attempt.at));
        } else {
          for (const mode of ['recognition', 'recall'] as const) {
            const state = snapshot.wordReviews[wordReviewKey(id, mode)];
            if (state) first = Math.min(first, Date.parse(state.lastAt));
          }
        }
      }
      if (first !== Infinity) {
        if (day <= today && bucharestDay(first) === today) slots--;
      } else {
        pending.push({id: preferredWord(available, snapshot), day});
      }
    }
  }

  // The dictionary can preview later batches. The queue only receives today's batch.
  const dates = new Map<string, string>();
  let batch = today;
  for (const entry of pending) {
    const {id} = entry;
    if (slots <= 0 || entry.day > batch) {
      const next = shiftCalendarDay(batch, 1);
      if (!next) break;
      batch = entry.day > next ? entry.day : next;
      slots = newWordLimit;
      nextDay ??= batch;
      if (!includeFuture) break;
    }
    slots--;
    const day = batch === today ? entry.day : batch;
    const due = dates.get(day) ?? new Date(midnight(day)).toISOString();
    dates.set(day, due);
    items.push({id, key: wordReviewKey(id, 'recognition'), due});
  }
  return {items, nextDue: nextDay ? midnight(nextDay) : Infinity};
}
