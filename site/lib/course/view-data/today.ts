import { hasDialogue } from '../dialogue-ids.ts';
import { dialogueCompleted } from '../dialogues.ts';
import { lessonCompletions, lessonWordIds } from '../lesson-words.ts';
import { activeMinutes, routeLessonIds } from '../speaking-route.ts';
import { topicAfter, topicDone } from '../topics.ts';
import { nextWordSet, wordSetFinishedToday, wordSetRound, wordsMetToday } from '../word-sets.ts';
import { russianCount } from '../curriculum.ts';
import { dayBudget, dueMinutes, fitsDay, reviewBudgetMinutes, reviewedMinutes, shortestRound } from '../day-plan.ts';
import { bucharestDay, dailyMinuteTarget, DAILY_STUDY_TIME_ZONE, dailyStudyActivity, dailyStudyTarget, shiftCalendarDay } from '../daily-study.ts';
import { studyActivityKey } from '../daily-event.ts';
import { chapterProgress, nextStudyReview, retentionAccess } from '../deep-progress.ts';
import { checkTitle, checkGoal } from '../exercise-visibility.ts';
import type { DeepChapter, StudyEvidence } from '../deep-types.ts';
import type { LearningEnvelope } from '../learning-state.ts';
import { isOptionalChapter, isRetiredExercise } from '../learner-path.ts';
import { speakingResumeId, courseContinuation, chapterCheckTarget, completedChapterCount } from '../next-action.ts';
import type { ReviewKind } from '../review-queue.ts';
import { chapterLearningState } from '../study-navigation.ts';
import type { Snapshot } from '../types.ts';
import { hasWritingDraft } from '../writing.ts';
import { reviewPortion } from './review.ts';
import { chapterProgressShare, greetingFor } from './today-visuals.ts';
import { requiredProjection, type TodayContent } from './today-content.ts';
import { lessonLabel, pathCaption } from './path.ts';

type Destination = { page: 'learn' | 'session' | 'deep-practice' | 'review' | 'lesson' | 'life' | 'academy' | 'training'; id?: string };
type PlanItem = {
  title: string;
  detail?: string;
  minutes: number;
  done: boolean;
  destination: Destination;
};

const dateFormat = new Intl.DateTimeFormat('ru-RU', {
  weekday: 'long', month: 'long', day: 'numeric', timeZone: DAILY_STUDY_TIME_ZONE,
});
const weekdayFormat = new Intl.DateTimeFormat('ru-RU', { weekday: 'short', timeZone: 'UTC' });
const checkDate = new Intl.DateTimeFormat('ru-RU', {
  day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: DAILY_STUDY_TIME_ZONE,
});

type Chapter = TodayContent['projection']['chapters'][number];

function checkAvailability(chapter: Pick<Chapter, 'id' | 'exercises'>, history: StudyEvidence[], route: string, now: number) {
  const [, mode, goal] = route.split('~');
  // retentionAccess reads only the scheduling metadata included in today.json.
  const projected = chapter as DeepChapter;
  let next = Infinity;
  for (const item of projected.exercises) {
    if (item.mode !== mode || (goal && item.objectiveId !== goal) || isRetiredExercise(item.id)) continue;
    const access = retentionAccess(projected, item, history, now);
    if (access.available && access.role === 'evidence') return { available: true, next: now };
    if (access.readyAt !== undefined && access.readyAt > now) next = Math.min(next, access.readyAt);
  }
  return { available: false, next };
}

const phraseKey = (text: string) => text.normalize('NFC').toLowerCase()
  .replace(/[.!?]+$/u, '').trim().replace(/\s+/gu, ' ');

// Count distinct Romanian responses in the A0 situation lessons, never translation
// choices, model views or assisted attempts. Use the grade saved with the answer.
function confirmedPhrases(chapters: readonly Chapter[], history: ReadonlyMap<string, StudyEvidence[]>) {
  const phrases = new Set<string>();
  for (const chapter of chapters) {
    const events = history.get(chapter.id);
    if (!events || !/^G\.A0\.(09|1\d|20)$/.test(chapter.id)) continue;
    for (const event of chapterProgress(chapter, events).attempts) {
      if (event.status !== 'correct' || event.assisted) continue;
      const phrase = event.canonical || event.answer || '';
      if (/\p{Script=Latin}/u.test(phrase) && !/\p{Script=Cyrillic}/u.test(phrase)) phrases.add(phraseKey(phrase));
    }
  }
  return phrases;
}

