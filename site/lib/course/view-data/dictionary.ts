import type { ContentIndex, TodayProjection } from '../content-client.ts';
import { bucharestDay, DAILY_STUDY_TIME_ZONE, shiftCalendarDay } from '../daily-event.ts';
import { fold } from '../engine.ts';
import type { LexLevel, LexTheme } from '../lexicon.ts';
import { courseContinuation } from '../next-action.ts';
import type { Level, Snapshot, WordEntry } from '../types.ts';
import { wordReviewKey } from '../word-memory.ts';

export const dictionaryLevels = ['A1', 'A2', 'B1', 'B2'] as const satisfies readonly Level[];

export function dictionaryWordLevel(word: Pick<Partial<WordEntry>, 'level' | 'moduleId'>): LexLevel | undefined {
  return word.level ?? dictionaryLevels.find(level => word.moduleId?.startsWith(level + '.'));
}

export function dictionaryTopics(words: readonly WordEntry[], index?: ContentIndex) {
  const titles = new Map(index?.modules.map(({ id, title }) => [id, title]));
  for (const { id, level, title } of index?.academy ?? []) {
    titles.set(`${level}.ACA.${id.split('.').at(-1)}`, title);
  }
  return [...new Set(words.map(word => word.moduleId))].map(id => ({
    id,
    title: titles.has(id) ? `${id} · ${titles.get(id)}` : id,
  }));
}

export function dictionaryLevel(projection: TodayProjection, history: Snapshot['study']): LexLevel {
  return courseContinuation({ study: history }, projection)?.chapter.level ?? 'A1';
}

export function dictionaryChapter(projection: TodayProjection, lessonId?: string) {
  if (!lessonId) return;
  return projection.chapters.find(chapter =>
    chapter.legacyLessonIds.includes(lessonId) || chapter.academyIds.includes(lessonId))?.id;
}

type DictionaryWord = Pick<WordEntry, 'id' | 'word' | 'ru' | 'examples'> & Partial<WordEntry>;
export type DictionaryRow = DictionaryWord & { custom: boolean };
export type DictionaryFilter = 'all' | 'saved' | 'custom' | 'due';

export function collectDictionaryRows(
  words: readonly WordEntry[], cards: Snapshot['customCards'],
): DictionaryRow[] {
  return [
    ...words.map(word => ({ ...word, custom: false })),
    ...Object.values(cards).filter(card => !card.deleted).map(card => ({
      id: card.id,
      word: card.ro,
      ru: card.ru,
      examples: card.example ? [{ ro: card.example, ru: '' }] : [],
      custom: true,
    })),
  ];
}

export function dictionaryDeadlines(wordId: string, reviews: Snapshot['wordReviews']) {
  const recognition = Date.parse(reviews[wordReviewKey(wordId, 'recognition')]?.due ?? '');
  const recall = Date.parse(reviews[wordReviewKey(wordId, 'recall')]?.due ?? '');
  const earliest = Math.min(
    Number.isFinite(recognition) ? recognition : Infinity,
    Number.isFinite(recall) ? recall : Infinity,
  );
  return { recognition, recall, earliest };
}

const dateTime = new Intl.DateTimeFormat('ru-RU', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: DAILY_STUDY_TIME_ZONE,
});
const calendarDate = new Intl.DateTimeFormat('ru-RU', {
  dateStyle: 'medium', timeZone: DAILY_STUDY_TIME_ZONE,
});

export function dictionaryDateTime(at: number) {
  return Number.isFinite(at) ? dateTime.format(at) : '—';
}

export function dictionaryDueLabel(due: number, now: number) {
  if (!Number.isFinite(due)) return '—';
  if (due <= now) return 'сейчас';
  const today = bucharestDay(now)!;
  const day = bucharestDay(due)!;
  if (day === today) return dictionaryDateTime(due);
  if (day === shiftCalendarDay(today, 1)) return 'завтра';
  const days = (Date.parse(day) - Date.parse(today)) / 86_400_000;
  return days <= 7 ? `через ${days} дн.` : calendarDate.format(due);
}

export function filterDictionaryRows(
  rows: readonly DictionaryRow[],
  { savedWords, wordReviews }: Pick<Snapshot, 'savedWords' | 'wordReviews'>,
  { query, filter, moduleId }: { query: string; filter: DictionaryFilter; moduleId?: string },
  now: number,
) {
  const folded = fold(query);
  const saved = new Set(savedWords);
  return rows.filter(row => {
    if (moduleId && row.moduleId !== moduleId) return false;
    if (filter === 'saved' && !saved.has(row.id)) return false;
    if (filter === 'custom' && !row.custom) return false;
    if (filter === 'due' && dictionaryDeadlines(row.id, wordReviews).earliest > now) return false;
    return !folded || fold([row.word, row.ru, row.en, row.productive].join(' ')).includes(folded);
  });
}

/** Counts for each facet use the other facet and the existing search and deck filters. */
export function dictionaryFacets(rows: readonly DictionaryRow[], level?: LexLevel, theme?: LexTheme) {
  const levels = new Map<LexLevel, number>();
  const themes = new Map<LexTheme, number>();
  const matches: DictionaryRow[] = [];
  for (const row of rows) {
    const rowLevel = dictionaryWordLevel(row);
    const levelMatches = !level || level === rowLevel;
    const themeMatches = !theme || theme === row.theme;
    if (rowLevel && themeMatches) levels.set(rowLevel, (levels.get(rowLevel) ?? 0) + 1);
    if (row.theme && levelMatches) themes.set(row.theme, (themes.get(row.theme) ?? 0) + 1);
    if (levelMatches && themeMatches) matches.push(row);
  }
  return { matches, levels, themes };
}
