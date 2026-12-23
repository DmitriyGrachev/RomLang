import {bucharestDay} from './daily-event.ts';
import {dailyMinuteTarget} from './daily-study.ts';
import type {ReviewItem} from './review-queue.ts';
import type {Snapshot} from './types.ts';

/** The longest single round of review. A long day is split into several rounds. */
export const reviewRoundMinutes = 15;

/** Review takes about half of the chosen minutes, so a long queue never crowds out the lesson. */
export function reviewShareMinutes(target: number) {
  return Math.max(5, Math.floor(target / 10) * 5);
}

export function reviewBudgetMinutes(preferences?: Partial<Snapshot['preferences']>) {
  return Math.min(reviewRoundMinutes, reviewShareMinutes(dailyMinuteTarget(preferences)));
}

export function dueMinutes(items: readonly Pick<ReviewItem, 'due' | 'estSeconds'>[], now: number) {
  let seconds = 0;
  for (const item of items) if (Date.parse(item.due) <= now) seconds += item.estSeconds;
  return seconds / 60;
}

/** Estimate of today's review with the same seconds per card as the queue. Words in `met` were new, not repeated. */
export function reviewedMinutes(snapshot: Snapshot, now: number, met: ReadonlySet<string> = new Set()) {
  const day = bucharestDay(now);
  const today = (at: string) => Date.parse(at) <= now && bucharestDay(at) === day;
  let seconds = 0;
  for (const [id, attempts] of Object.entries(snapshot.wordAttempts)) {
    if (met.has(id)) continue;
    for (const {at, mode} of attempts) if (today(at)) seconds += mode === 'recall' ? 20 : 10;
  }
  for (const attempts of Object.values(snapshot.attempts)) {
    for (const {at} of attempts) if (today(at)) seconds += 30;
  }
  seconds += (day && snapshot.endingActivity?.[day] || []).filter(time => time <= now).length * 20;
  for (const event of snapshot.study) {
    if (event.action === 'attempt' && event.studyIntent === 'review' && today(event.at)) seconds += 60;
  }
  return seconds / 60;
}

export type DayBudget = {
  /** Minutes left of the chosen time. */
  left: number;
  /** Review minutes still planned for today. */
  review: number;
};

/** A round shorter than this is not worth a separate row in the plan. */
export const shortestRound = 5;

export function dayBudget({target, elapsed, due, reviewed, lessonDone}: {
  target: number; elapsed: number; due: number; reviewed: number; lessonDone: boolean;
}): DayBudget {
  const left = Math.max(0, target - elapsed);
  let review = Math.max(0, reviewShareMinutes(target) - reviewed);
  // After today's lesson the rest of the time goes to cards that are still waiting.
  if (lessonDone) review = Math.max(review, left);
  if (due > review && review < 1) review = 0;
  return {left, review: Math.min(due, review)};
}

/** Take a block when at least half of it fits, so the total stays close to the chosen minutes. */
export function fitsDay(planned: number, block: number, left: number) {
  return planned + block / 2 <= left;
}
