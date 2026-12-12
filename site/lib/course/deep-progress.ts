import {DEEP_VERSION} from './deep-grading.ts';
import {checkRole, compareContacts, effectiveAttempts, familiarWait, retentionSchedule} from './retention-schedule.ts';
import type {DeepChapter, DeepExercise, StudyEvidence} from './deep-types.ts';

type ObjectiveChapter = {id: string; objectives: readonly Pick<DeepChapter['objectives'][number], 'id' | 'label'>[]};
type CheckItem = Pick<DeepExercise, 'id' | 'objectiveId' | 'familyId' | 'mode'>;
type CheckChapter = {exercises: readonly CheckItem[]};
type Projection = ReturnType<typeof chapterHistory>;
type Progress = ReturnType<typeof retentionSchedule>;

function chapterHistory(history: readonly StudyEvidence[], chapterId: string, chapter?: Partial<CheckChapter>) {
  const unique = new Map<string, StudyEvidence>();
  const families = new Map(chapter?.exercises?.map(e => [e.id, e.familyId]));
  for (const e of history) {
    if (e.chapterId !== chapterId) continue;
    if (e.action === 'attempt' && e.chapterVersion === DEEP_VERSION) {
      if (e.exerciseId && e.familyId) families.set(e.exerciseId, e.familyId);
    } else if (e.action !== 'help') continue;
    unique.set(e.id, e);
  }
  const contacts = [...unique.values()].sort(compareContacts);
  const {attempts, last} = effectiveAttempts(contacts, families);
  const byGoal = new Map<string, StudyEvidence[]>();
  for (const e of attempts) {
    if (!e.objectiveId) continue;
    const goal = byGoal.get(e.objectiveId) ?? [];
    goal.push(e);
    byGoal.set(e.objectiveId, goal);
  }
  return {contacts, byGoal, last};
}

export function objectiveProgress(chapter: ObjectiveChapter & Partial<CheckChapter>, history: readonly StudyEvidence[]) {
  const {byGoal} = chapterHistory(history, chapter.id, chapter);
  return chapter.objectives.map(o => {
    const all = byGoal.get(o.id) ?? [];
    const {independent, retained, accuracy, eligible} = retentionSchedule(all);
    const assisted = all.some(e => e.assisted && e.status === 'correct');
    return {id: o.id, label: o.label, attempts: all.length, assisted, independent, retained, accuracy, evidence: eligible};
  });
}

type Family = Pick<DeepExercise, 'id' | 'familyId'>;
export function familiarCheckAt(item: Family, history: readonly StudyEvidence[], historical = false) {
  const attempts = history.filter(e => e.chapterVersion === DEEP_VERSION && e.action === 'attempt' && e.familyId === item.familyId);
  if (historical && !attempts.length) return;
  const targets = new Set([item.id]);
  if (!historical) for (const e of attempts) if (e.exerciseId) targets.add(e.exerciseId);
  const hints = history.filter(e => e.action === 'help' && targets.has(e.targetId!) && (!historical || e.chapterVersion === DEEP_VERSION));
  const contacts = [...attempts, ...hints];
  if (contacts.length) return Math.max(...contacts.map(e => Date.parse(e.at))) + familiarWait;
}

/** All live routes use the policy of the *next* submission, including the first
 * visit after an upgrade. Historical projection is only for replay comparisons. */
function objectiveAccess<T extends CheckItem>(
  id: string, projection: Projection, chapter?: {exercises: readonly T[]}, now?: number, historical = false,
) {
  const items = projection.byGoal.get(id) ?? [];
  const progress = retentionSchedule(items, now, historical);
  const exercises = chapter?.exercises.filter(e => e.objectiveId === id) ?? [];
  const availability = (item: T) => {
    const last = projection.last.get(item.familyId);
    const familiarAt = historical ? familiarCheckAt(item, projection.contacts, true)
      : last === undefined ? undefined : last + familiarWait;
    const role = checkRole(item.mode, now ?? Infinity, progress.readyAt, progress.independent,
      familiarAt === undefined || familiarAt <= (now ?? Infinity));
    return {item, familiarAt, role};
  };
  const checks = exercises.filter(e => e.mode !== 'practice').map(availability);
  const byMode = (mode: string) => checks.filter(c => c.item.mode === mode);
  const firstTime = (mode: string) => Math.min(...byMode(mode).map(c => c.familiarAt ?? -Infinity));
  const nominal = progress.review;
  let review = nominal;
  let retentionFallback: Progress['review'];
  if (nominal && chapter) {
    const first = firstTime(nominal.mode);
    review = first === Infinity ? undefined : {...nominal, at: Math.max(nominal.at, first)};
    if (review?.mode === 'control' && first !== -Infinity && progress.readyAt !== undefined) {
      const delayed = firstTime('retention');
      const at = Math.max(progress.readyAt, delayed);
      if (at < review.at && (!historical || delayed === -Infinity)) retentionFallback = {at, mode: 'retention'};
    }
  }
  return {progress, items, checks, availability, review, retentionFallback};
}

