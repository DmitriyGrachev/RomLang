import type { TodayProjection } from '../content-client.ts';
import { dailyEventKey, dailyRetentionStart, studyActivityKey, wordActivityKey } from '../daily-event.ts';
import { bucharestDay, dailyStudyActivity, shiftCalendarDay } from '../daily-study.ts';
import { DEEP_VERSION } from '../deep-grading.ts';
import { chapterProgress } from '../deep-progress.ts';
import type { StudyEvidence, StudyLevel } from '../deep-types.ts';
import type { LearningEnvelope } from '../learning-state.ts';
import { completedChapterCount } from '../next-action.ts';
import { listeningHistory } from '../listening-history.ts';
import type { Snapshot } from '../types.ts';
import { productiveWork } from './productive-work.ts';

type ProgressSnapshot = Pick<Snapshot, 'study' | 'attempts' | 'wordAttempts' | 'events'>;
type ActivityProjection = Pick<LearningEnvelope, 'derived' | 'watermark'>;
const levels: readonly StudyLevel[] = ['A0', 'A1', 'A2', 'B1', 'B2'];

function listeningCounts(study: readonly StudyEvidence[]) {
  const bucket = () => ({ submissions: 0, score: 0, total: 0, scored: 0 });
  const groups = () => ({ first: bucket(), repeats: bucket(), assisted: bucket() });
  const totals = groups();
  const scenarios = new Map<string, ReturnType<typeof groups> & {
    chapterId: string;
    scenario: 'main' | 'transfer';
    edition?: number;
  }>();
  for (const {event, assisted} of listeningHistory(study)) {
    const { chapterId, scenario = 'main', score, total } = event;
    const key = chapterId + '|' + scenario + '|' + (event.scriptEdition ?? 1);
    let row = scenarios.get(key);
    if (!row) {
      row = { chapterId, scenario, ...((event.scriptEdition ?? 1) > 1 ? {edition: event.scriptEdition} : {}), ...groups() };
      scenarios.set(key, row);
    }
    // Novelty includes assisted submissions, so track the first independent one separately.
    const group = assisted ? 'assisted' : row.first.submissions ? 'repeats' : 'first';
    for (const counts of [row[group], totals[group]]) {
      counts.submissions++;
      if (score !== undefined && total !== undefined && total > 0 && score >= 0 && score <= total) {
        counts.scored++;
        counts.score += score;
        counts.total += total;
      }
    }
  }
  const submissions = totals.first.submissions + totals.repeats.submissions + totals.assisted.submissions;
  return { submissions, ...totals, scenarios: [...scenarios.values()] };
}

function skillCounts(study: readonly StudyEvidence[], attempts: Snapshot['attempts'], cutoff: number, assistance: ReadonlyMap<string, boolean>) {
  const reading = { answers: 0, correctFirst: 0, first: 0 };
  const listening = listeningCounts(study);
  const writing = { submissions: 0, teacherFeedback: 0, assisted: 0 };
  const speaking = { submissions: 0, recordings: 0, assisted: 0 };
  const firstReading = new Map<string, StudyEvidence>();
  const writingIds = new Set<string>();
  const teacherTargets = new Set<string>();

  for (const event of study) {
    if (event.action === 'attempt' && event.skill === 'reading' && event.exerciseId) {
      reading.answers++;
      const key = event.chapterId + '|' + event.exerciseId;
      const first = firstReading.get(key);
      if (!first || Date.parse(event.at) < Date.parse(first.at)) {
        firstReading.set(key, event);
      }
    } else if (event.action === 'writing') {
      writing.submissions++;
      writing.assisted += Number(event.assisted);
      writingIds.add(event.id);
    } else if (event.action === 'speaking') {
      speaking.submissions++;
      speaking.recordings += Number(!!event.recordingId);
      speaking.assisted += Number(event.assisted);
    } else if (event.action === 'feedback' && event.targetId && event.evaluation?.source === 'teacher-reported') {
      teacherTargets.add(event.targetId);
    }
  }
  for (const first of firstReading.values()) {
    if (first.status !== 'correct' && first.status !== 'incorrect' && first.status !== 'spelling') continue;
    reading.first++;
    reading.correctFirst += Number(first.status === 'correct' && !(assistance.get(first.id) ?? first.assisted));
  }
  for (const exerciseAttempts of Object.values(attempts)) {
    let first: (typeof exerciseAttempts)[number] | undefined;
    for (const attempt of exerciseAttempts) {
      if (attempt.skill !== 'reading' || !(Date.parse(attempt.at) <= cutoff)) continue;
      reading.answers++;
      if (!first || Date.parse(attempt.at) < Date.parse(first.at)) first = attempt;
    }
    if (!first) continue;
    reading.first++;
    reading.correctFirst += Number(first.correct && !first.assisted);
  }
  writing.teacherFeedback = [...teacherTargets].filter(id => writingIds.has(id)).length;
  return { reading, listening, writing, speaking };
}

