import type { ContentIndex, loadToday } from '../content-client.ts';
import { russianCount } from '../curriculum.ts';
import { bucharestDay, DAILY_STUDY_TIME_ZONE, dailyStudyActivity, shiftCalendarDay, studyContinuation } from '../daily-study.ts';
import { DEEP_VERSION } from '../deep-engine.ts';
import type { DeepChapter, StudyEvidence } from '../deep-types.ts';
import type { LearningEnvelope } from '../learning-state.ts';
import { chapterPracticeProgress } from '../practice-progress.ts';
import type { ReadingPlace } from '../reading-place.ts';
import type { buildDailyQueue } from '../review-queue.ts';
import { chapterLearningState, resumableStudySession } from '../study-navigation.ts';
import type { StudySessionState } from '../study-session.ts';
import type { Snapshot } from '../types.ts';
import { hasWritingDraft } from '../writing.ts';

type TodayIndex = Pick<ContentIndex, 'deep' | 'lessons' | 'modules' | 'life' | 'academy' | 'fragmentOwners'>;
type TodayProjection = Awaited<ReturnType<typeof loadToday>>;
type ReviewQueue = ReturnType<typeof buildDailyQueue>;
type Destination = { page: 'learn' | 'review' | 'lesson' | 'life' | 'academy'; id?: string };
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
const reviewForms = {
  word: ['слово', 'слова', 'слов'],
  ending: ['окончание', 'окончания', 'окончаний'],
  objective: ['правило', 'правила', 'правил'],
} as const;

// All possible anchors have history or a bookmark. The first untouched chapter
// in each gap is enough for studyContinuation, which stops at the first chapter
// without independent evidence.
export function continuationChapterIds(
  chapters: TodayIndex['deep'], history: readonly StudyEvidence[], bookmark: ReadingPlace | null,
) {
  const touched = new Set(history.filter(event => event.chapterVersion === DEEP_VERSION).map(event => event.chapterId));
  if (bookmark) touched.add(bookmark.chapterId);
  return chapters.filter((chapter, index) =>
    touched.has(chapter.id) || index === 0 || touched.has(chapters[index - 1].id),
  ).map(chapter => chapter.id);
}

export function todayLesson(
  chapters: readonly DeepChapter[], history: readonly StudyEvidence[],
  bookmark: ReadingPlace | null, session: StudySessionState | null, accountScope: string | null,
) {
  const saved = resumableStudySession(session, accountScope);
  const savedChapter = saved && chapters.find(chapter => chapter.id === saved.route.source);
  if (savedChapter) return { chapter: savedChapter, resume: true, activeSession: true };

  const remembered = bookmark && chapters.find(chapter => chapter.id === bookmark.chapterId);
  if (remembered) {
    const ids = new Set(chapters.map(chapter => chapter.id));
    const latestWorkAt = history.reduce((latest, event) =>
      event.chapterVersion === DEEP_VERSION && ids.has(event.chapterId) && (event.action === 'attempt' || event.action === 'read')
        ? Math.max(latest, Date.parse(event.at) || 0) : latest, 0);
    if (bookmark.at >= latestWorkAt) return { chapter: remembered, resume: true };
  }

  const next = studyContinuation(chapters, history);
  if (next) return { chapter: next.chapter, resume: next.theoryOpened || next.practiceAnswered > 0 };
}