function unresolvedMistakes(history: readonly StudyEvidence[], exercises: Set<string>) {
  const open = new Set<string>();
  for (const { action, exerciseId, status, assisted } of history) {
    if (action !== 'attempt' || !exerciseId || !exercises.has(exerciseId)) continue;
    if (status === 'incorrect' || status === 'spelling') open.add(exerciseId);
    if (status === 'correct' && !assisted) open.delete(exerciseId);
  }
  return open.size;
}

function extraStep(
  { index, projection }: TodayContent,
  chapter: TodayContent['projection']['chapters'][number],
  section: TodayContent['projection']['sections'][number] | undefined,
  history: readonly StudyEvidence[],
  retained: ReadonlySet<string>,
  snapshot: Snapshot,
): PlanItem | undefined {
  const exerciseIds = new Set(chapter.exercises.map(item => item.id).filter(id => !isRetiredExercise(id)));
  const mistakes = unresolvedMistakes(chapterProgress(chapter, history).attempts, exerciseIds);
  const legacy = chapter.legacyLessonIds.map(id => index.lessons.find(item => item.id === id)).find(Boolean);
  if (mistakes >= 3 && legacy) {
    return {
      title: 'Ещё практика по теме', detail: legacy.title, minutes: 5, done: !!snapshot.completed[legacy.id],
      destination: { page: 'lesson', id: legacy.id },
    };
  }

  const unitExercises = (group: 'academy' | 'life', unitId: string) =>
    Object.entries(index.fragmentOwners.exerciseBundles)
      .filter(([, owner]) => owner[0] === group && owner[1] === unitId)
      .map(([id]) => id);
  const attempted = (id: string) => !!snapshot.attempts[id]?.length;
  const lifeId = chapter.lifeId ?? section?.situationIds[0];
  const life = index.life.find(item => item.id === lifeId);
  if (life && section && section.chapterIds.filter(id => retained.has(id)).length * 2 >= section.chapterIds.length) {
    const exercises = unitExercises('life', life.id);
    return {
      title: 'Ситуация раздела', detail: life.title, minutes: 5, done: exercises.length > 0 && exercises.every(attempted),
      destination: { page: 'life', id: life.id },
    };
  }

  const academy = index.academy.find(item => item.id === chapter.academyId);
  const unit = projection.academy.find(item => item.id === academy?.id);
  if (academy && unit && (chapter.level === 'B1' || chapter.level === 'B2')) {
    // unitEvidence requires attempts across readings, practice and checkpoints, plus the unit draft.
    const done = hasWritingDraft(snapshot.writing[unit.writingId]) && unitExercises('academy', unit.id).every(attempted);
    return {
      title: 'Чтение и письмо', detail: academy.title, minutes: 8, done,
      destination: { page: 'academy', id: academy.id },
    };
  }
}

type Daily = Pick<LearningEnvelope, 'derived' | 'watermark'>;

export function hasBackupProgress(snapshot: Snapshot, watermark?: Daily['watermark']) {
  return snapshot.events.length > 0 || watermark != null;
}

function todayActivity(snapshot: Snapshot, now: Date, daily?: Daily, pending?: ReadonlySet<string>) {
  const study = pending?.size ? snapshot.study.filter(event => !pending.has(event.id)) : snapshot.study;
  const events = pending?.size ? snapshot.events.filter(event => !pending.has(event.id)) : snapshot.events;
  // Compact snapshots keep study receipts, but the daily buckets contain distinct
  // activity keys, not receipt IDs. A pending repeat must not erase a saved answer.
  if (daily && pending?.size) {
    const waiting = new Map<string, Set<string>>();
    for (const event of snapshot.study) {
      if (!pending.has(event.id)) continue;
      const key = studyActivityKey(event);
      const day = key && bucharestDay(event.at);
      if (!day) continue;
      const days = waiting.get(key[1]) ?? new Set<string>();
      days.add(day);
      waiting.set(key[1], days);
    }
    for (const event of study) {
      const key = studyActivityKey(event);
      if (key) waiting.get(key[1])?.delete(bucharestDay(event.at)!);
    }
    const days = Object.entries(daily.derived.daily).map(([day, bucket]) => [
      day, { ...bucket, deep: bucket.deep?.filter(key => !waiting.get(key)?.has(day)) },
    ]);
    daily = { ...daily, derived: { ...daily.derived, daily: Object.fromEntries(days) } };
  }
  // D3 preserves every active day, including the prefix in older compact snapshots.
  // Only the daily assignment excludes optional lessons.
  const activity = dailyStudyActivity({ ...snapshot, study, events }, now, daily);
  const date = activity.today.date;
  const optional = daily
    ? daily.derived.daily[date]?.deep?.filter(key => isOptionalChapter(key.split('|')[0])).length ?? 0
    : dailyStudyActivity({
        study: study.filter(item => isOptionalChapter(item.chapterId)),
        events: events.filter(event => event.type === 'study' && isOptionalChapter(String(event.payload.chapterId))),
      }, now).today.deep;
  const { today } = activity;
  return { ...activity, today: { ...today, deep: today.deep - optional, total: today.total - optional } };
}

