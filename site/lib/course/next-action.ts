import {isOptionalChapter, isRetiredExercise} from './learner-path.ts';
import members from './lesson-members.json' with {type: 'json'};
import {speakingPath} from './speaking-route.ts';
import type {Snapshot} from './types.ts';
import {replayIntent} from './activity.ts';
import {dailyStudyTarget, studyContinuation} from './daily-study.ts';
import {DEEP_VERSION} from './deep-grading.ts';
import {objectiveProgress, objectiveReviewSchedules, studyReviewMode} from './deep-progress.ts';
import type {StudyEvidence} from './deep-types.ts';
import type {ReadingPlace} from './reading-place.ts';
import {chapterLearningState, chapterNextAction, resumableStudySession, type StudyProgressChapter} from './study-navigation.ts';
import {needsStudyRepair, studySessionStep, type StudySessionState} from './study-session-core.ts';

type ContinuationState = {
  study: readonly StudyEvidence[];
  accountScope?: string | null;
  session?: StudySessionState | null;
  bookmark?: Pick<ReadingPlace, 'chapterId' | 'at'> | null;
  preferences?: {dailyTarget?: unknown};
};

/** The active round takes precedence over both the reading place and the course position. */
export function courseContinuation<Chapter extends StudyProgressChapter & {order: number}>(
  state: ContinuationState,
  projections: {chapters: readonly Chapter[]},
) {
  const chapters = projections.chapters.filter(chapter => !isOptionalChapter(chapter.id)).toSorted((a, b) => a.order - b.order);
  const byId = new Map(chapters.map(chapter => [chapter.id, chapter]));
  const saved = resumableStudySession(state.session ?? null, state.accountScope ?? null);
  const place = state.bookmark;
  const bookmark = place && byId.get(place.chapterId);
  const latestWorkAt = bookmark ? state.study.reduce((latest, event) =>
    event.chapterVersion === DEEP_VERSION && byId.has(event.chapterId)
      && (event.action === 'attempt' || event.action === 'read')
      ? Math.max(latest, Date.parse(event.at) || 0) : latest, 0) : 0;
  const step = saved && !saved.items.some(item => isOptionalChapter(item.chapterId)) && studySessionStep(saved);
  const savedChapter = step && !isRetiredExercise(step.item.exerciseId) ? byId.get(step.item.chapterId) : undefined;
  const chapter = savedChapter ?? (place && place.at >= latestWorkAt ? bookmark : undefined)
    ?? studyContinuation(chapters, state.study)?.chapter;
  if (!chapter) return;
  if (saved && savedChapter) return {chapter, page: 'session', id: saved.route.id};
  const next = chapterNextAction(chapter, state.study);
  return {chapter, page: next.page, id: next.stage === 'practice' ? chapter.id + '~' + dailyStudyTarget(state.preferences) : next.id};
}

export function chapterCheckTarget(
  chapterId: string, history: readonly StudyEvidence[], now: number | Date,
  // Required: without the chapter's exercise metadata the engine cannot see exhausted control
  // and would send the learner back to familiar control items instead of a due retention check.
  chapter: NonNullable<Parameters<typeof studyReviewMode>[3]>, historical = false,
): {page: 'deep-practice'; id: string} {
  const mode = studyReviewMode(chapterId, history, Number(now), chapter, historical);
  return {page: 'deep-practice', id: chapterId + (mode === 'retention' ? '~retention' : '~control')};
}

export function completedChapterCount(
  chapters: readonly Parameters<typeof objectiveProgress>[0][],
  history: readonly StudyEvidence[],
  now: Date | number,
): number {
  const cutoff = Number(now);
  const byChapter = new Map<string, StudyEvidence[]>();
  for (const event of history) {
    if (event.action !== 'help' && event.action !== 'attempt') continue;
    if (!(Date.parse(event.at) <= cutoff)) continue;
    const events = byChapter.get(event.chapterId);
    if (events) events.push(event);
    else byChapter.set(event.chapterId, [event]);
  }
  return chapters.filter(chapter => {
    const events = byChapter.get(chapter.id);
    if (!events || !chapter.objectives.length) return false;
    return objectiveProgress(chapter, events).every(objective => objective.retained);
  }).length;
}

