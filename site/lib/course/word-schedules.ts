import {wordAliases} from './lesson-words.ts';
import {bucharestDay, shiftCalendarDay} from './daily-event.ts';
import {helpEnds, spacedDays, studyDayStart} from './review-schedules.ts';
import type {Snapshot, WordReviewMode, WordReviewState} from './types.ts';
import {wordReviewKey} from './word-memory.ts';

/** After this many right answers in a row the word comes back as «Напиши» instead of «Вспомни перевод». */
export const writingStreak = 2;

type WordHistory = Pick<Snapshot, 'wordReviews' | 'wordAttempts'>;

const modes = ['recognition', 'recall'] as const;
const isPhrase = (id: string) => id.startsWith('phrase.A0.');
const isCustom = (id: string) => id.startsWith('custom.');

/**
 * A word is reviewed in one direction at a time: first recognize it, then write it. Both cards show the same
 * pair, so on one day the first would be a hint for the second and reset its interval.
 */
export function wordTurn(id: string, {wordReviews: reviews, wordAttempts}: WordHistory):
{mode: WordReviewMode; due: string; state: WordReviewState} | undefined {
  const known = reviews[wordReviewKey(id, 'recognition')];
  const written = reviews[wordReviewKey(id, 'recall')];
  if (!known) return written && {mode: 'recall', due: written.due, state: written};
  if (Math.max(known.streak, written?.streak ?? 0) < writingStreak) {
    return {mode: 'recognition', due: known.due, state: known};
  }
  if (written) {
    // The word is already familiar. Without mistakes in writing it goes on from the interval recognition has
    // reached. After a mistake it starts again, but the next day's repetition counts as the first step.
    const missed = wordAttempts[id]?.some(({mode, correct}) => mode === 'recall' && !correct);
    const steps = written.streak + (missed ? 1 : known.streak);
    // Count from the answer that earned the date. An early repetition changes lastAt, but not the date.
    const day = written.streak > 0
      && shiftCalendarDay(bucharestDay(written.due)!, spacedDays(steps) - spacedDays(written.streak));
    const due = Math.max(Date.parse(written.due), day ? studyDayStart(day) : 0, helpEnds(Date.parse(known.lastAt)));
    return {mode: 'recall', due: new Date(due).toISOString(), state: written};
  }
  // A saved form or sentence has no checked question. A linked card may already be a writing card.
  const stays = isCustom(id) || wordAliases(id).some(other => reviews[wordReviewKey(other, 'recall')]);
  return {mode: stays ? 'recognition' : 'recall', due: known.due, state: known};
}

/** Every word that already has a review date, once. */
export function wordTurns(snapshot: Snapshot, wordIds: ReadonlySet<string>) {
  const ids = new Set(Object.keys(snapshot.wordReviews).flatMap(key => {
    const separator = key.lastIndexOf(':');
    return modes.some(mode => key.slice(separator + 1) === mode) ? [key.slice(0, separator)] : [];
  }));
  return [...ids].flatMap(id => {
    const custom = snapshot.customCards[id];
    if (isPhrase(id) || (custom ? custom.deleted : !wordIds.has(id))) return [];
    const turn = wordTurn(id, snapshot);
    return turn ? [{id, key: wordReviewKey(id, turn.mode), ...turn}] : [];
  });
}
