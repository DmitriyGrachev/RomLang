import {isOptionalChapter, isRetiredExercise} from './learner-path.ts';
import {replayIntent} from './activity.ts';
import {dailyStudyTarget, studyContinuation} from './daily-study.ts';
import {DEEP_VERSION} from './deep-grading.ts';
import {objectiveProgress, objectiveReviewSchedules, studyReviewMode} from './deep-progress.ts';
import type {StudyEvidence} from './deep-types.ts';
import type {ReadingPlace} from './reading-place.ts';
import {chapterLearningState, chapterNextAction, resumableStudySession, type StudyProgressChapter} from './study-navigation.ts';
import {studySessionStep, type StudySessionState} from './study-session-core.ts';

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