export function todayViewData({
  content, snapshot, now, daily, pendingEventIds: queued, pendingWorkbook = 0, skipped, accountScope, status,
}: {
  accountScope?: string | null;
  status?: import('../sync.ts').SyncState['status'];
  skipped?: ReadonlySet<string>;
  content: TodayContent;
  snapshot: Snapshot;
  now: Date;
  daily?: Daily;
  pendingEventIds?: ReadonlySet<string>;
  /** How many of them are workbook answers. The plan does not depend on those. */
  pendingWorkbook?: number;
}) {
  // A guest's local events stay queued. An expired account still needs confirmation.
  const pendingEventIds = accountScope === null && status === 'signin' ? undefined : queued;
  const { index, review } = content;
  const projection = requiredProjection(content.projection);
  const optional = content.continuation && isOptionalChapter(content.continuation.chapter.id);
  const continuation = optional ? courseContinuation(snapshot, projection) : content.continuation;
  const savedSession = !optional && content.savedSession;
  const bookmarked = !optional && content.bookmarked;
  const example = optional ? continuation?.chapter.examples[0] : content.example;
  const { today, week, streak } = todayActivity(snapshot, now, daily, pendingEventIds);
  const weekday = new Date(today.date).getUTCDay();
  const monday = shiftCalendarDay(today.date, -((weekday + 6) % 7))!;
  const weekdays = Array.from({ length: 7 }, (_, offset) => {
    const date = shiftCalendarDay(monday, offset)!;
    return {
      date,
      label: weekdayFormat.format(new Date(date)),
      active: week.some(day => day.date === date && day.total > 0),
      current: date === today.date,
    };
  });

  const active = new Set(projection.chapters.map(chapter => chapter.id));
  const history = new Map<string, StudyEvidence[]>();
  const pending = new Set(pendingEventIds);
  let pendingStudy = false;
  for (const event of snapshot.study) {
    // Keep help as a contact even while its receipt is still on the way.
    if (pendingEventIds?.has(event.id)) {
      pending.delete(event.id);
      if (event.action === 'help' || studyActivityKey(event)) pendingStudy = true;
      if (event.action !== 'help') continue;
    }
    if (!active.has(event.chapterId) || !(Date.parse(event.at) <= +now)) continue;
    if (event.chapterVersion !== projection.chapterVersion && event.action !== 'help' && event.action !== 'attempt') continue;
    const events = history.get(event.chapterId);
    if (events) events.push(event);
    else history.set(event.chapterId, [event]);
  }
  let practiced = 0;
  let independent = 0;
  const retained = new Set<string>();
  for (const chapter of projection.chapters) {
    const events = history.get(chapter.id);
    if (!events) continue;
    const state = chapterLearningState(chapter, events);
    if (state.practiceComplete) practiced++;
    if (state.independent) independent++;
    if (state.retained) retained.add(chapter.id);
  }
  const confirmed = confirmedPhrases(projection.chapters, history);
  const phrases = confirmed.size;
  // Several lessons repeat the same greeting. Show the two latest different phrases.
  const known = new Map(projection.chapters.flatMap(c => c.examples ?? []).reverse()
    .filter(e => confirmed.has(phraseKey(e.ro))).map(e => [phraseKey(e.ro), e]));
  const samples = [...known.values()].slice(0, 2).reverse();
  // Word, ending and legacy aggregates have no receipt IDs in a compact snapshot.
  const activityKnown = pending.size <= pendingWorkbook;
  const awaitingResults = pendingStudy || !activityKnown;
  const allRetained = projection.chapters.length > 0 && retained.size === projection.chapters.length;

  let nextReviewDue = review?.nextDue ?? Infinity;
  // The queue simulates actual submissions, including hints and saved drafts.
  const availableRoutes = new Map<string, string[]>();
  for (const {kind, route} of review?.dueItems ?? []) {
    if (kind !== 'objective' || !route) continue;
    const key = route.split('~', 2).join('~');
    const routes = availableRoutes.get(key) ?? [];
    routes.push(route);
    availableRoutes.set(key, routes);
  }
  const dueChecks = projection.chapters.flatMap(chapter => {
    const events = history.get(chapter.id);
    if (!events) return [];
    const due = Date.parse(nextStudyReview(chapter.id, events, chapter, now.getTime()) ?? '');
    if (due <= now.getTime()) {
      const destination = chapterCheckTarget(chapter.id, events, now, chapter);
      const routes = availableRoutes.get(destination.id);
      if (review ? !routes : !checkAvailability(chapter, events, destination.id, +now).available) return [];
      // A single assigned check opens exactly the draft simulated in the queue.
      // Group only when the chapter series actually covers multiple objectives.
      if (routes?.length === 1) destination.id = routes[0];
      return [{ chapter, due, destination, routes }];
    }
    if (due < nextReviewDue) nextReviewDue = due;
    return [];
  }).sort((a, b) => a.due - b.due);
  const duePlan = dueChecks.map(({ chapter, destination }) => ({
    title: checkTitle(chapter), minutes: 2, done: false, destination,
  }));
  const checkedRoutes = new Set(dueChecks.flatMap(check => check.routes ?? []));
  const dueItems = review?.dueItems.filter(item =>
    item.kind !== 'objective' || (!isOptionalChapter(item.route?.split('~')[0] ?? '') && !checkedRoutes.has(item.route ?? ''))) ?? [];
  const reviewCount = dueItems.length;
  const reviewDone = !!review && reviewCount === 0 && dueChecks.length === 0;
  const plan: PlanItem[] = [];
  if (!review) {
    plan.push({
      title: 'Повторение', detail: 'Не удалось загрузить повторение', minutes: 0, done: false,
      destination: { page: 'review' },
    });
  } else if (reviewCount || reviewDone) {
    const counts: Record<ReviewKind, number> = { word: 0, ending: 0, objective: 0, legacy: 0 };
    for (const { kind } of dueItems) counts[kind]++;
    const detail = [
      counts.word && russianCount(counts.word, ['слово', 'слова', 'слов']),
      counts.ending && russianCount(counts.ending, ['окончание', 'окончания', 'окончаний']),
      counts.objective && russianCount(counts.objective, ['правило', 'правила', 'правил']),
      counts.legacy && russianCount(counts.legacy,['задание урока', 'задания уроков', 'заданий уроков']),
    ].filter(Boolean).join(', ');
    const queueMinutes = dueItems.length === review.dueItems.length
      ? review.minutes : reviewPortion(dueItems, now.getTime(), [], reviewBudgetMinutes(snapshot.preferences)).minutes;
    plan.push({
      title: 'Повторение',
      detail: reviewDone ? 'На сегодня всё повторено' : detail,
      minutes: Math.ceil(queueMinutes),
      done: reviewDone,
      destination: { page: 'review' },
    });
  }
  plan.push(...duePlan);

  const target = dailyStudyTarget(snapshot.preferences);
  const finishedChapter = !allRetained && today.deep > 0 && projection.chapters.some(chapter => {
    if (!retained.has(chapter.id)) return false;
    const events = history.get(chapter.id)!;
    const before = events.filter(event => bucharestDay(event.at) !== today.date);
    return before.length < events.length && completedChapterCount([chapter], before, now) === 0;
  });
  const portionDone = today.total >= target;
  if ((portionDone || finishedChapter) && !allRetained) {
    plan.push({
      title: finishedChapter ? 'Формы закреплены' : 'Дневная порция выполнена',
      detail: russianCount(today.total, ['задание', 'задания', 'заданий']),
      minutes: 0, done: true, destination: { page: 'learn' },
    });
  }

  let firstLesson = false;
  let next;
  let waitingForCheck: string | undefined;
  let extra: PlanItem | undefined;
  if (continuation && (!allRetained || savedSession)) {
    const { chapter, id, page } = continuation;
    const title = index.deep.find(item => item.id === chapter.id)?.title ?? chapter.id;
    const sections = projection.sections.filter(item => item.level === chapter.level);
    const sectionIndex = sections.findIndex(item => item.id === chapter.sectionId);
    const section = sections[sectionIndex];
    const chapterIds = section?.chapterIds ?? [chapter.id];
    const sectionLabel = section ? `Раздел ${sectionIndex + 1} «${section.title}»` : 'Раздел уровня';
    const steps = chapterIds.map(item => item === chapter.id ? 'current' as const
      : retained.has(item) ? 'done' as const : 'pending' as const);
    const relevant = history.get(chapter.id) ?? [];
    const progress = chapterLearningState(chapter, relevant);
    const resume = savedSession || bookmarked || progress.theoryOpened || progress.practiceAnswered > 0;
    const checking = page === 'deep-practice';
    const destination = checking
      ? (id.endsWith('~retention') ? { page, id } as const : chapterCheckTarget(chapter.id, relevant, now, chapter))
      : savedSession && page === 'session' ? { page, id } as const : { page: 'learn', id: chapter.id } as const;
    const assigned = duePlan.find(item => item.destination.page === destination.page &&
      item.destination.id.split('~', 2).join('~') === destination.id);
    const access = checking && !assigned ? checkAvailability(chapter, relevant, destination.id, +now) : undefined;
    const blocked = access && !access.available;
    const action = destination.page === 'deep-practice'
      ? (destination.id.endsWith('~retention') ? 'Повторить тему' : 'Проверить себя')
      : (resume ? 'Продолжить урок' : 'Начать урок');
    if (blocked) {
      const scheduled = Date.parse(nextStudyReview(chapter.id, relevant, chapter, +now) ?? '');
      const due = scheduled > +now ? Math.min(scheduled, access.next) : access.next;
      nextReviewDue = Math.min(nextReviewDue, due);
      waitingForCheck = Number.isFinite(due)
        ? `${checkTitle(chapter)} будет доступна ${checkDate.format(due)} по Бухаресту.`
        : `${checkTitle(chapter)} пока недоступна.`;
    } else if (!assigned && (checking || !portionDone)) {
      plan.push({
        title: checking ? checkTitle(chapter) : `Урок «${title}»`,
        detail: checking ? undefined : `Дневная порция — ${today.total} из ${target} заданий`,
        minutes: checking ? 2 : Math.ceil((target - today.total) / 2), done: false, destination,
      });
    }
    extra = extraStep(content, chapter, section, relevant, retained, snapshot);

    const goalId = assigned?.destination.id.split('~')[2];
    if (!blocked) next = {
      context: checking ? chapter.level : `${chapter.level} · ${sectionLabel} · глава ${chapterIds.indexOf(chapter.id) + 1} из ${chapterIds.length}`,
      steps, title: checking ? checkTitle(chapter) : title,
      goal: checking ? checkGoal(chapter, goalId) : chapter.objectives[0]?.label ?? chapter.summary,
      example: checking ? undefined : example, action, destination: assigned?.destination ?? destination,
      progress: checking ? 0 : chapterProgressShare(progress), optional: portionDone && !checking,
    };
    firstLesson = !checking && !resume && history.size === 0 && today.total === 0 && reviewDone;
  }
  if (!next && !portionDone) {
    const following = waitingForCheck && continuation
      ? projection.chapters.find(chapter => chapter.order > continuation.chapter.order && !retained.has(chapter.id))
      : undefined;
    plan.push({
      title: following ? 'Следующий урок' : 'Продолжить тренировку',
      detail: `Дневная порция — ${today.total} из ${target} заданий`,
      minutes: Math.ceil((target - today.total) / 2), done: false,
      destination: following ? { page: 'learn', id: following.id } : { page: 'training' },
    });
  }

  // Estimate from distinct activities on the Bucharest study date, including deep reviews.
  const minutesDone = Math.ceil(((today.deep + today.legacy) * 30 + today.words * 15 + today.endings * 20) / 60);
  const minutesRemaining = plan.reduce((sum, item) => sum + (item.done ? 0 : item.minutes), 0);
  return {
    samples, speaking: speakingPlan(content, snapshot, now, lessonCompletions(snapshot), skipped),
    date: today.date, dateLabel: dateFormat.format(now), greeting: greetingFor(now), weekdays, streak,
    practiced, independent, phrases, target, tasks: today.total,
    completed: retained.size, chapterTotal: projection.chapters.length,
    next: awaitingResults ? undefined : next, extra, plan: awaitingResults ? [] : plan,
    firstLesson: firstLesson && !awaitingResults, waitingForCheck, awaitingResults, activityKnown,
    done: !awaitingResults && portionDone && reviewDone && plan.every(item => item.done), allRetained,
    minutes: minutesDone + minutesRemaining,
    minutesDone, minutesRemaining, nextReviewDue,
  };
}