export function replayEntry(_kind: 'lesson' | 'checkpoint', id: string) {
  return {
    page: 'lesson' as const,
    id,
    events: (exerciseIds: readonly string[]) => replayIntent(id, exerciseIds),
  };
}

export type ChapterDisplayStatus = 'unseen' | 'viewed' | 'studying' | 'credited' | 'pending-delayed-check';

export function chapterDisplayStatus(
  chapter: StudyProgressChapter & Parameters<typeof objectiveReviewSchedules>[0], history: readonly StudyEvidence[],
  historical = false,
): ChapterDisplayStatus {
  const state = chapterLearningState(chapter, history);
  if (state.retained) return 'credited';
  if (objectiveReviewSchedules(chapter, history, undefined, historical).some(schedule =>
    schedule.review.mode === 'retention' || schedule.retentionFallback)) return 'pending-delayed-check';
  if (state.independent) return 'credited';
  if (state.theoryRead || state.practiceAnswered || history.some(event =>
    event.chapterId === chapter.id && event.chapterVersion === DEEP_VERSION && event.action === 'attempt')) return 'studying';
  return state.theoryOpened ? 'viewed' : 'unseen';
}

export type SpeakingPlanStep = {
  page: 'review' | 'learn' | 'talk' | 'topic';
  id?: string;
  minutes: number;
  done: boolean;
};

type SpeakingPlanOptions = {
  now: number;
  completed: ReadonlyMap<string, number>;
  review?: {count: number; minutes: number; done?: boolean};
  resumeId?: string;
  skipped?: ReadonlySet<string>;
  topicAfter?: (chapterId: string) => string | undefined;
};

/** Legacy views use catalog order, as in studyContinuation, before applying route order. */
export function speakingResumeId(
  snapshot: Snapshot, ids: readonly string[], {now, completed, resumeId}: SpeakingPlanOptions,
) {
  const order = new Map(ids.map((id, i) => [id, i]));
  if (resumeId && order.has(resumeId) && !isOptionalChapter(resumeId)) return resumeId;
  let legacy = -1;
  let active: StudyEvidence | undefined;
  let latest = -Infinity;
  for (const item of snapshot.study) {
    const index = order.get(item.chapterId);
    const time = Date.parse(item.at);
    if (index === undefined || isOptionalChapter(item.chapterId) || !(time <= now)
      || item.chapterVersion !== DEEP_VERSION || item.studyIntent === 'review' || item.intent === 'training') continue;
    if (item.action === 'view' && !item.viewIntent) legacy = Math.max(legacy, index);
    if (item.action !== 'read' && !(item.action === 'view' && item.viewIntent === 'study')
      && !(item.action === 'attempt' && item.mode === 'practice')) continue;
    if (time > latest || (time === latest && active && item.id.localeCompare(active.id) > 0)) {
      latest = time;
      active = item;
    }
  }
  if (!active) {
    const id = ids[legacy];
    return id && (completed.get(id) ?? Infinity) > now ? id : undefined;
  }
  const id = active.chapterId;
  const finished = completed.get(id);
  if (finished === undefined || finished > now) return id;
  // Completion dates the first series. Do not treat its final answer as a restart.
  if (latest <= finished) return;
  if (Object.values(snapshot.dialogues ?? {}).some(d => d.chapterId === id &&
    Date.parse(d.at) > latest && Date.parse(d.at) <= now)) return;
  const replay = snapshot.study.filter(e => e.chapterId === id && e.chapterVersion === DEEP_VERSION &&
    e.studyIntent !== 'review' && e.intent !== 'training' && Date.parse(e.at) > finished && Date.parse(e.at) <= now);
  const replies = replay.filter(e => e.action === 'attempt' && e.mode === 'practice');
  const answered = replies.reduce((at, e) => Math.max(at, Date.parse(e.at)), finished);
  // A view without answers is only a look at the lesson and does not start a new series.
  const start = replay.reduce((at, e) => e.action === 'view' && e.viewIntent === 'study' && Date.parse(e.at) <= answered
    ? Math.max(at, Date.parse(e.at)) : at, finished);
  const series = replies.filter(e => Date.parse(e.at) >= start);
  // Corrected mistakes arrive after the first series without a new view and are marked as helped.
  const mistakes = new Set(snapshot.study.filter(e => e.chapterId === id && e.action === 'attempt' && e.mode === 'practice' &&
    Date.parse(e.at) <= finished && needsStudyRepair(e)).map(e => e.exerciseId));
  if (!series.some(e => start > finished || !e.assisted || !mistakes.has(e.exerciseId))) return;
  const answers = new Set(series.map(e => e.exerciseId));
  const index: Readonly<Record<string, readonly string[]>> = members;
  const practice = index[id]?.filter(key => !isRetiredExercise(key));
  if (!practice?.length || practice.some(key => !answers.has(key))) return id;
}

