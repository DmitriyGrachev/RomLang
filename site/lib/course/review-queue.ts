import {lessonWordSchedules, phraseSchedules} from './phrase-schedules.ts';
import {wordAliases} from './lesson-words.ts';
import {wordIsAssisted} from './word-ui.ts';
import {bucharestDay} from './daily-event.ts';
import {objectiveProgress, objectiveReviewSchedules, retentionAccess, retentionReadyAt, familiarCheckAt, retentionSeries} from './deep-progress.ts';
import {isRetiredExercise} from './learner-path.ts';
import {familiarWait, maintenanceDue} from './retention-schedule.ts';
import {DAY_MS, MAINTENANCE_STEPS_DAYS} from './review-schedules.ts';
import {validateStudyPayload} from './study-validation.ts';
import type {DeepChapter, StudyEvidence} from './deep-types.ts';
import {isReviewableExercise} from './clinic.ts';
import {endingCardMap} from './ending-practice.ts';
import {readPracticeDraft} from './practice-draft.ts';
import type {Snapshot, WordReviewState} from './types.ts';

export type LegacyReviewCatalog = {
  /** Exercises of the earlier course that can be reviewed (the set todayReviewSummary counts). */
  exercises: ReadonlyMap<string, unknown>;
  /** Bank exercises: reviewable only after at least one attempt. */
  bankIds: ReadonlySet<string>;
};

// Queue selection uses full chapters to choose recovery exercises.
export type ReviewCatalog = {
  wordIds: ReadonlySet<string>;
  lessonSchedule?: ReturnType<typeof lessonWordSchedules>;
  studyChapters?: ReadonlyMap<string, DeepChapter>;
  legacy?: LegacyReviewCatalog;
};

/** Seconds a legacy-course exercise adds to a review portion (the Today plan has always counted 30). */
export const legacyEstimateSeconds = 30;

export type ReviewKind = 'word' | 'ending' | 'objective' | 'legacy';
export type ReviewItem = {
  key: string;
  kind: ReviewKind;
  refId: string;
  exerciseId?: string;
  route?: string;
  due: string;
  overdueDays: number;
  estSeconds: number;
  reason: 'due' | 'maintenance' | 'failed-recently';
};
export interface ReviewSource {
  kind: ReviewKind;
  items(snapshot: Snapshot, now: number, catalog: ReviewCatalog, accountScope?: string | null): ReviewItem[];
}

export const maintenanceSteps = MAINTENANCE_STEPS_DAYS;
const dayMs = DAY_MS;

function calendarDays(from: string, to: string): number {
  return (Date.parse(to) - Date.parse(from)) / dayMs;
}

function dueItem(
  kind: ReviewKind, refId: string, due: string, now: number, estSeconds: number,
  reason: ReviewItem['reason'], scheduleKey = refId,
): ReviewItem[] {
  if (!(Date.parse(due) <= now)) return [];
  const overdueDays = calendarDays(bucharestDay(due)!, bucharestDay(now)!);
  return [{key: `${kind}:${scheduleKey}`, kind, refId, due, overdueDays, estSeconds, reason}];
}

function cardReason(state: WordReviewState): ReviewItem['reason'] {
  return state.lastIndependentCheck?.correct === false ? 'failed-recently' : 'due';
}

// An older tap or a failed attempt may have been stored on a synonym ID.
export function relatedWordHelp(snapshot: Snapshot, id: string, mode: 'recognition' | 'recall', now: number) {
  return wordAliases(id).some(other => other !== id && wordIsAssisted(other, mode, new Map(), [],
    snapshot.wordAttempts[other] ?? [], now, snapshot.wordExposures));
}

export function reviewWordIds(items: readonly ReviewItem[]): string[] {
  return [...new Set(items.filter(item => item.kind === 'word').map(item => item.refId))];
}

