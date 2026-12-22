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

/** New words a day: from finished lessons, and on top of them from «Мои слова». */
export const lessonWordsPerDay = 10;
export const savedWordsPerDay = 5;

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

type NewWord = {id: string; day: string; from?: number};

/** Deals waiting words out by day. `opened` is how many of today's places are already used. */
function dealNewWords(waiting: readonly NewWord[], limit: number, opened: number, now: number, includeFuture: boolean) {
  const today = bucharestDay(now)!;
  const items: {id: string; key: string; due: string}[] = [];
  const starts = new Map<string, number>();
  let nextDue = Infinity;
  let slots = limit - opened;
  let batch = today;
  for (const {id, day, from} of waiting) {
    const full = slots <= 0 || day > batch;
    if (full) {
      const next = shiftCalendarDay(batch, 1);
      if (!next) break;
      batch = day > next ? day : next;
      slots = limit;
    }
    slots--;
    const start = batch === today ? day : batch;
    const midnightAt = starts.get(start) ?? midnight(start);
    starts.set(start, midnightAt);
    const due = Math.max(midnightAt, from ?? midnightAt);
    if (due > now) nextDue = Math.min(nextDue, due);
    // The dictionary can preview later batches. The queue only receives today's batch.
    if (full && !includeFuture) break;
    items.push({id, key: wordReviewKey(id, 'recognition'), due: new Date(due).toISOString()});
  }
  return {items, nextDue};
}

// A schedule on any spelling belongs to that original card. Never move
// its deadline or create a second schedule under another dictionary ID.
function firstReview(snapshot: Snapshot, group: readonly string[]): number {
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
  return first;
}

/** Saving or tapping a word shows its translation, and that counts as help for a day. */
function helpEnds(snapshot: Snapshot, group: readonly string[]): number | undefined {
  const shownAt = Math.max(...group.flatMap(id => (['recognition', 'recall'] as const)
    .map(mode => snapshot.wordExposures[wordReviewKey(id, mode)] ?? -Infinity)));
  return shownAt === -Infinity ? undefined : shownAt + DAY_MS;
}

/** Cards of words that were never reviewed: from finished lessons and from «Мои слова». */
export function newWordSchedules(snapshot: Snapshot, catalog: PhraseCatalog, now: number, includeFuture = false) {
  const today = bucharestDay(now);
  if (!today) return {items: [], nextDue: Infinity};

  const seen = new Set<string>();
  const lessons: NewWord[] = [];
  const saved: NewWord[] = [];
  const own = new Set(snapshot.savedWords.flatMap(wordAliases));
  let openedLessons = 0;
  let openedSaved = 0;
  // Everything that is already due waits for today's places together.
  const wait = (day: string) => day > today ? day : today;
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
      const first = firstReview(snapshot, group);
      if (first === Infinity) {
        const from = helpEnds(snapshot, group);
        const opens = from === undefined ? day : bucharestDay(from) ?? day;
        lessons.push({id: preferredWord(available, snapshot), day: opens > day ? opens : day, from});
      } else if (day <= today && bucharestDay(first) === today) openedLessons++;
    }
  }
  // The learner's own choice goes first.
  lessons.sort((a, b) => wait(a.day).localeCompare(wait(b.day)) || Number(own.has(b.id)) - Number(own.has(a.id)));

  for (const id of snapshot.savedWords) {
    const group = wordAliases(id);
    const custom = snapshot.customCards[id];
    if (seen.has(group[0]) || id.startsWith('phrase.A0.') || (custom ? custom.deleted : !catalog.wordIds.has(id))) continue;
    seen.add(group[0]);
    const first = firstReview(snapshot, group);
    if (first !== Infinity) {
      if (bucharestDay(first) === today) openedSaved++;
      continue;
    }
    const from = helpEnds(snapshot, group);
    saved.push({id, day: from === undefined ? today : bucharestDay(from) ?? today, from});
  }
  // A word without a recorded translation was saved before this rule, so it has waited the longest.
  saved.sort((a, b) => wait(a.day).localeCompare(wait(b.day)) || (a.from ?? 0) - (b.from ?? 0));

  const dealt = [
    dealNewWords(lessons, lessonWordsPerDay, openedLessons, now, includeFuture),
    dealNewWords(saved, savedWordsPerDay, openedSaved, now, includeFuture),
  ];
  return {items: dealt.flatMap(({items}) => items), nextDue: Math.min(...dealt.map(({nextDue}) => nextDue))};
}
