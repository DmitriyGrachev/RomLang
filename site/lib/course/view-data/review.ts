import {isOptionalChapter} from '../learner-path.ts';
import {loadChapter, loadIndex, loadToday, type ContentIndex, type TodayProjection} from '../content-client.ts';
import type {DeepChapter, StudyEvidence} from '../deep-types.ts';
import {lessonWordSchedules, phraseSchedules} from '../phrase-schedules.ts';
import {endingCardMap} from '../ending-practice.ts';
import {newLearningEvent} from '../learning-event.ts';
import {createAccumulator, validateEvent, type GradingCatalog} from '../record-engine.ts';
import {dueReviewSummary} from '../round.ts';
import {
  endingSource, legacySource, objectiveQueueSchedules, objectiveSource, selectDailyQueue, wordSource,
  type LegacyReviewCatalog, type ReviewItem, type ReviewKind,
} from '../review-queue.ts';
import type {Grade, LearningEvent, Snapshot} from '../types.ts';
import {reviewPortionMaxItems} from '../round-checkpoint.ts';
import {copyPhraseMemory, hasPhraseHelp, isPhraseAudio, phraseAnswerId, phraseSolutionId} from '../word-memory.ts';
import {recentWordHelp, wordIsAssisted} from '../word-ui.ts';
import {reviewBudgetMinutes, reviewRoundMinutes} from '../day-plan.ts';

/** The earlier-course exercises that can come back for review, and which of them are bank-only. */
export function legacyReviewCatalog(index: ContentIndex): LegacyReviewCatalog {
  const lessonIds = new Set(Object.values(index.lessonExercises).flat());
  const exercises = new Map<string, unknown>();
  const bankIds = new Set<string>();
  for (const [id, [group, owner]] of Object.entries(index.fragmentOwners.exerciseBundles)) {
    if (group === 'exam' && owner !== 'legacy-b2') continue;
    exercises.set(id, owner);
    if (!lessonIds.has(id)) bankIds.add(id);
  }
  return {exercises, bankIds};
}

