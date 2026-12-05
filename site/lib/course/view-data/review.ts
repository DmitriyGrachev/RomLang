import {bucharestDay} from '../daily-event.ts';
import {loadChapter, loadIndex, loadToday, type ContentIndex, type TodayProjection} from '../content-client.ts';
import type {DeepChapter, StudyEvidence} from '../deep-types.ts';
import {endingCardMap} from '../ending-practice.ts';
import {newLearningEvent} from '../learning-event.ts';
import {createAccumulator, validateEvent, type GradingCatalog} from '../record-engine.ts';
import {dueReviewSummary} from '../round.ts';
import {
  endingSource, objectiveQueueSchedules, objectiveSource, selectDailyQueue, wordSource,
  type ReviewItem, type ReviewKind,
} from '../review-queue.ts';
import type {Grade, LearningEvent, Snapshot} from '../types.ts';
import {reviewPortionMaxItems} from '../round-checkpoint.ts';
import {wordIsAssisted} from '../word-ui.ts';
export const reviewBudgetMinutes = 15;

export function todayReviewSummary(index: ContentIndex, snapshot: Snapshot, now: Date) {
  const lessonIds = new Set(Object.values(index.lessonExercises).flat());
  const catalog = new Map<string, unknown>();
  const bankIds = new Set<string>();
  for (const [id, [group, owner]] of Object.entries(index.fragmentOwners.exerciseBundles)) {
    if (group === 'exam' && owner !== 'legacy-b2') continue;
    catalog.set(id, owner);
    if (!lessonIds.has(id)) bankIds.add(id);
  }
  return dueReviewSummary(snapshot.reviews, snapshot.attempts, catalog, bankIds, now.getTime());
}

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
  return loadProjectedReviewQueue({projection, index, snapshot, now, accountScope}, loadChapter);
}

