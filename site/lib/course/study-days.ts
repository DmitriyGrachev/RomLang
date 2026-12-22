import { bucharestDay, dailyEventKey, dailyRetentionStart, shiftCalendarDay, studyActivityKey, wordActivityKey, dialogueActivityKey } from './daily-event.ts';
import type { Snapshot } from './types.ts';
import type { LearningEnvelope } from './learning-state.ts';

type History = Pick<Snapshot, 'study' | 'events' | 'attempts' | 'wordAttempts'> & Partial<Pick<Snapshot, 'customCards' | 'dialogues' | 'dialogueActivity' | 'workbookActivity' | 'endingActivity' | 'endingReviews'>>;

// Count each calendar day once, including dates still known only to the compact history.
export function studyDates(history: History, projection?: Pick<LearningEnvelope, 'derived' | 'watermark'>) {
  const days = new Set<string>();
  const saved = projection?.derived.studyDates;
  const add = (day?: string) => {
    if (day) days.add(day);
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
  for (const day of Object.keys(history.workbookActivity ?? {})) add(day);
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
  // A legacy card keeps neither its creation date nor attempts before the last edit.
  let minimum = saved?.minimum ?? (!!projection && Object.keys(history.customCards ?? {}).length > 0);
  for (const day of saved?.dates ?? []) add(day);
  const last = projection?.watermark && bucharestDay(projection.watermark.at);
  const boundary = last && dailyRetentionStart(last);
  if (projection) {
    for (const [date, bucket] of Object.entries(projection.derived.daily)) {
      if (Object.values(bucket).some(keys => keys.length)) add(date);
    }
    for (let i = 1; boundary && i <= projection.derived.streakBefore; i++) {
      const day = shiftCalendarDay(boundary, -i);
      if (day && !days.has(day)) minimum = true;
      add(day);
    }
  }
  return { days, minimum };
}

export function studyDays(history: History, today: string, projection?: Pick<LearningEnvelope, 'derived' | 'watermark'>) {
  const { days, minimum } = studyDates(history, projection);
  let count = 0;
  for (const day of days) if (day <= today) count++;
  return { count, minimum };
}