export const wordSource: ReviewSource = {
  kind: 'word',
  items(snapshot, now, catalog) {
    const phrases = phraseSchedules(snapshot, catalog, now).flatMap(({id, key, mode, state, due, availableAt}) =>
      availableAt && Date.parse(availableAt) > now ? []
        : dueItem('word', id, due, now, mode === 'recall' ? 20 : 10, state ? cardReason(state) : 'due', key));
    const lessons = catalog.lessonSchedule ?? lessonWordSchedules(snapshot, catalog, now);
    const fresh = lessons.items.flatMap(({id, key, due}) => dueItem('word', id, due, now, 10, 'due', key));
    return phrases.concat(fresh, Object.entries(snapshot.wordReviews).flatMap(([key, state]) => {
      if (key.startsWith('phrase.A0.')) return [];
      const separator = key.lastIndexOf(':');
      const id = key.slice(0, separator);
      const mode = key.slice(separator + 1);
      if (separator < 0 || (mode !== 'recognition' && mode !== 'recall')) return [];
      const custom = snapshot.customCards[id];
      if (custom ? custom.deleted : !catalog.wordIds.has(id)) return [];
      return dueItem('word', id, state.due, now, mode === 'recall' ? 20 : 10, cardReason(state), key);
    }));
  },
};

export const endingSource: ReviewSource = {
  kind: 'ending',
  items(snapshot, now) {
    return Object.entries(snapshot.endingReviews).flatMap(([id, state]) =>
      endingCardMap.has(id) ? dueItem('ending', id, state.due, now, 20, cardReason(state)) : [],
    );
  },
};

export const legacySource: ReviewSource = {
  kind: 'legacy',
  items(snapshot, now, catalog) {
    const {legacy} = catalog;
    if (!legacy) return [];
    return Object.entries(snapshot.reviews).flatMap(([id, state]) => {
      if (!legacy.exercises.has(id) || !isReviewableExercise(id, snapshot.attempts, legacy.bankIds)) return [];
      const failed = snapshot.attempts[id]?.at(-1)?.correct === false;
      return dueItem('legacy', id, state.due, now, legacyEstimateSeconds, failed ? 'failed-recently' : 'due');
    });
  },
};

function clampFuture(event: StudyEvidence, now: number) {
  return Date.parse(event.at) > now ? {...event, at: new Date(now).toISOString()} : event;
}

