import { russianCount } from '../curriculum.ts';
import { bucharestDay, DAILY_STUDY_TIME_ZONE, dailyStudyActivity, dailyStudyTarget, shiftCalendarDay } from '../daily-study.ts';
import { nextStudyReview } from '../deep-progress.ts';
import { checkTitle, checkGoal } from '../exercise-visibility.ts';
import type { StudyEvidence } from '../deep-types.ts';
import type { LearningEnvelope } from '../learning-state.ts';
import { isOptionalChapter } from '../learner-path.ts';
import { courseContinuation, chapterCheckTarget, completedChapterCount } from '../next-action.ts';
import type { ReviewKind } from '../review-queue.ts';
import { chapterLearningState } from '../study-navigation.ts';
import type { Snapshot } from '../types.ts';
import { hasWritingDraft } from '../writing.ts';
import { reviewPortion } from './review.ts';
import { chapterProgressShare, greetingFor } from './today-visuals.ts';
import { requiredProjection, type TodayContent } from './today-content.ts';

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

// Count distinct Romanian responses in the A0 situation lessons, never translation
// choices, model views or assisted attempts. Use the grade saved with the answer.
function confirmedPhrases(history: ReadonlyMap<string, StudyEvidence[]>) {
  const phrases = new Set<string>();
  for (const [chapterId, events] of history) {
    if (!/^G\.A0\.(09|1\d|20)$/.test(chapterId)) continue;
    for (const event of events) {
      if (event.action !== 'attempt' || event.status !== 'correct' || event.assisted) continue;
      const phrase = (event.canonical || event.answer || '').normalize('NFC').toLowerCase();
      if (/\p{Script=Latin}/u.test(phrase) && !/\p{Script=Cyrillic}/u.test(phrase)) {
        phrases.add(phrase.replace(/[.!?]+$/u, '').trim().replace(/\s+/gu, ' '));
      }
    }
  }
  return phrases.size;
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
  const exerciseIds = new Set(chapter.exercises.map(item => item.id));
  const mistakes = unresolvedMistakes(history, exerciseIds);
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

function requiredActivity(snapshot: Snapshot, now: Date, daily?: Pick<LearningEnvelope, 'derived' | 'watermark'>) {
  if (!daily) {
    return dailyStudyActivity({
      ...snapshot,
      study: snapshot.study.filter(item => !isOptionalChapter(item.chapterId)),
      events: snapshot.events.filter(event => event.type !== 'study' || !isOptionalChapter(String(event.payload.chapterId))),
    }, now);
  }
  const days = Object.entries(daily.derived.daily).map(([day, bucket]) => [
    day, { ...bucket, deep: bucket.deep?.filter(key => !isOptionalChapter(key.split('|')[0])) },
  ]);
  return dailyStudyActivity(snapshot, now, {
    ...daily, derived: { ...daily.derived, daily: Object.fromEntries(days) },
  });
}

export function todayViewData({
  content, snapshot, now, daily,
}: {
  content: TodayContent;
  snapshot: Snapshot;
  now: Date;
  daily?: Pick<LearningEnvelope, 'derived' | 'watermark'>;
}) {
  const { index, review } = content;
  const projection = requiredProjection(content.projection);
  const optional = content.continuation && isOptionalChapter(content.continuation.chapter.id);
  const continuation = optional ? courseContinuation(snapshot, projection) : content.continuation;
  const savedSession = !optional && content.savedSession;
  const bookmarked = !optional && content.bookmarked;
  const example = optional ? continuation?.chapter.examples[0] : content.example;
  const { today, week, streak } = requiredActivity(snapshot, now, daily);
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
  for (const event of snapshot.study) {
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
  const phrases = confirmedPhrases(history);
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
      if (review && !routes) return [];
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
      ? review.minutes : reviewPortion(dueItems, now.getTime()).minutes;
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
      ? (id.endsWith('~retention') ? { page, id } as const : chapterCheckTarget(chapter.id, snapshot.study, now, chapter))
      : savedSession && page === 'session' ? { page, id } as const : { page: 'learn', id: chapter.id } as const;
    const assigned = duePlan.find(item => item.destination.page === destination.page &&
      item.destination.id.split('~', 2).join('~') === destination.id);
    const inDuePlan = !!assigned;
    const action = destination.page === 'deep-practice'
      ? (destination.id.endsWith('~retention') ? 'Повторить тему' : 'Проверить себя')
      : (resume ? 'Продолжить урок' : 'Начать урок');
    if (!inDuePlan && (checking || !portionDone)) {
      plan.push({
        title: checking ? checkTitle(chapter) : `Урок «${title}»`,
        detail: checking ? undefined : `Дневная порция — ${today.total} из ${target} заданий`,
        minutes: checking ? 2 : Math.ceil((target - today.total) / 2), done: false, destination,
      });
    }
    extra = extraStep(content, chapter, section, relevant, retained, snapshot);

    const goalId = assigned?.destination.id.split('~')[2];
    next = {
      context: checking ? chapter.level : `${chapter.level} · ${sectionLabel} · глава ${chapterIds.indexOf(chapter.id) + 1} из ${chapterIds.length}`,
      steps, title: checking ? checkTitle(chapter) : title,
      goal: checking ? checkGoal(chapter, goalId) : chapter.objectives[0]?.label ?? chapter.summary,
      example: checking ? undefined : example, action, destination: assigned?.destination ?? destination,
      progress: chapterProgressShare(progress), optional: portionDone && !checking,
    };
    firstLesson = !checking && !resume && history.size === 0 && today.total === 0 && reviewDone;
  }
  if (!next && !portionDone) {
    plan.push({
      title: 'Продолжить тренировку', detail: `Дневная порция — ${today.total} из ${target} заданий`,
      minutes: Math.ceil((target - today.total) / 2), done: false, destination: {page:'training'},
    });
  }

  // Estimate from distinct activities on the Bucharest study date, including deep reviews.
  const minutesDone = Math.ceil(((today.deep + today.legacy) * 30 + today.words * 15 + today.endings * 20) / 60);
  const minutesRemaining = plan.reduce((sum, item) => sum + (item.done ? 0 : item.minutes), 0);
  return {
    date: today.date, dateLabel: dateFormat.format(now), greeting: greetingFor(now), weekdays, streak,
    practiced, independent, phrases, target, tasks: today.total,
    completed: retained.size, chapterTotal: projection.chapters.length,
    next, extra, plan, firstLesson, done: portionDone && reviewDone && plan.every(item => item.done), allRetained,
    minutes: minutesDone + minutesRemaining,
    minutesDone, minutesRemaining, nextReviewDue,
  };
}

export type TodayData = ReturnType<typeof todayViewData>;
