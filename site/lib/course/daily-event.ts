import type {LearningEvent} from './types.ts';
import {workbookActivityKey} from './workbook-record.ts';

export const DAILY_STUDY_TIME_ZONE='Europe/Bucharest';
/** Minutes a day the learner can choose. Values are only ever added: old settings must replay. */
export const DAILY_MINUTES = [5, 10, 20, 30, 45, 60, 90] as const;
export type DailyMinutes = typeof DAILY_MINUTES[number];

const calendar = new Intl.DateTimeFormat('en-CA', {
  timeZone: DAILY_STUDY_TIME_ZONE, calendar: 'gregory', era: 'short',
  year: 'numeric', month: '2-digit', day: '2-digit',
});
export function bucharestDay(value:Date|string|number):string|undefined{
 const date=value instanceof Date?value:new Date(value);
 if(!Number.isFinite(date.valueOf()))return;
 const parts=calendar.formatToParts(date);
 const get=(type:'year'|'month'|'day'|'era')=>parts.find(part=>part.type===type)!.value;
 const year = get('era') === 'BC' ? 1 - Number(get('year')) : Number(get('year'));
 const isoYear = year >= 0 && year <= 9999
   ? String(year).padStart(4, '0')
   : (year < 0 ? '-' : '+') + String(Math.abs(year)).padStart(6, '0');
 return `${isoYear}-${get('month')}-${get('day')}`;
}

// These are calendar labels, not elapsed 24-hour intervals. A Bucharest day can
// have 23 or 25 hours; shifting the label in UTC keeps both DST changes correct.
export function shiftCalendarDay(day: string, offset: number): string | undefined {
  const date = new Date(Date.parse(day) + offset * 86_400_000);
  if (Number.isFinite(date.valueOf())) return date.toISOString().split('T')[0];
}

type ActivityKind = 'deep' | 'legacy' | 'words' | 'endings' | 'dialogues' | 'workbook';
export type ActivityKey = [kind: ActivityKind, key: string];
const identifier = (value: unknown) => typeof value === 'string' && value.trim() ? value : undefined;

export function studyActivityKey(payload: {action?: unknown; chapterId?: unknown; exerciseId?: unknown; scenario?: unknown}): ActivityKey | undefined {
  const chapter = identifier(payload.chapterId);
  if (!chapter) return;
  if (payload.action === 'attempt') {
    const exercise = identifier(payload.exerciseId);
    if (exercise) return ['deep', chapter + '|' + exercise];
  } else if (['writing', 'speaking', 'listening'].includes(String(payload.action))) {
    const scenario = payload.scenario === 'transfer' ? 'transfer' : 'main';
    return ['deep', chapter + '|submission:' + payload.action + ':' + scenario];
  }
}

export function wordActivityKey(wordId: unknown, mode: unknown): ActivityKey | undefined {
  const word = identifier(wordId);
  if (word && (mode === 'recognition' || mode === 'recall')) return ['words', word + '|' + mode];
}

export function dialogueActivityKey(payload: {dialogueId?: unknown; step?: unknown}) {
  const {dialogueId, step} = payload;
  if (typeof dialogueId === 'string' && dialogueId.trim() && typeof step === 'number'
    && Number.isInteger(step) && step >= 1 && step <= 4) return dialogueId + '|' + step;
}

export function dailyEventKey(event: LearningEvent): ActivityKey | undefined {
  const {payload} = event;
  switch (event.type) {
    case 'dialogue': {
      const key = dialogueActivityKey(payload);
      if (key) return ['dialogues', key];
      break;
    }
    case 'workbook': {
      const key = workbookActivityKey(payload);
      if (key) return ['workbook', key];
      break;
    }
    case 'study': return studyActivityKey(payload);
    case 'wordReview': return wordActivityKey(payload.wordId, payload.mode);
    case 'attempt': {
      const id = identifier(payload.exerciseId);
      if (id) return ['legacy', id];
      break;
    }
    case 'endingReview': {
      const id = identifier(payload.cardId);
      if (id && identifier(payload.answer)) return ['endings', id];
      break;
    }
  }
}

export function dailyRetentionStart(latestDay: string): string | undefined {
  // Keep the seven-day view and an extra day for a watermark just after midnight.
  return shiftCalendarDay(latestDay, -7);
}