export async function loadProjectedReviewQueue(
  input: Omit<ReviewDataInput, 'chapters'>,
  readChapter: typeof loadChapter,
) {
  const {projection, index, snapshot, now} = input;
  const ids = reviewCandidateChapterIds(projection.chapters, snapshot.study, now);
  const chapters = new Map<string, DeepChapter>();
  for (let start = 0; start < ids.length; start += 4) {
    const bundles = await Promise.all(ids.slice(start, start + 4).map(readChapter));
    for (const {chapter} of bundles) chapters.set(chapter.id, chapter);
  }
  return {
    index, chapters, now,
    data: reviewQueueData({...input, chapters}),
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

type ReviewWrite = {key: string; event: LearningEvent; confirmed?: true};
export type ReviewCheckpoint = {
  v: 2;
  startedAt: number;
  keys: string[];
  previousKeys: string[];
  shownWordIds: string[];
  index: number;
  prepared: ReviewWrite[];
};

export function parseReviewCheckpoint(raw: string | null, now: number): ReviewCheckpoint | null {
  if (!raw) return null;
  try {
    const saved: ReviewCheckpoint = JSON.parse(raw);
    if (saved?.v !== 2 || !Number.isFinite(saved.startedAt) || saved.startedAt > now + 60_000
      || !Array.isArray(saved.keys) || !saved.keys.length || saved.keys.length > reviewPortionMaxItems
      || !Array.isArray(saved.previousKeys)
      || !Array.isArray(saved.shownWordIds)
      || !saved.shownWordIds.every(id => typeof id === 'string' && id.length > 0 && id.length <= 100)
      || !Array.isArray(saved.prepared)
      || !Number.isInteger(saved.index) || saved.index < 0 || saved.index > saved.keys.length) return null;
    const keys = new Set([...saved.keys, ...saved.previousKeys]);
    if (keys.size !== saved.keys.length + saved.previousKeys.length
      || ![...keys].every(key => typeof key === 'string' && reviewTarget(key))
      || !saved.prepared.every(write => validReviewWrite(write, keys))
      || new Set(saved.prepared.map(write => write.event.id)).size !== saved.prepared.length) return null;
    // Let stale portions refill once all their writes have reached the journal.
    if (saved.prepared.every(write => write.confirmed) && (now - saved.startedAt > 7 * 86_400_000
      || (saved.index === saved.keys.length && bucharestDay(saved.startedAt) !== bucharestDay(now)))) return null;
    return saved;
  } catch {
    return null;
  }
}

function validReviewWrite(write: ReviewWrite, keys: ReadonlySet<string>) {
  const event = write?.event;
  if (!event || !keys.has(write.key) || typeof event.id !== 'string' || !/^[a-zA-Z0-9_.:-]{1,100}$/.test(event.id)
    || typeof event.at !== 'string' || !Number.isFinite(Date.parse(event.at))
    || !event.payload || typeof event.payload !== 'object' || Array.isArray(event.payload)
    || (write.confirmed !== undefined && write.confirmed !== true)) return false;
  const {answer, assisted, recalled, result} = event.payload;
  const grade = result as Grade | undefined;
  if (write.confirmed && event.type !== 'wordExposure' && (!grade || typeof grade.correct !== 'boolean'
    || typeof grade.spelling !== 'boolean' || typeof grade.canonical !== 'string')) return false;
  const target = reviewTarget(write.key);
  if (target?.kind === 'ending') return event.type === 'endingReview' && event.payload.cardId === target.refId
    && typeof answer === 'string' && answer.length <= 200 && typeof assisted === 'boolean';
  if (target?.kind !== 'word' || event.payload.wordId !== target.refId) return false;
  return event.type === 'wordExposure' ? event.payload.mode === 'recall'
    : event.type === 'wordReview' && event.payload.mode === target.mode && typeof assisted === 'boolean'
      && (target.mode === 'recognition' ? typeof recalled === 'boolean' : typeof answer === 'string' && answer.length <= 200);
}

export function withReviewWrites(checkpoint: ReviewCheckpoint, key: string, events: LearningEvent[]) {
  const shown = new Set(checkpoint.shownWordIds);
  for (const event of events) {
    if (event.type === 'wordExposure' && typeof event.payload.wordId === 'string') shown.add(event.payload.wordId);
  }
  return {
    ...checkpoint,
    shownWordIds: [...shown],
    prepared: [...checkpoint.prepared, ...events.map(event => ({key, event}))],
  };
}

export function settleReviewCheckpoint(
  checkpoint: ReviewCheckpoint, received: ReadonlyMap<string, LearningEvent>, rejected: ReadonlySet<string>,
): ReviewCheckpoint {
  const key = checkpoint.keys[checkpoint.index];
  const portionKeys = new Set(checkpoint.keys);
  let skip = false;
  const prepared = checkpoint.prepared.flatMap(write => {
    if (write.confirmed) return [write];
    const event = received.get(write.event.id);
    if (event) return portionKeys.has(write.key) ? [{...write, event, confirmed: true as const}] : [];
    if (!rejected.has(write.event.id)) return [write];
    if (write.key === key) skip = true;
    return [];
  });
  return {...checkpoint, index: checkpoint.index + Number(skip), prepared};
}

export function prepareReviewAnswer(
  target: Exclude<ReturnType<typeof reviewTarget>, undefined | {kind: 'objective'}>,
  answer: string, recalled: boolean | undefined, helped: boolean, snapshot: Snapshot, now: number,
) {
  const at = new Date(now).toISOString();
  if (target.kind === 'ending') {
    const elapsed = now - (snapshot.endingReviews[target.refId]?.lastHelpAt ?? -Infinity);
    return newLearningEvent('endingReview', {
      cardId: target.refId, answer, assisted: helped || (elapsed >= 0 && elapsed < 86_400_000),
    }, at);
  }
  const {refId: wordId, mode} = target;
  const assisted = helped || wordIsAssisted(
    wordId, mode, new Map(), [], snapshot.wordAttempts[wordId] ?? [], now, snapshot.wordExposures,
  );
  return newLearningEvent('wordReview', {
    wordId, mode, assisted, ...(recalled === undefined ? {answer} : {recalled}),
  }, at);
}

const guestReviewCatalog: GradingCatalog = {
  endingCards: endingCardMap, transferPrompt: () => undefined,
  exercises: new Map(), lessonIds: new Set(), wordIds: new Set(), missions: new Map(), lessonExercises: new Map(),
};

export function gradeGuestReview(event: LearningEvent, snapshot: Snapshot, answers?: string[]) {
  const wordId = event.payload.wordId;
  const catalog = typeof wordId === 'string' ? {
    ...guestReviewCatalog, wordIds: new Set([wordId]),
    wordRecall: answers && new Map([[wordId, {answers}]]),
  } : guestReviewCatalog;
  return validateEvent(event, catalog, snapshot);
}

export function guestReviewSnapshot(snapshot: Snapshot, events: LearningEvent[]) {
  if (!events.length) return snapshot;
  return createAccumulator(guestReviewCatalog, events, {xpItems: [], snapshot: {
    ...snapshot, events: [...snapshot.events],
    endingReviews: {...snapshot.endingReviews}, wordReviews: {...snapshot.wordReviews},
    wordExposures: {...snapshot.wordExposures},
    wordAttempts: Object.fromEntries(Object.entries(snapshot.wordAttempts).map(([id, attempts]) => [id, [...attempts]])),
  }}).snapshot;
}