/** One primary action. Optional topics and checks never block the next lesson. */
export function speakingRoutePlan(snapshot: Snapshot, ids: readonly string[], options: SpeakingPlanOptions) {
  const {required} = speakingPath(ids, snapshot.preferences);
  const {now, completed, review} = options;
  const done = (id: string) => completed.has(id) && completed.get(id)! <= now;
  const talks = new Map<string, {at: number; chapter: string; done: boolean}>();
  function recordTalk(at: string, payload: Record<string, unknown>) {
    const time = Date.parse(at);
    const {dialogueId, chapterId, step, ok} = payload;
    if (typeof dialogueId !== 'string' || typeof chapterId !== 'string' || !(time <= now)) return;
    const previous = talks.get(dialogueId);
    const completedAt = typeof payload.completedAt === 'string' ? Date.parse(payload.completedAt) : NaN;
    const finished = step === 4 && ok === true || completedAt <= now;
    talks.set(dialogueId, {at: Math.max(previous?.at ?? -Infinity, time), chapter: chapterId,
      done: finished || Boolean(previous?.done)});
  }
  for (const event of snapshot.events ?? []) if (event.type === 'dialogue') recordTalk(event.at, event.payload);
  for (const dialogue of Object.values(snapshot.dialogues ?? {})) recordTalk(dialogue.at, dialogue);
  const spoken = new Set([...talks.values()].filter(item => item.done).map(item => item.chapter));
  const hasTalk = (id: string) => /^G\.A[012]\./.test(id);
  const steps: SpeakingPlanStep[] = [];
  if (review && (review.count > 0 || review.done)) {
    steps.push({page: 'review', minutes: review.minutes, done: !!review.done});
  }

  const draft = speakingResumeId(snapshot, ids, options);
  const next = required.find(id => !done(id));
  const previous = required.filter(done).sort((a, b) => completed.get(b)! - completed.get(a)!)[0];
  const pendingTalk = previous && hasTalk(previous) && !spoken.has(previous) && !options.skipped?.has(previous);
  const chapterId = draft ?? (pendingTalk ? previous : next);
  const topic = !draft && previous && !pendingTalk ? options.topicAfter?.(previous) : undefined;
  if (topic && !options.skipped?.has(topic)) {
    steps.push({page: 'topic', id: topic, minutes: 8, done: false});
    steps.push({page: 'talk', id: topic, minutes: 2, done: spoken.has(topic)});
  } else if (chapterId) {
    steps.push({page: 'learn', id: chapterId, minutes: 6, done: !draft && done(chapterId)});
    if (hasTalk(chapterId)) {
      steps.push({page: 'talk', id: chapterId, minutes: 2, done: spoken.has(chapterId)});
    }
  }
  return {steps, action: steps.find(step => !step.done), chapterId, nextLessonId: next};
}
