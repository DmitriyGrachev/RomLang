/**
 * Every review interval in one place. Changing a value changes when old work comes back, so the values are pinned
 * by tests/review-schedules.test.ts. The journal is replayed through these helpers, so their results must stay stable.
 */
export const DAY_MS = 86_400_000;

/** Words, endings and legacy-course exercises: days until the next check after the 1st, 2nd, ... correct answer in a row. */
export const SPACED_STEPS_DAYS = [1, 3, 7, 14, 30] as const;
export const WORD_REVIEW_STEPS_DAYS = SPACED_STEPS_DAYS;
export const ENDING_REVIEW_STEPS_DAYS = SPACED_STEPS_DAYS;
export const LEGACY_REVIEW_STEPS_DAYS = SPACED_STEPS_DAYS;

/** A helper-assisted answer returns after this many days. */
export const ASSISTED_RETRY_DAYS = 1;

/** Objectives: days after the last check, indexed by the number of distinct delayed-check days (capped at the last step). */
export const OBJECTIVE_REVIEW_STEPS_DAYS = [1, 7, 21] as const;
/** An objective that is not yet independently demonstrated is checked again after this many days. */
export const OBJECTIVE_RETRY_DAYS = 1;
/** The delayed check becomes available this long after the baseline control check. */
export const OBJECTIVE_RETENTION_READY_DAYS = 1;
/** A task family (or hint) seen recently counts as familiar for this long. */
export const FAMILIAR_CHECK_DAYS = 21;
/** After three independent delayed checks, maintenance checks come back after these days (the last step repeats). */
export const MAINTENANCE_STEPS_DAYS = [60, 120, 240] as const;

export function addDays(at: number, days: number): number {
  return at + days * DAY_MS;
}

/** Next due time of a word or ending after a correct answer; `streak` already includes this answer. */
export function spacedDueAfterCorrect(at: number, streak: number): number {
  return addDays(at, SPACED_STEPS_DAYS[Math.min(streak - 1, SPACED_STEPS_DAYS.length - 1)]);
}

/** Next due time of a legacy-course exercise; `streak` is the count before this answer. */
export function legacyDueAfterAnswer(at: number, streak: number, correct: boolean): number {
  const days = correct ? LEGACY_REVIEW_STEPS_DAYS[Math.min(Math.max(streak, 0), SPACED_STEPS_DAYS.length - 1)] : 0;
  return addDays(at, days);
}

/** Days until the next objective check after an independent correct answer, given distinct delayed-check days so far. */
export function objectiveIntervalDays(delayedCheckDays: number): number {
  return OBJECTIVE_REVIEW_STEPS_DAYS[Math.min(delayedCheckDays, OBJECTIVE_REVIEW_STEPS_DAYS.length - 1)];
}
