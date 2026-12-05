import {bucharestDay} from '../daily-event.ts';
import {loadChapter, loadIndex, loadToday, type ContentIndex, type TodayProjection} from '../content-client.ts';
import type {DeepChapter, StudyEvidence} from '../deep-types.ts';
import {endingCardMap} from '../ending-practice.ts';
import {
  endingSource, objectiveQueueSchedules, objectiveSource, selectDailyQueue, wordSource,
  type ReviewItem, type ReviewKind,
} from '../review-queue.ts';
import type {Grade, LearningEvent, Snapshot} from '../types.ts';
import {todayReviewSummary} from './today.ts';

export {todayReviewSummary};
export const reviewBudgetMinutes = 15;

type ChapterProjection = Pick<TodayProjection['chapters'][number], 'id' | 'objectives' | 'exercises'>;

function projectedSchedules(chapters: readonly ChapterProjection[], study: readonly StudyEvidence[], now: number) {
  return objectiveQueueSchedules(new Map(chapters.map(chapter => [chapter.id, chapter])), study, now);
}

export function reviewCandidateChapterIds(chapters: readonly ChapterProjection[], study: readonly StudyEvidence[], now: number) {
  return projectedSchedules(chapters, study, now)
    .filter(({goals}) => goals.some(({checks}) => checks.some(({due}) => Date.parse(due) <= now)))
    .map(({chapter}) => chapter.id);
}

export function reviewPortion(dueItems: readonly ReviewItem[], now: number, reviewedKeys: readonly string[] = []) {
  const reviewed = new Set(reviewedKeys);
  const portion = selectDailyQueue(dueItems.filter(item => !reviewed.has(item.key)), now, reviewBudgetMinutes);
  return {...portion, remaining: portion.totalDue - portion.items.length};
}

type ReviewDataInput = {
  projection: TodayProjection;
  index: ContentIndex;
  chapters: ReadonlyMap<string, DeepChapter>;
  snapshot: Snapshot;
  now: number;
  accountScope?: string | null;
};

export function reviewQueueData({projection, index, chapters, snapshot, now, accountScope}: ReviewDataInput) {
  const catalog = {wordIds: new Set(projection.wordIds), studyChapters: chapters};
  const dueItems = [wordSource, endingSource, objectiveSource].flatMap(source =>
    source.items(snapshot, now, catalog, accountScope),
  );
  const breakdown: Record<ReviewKind, number> = {word: 0, ending: 0, objective: 0};
  for (const {kind} of dueItems) breakdown[kind]++;

  const legacy = todayReviewSummary(index, snapshot, new Date(now));
  const objectiveDates = new Map<string, string>();
  let nextDue = legacy.nextDue;
  function consider(due: string) {
    const time = Date.parse(due);
    if (time > now) nextDue = Math.min(nextDue, time);
  }
  for (const [key, state] of Object.entries(snapshot.wordReviews)) {
    const target = reviewTarget(`word:${key}`);
    if (target?.kind !== 'word') continue;
    const custom = snapshot.customCards[target.refId];
    if (custom ? !custom.deleted : catalog.wordIds.has(target.refId)) consider(state.due);
  }
  for (const [id, state] of Object.entries(snapshot.endingReviews)) {
    if (endingCardMap.has(id)) consider(state.due);
  }
  for (const {goals} of projectedSchedules(projection.chapters, snapshot.study, now)) {
    for (const {id, checks, lastCheck} of goals) {
      if (lastCheck) objectiveDates.set(id, lastCheck);
      for (const {due} of checks) consider(due);
    }
  }
  return {
    ...reviewPortion(dueItems, now),
    dueItems, breakdown, legacyCount: legacy.count, nextDue, objectiveDates,
    hasHistory: snapshot.study.length > 0 || dueItems.length > 0 || legacy.count > 0 || Number.isFinite(nextDue),
  };
}

export async function loadReviewQueueData(snapshot: Snapshot, now: number, accountScope: string | null) {
  const [projection, index] = await Promise.all([loadToday(), loadIndex()]);
  const ids = reviewCandidateChapterIds(projection.chapters, snapshot.study, now);
  const bundles = await Promise.all(ids.map(loadChapter));
  const chapters = new Map(bundles.map(({chapter}) => [chapter.id, chapter]));
  return {
    index, chapters, now,
    data: reviewQueueData({projection, index, chapters, snapshot, now, accountScope}),
  };
}

export function reviewTarget(key: string) {
  if (key.startsWith('word:')) {
    const separator = key.lastIndexOf(':');
    const refId = key.slice(5, separator);
    const mode = key.endsWith(':recall') ? 'recall' as const
      : key.endsWith(':recognition') ? 'recognition' as const : undefined;
    if (refId && mode) return {kind: 'word' as const, refId, mode};
  } else if (key.startsWith('ending:') && key.length > 7) {
    return {kind: 'ending' as const, refId: key.slice(7)};
  } else if (key.startsWith('objective:') && key.length > 10) {
    return {kind: 'objective' as const, refId: key.slice(10)};
  }
}

export function reviewOutcome(event: LearningEvent) {
  const {wordId, mode, cardId, result, assisted} = event.payload;
  const grade = result as Grade | undefined;
  if (!grade || typeof grade.correct !== 'boolean') return;
  if (event.type === 'endingReview' && typeof cardId === 'string') {
    return {key: `ending:${cardId}`, grade, assisted: assisted === true, self: false};
  }
  if (event.type === 'wordReview' && typeof wordId === 'string' && (mode === 'recall' || mode === 'recognition')) {
    return {key: `word:${wordId}:${mode}`, grade, assisted: assisted === true, self: mode === 'recognition'};
  }
}

// The shortest card takes ten seconds. A portion of 15 minutes holds at most 90 reviews.
export const reviewCheckpointMaxIds = 90;
export const reviewCheckpointMaxBytes = 60_000;
export type ReviewCheckpoint = {
  startedAt: number;
  keys: string[];
  previousKeys: string[];
  eventIds: string[];
  index: number;
  feedback: boolean;
  revealed: boolean;
};

export function parseReviewCheckpoint(raw: string | null, now: number): ReviewCheckpoint | null {
  if (!raw || raw.length > reviewCheckpointMaxBytes) return null;
  try {
    const saved: ReviewCheckpoint = JSON.parse(raw);
    if (!saved || !Number.isFinite(saved.startedAt) || saved.startedAt > now + 60_000
      || now - saved.startedAt > 7 * 86_400_000
      || !Array.isArray(saved.keys) || !saved.keys.length || saved.keys.length > reviewCheckpointMaxIds
      || !Array.isArray(saved.previousKeys)
      || ![...saved.keys, ...saved.previousKeys].every(key => typeof key === 'string' && reviewTarget(key))
      || !Array.isArray(saved.eventIds) || saved.eventIds.length > saved.keys.length
      || !saved.eventIds.every(id => typeof id === 'string')
      || !Number.isInteger(saved.index) || saved.index < saved.eventIds.length || saved.index > saved.keys.length
      || typeof saved.feedback !== 'boolean' || (saved.feedback && saved.index === 0)
      || typeof saved.revealed !== 'boolean') return null;
    // Keep an unfinished portion across days, but allow a completed queue to refill.
    if (saved.index === saved.keys.length && !saved.feedback && bucharestDay(saved.startedAt) !== bucharestDay(now)) return null;
    return saved;
  } catch {
    return null;
  }
}