function creditablePractice(
  chapter: DeepChapter, id: string, mode: 'control' | 'retention', history: StudyEvidence[],
  now: number, accountScope: string | null, historical: boolean,
) {
  const route = `${chapter.id}~${mode}~${id}`;
  const draft = historical
    ? {mode, index: 0, ids: (mode === 'retention' ? retentionSeries(chapter, history, now, true)
      : chapter.exercises.filter(item => item.mode === 'control')).filter(e => e.objectiveId === id).map(e => e.id),
      receipt: '', answer: ''}
    : readPracticeDraft(accountScope, route, chapter, mode, history, id, now);
  const exerciseId = draft.ids[draft.index];
  const simulated = [...history];
  const chapters = new Map([[chapter.id, chapter]]);
  const at = new Date(now).toISOString();
  for (let index = draft.index; index < draft.ids.length; index++) {
    const item = chapter.exercises.find(item => item.id === draft.ids[index])!;
    if (!historical && isRetiredExercise(item.id)) continue;
    const resumed = index === draft.index;
    if (resumed && history.some(e => e.id === draft.receipt && e.exerciseId === item.id && e.answer === draft.answer)) continue;
    if (historical && draft.mode === 'retention') {
      const ready = retentionReadyAt(chapter, id, simulated, now, true);
      if (ready === undefined || now < Math.max(ready, familiarCheckAt(item, simulated, true) ?? 0)) continue;
    }
    // A saved assisted answer has its own resume action. The queued route
    // also offers a blank independent attempt without revealing that answer.
    if (!historical && retentionAccess(chapter, item, simulated, now).role !== 'evidence') continue;
    const answer = item.answers[0];
    if (!answer?.trim()) continue;
    // A warm-up can affect credit for the next task.
    // The old validator considered all received contacts, even ahead of its clock.
    const prior = historical ? simulated.map(e => clampFuture(e, now)) : simulated;
    const payload = validateStudyPayload({
      chapterId: chapter.id, action: 'attempt', exerciseId: item.id, answer,
      assisted: false,
    }, chapters, prior, at, () => undefined);
    const attempt = {...payload, id: `~queue:${index}`, at} as StudyEvidence;
    // Predict the historical route under the same rules as the journal.
    // Only the simulation is affected. Real submissions use the current policy.
    if (historical) {
      // 9fd259e required a prior answer, not just a hint, for reassessment.
      const checks = prior.filter(e => e.chapterVersion === attempt.chapterVersion &&
        e.action === 'attempt' && e.familyId === item.familyId);
      const hints = prior.filter(e => e.action === 'help' && e.targetId === item.id);
      const exposures = [...checks, ...hints.filter(e => e.chapterVersion === attempt.chapterVersion)];
      const spaced = checks.length > 0 && exposures.every(e => now - Date.parse(e.at) >= familiarWait);
      delete attempt.schedulePolicy;
      delete attempt.explicitHelp;
      attempt.novel = !checks.length;
      attempt.assisted = !spaced && hints.length > 0;
      if (spaced) attempt.reassessment = true;
      else delete attempt.reassessment;
    }
    simulated.push(attempt);
    if (item.mode === mode && attempt.status === 'correct'
      && objectiveProgress(chapter, simulated).find(goal => goal.id === id)?.evidence.some(e => e.id === attempt.id)) {
      return {route, exerciseId};
    }
  }
}

type ScheduleChapter = Parameters<typeof objectiveReviewSchedules>[0];
type ScheduledCheck = {
  mode: 'control' | 'retention';
  due: string;
  availableAt?: string;
  reason: ReviewItem['reason'];
};

export function objectiveQueueSchedules<T extends ScheduleChapter>(
  chapters: ReadonlyMap<string, T>, study: readonly StudyEvidence[], now: number, historical = false,
) {
  const historyByChapter = new Map<string, StudyEvidence[]>();
  for (const event of study) {
    if (event.action !== 'attempt' && event.action !== 'help') continue;
    const history = historyByChapter.get(event.chapterId);
    if (history) history.push(event);
    else historyByChapter.set(event.chapterId, [event]);
  }
  return [...historyByChapter].flatMap(([chapterId, history]) => {
    const chapter = chapters.get(chapterId);
    if (!chapter) return [];
    // Only the old queue clamped all timestamps. Policy 2 needs the real
    // check times for interval eligibility, even with a skewed clock.
    const scheduledHistory = history.map(event => historical || event.mode === 'practice' ? clampFuture(event, now) : event);
    const goals = objectiveReviewSchedules(chapter, scheduledHistory, now, historical).map((schedule) => {
      const {id, review, retentionFallback, failed, maintenanceAnchor, evidence} = schedule;
      const checks: ScheduledCheck[] = [];
      if (maintenanceAnchor) {
        // Family cooldowns affect availability, never the number of overdue days.
        const last = evidence.findLast(e => e.mode === 'retention')!;
        const due = maintenanceDue(maintenanceAnchor, last);
        if (due !== undefined) checks.push({mode: 'retention', due: new Date(due).toISOString(), reason: 'maintenance'});
      } else {
        const reason = failed ? 'failed-recently' : 'due';
        for (const check of [retentionFallback, review]) {
          if (!check) continue;
          const nominal = check === retentionFallback ? schedule.retentionDue : schedule.nominal?.at;
          checks.push({mode: check.mode, due: new Date(nominal ?? check.at).toISOString(), reason});
        }
      }
      if (!historical) for (const check of checks) {
        const access = check.mode === review.mode ? review : retentionFallback;
        if (access && access.at > Date.parse(check.due)) check.availableAt = new Date(access.at).toISOString();
      }
      // One mandatory item per objective. A control accompanying an open
      // delayed check is an alternative on the same clock, never a second debt.
      if (schedule.controlAlternative && checks.length) checks.push({...checks[0], mode: 'control'});
      return {id, checks, lastCheck: evidence.at(-1)?.at};
    });
    return [{chapter, history, goals}];
  });
}