export function todayViewData({
  index, projection, chapters, snapshot, now, lesson, queue, daily,
}: {
  index: TodayIndex;
  projection: TodayProjection;
  chapters: readonly DeepChapter[];
  snapshot: Snapshot;
  now: Date;
  lesson: ReturnType<typeof todayLesson>;
  queue: ReviewQueue;
  daily?: Pick<LearningEnvelope, 'derived' | 'watermark'>;
}) {
  const { today, week, streak } = dailyStudyActivity(snapshot, now, daily);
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

  const history = new Map<string, StudyEvidence[]>();
  for (const event of snapshot.study) {
    if (event.chapterVersion !== DEEP_VERSION) continue;
    const events = history.get(event.chapterId);
    if (events) events.push(event);
    else history.set(event.chapterId, [event]);
  }
  const states = new Map(chapters.filter(chapter => history.has(chapter.id)).map(chapter =>
    [chapter.id, chapterLearningState(chapter, history.get(chapter.id)!)],
  ));
  const completed = [...states.values()].filter(state => state.retained).length;
  const allIndependent = index.deep.length > 0 && index.deep.every(chapter => states.get(chapter.id)?.independent);

  const reviewIds = { word: new Set<string>(), ending: new Set<string>(), objective: new Set<string>() };
  for (const item of queue.items) reviewIds[item.kind].add(item.refId);
  const reviewDetail = (Object.keys(reviewForms) as (keyof typeof reviewForms)[]).flatMap(kind =>
    reviewIds[kind].size ? [russianCount(reviewIds[kind].size, reviewForms[kind])] : [],
  ).join(', ');
  const reviewDone = queue.totalDue === 0;
  const reviewedMinutes = Math.ceil((today.words * 15 + today.endings * 20) / 60);
  const plan: PlanItem[] = [{
    title: 'Повторение',
    detail: reviewDetail || 'На сегодня всё повторено',
    minutes: reviewedMinutes + Math.ceil(queue.minutes),
    done: reviewDone,
    destination: { page: 'review' },
  }];

  const chapter = lesson?.chapter;
  const chapterProjection = projection.chapters.find(item => item.id === chapter?.id);
  const next = chapter && (!allIndependent || lesson?.activeSession) ? (() => {
    const lessons = new Map(index.lessons.map(item => [item.id, item]));
    const modules = index.modules.filter(module => module.level === chapter.level);
    const moduleIds = new Set(modules.map(module => module.id));
    const moduleFor = (item: DeepChapter) => item.legacyLessonIds.map(id => lessons.get(id)?.moduleId)
      .find(id => id !== undefined && moduleIds.has(id));
    const moduleId = moduleFor(chapter);
    const moduleIndex = modules.findIndex(module => module.id === moduleId);
    const section = moduleIds.size
      ? chapters.filter(item => item.level === chapter.level && moduleFor(item) === moduleId)
      : index.deep.filter(item => item.level === chapter.level).sort((a, b) => a.order - b.order);
    const steps = section.map(item => item.id === chapter.id ? 'current' as const
      : states.get(item.id)?.retained ? 'done' as const : 'pending' as const);
    const sectionLabel = moduleIndex === -1 ? 'Раздел уровня' : `Раздел ${moduleIndex + 1} «${modules[moduleIndex].title}»`;
    const relevant = history.get(chapter.id) ?? [];
    const lessonDone = !lesson?.activeSession && !!states.get(chapter.id)?.practiceComplete
      && !chapterPracticeProgress(chapter, relevant.filter(event => (bucharestDay(event.at) ?? '') < today.date), DEEP_VERSION).practiceComplete;
    const minutes = 2 + Math.ceil(chapter.exercises.filter(item => item.mode === 'practice').length / 2);
    const destination = { page: 'learn', id: chapter.id } as const;
    plan.push({ title: `Урок «${chapter.title}»`, minutes, done: lessonDone, destination });

    const exerciseIds = new Set(chapter.exercises.map(item => item.id));
    const mistakes = relevant.filter(event => event.action === 'attempt' && event.exerciseId
      && exerciseIds.has(event.exerciseId) && (event.status === 'incorrect' || event.status === 'spelling')).length;
    const legacy = chapter.legacyLessonIds.map(id => lessons.get(id)).find(item => item !== undefined);
    const ids = new Set(section.map(item => item.id));
    const lifeId = chapterProjection?.lifeId ?? projection.chapters.find(item => item.lifeId && ids.has(item.id))?.lifeId;
    const life = index.life.find(item => item.id === lifeId);
    const academy = index.academy.find(item => item.id === chapterProjection?.academyId);
    if (mistakes >= 3 && legacy) {
      plan.push({
        title: 'Ещё практика по теме', detail: legacy.title, minutes: 5, done: !!snapshot.completed[legacy.id],
        destination: { page: 'lesson', id: legacy.id },
      });
    } else if (life && section.filter(item => states.get(item.id)?.retained).length * 2 >= section.length) {
      const exercises = Object.entries(index.fragmentOwners.exerciseBundles)
        .filter(([, owner]) => owner[0] === 'life' && owner[1] === life.id);
      plan.push({
        title: 'Ситуация раздела', detail: life.title, minutes: 5,
        done: exercises.length > 0 && exercises.every(([id]) => snapshot.attempts[id]?.length),
        destination: { page: 'life', id: life.id },
      });
    } else if (academy && (chapter.level === 'B1' || chapter.level === 'B2')) {
      const exercises = Object.entries(index.fragmentOwners.exerciseBundles)
        .filter(([, owner]) => owner[0] === 'academy' && owner[1] === academy.id);
      const written = Object.entries(index.fragmentOwners.writing).some(([id, owner]) =>
        owner[0] === 'academy' && owner[1] === academy.id && hasWritingDraft(snapshot.writing[id]));
      plan.push({
        title: 'Чтение и письмо', detail: academy.title, minutes: 8,
        done: written && exercises.length > 0 && exercises.every(([id]) => snapshot.attempts[id]?.length),
        destination: { page: 'academy', id: academy.id },
      });
    }

    return {
      context: `${chapter.level} · ${sectionLabel} · глава ${section.findIndex(item => item.id === chapter.id) + 1} из ${section.length}`,
      steps,
      title: chapter.title,
      goal: chapterProjection?.objectives[0]?.label ?? chapterProjection?.summary ?? chapter.summary,
      example: chapterProjection?.examples[0],
      action: lesson?.resume ? 'Продолжить урок' : 'Начать урок',
      destination,
    };
  })() : undefined;

  const done = plan.every(item => item.done) && (!!next || allIndependent);
  const firstLesson = !!next && !lesson?.resume && history.size === 0 && !today.total && reviewDone;

  return {
    date: today.date, dateLabel: dateFormat.format(now), weekdays, streak,
    completed, chapterTotal: index.deep.length,
    next, plan, done, firstLesson,
    minutes: plan.reduce((sum, item) => sum + item.minutes, 0),
    minutesDone: plan.slice(1).reduce((sum, item) => sum + (item.done ? item.minutes : 0), reviewedMinutes),
  };
}

export type TodayData = ReturnType<typeof todayViewData>;