export type TodayData = ReturnType<typeof todayViewData>;

type SpeakingStep = {
  label: string;
  title: string;
  description: string;
  action: string;
  page: 'review' | 'learn' | 'talk' | 'topic' | 'sets' | 'session' | 'course';
  id?: string;
  minutes: number;
  done?: boolean;
  /** Shown instead of «сделано» when something is left for another day. */
  note?: string;
};

/** Further lessons are listed one by one up to this number, the rest as a single row. */
const listedLessons = 4;

const talkNames: Record<string, string> = {
  'G.A0.09': 'Разговор с соседом',
  'G.A0.10': 'Переспроси собеседника',
  'G.A0.11': 'Разговор с кассиром',
  'G.A0.12': 'Разговор в киоске',
};

export function minutesLabel(minutes: number) {
  return russianCount(minutes, ['минута', 'минуты', 'минут']);
}

export function speakingPlan(
  content: TodayContent, snapshot: Snapshot, now: Date, completed: ReadonlyMap<string, number>,
  skipped: ReadonlySet<string> = new Set(), findTopic = topicAfter,
) {
  const { index, review, continuation } = content;
  const chapters = requiredProjection(content.projection).chapters.toSorted((a, b) => a.order - b.order);
  const byId = new Map(chapters.map(c => [c.id, c]));
  const route = snapshot.preferences.route ?? 'fast';
  const ids = routeLessonIds([...byId.keys()], route);
  const finished = (id: string) => (completed.get(id) ?? Infinity) <= +now;
  const recent = ids.filter(finished).reverse().sort((a, b) => completed.get(b)! - completed.get(a)!);
  const last = recent[0];
  const saved = continuation && byId.has(continuation.chapter.id) ? continuation : undefined;
  const session = content.savedSession && saved?.page === 'session' ? saved : undefined;
  const resume = speakingResumeId(snapshot, [...byId.keys()], {
    now: +now, completed, resumeId: content.bookmarked && saved && !finished(saved.chapter.id) ? saved.chapter.id : undefined,
  });
  const nextId = session?.chapter.id ?? resume ?? ids.find(id => !finished(id));
  const pendingTalk = last && hasDialogue(last) && !dialogueCompleted(snapshot, last)
    && !resume && !session && !skipped.has(last);
  const topic = !resume && !session && last ? findTopic(last) : undefined;
  const availableTopic = topic && !skipped.has(topic.id) ? topic : undefined;
  const wordsDone = availableTopic && topicDone(snapshot, availableTopic);
  const upcoming = availableTopic && (!wordsDone || !dialogueCompleted(snapshot, availableTopic.id))
    ? availableTopic : undefined;
  const currentTopic = pendingTalk ? undefined : upcoming;
  const chapterId = pendingTalk || upcoming ? last : nextId;
  const chapter = chapterId ? byId.get(chapterId) : undefined;
  const steps: SpeakingStep[] = [];
  const items = review?.items ?? [];
  const waiting = (review?.dueItems ?? []).filter(i => Date.parse(i.due) <= +now);
  const wordIds = [...new Set(waiting.filter(i => i.kind === 'word').map(i => i.refId))];
  const date = bucharestDay(now);
  const met = wordsMetToday(snapshot, +now, completed);
  const reviewed = Object.entries(snapshot.wordAttempts).filter(([id, list]) => !met.has(id) &&
    list.some(a => Date.parse(a.at) <= +now && bucharestDay(a.at) === date)).map(([id]) => id);
  const target = dailyMinuteTarget(snapshot.preferences);
  const elapsed = activeMinutes(snapshot, +now);
  // A lesson and its conversation belong together, so review waits until both are over.
  const unfinished = !!pendingTalk || !!resume || !!session;
  const practiceOf = (item: Pick<(typeof chapters)[number], 'exercises'>) =>
    item.exercises.filter(e => e.mode === 'practice' && !isRetiredExercise(e.id));
  const lessonMinutes = (item: Parameters<typeof practiceOf>[0]) => Math.ceil(practiceOf(item).length / 2) + 1;
  const finishedToday = chapters.filter(c => finished(c.id) && bucharestDay(completed.get(c.id)!) === date);
  const reviewedToday = reviewedMinutes(snapshot, +now, met);
  const budget = dayBudget({
    // The timer skips long pauses, for example reading. Finished work still uses up the day.
    target, elapsed: Math.max(elapsed, finishedToday.reduce((sum, c) => sum + lessonMinutes(c), reviewedMinutes(snapshot, +now))),
    due: dueMinutes(waiting, +now), reviewed: reviewedToday, lessonDone: !unfinished && finishedToday.length > 0,
  });
  const planned = () => steps.reduce((sum, step) => sum + (step.done ? 0 : step.minutes), 0);
  if (items.length || (review && reviewed.length)) {
    const open = items.length > 0 && budget.review > 0;
    const round = review?.minutes ?? 0;
    // The first round holds only some of the cards planned for today.
    const several = open && waiting.length > items.length && budget.review >= round + 1;
    const ids = open || !reviewed.length ? items.map(i => i.refId) : reviewed;
    const words = !open || items.every(i => i.kind === 'word');
    const forms = !words ? ['задание', 'задания', 'заданий'] as const
      : ids.every(id => id.startsWith('phrase.')) ? ['фразу', 'фразы', 'фраз'] as const
      : ['слово', 'слова', 'слов'] as const;
    steps.push({
      page: 'review', label: 'Повторение',
      title: several ? 'Повторение в несколько подходов'
        // Today's share may have gone to endings and rules, while the words are still waiting.
        : !open && !reviewed.length ? 'Повторение' : 'Повторить ' + russianCount(ids.length, forms),
      description: 'Вспомни ответ, потом проверь себя.', action: 'Начать повторение',
      minutes: Math.max(1, Math.ceil(several ? budget.review : round)), done: !open,
      ...(!open && waiting.length ? { note: 'сделано, ещё ' + waiting.length + ' на потом' } : {}),
    });
  }
  const caption = (item: NonNullable<typeof chapter>) => pathCaption({
    id: item.id, level: item.level, preview: item.examples?.[0]?.ro,
    title: index.deep.find(d => d.id === item.id)?.title ?? 'Урок румынского',
  });
  const topicMinutes = (item: NonNullable<typeof topic>) => Math.min(10, Math.max(3, item.words.length));
  // One set a day: with the words of a lesson this is already about twenty new words.
  const setSkip = 'WS.' + date;
  const finishedSet = wordSetFinishedToday(snapshot, +now, met);
  const wordSet = finishedSet ?? (recent.length && !skipped.has(setSkip) ? nextWordSet(snapshot) : undefined);
  const addWordSet = () => {
    if (!wordSet) return;
    const minutes = Math.ceil(wordSetRound(snapshot, wordSet).length / 4);
    if (!finishedSet && !fitsDay(planned(), minutes, budget.left)) return;
    steps.push({
      page: 'sets', id: wordSet.id, title: 'Слова «' + wordSet.title + '»', label: 'Слова в картинках',
      description: 'Самые частые слова с картинкой и примером.', action: 'Учить слова', minutes, done: !!finishedSet,
    });
  };
  if (chapter) {
    const lesson = currentTopic?.id ?? chapter.id;
    const block: SpeakingStep[] = [];
    if (currentTopic) {
      block.push({
        page: 'topic', id: lesson, title: currentTopic.title, label: 'Тема на каждый день',
        description: 'Выучи слова, собери фразы и скажи их вслух.', action: 'Начать тему',
        minutes: topicMinutes(currentTopic), done: !!wordsDone,
      });
    } else {
      const { title, hint } = caption(chapter);
      const answered = new Set(snapshot.study.filter(e => e.chapterId === chapter.id && e.action === 'attempt'
        && e.mode === 'practice' && e.intent !== 'training' && e.studyIntent !== 'review'
        && e.chapterVersion === content.projection.chapterVersion && Date.parse(e.at) <= +now).map(e => e.exerciseId));
      const left = practiceOf(chapter).filter(e => !answered.has(e.id)).length;
      block.push({
        page: session ? 'session' : 'learn', id: session?.id ?? lesson, title,
        label: lessonLabel(ids, lesson), description: hint,
        minutes: Math.max(1, Math.ceil(left / 2) + (resume || session ? 0 : 1)),
        done: !!pendingTalk, action: resume || session ? 'Продолжить урок' : 'Начать урок',
      });
    }
    const withTalk = !!currentTopic || hasDialogue(lesson);
    const started = Object.values(snapshot.dialogues ?? {}).some(d => d.chapterId === lesson);
    block.push({
      page: 'talk', id: withTalk ? lesson : undefined, label: 'Разговор вслух',
      title: currentTopic ? 'Разговор на тему «' + currentTopic.title + '»'
        : talkNames[lesson] ? talkNames[lesson] + ' вслух' : withTalk ? 'Разговор по уроку вслух' : 'Разговор на выбор',
      description: 'Послушай собеседника и ответь ему вслух.', minutes: 2,
      action: started && !dialogueCompleted(snapshot, lesson) ? 'Продолжить разговор' : 'Начать разговор',
    });
    // Ten minutes or more always include the first lesson of the day. Later ones need free time.
    const minutes = block.reduce((sum, step) => sum + (step.done ? 0 : step.minutes), 0);
    if (unfinished || (target >= 10 && !finishedToday.length) || !planned() || fitsDay(planned(), minutes, budget.left)) {
      steps.push(...block);
      // Waiting cards come before further lessons: otherwise the queue only grows.
      let waitingMinutes = dueMinutes(waiting, +now) - budget.review;
      if (waitingMinutes >= shortestRound) {
        // Yesterday's conversation is not a new lesson: today still gets one.
        if (pendingTalk && !finishedToday.length) steps.push(...moreLessons(lesson).slice(0, 1));
        const minutes = Math.floor(Math.min(budget.left - planned(), waitingMinutes));
        if (minutes >= shortestRound) {
          steps.push({
            page: 'review', label: 'Повторение', title: 'Ещё повторение', minutes,
            description: 'Вспомни ответ, потом проверь себя.', action: 'Начать повторение',
          });
          waitingMinutes -= minutes;
        }
      }
      // A few cards left for tomorrow do not leave the rest of the day empty.
      if (waitingMinutes < shortestRound) {
        addWordSet();
        steps.push(...moreLessons(lesson));
      }
    }
  } else addWordSet();

  function moreLessons(current: string): SpeakingStep[] {
    const list: SpeakingStep[] = [];
    const listed = new Set(steps.map(step => step.page + step.id));
    let sum = planned();
    const add = (step: SpeakingStep) => {
      if (!fitsDay(sum, step.minutes, budget.left)) return false;
      sum += step.minutes;
      list.push(step);
      return true;
    };
    const addTopic = (after: string) => {
      const next = after === current && pendingTalk ? upcoming : findTopic(after);
      if (!next || next.id === current || skipped.has(next.id) || listed.has('topic' + next.id)
        || (topicDone(snapshot, next) && dialogueCompleted(snapshot, next.id))) return true;
      return add({
        page: 'topic', id: next.id, title: next.title, label: 'Тема на каждый день', description: '', action: '',
        minutes: topicMinutes(next) + 2,
      });
    };
    if (!currentTopic && !addTopic(current)) return list;
    for (const id of ids) {
      const item = byId.get(id);
      if (!item || finished(id) || id === current || listed.has('learn' + id)) continue;
      const fits = add({
        page: 'learn', id, title: caption(item).title, label: lessonLabel(ids, id), description: '', action: '',
        minutes: lessonMinutes(item) + (hasDialogue(id) ? 2 : 0),
      });
      if (!fits || !addTopic(id)) break;
    }
    if (list.length <= listedLessons + 1) return list;
    const rest = list.slice(listedLessons);
    return [...list.slice(0, listedLessons), {
      page: 'learn', label: 'Дальше', description: '', action: '',
      title: 'И ещё ' + russianCount(rest.length, ['занятие', 'занятия', 'занятий']) + ' по порядку',
      minutes: rest.reduce((total, step) => total + step.minutes, 0),
    }];
  }
  if (!steps.some(s => !s.done)) steps.push({
    page: 'course', title: 'Все уроки пройдены', label: 'Путь', minutes: 0,
    description: 'Выбери урок, чтобы ещё раз потренироваться.', action: 'Выбрать урок',
  });
  const setIsNext = steps.find(step => !step.done)?.page === 'sets';
  const practiceIds = [...new Set([...recent, ...(chapter ? [chapter.id] : [])])];
  const examples = practiceIds.flatMap(id => byId.get(id)?.examples ?? []);
  return {
    steps, route, nextId,
    skipId: setIsNext ? setSkip : pendingTalk ? last : currentTopic?.id,
    showTopicAfterSkip: !setIsNext && !!pendingTalk && !!upcoming,
    minutes: target, elapsed,
    examples, wordIds: [...new Set([...wordIds, ...recent.slice(0, 3).flatMap(lessonWordIds)])], vocabularyId: practiceIds.at(0),
  };
}