function objectiveItems(historical: boolean): ReviewSource['items'] {
  return (snapshot, now, catalog, accountScope = null) => {
    if (!catalog.studyChapters) return [];
    return objectiveQueueSchedules(catalog.studyChapters, snapshot.study, now, historical).flatMap(({chapter, history, goals}) =>
      goals.flatMap(({id, checks}) => {
        for (const {mode, due, reason, availableAt} of checks) {
          if (availableAt && Date.parse(availableAt) > now) continue;
          const items = dueItem('objective', id, due, now, 60, reason);
          if (!items.length) continue;
          const selection = creditablePractice(chapter, id, mode, history, now, accountScope, historical);
          if (selection) return items.map(item => ({...item, ...selection}));
        }
        return [];
      }),
    );
  };
}

export const objectiveSource: ReviewSource = {kind: 'objective', items: objectiveItems(false)};
export const historicalObjectiveSource: ReviewSource = {kind: 'objective', items: objectiveItems(true)};

function comparePriority(a: ReviewItem, b: ReviewItem): number {
  return Number(b.reason === 'failed-recently') - Number(a.reason === 'failed-recently')
    || b.overdueDays - a.overdueDays;
}

function compareDuration(a: ReviewItem, b: ReviewItem): number {
  return a.estSeconds - b.estSeconds || a.key.localeCompare(b.key);
}

export function buildDailyQueue(
  sources: ReviewSource[], snapshot: Snapshot, catalog: ReviewCatalog, now: number, budgetMinutes: number, accountScope?: string | null,
): {items: ReviewItem[]; totalDue: number; minutes: number} {
  const items = sources.flatMap(source => source.items(snapshot, now, catalog, accountScope));
  return selectDailyQueue(items, now, budgetMinutes);
}

export function selectDailyQueue(dueItems: readonly ReviewItem[], now: number, budgetMinutes: number) {
  const byKind = new Map<ReviewKind, ReviewItem[]>();
  let totalDue = 0;
  for (const item of dueItems) {
    if (!(Date.parse(item.due) <= now)) continue;
    const group = byKind.get(item.kind);
    if (group) group.push(item);
    else byKind.set(item.kind, [item]);
    totalDue++;
  }
  // The top-ranked item is at the end so each removal is constant time.
  for (const group of byKind.values()) {
    group.sort((a, b) => comparePriority(b, a) || compareDuration(b, a));
  }

  const items: ReviewItem[] = [];
  let seconds = 0;
  let run = 0;
  while (items.length < totalDue) {
    const previousKind = items.at(-1)?.kind;
    let next: ReviewItem | undefined;
    for (const [kind, group] of byKind) {
      if (kind === previousKind && run === 5) continue;
      const candidate = group.at(-1);
      if (!candidate) continue;
      const rank = next && (comparePriority(candidate, next)
        || Number(candidate.kind === previousKind) - Number(next.kind === previousKind)
        || compareDuration(candidate, next));
      if (rank === undefined || rank < 0) next = candidate;
    }
    if (!next || (items.length && seconds + next.estSeconds > budgetMinutes * 60)) break;
    byKind.get(next.kind)!.pop();
    run = next.kind === previousKind ? run + 1 : 1;
    seconds += next.estSeconds;
    items.push(next);
  }
  return {items, totalDue, minutes: seconds / 60};
}