export function todayReviewSummary(index: ContentIndex, snapshot: Snapshot, now: Date) {
  const {exercises, bankIds} = legacyReviewCatalog(index);
  return dueReviewSummary(snapshot.reviews, snapshot.attempts, exercises, bankIds, now.getTime());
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

export function reviewPortion(
  dueItems: readonly ReviewItem[], now: number, reviewedKeys: readonly string[] = [], budgetMinutes = reviewRoundMinutes,
) {
  const reviewed = new Set(reviewedKeys);
  const portion = selectDailyQueue(dueItems.filter(item => !reviewed.has(item.key)), now, budgetMinutes);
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
  const catalog = {
    wordIds: new Set(projection.wordIds), phraseChapters: projection.chapters,
    studyChapters: new Map([...chapters].filter(([id]) => !isOptionalChapter(id))), legacy: legacyReviewCatalog(index),
  };
  const lessonSchedule = lessonWordSchedules(snapshot, catalog, now);
  const dueItems = [wordSource, endingSource, objectiveSource, legacySource].flatMap(source =>
    source.items(snapshot, now, {...catalog, lessonSchedule}, accountScope),
  );
  const breakdown: Record<ReviewKind, number> = {word: 0, ending: 0, objective: 0, legacy: 0};
  for (const {kind} of dueItems) breakdown[kind]++;

  const legacy = todayReviewSummary(index, snapshot, new Date(now));
  const objectiveDates = new Map<string, string>();
  let nextDue = Math.min(legacy.nextDue, lessonSchedule.nextDue);
  function consider(due: string) {
    const time = Date.parse(due);
    if (time > now) nextDue = Math.min(nextDue, time);
  }
  for (const {due, availableAt} of phraseSchedules(snapshot, catalog, now)) consider(availableAt ?? due);
  for (const [key, state] of Object.entries(snapshot.wordReviews)) {
    if (key.startsWith('phrase.A0.')) continue;
    const target = reviewTarget(`word:${key}`);
    if (target?.kind !== 'word') continue;
    const custom = snapshot.customCards[target.refId];
    if (custom ? !custom.deleted : catalog.wordIds.has(target.refId)) consider(state.due);
  }
  for (const [id, state] of Object.entries(snapshot.endingReviews)) {
    if (endingCardMap.has(id)) consider(state.due);
  }
  for (const {goals} of projectedSchedules(projection.chapters.filter(c => !isOptionalChapter(c.id)), snapshot.study, now)) {
    for (const {id, checks, lastCheck} of goals) {
      if (lastCheck) objectiveDates.set(id, lastCheck);
      for (const {due, availableAt} of checks) consider(availableAt ?? due);
    }
  }
  return {
    ...reviewPortion(dueItems, now, [], reviewBudgetMinutes(snapshot.preferences)),
    // Legacy exercises are ordinary queue items; the count is kept for callers that still read it.
    dueItems, breakdown, legacyCount: breakdown.legacy, nextDue, objectiveDates,
    hasHistory: snapshot.study.length > 0 || dueItems.length > 0 || Number.isFinite(nextDue),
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
  const ids = reviewCandidateChapterIds(projection.chapters.filter(c => !isOptionalChapter(c.id)), snapshot.study, now);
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
  } else if (key.startsWith('legacy:') && key.length > 7) {
    return {kind: 'legacy' as const, refId: key.slice(7)};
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

type ReviewWrite = {key: string; event: LearningEvent};
type LegacyReviewWrite = ReviewWrite & {confirmed?: true};
export type ReviewPortion = {
  startedAt: number;
  updatedAt: number;
  keys: string[];
  previousKeys: string[];
  shownWordIds: string[];
  index: number;
  draft?: string;
  pendingIds: string[];
  feedback: ReviewWrite[];
};
export type ReviewOutbox = {
  prepared: ReviewWrite[];
  shownAt: Record<string, number>;
  endingShownAt: Record<string, number>;
};
export type ReviewCheckpoint = {v: 3; outbox: ReviewOutbox; portion: ReviewPortion | null};

/** Leave unavailable cards out of both the completed keys and the next portion's exclusion list. */
export function deferWordBundle(
  portion: ReviewPortion, owners: ContentIndex['fragmentOwners']['words'], dueItems: ReviewItem[], now: number,
) {
  const {keys, index, previousKeys} = portion;
  const current = reviewTarget(keys[index]);
  if (current?.kind !== 'word') return;
  const available = (key: string) => {
    const item = reviewTarget(key);
    return item?.kind !== 'word' || owners[item.refId] !== owners[current.refId];
  };
  const remaining = keys.slice(index).filter(available);
  if (!remaining.length) {
    // Five words from one failed bundle can occupy the entire portion.
    const other = reviewPortion(dueItems.filter(item => available(item.key)), now, [...previousKeys, ...keys]);
    remaining.push(...other.items.slice(0, keys.length - index).map(item => item.key));
  }
  if (!remaining.length) return;
  return {...portion, keys: [...keys.slice(0, index), ...remaining], draft: undefined};
}

export const reviewPortionResumeMs = 30 * 60_000;
const helpAge = 86_400_000;

export function isReviewPortionRecent(portion: ReviewPortion | null, now: number) {
  if (!portion || !Number.isFinite(portion.updatedAt)) return false;
  const age = now - portion.updatedAt;
  return age >= -2 * 60_000 && age <= reviewPortionResumeMs;
}

export function newReviewCheckpoint(): ReviewCheckpoint {
  return {v: 3, outbox: {prepared: [], shownAt: {}, endingShownAt: {}}, portion: null};
}

export function parseReviewCheckpoint(raw: string | null, now: number): ReviewCheckpoint {
  try {
    const saved: ReviewCheckpoint | {v: 2; startedAt: number; shownWordIds: string[];
      prepared: LegacyReviewWrite[]} | null = raw ? JSON.parse(raw) : null;
    if (saved?.v !== 2 && saved?.v !== 3) return newReviewCheckpoint();
    const writes = saved.v === 2 ? saved.prepared : saved.outbox?.prepared;
    const prepared = new Map<string, ReviewWrite>();
    let shownAt = recentReviewHelp(saved.v === 3 ? saved.outbox?.shownAt : undefined, now);
    if (saved.v === 2 && Array.isArray(saved.shownWordIds)) {
      shownAt = recentReviewHelp(Object.fromEntries(saved.shownWordIds
        .filter(id => typeof id === 'string').map(id => [id, saved.startedAt])), now);
    }
    if (Array.isArray(writes)) {
      for (const write of writes) {
        if (!validReviewWrite(write)) continue;
        if (saved.v === 2) markReviewHelp(shownAt, write.event);
        if (saved.v === 3 || (write as LegacyReviewWrite).confirmed !== true) {
          prepared.set(write.event.id, {key: write.key, event: write.event});
        }
      }
    }
    const portion = saved.v === 3 && validReviewPortion(saved.portion, prepared, now)
      ? restoreReviewPortion(saved.portion, [...prepared.values()]) : null;
    const endingShownAt = recentReviewHelp(saved.v === 3 ? saved.outbox?.endingShownAt : undefined, now);
    return {v: 3, outbox: {prepared: [...prepared.values()], shownAt: recentReviewHelp(shownAt, now), endingShownAt}, portion: portion?.keys.length ? portion : null};
  } catch {
    return newReviewCheckpoint();
  }
}

function validReviewPortion(
  portion: ReviewPortion | null, prepared: ReadonlyMap<string, ReviewWrite>, now: number,
): portion is ReviewPortion {
  if (!portion || !Number.isFinite(portion.startedAt) || !isReviewPortionRecent(portion, now)
    || !Array.isArray(portion.keys) || !portion.keys.length || portion.keys.length > reviewPortionMaxItems
    || !Array.isArray(portion.previousKeys) || !Array.isArray(portion.shownWordIds)
    || !portion.shownWordIds.every(id => typeof id === 'string' && id.length > 0 && id.length <= 100)
    || !Number.isInteger(portion.index) || portion.index < 0 || portion.index >= portion.keys.length
    || (portion.draft !== undefined && typeof portion.draft !== 'string')
    || !Array.isArray(portion.pendingIds) || !Array.isArray(portion.feedback)) return false;
  const keys = new Set(portion.keys);
  const allKeys = new Set([...keys, ...portion.previousKeys]);
  return allKeys.size === portion.keys.length + portion.previousKeys.length
    && [...allKeys].every(key => typeof key === 'string' && reviewTarget(key))
    && portion.pendingIds.every(id => {
      const write = prepared.get(id);
      return write && keys.has(write.key);
    })
    && portion.feedback.every(write => validReviewWrite(write) && keys.has(write.key)
      && (write.event.type === 'wordExposure' || reviewOutcome(write.event)));
}

/**
 * A restored portion never displays a saved solution, saved feedback or a revealed translation: they are shown only
 * in the mount that produced them, while their journal exposure is current. Answered items are skipped, a revealed
 * item resumes unrevealed, and the Review-local help (shownWordIds, outbox.shownAt) keeps the next answer assisted.
 * Exposures stay in the outbox and are replayed with their original IDs.
 */
export function restoreReviewPortion(portion: ReviewPortion, prepared: readonly ReviewWrite[]): ReviewPortion {
  const outbox = new Map(prepared.map(write => [write.event.id, write]));
  const answers = portion.feedback.filter(write => write.event.type !== 'wordExposure');
  const pendingIds = portion.pendingIds.filter(id => outbox.get(id)?.event.type !== 'wordExposure');
  const answered = new Set(answers.map(write => write.key));
  for (const id of pendingIds) {
    const write = outbox.get(id);
    if (write) answered.add(write.key);
  }
  const required = (key: string) => {
    const target = reviewTarget(key);
    return target?.kind !== 'objective' || !isOptionalChapter(target.refId.split('.').slice(0, 3).join('.'));
  };
  const keys = portion.keys.filter(required);
  let index = portion.keys.slice(0, portion.index).filter(required).length;
  while (index < keys.length && answered.has(keys[index])) index++;
  const restored = {...portion, keys, feedback: answers, pendingIds, index};
  // A draft belongs to the item it was typed for.
  if (keys[index] !== portion.keys[portion.index]) delete restored.draft;
  return restored;
}

function validReviewWrite(write: ReviewWrite) {
  const event = write?.event;
  if (!event || typeof write.key !== 'string' || typeof event.id !== 'string' || !/^[a-zA-Z0-9_.:-]{1,100}$/.test(event.id)
    || typeof event.at !== 'string' || !Number.isFinite(Date.parse(event.at))
    || !event.payload || typeof event.payload !== 'object' || Array.isArray(event.payload)) return false;
  const {answer, assisted, recalled} = event.payload;
  const target = reviewTarget(write.key);
  if (target?.kind === 'ending') return event.type === 'endingReview' && event.payload.cardId === target.refId
    && typeof answer === 'string' && answer.length <= 200 && typeof assisted === 'boolean';
  if (target?.kind !== 'word' || event.payload.wordId !== target.refId) return false;
  return event.type === 'wordExposure' ? event.payload.mode === 'recall'
    || (target.refId.startsWith('phrase.A0.') && event.payload.mode === 'recognition')
    : event.type === 'wordReview' && event.payload.mode === target.mode && typeof assisted === 'boolean'
      && (target.mode === 'recognition' ? typeof recalled === 'boolean' : typeof answer === 'string' && answer.length <= 200);
}

export function recentReviewHelp(shownAt: ReviewOutbox['shownAt'] | undefined, now: number) {
  return Object.assign(Object.create(null) as ReviewOutbox['shownAt'], Object.fromEntries(
    Object.entries(shownAt ?? {}).filter(([id, at]) => id.length > 0 && id.length <= 100
      && Number.isFinite(at) && now - at < helpAge).map(([id, at]) => [id, Math.min(at, now)]),
  ));
}

function markReviewHelp(shownAt: ReviewOutbox['shownAt'], event: LearningEvent) {
  const id = event.payload.wordId;
  if (event.type === 'wordExposure' && typeof id === 'string') {
    const key = isPhraseAudio(event) ? id + ':recall' : id;
    shownAt[key] = Math.max(shownAt[key] ?? -Infinity, Date.parse(event.at));
  }
}

export function withReviewWrites(
  outbox: ReviewOutbox, portion: ReviewPortion, key: string, events: LearningEvent[], now: number, guest: boolean,
) {
  const shownAt = recentReviewHelp(outbox.shownAt, now);
  const shownWordIds = new Set(portion.shownWordIds);
  const writes = events.map(event => ({key, event}));
  for (const event of events) {
    markReviewHelp(shownAt, event);
    if (event.type === 'wordExposure' && !isPhraseAudio(event)) shownWordIds.add(String(event.payload.wordId));
  }
  return {
    outbox: {...outbox, shownAt, prepared: guest ? outbox.prepared : [...outbox.prepared, ...writes]},
    portion: {
      ...portion, shownWordIds: [...shownWordIds],
      pendingIds: guest ? portion.pendingIds : [...portion.pendingIds, ...events.map(event => event.id)],
      feedback: guest ? [...portion.feedback, ...writes] : portion.feedback,
    },
  };
}

// Objectives and legacy exercises are answered on their own screens, never inside the queue.
type ReviewAnswerTarget = Exclude<ReturnType<typeof reviewTarget>, undefined | {kind: 'objective' | 'legacy'}>;

export function withReviewHelpShown(outbox: ReviewOutbox, key: string, now: number): ReviewOutbox {
  const target = reviewTarget(key);
  if (!target || target.kind === 'objective' || target.kind === 'legacy') return outbox;
  if (target.kind === 'ending') return {
    ...outbox, endingShownAt: {...outbox.endingShownAt, [target.refId]: now},
  };
  return {...outbox, shownAt: {...outbox.shownAt, [target.refId]: now}};
}

export function hasReviewHelp(outbox: ReviewOutbox, portion: ReviewPortion, target: ReviewAnswerTarget, now: number) {
  const {kind, refId} = target;
  if (kind === 'ending') return now - (outbox.endingShownAt[refId] ?? -Infinity) < helpAge;
  if (refId.startsWith('phrase.A0.')) return now - (outbox.shownAt[refId] ?? -Infinity) < helpAge
    || (target.mode === 'recall' && now - (outbox.shownAt[refId + ':recall'] ?? -Infinity) < helpAge);
  return portion.shownWordIds.includes(refId) || now - (outbox.shownAt[refId] ?? -Infinity) < helpAge;
}

type WordTarget = Extract<ReviewAnswerTarget, {kind: 'word'}>;

function priorWordHelp({refId, mode}: WordTarget, snapshot: Snapshot, now: number, answerId?: string) {
  if (refId.startsWith('phrase.A0.')) return hasPhraseHelp(snapshot, refId, mode, now, answerId)
    || recentWordHelp(snapshot.wordAttempts[refId] ?? [], mode, now);
  return wordIsAssisted(refId, mode, new Map(), [], snapshot.wordAttempts[refId] ?? [], now, snapshot.wordExposures);
}

export function phraseAudioExposure(wordId: string) {
  const event = newLearningEvent('wordExposure', {wordId, mode: 'recall'});
  return {...event, id: 'audio.' + event.id};
}

export function phraseSolutionExposure(answer: LearningEvent) {
  return {type: 'wordExposure' as const, id: phraseSolutionId(answer.id), at: answer.at,
    payload: {wordId: answer.payload.wordId, mode: 'recognition'}};
}

export function preparePhraseReveal(
  target: WordTarget, action: 'compare' | 'text' | 'skip', heard: boolean, textShown: boolean,
  outbox: ReviewOutbox, portion: ReviewPortion, snapshot: Snapshot, now: number,
) {
  if (action === 'compare' && !heard && !textShown) return;
  const wordId = target.refId;
  const independent = action === 'compare' && heard && !textShown
    && !hasReviewHelp(outbox, portion, target, now) && !priorWordHelp(target, snapshot, now);
  const exposure = newLearningEvent('wordExposure', {wordId, mode: 'recognition'}, new Date(now).toISOString());
  return {writes: [exposure], translation: action === 'text' ? undefined : {
    id: exposure.id, lockedAt: independent ? now : undefined,
  }};
}

// A receipt can land between rendering the self-assessment buttons and clicking one.
// Only rebase a write on the same card. Another write replaces shownWordIds even
// within the same millisecond, so a second click cannot append a duplicate.
export function reviewSaveBase(expected: ReviewPortion | null, current: ReviewPortion | null, next: ReviewPortion) {
  if (expected === current) return next;
  if (expected && current && next === expected && expected.keys === current.keys
    && expected.index === current.index && expected.draft === current.draft && expected.updatedAt === current.updatedAt
    && expected.shownWordIds === current.shownWordIds && current.pendingIds.length < expected.pendingIds.length) {
    return current;
  }
}

/** Receipts never touch `updatedAt`: the resume window follows learner activity only. */
export function settleReviewCheckpoint(
  checkpoint: ReviewCheckpoint, received: ReadonlyMap<string, LearningEvent>, rejected: ReadonlySet<string>,
): ReviewCheckpoint {
  const {outbox, portion} = checkpoint;
  const attached = new Set(portion?.pendingIds);
  const feedback = [...portion?.feedback ?? []];
  let skip = false;
  const prepared = outbox.prepared.filter(write => {
    const id = write.event.id;
    const event = received.get(id);
    if (attached.has(id) && portion) {
      if (event) feedback.push({key: write.key, event});
      else if (rejected.has(id) && write.key === portion.keys[portion.index]) skip = true;
    }
    return !event && !rejected.has(id);
  });
  if (prepared.length === outbox.prepared.length) return checkpoint;
  const pendingIds = portion?.pendingIds.filter(id => !received.has(id) && !rejected.has(id));
  return {
    ...checkpoint, outbox: {...outbox, prepared},
    portion: portion && pendingIds && pendingIds.length !== portion.pendingIds.length
      ? {...portion, pendingIds, feedback, index: portion.index + Number(skip),
        draft: skip ? undefined : portion.draft}
      : portion,
  };
}

export function prepareReviewAnswer(
  target: ReviewAnswerTarget,
  answer: string, recalled: boolean | undefined, helped: boolean, snapshot: Snapshot, now: number, revealId?: string,
) {
  const at = new Date(now).toISOString();
  if (target.kind === 'ending') {
    const elapsed = now - (snapshot.endingReviews[target.refId]?.lastHelpAt ?? -Infinity);
    return newLearningEvent('endingReview', {
      cardId: target.refId, answer, assisted: helped || (elapsed >= 0 && elapsed < 86_400_000),
    }, at);
  }
  const {refId: wordId, mode} = target;
  const answerId = revealId && phraseAnswerId(revealId);
  const assisted = helped || priorWordHelp(target, snapshot, now, answerId);
  const event = newLearningEvent('wordReview', {
    wordId, mode, assisted, ...(recalled === undefined ? {answer} : {recalled}),
  }, at);
  return answerId ? {...event, id: answerId} : event;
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
    ...snapshot, ...copyPhraseMemory(snapshot), events: [...snapshot.events],
    endingReviews: {...snapshot.endingReviews}, wordReviews: {...snapshot.wordReviews},
    wordExposures: {...snapshot.wordExposures},
    wordAttempts: Object.fromEntries(Object.entries(snapshot.wordAttempts).map(([id, attempts]) => [id, [...attempts]])),
  }}).snapshot;
}