function activityData(snapshot: ProgressSnapshot, now: Date, projection?: ActivityProjection) {
  const activity = dailyStudyActivity(snapshot, now, projection);
  const today = activity.today.date;
  const days = new Set<string>();
  let forgotten = false;
  function addDay(day: string | undefined) {
    if (day && day <= today) days.add(day);
  }
  function add(at: string) {
    addDay(bucharestDay(at));
  }

  for (const event of snapshot.events) if (dailyEventKey(event)) add(event.at);
  for (const event of snapshot.study) if (studyActivityKey(event)) add(event.at);
  for (const attempts of Object.values(snapshot.attempts)) for (const attempt of attempts) add(attempt.at);
  for (const [id, attempts] of Object.entries(snapshot.wordAttempts)) {
    for (const attempt of attempts) if (wordActivityKey(attempt.wordId || id, attempt.mode)) add(attempt.at);
  }

  const latestDay = projection?.watermark && bucharestDay(projection.watermark.at);
  const boundary = latestDay && dailyRetentionStart(latestDay);
  if (projection) {
    for (const [day, bucket] of Object.entries(projection.derived.daily)) {
      if (Object.values(bucket).some(keys => keys.length > 0)) addDay(day);
    }
    // The old streak and dates still represented in the snapshot may overlap.
    for (let offset = 1; boundary && offset <= projection.derived.streakBefore; offset++) {
      const day = shiftCalendarDay(boundary, -offset);
      if (day && !days.has(day)) forgotten = true;
      addDay(day);
    }
  }

  const weekday = (new Date(today).getUTCDay() + 6) % 7;
  const week = Array.from({ length: 7 }, (_, index) => {
    const date = shiftCalendarDay(today, index - weekday)!;
    return { date, total: activity.week.find(day => day.date === date)?.total };
  });
  return {
    streak: activity.streak,
    week,
    activeDays: days.size,
    // Answers to a card rewritten later survive only in the pruned activity buckets. A day known
    // from the streak alone shows that the summary has forgotten some dates.
    activeDaysAreMinimum: forgotten,
  };
}

export function progressViewData(
  projection: Pick<TodayProjection, 'chapters'>,
  snapshot: ProgressSnapshot,
  now: Date,
  daily?: ActivityProjection,
) {
  const history = snapshot.study.filter(event => Date.parse(event.at) <= now.getTime());
  const byChapter = new Map<string, StudyEvidence[]>();
  for (const event of history) {
    const events = byChapter.get(event.chapterId);
    if (events) events.push(event);
    else byChapter.set(event.chapterId, [event]);
  }

  const assistance = new Map<string, boolean>();
  const goals = { independent: 0, retained: 0, total: 0 };
  const rows = levels.map(id => {
    const chapters = projection.chapters.filter(chapter => chapter.level === id);
    let studying = 0;
    const productive = { done: 0, self: 0, teacher: 0 };
    for (const chapter of chapters) {
      const events = byChapter.get(chapter.id) ?? [];
      const work = productiveWork(events);
      productive.done += Number(work.done);
      productive.self += Number(work.self);
      productive.teacher += Number(work.teacher);
      const {objectives, attempts} = chapterProgress(chapter, events);
      for (const attempt of attempts) {
        if (attempt.skill === 'reading') assistance.set(attempt.id, attempt.assisted);
      }
      goals.total += objectives.length;
      goals.independent += objectives.filter(goal => goal.independent).length;
      goals.retained += objectives.filter(goal => goal.retained).length;
      const retained = objectives.length > 0 && objectives.every(goal => goal.retained);
      // History includes earlier editions, even when every answered task
      // has since been replaced in the current practice series.
      if (!retained && events.some(e => e.chapterVersion === DEEP_VERSION && e.action === 'attempt'
        && e.mode === 'practice' && e.chapterId === chapter.id)) studying++;
    }
    return { id, total: chapters.length, retained: completedChapterCount(chapters, history, now), studying, productive };
  });
  const skills = skillCounts(history, snapshot.attempts, now.getTime(), assistance);
  return { levels: rows, goals, skills, activity: activityData(snapshot, now, daily) };
}

export type ProgressData = ReturnType<typeof progressViewData>;
