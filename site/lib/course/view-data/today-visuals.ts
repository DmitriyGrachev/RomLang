import { DAILY_STUDY_TIME_ZONE } from '../daily-study.ts';

// Pure helpers for the presentation of the Today screen. None of them reads or writes progress.

const hourFormat = new Intl.DateTimeFormat('en-GB', { hour: 'numeric', hourCycle: 'h23', timeZone: DAILY_STUDY_TIME_ZONE });

/** Romanian greeting for the Bucharest hour: 05-11 morning, 12-17 day, 18-04 evening. */
export function greetingFor(date: Date): { ro: string; ru: string } {
  const hour = Number(hourFormat.format(date)) % 24;
  if (hour >= 5 && hour < 12) return { ro: 'Bună dimineața', ru: 'Доброе утро' };
  if (hour >= 12 && hour < 18) return { ro: 'Bună ziua', ru: 'Добрый день' };
  return { ro: 'Bună seara', ru: 'Добрый вечер' };
}

/** Share (0..1) of the current chapter that is behind the learner: the theory plus each practice exercise. */
export function chapterProgressShare(state: { theoryRead: boolean; practiceAnswered: number; practiceTotal: number }): number {
  const total = state.practiceTotal + 1;
  const done = (state.theoryRead ? 1 : 0) + Math.min(state.practiceAnswered, state.practiceTotal);
  return Math.min(1, Math.max(0, done / total));
}

export type PlanSegment = { share: number; minutes: number; state: 'done' | 'current' | 'pending' };

/**
 * Widths of the day-plan strip, proportional to the minutes of each item. An item without an estimate
 * still gets a visible sliver (weight 1). The first unfinished item is the current one.
 */
export function planSegments(items: readonly { minutes: number; done: boolean }[]): PlanSegment[] {
  const weights = items.map(item => Math.max(1, item.minutes));
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const currentIndex = items.findIndex(item => !item.done);
  return items.map((item, index) => ({
    share: weights[index] / total,
    minutes: item.minutes,
    state: item.done ? 'done' : index === currentIndex ? 'current' : 'pending',
  }));
}

export type Star = { date: string; x: number; y: number; active: boolean; current: boolean };
export type StarLink = { from: string; to: string; x1: number; y1: number; x2: number; y2: number };

export const CONSTELLATION_WIDTH = 700;
export const CONSTELLATION_HEIGHT = 120;
// Fixed vertical offsets give the week the look of a constellation rather than a row of dots.
const STAR_HEIGHTS = [78, 40, 70, 28, 62, 36, 72];

/** Stars sit at the centres of equal columns so that the day labels below line up with them. */
export function constellation(days: readonly { date: string; active: boolean; current: boolean }[]) {
  const stars: Star[] = days.map((day, index) => ({
    date: day.date,
    x: ((index + 0.5) / days.length) * CONSTELLATION_WIDTH,
    y: STAR_HEIGHTS[index % STAR_HEIGHTS.length],
    active: day.active,
    current: day.current,
  }));
  const links: StarLink[] = [];
  for (let index = 1; index < stars.length; index++) {
    const a = stars[index - 1];
    const b = stars[index];
    if (a.active && b.active) links.push({ from: a.date, to: b.date, x1: a.x, y1: a.y, x2: b.x, y2: b.y });
  }
  return { stars, links };
}

/** Share (0..1) of consolidated chapters; only chapters the course counts as retained. */
export function altitudeShare(completed: number, total: number): number {
  if (!(total > 0) || !(completed > 0)) return 0;
  return Math.min(1, completed / total);
}

export type VocabularyWord = { ro: string; ru: string; note?: string };

function hashText(text: string) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return hash >>> 0;
}

/** A word or a short phrase, not a sentence. */
function isShortEntry(text: string) {
  const trimmed = text.trim();
  return trimmed.length <= 28 && trimmed.split(/\s+/).length <= 3 && !/[.!?,;:]/.test(trimmed);
}

/**
 * Words of the day: a deterministic pick by Bucharest date, so a reload shows the same words.
 * Entries without both a Romanian word and a Russian meaning are skipped.
 */
export function wordsOfDay(vocabulary: readonly VocabularyWord[] | undefined, dateKey: string, count = 2): VocabularyWord[] {
  const seen = new Set<string>();
  const valid = (vocabulary ?? []).filter(word => {
    const key = word?.ro?.trim().toLowerCase();
    if (!key || !word.ru?.trim() || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  // Some chapters (B2) list whole example sentences as vocabulary; words and short phrases come first.
  const short = valid.filter(word => isShortEntry(word.ro));
  const unique = short.length ? short : valid;
  if (!unique.length) return [];
  const start = hashText(dateKey) % unique.length;
  return Array.from({ length: Math.min(count, unique.length) }, (_, offset) => unique[(start + offset) % unique.length]);
}