export function objectiveReviewSchedules(
  chapter: ObjectiveChapter & CheckChapter, history: readonly StudyEvidence[], now?: number, historical = false,
) {
  const projection = chapterHistory(history, chapter.id, chapter);
  return chapter.objectives.flatMap(({id}) => {
    if (!projection.byGoal.has(id)) return [];
    const {progress, review, retentionFallback} = objectiveAccess(id, projection, chapter, now, historical);
    if (!review) return [];
    return [{
      id, review, retentionFallback,
      failed: progress.eligible.at(-1) === progress.lastFailed && progress.lastFailed !== undefined,
      maintenanceAnchor: progress.maintenanceAnchor,
      evidence: progress.eligible,
      ...(!historical && {nominal: progress.review, retentionDue: progress.readyAt}),
    }];
  });
}

function firstReview(chapterId: string, history: readonly StudyEvidence[], chapter?: CheckChapter, now?: number, historical = false) {
  const projection = chapterHistory(history, chapterId, chapter);
  const scheduled = [...projection.byGoal.keys()].flatMap(id => {
    const {review, retentionFallback} = objectiveAccess(id, projection, chapter, now, historical);
    if (retentionFallback) return [retentionFallback];
    return review ? [review] : [];
  });
  return scheduled.sort((a,b) => a.at - b.at)[0];
}

export function nextStudyReview(chapterId: string, history: readonly StudyEvidence[], chapter?: CheckChapter, now?: number, historical = false) {
  const first = firstReview(chapterId, history, chapter, now, historical);
  return first ? new Date(first.at).toISOString() : undefined;
}

export function studyReviewMode(chapterId: string, history: readonly StudyEvidence[], now = Date.now(), chapter?: CheckChapter, historical = false) {
  const review = firstReview(chapterId, history, chapter, now, historical);
  return review?.mode === 'retention' && review.at > now ? 'practice' : review?.mode ?? 'control';
}

export function retentionReadyAt(chapterId: string, objectiveId: string, history: readonly StudyEvidence[], now?: number, historical = false) {
  return objectiveAccess(objectiveId, chapterHistory(history, chapterId), undefined, now, historical).progress.readyAt;
}

export function retentionAccess(chapter: DeepChapter, item: DeepExercise, history: readonly StudyEvidence[], now: number, explicitHelp = false) {
  const access = objectiveAccess(item.objectiveId, chapterHistory(history, chapter.id, chapter), chapter, now);
  const {familiarAt, role} = access.availability(item);
  const due = access.review?.mode === 'retention' ? access.review.at : access.progress.readyAt;
  const readyAt = due === undefined || item.mode === 'practice' ? due : Math.max(due, familiarAt ?? due);
  const available = item.mode === 'practice' ? readyAt !== undefined && readyAt <= now : !explicitHelp && role === 'evidence';
  return {readyAt, familiarAt, available, role: explicitHelp ? 'training' : role, retained: access.progress.retained};
}

export function retentionSeries(chapter: DeepChapter, history: readonly StudyEvidence[], now = Date.now(), historical = false) {
  const projection = chapterHistory(history, chapter.id, chapter);
  const result: DeepExercise[] = [];
  for (const {id} of chapter.objectives) {
    const {progress, items, checks} = objectiveAccess(id, projection, chapter, now, historical);
    // The historical candidate list included unopened objectives, even in an
    // empty or hint-only journal. It was never permission to submit a check.
    if (!historical && (progress.readyAt === undefined || progress.readyAt > now)) continue;
    const latest = items.findLast(e => e.mode === 'retention' && (e.novel || e.reassessment));
    const needsParallel = latest && (latest.status !== 'correct' || latest.assisted);
    const fresh = checks.filter(c => c.item.mode === 'retention' && c.familiarAt === undefined && (historical || c.role === 'evidence'))
      .map(c => c.item);
    if (fresh.length) {
      result.push((needsParallel && fresh.find(e => e.recovery)) || fresh[0]);
      continue;
    }
    const spaced = checks.filter(c => c.familiarAt !== undefined).sort((a,b) => a.familiarAt! - b.familiarAt!);
    const delayed = spaced.find(c => c.item.mode === 'retention');
    if (!delayed || (!historical && delayed.role !== 'evidence')) continue;
    const control = spaced.find(c => c.item.mode === 'control');
    if (control && control.familiarAt! <= now && delayed.familiarAt! <= now) result.push(control.item);
    result.push(delayed.item);
  }
  return result;
}
