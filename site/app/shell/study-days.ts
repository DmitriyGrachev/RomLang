import { bucharestDay, dailyEventKey, dailyRetentionStart, shiftCalendarDay, studyActivityKey, wordActivityKey } from '../../lib/course/daily-event.ts';
import { dialogueActivityKey } from '../../lib/course/speaking-route.ts';
import type { Snapshot } from '../../lib/course/types.ts';
import type { LearningEnvelope } from '../../lib/course/learning-state.ts';

type History = Pick<Snapshot, 'study' | 'events' | 'attempts' | 'wordAttempts'> & Partial<Pick<Snapshot, 'dialogues' | 'dialogueActivity' | 'endingActivity' | 'endingReviews'>>;

// Count each calendar day once, including dates still known only to the compact history.
export function studyDays(history: History, today: string, projection?: Pick<LearningEnvelope, 'derived' | 'watermark'>) {
  const days = new Set<string>();
  let forgotten = false;
  const add = (day?: string) => {
    if (day && day <= today) days.add(day);
  };
  for (const event of history.events) {
    if (dailyEventKey(event)) {
      add(bucharestDay(event.at));
    }
  }
  if (history.endingActivity) {
    for (const day of Object.keys(history.endingActivity)) add(day);
  } else {
    for (const review of Object.values(history.endingReviews ?? {})) add(bucharestDay(review.lastAt));
  }
  for (const day of Object.keys(history.dialogueActivity ?? {})) add(day);
  for (const item of Object.values(history.dialogues ?? {})) {
    if (dialogueActivityKey(item)) add(bucharestDay(item.at));
  }
  for (const item of history.study) if (studyActivityKey(item)) add(bucharestDay(item.at));
  for (const attempts of Object.values(history.attempts)) {
    for (const attempt of attempts) add(bucharestDay(attempt.at));
  }
  for (const [id, attempts] of Object.entries(history.wordAttempts)) {
    for (const attempt of attempts) {
      if (wordActivityKey(attempt.wordId || id, attempt.mode)) add(bucharestDay(attempt.at));
    }
  }
  const last = projection?.watermark && bucharestDay(projection.watermark.at);
  const boundary = last && dailyRetentionStart(last);
  if (projection) {
    for (const [date, bucket] of Object.entries(projection.derived.daily)) {
      if (Object.values(bucket).some(keys => keys.length)) add(date);
    }
    for (let i = 1; boundary && i <= projection.derived.streakBefore; i++) {
      const day = shiftCalendarDay(boundary, -i);
      // Answers keep their dates, except for a card rewritten later. If only the streak remembers
      // a day, other old days may be lost too, and the count is a lower bound.
      if (day && !days.has(day)) forgotten = true;
      add(day);
    }
  }
  return { count: days.size, minimum: forgotten };
}
