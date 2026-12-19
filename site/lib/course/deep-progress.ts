import {isRetiredExercise} from './learner-path.ts';
import {DEEP_VERSION} from './deep-grading.ts';
import {checkReadyAt, compareContacts, effectiveAttempts, familiarWait, firstFamilyReady, retentionSchedule} from './retention-schedule.ts';
import type {DeepChapter, DeepExercise, StudyEvidence} from './deep-types.ts';

type ObjectiveChapter = {id: string; objectives: readonly Pick<DeepChapter['objectives'][number], 'id' | 'label'>[]};
type CheckItem = Pick<DeepExercise, 'id' | 'objectiveId' | 'familyId' | 'mode' | 'sinceSchedulePolicy'>;
type CheckChapter = {exercises: readonly CheckItem[]};
type Projection = ReturnType<typeof chapterHistory>;
type Progress = ReturnType<typeof retentionSchedule>;

function chapterHistory(history: readonly StudyEvidence[], chapterId: string, chapter?: Partial<CheckChapter>) {
  const unique = new Map<string, StudyEvidence>();
  const families = new Map(chapter?.exercises?.map(e => [e.id, e.familyId]));
  const delayed = new Map<string, string[]>();
  const editions = new Map<string, CheckItem[]>();
  for (const item of chapter?.exercises ?? []) {
    if (item.mode !== 'retention') continue;
    const pool = editions.get(item.objectiveId) ?? [];
    pool.push(item);
    editions.set(item.objectiveId, pool);
    if (isRetiredExercise(item.id)) continue;
    const goal = delayed.get(item.objectiveId) ?? [];
    goal.push(item.familyId);
    delayed.set(item.objectiveId, goal);
  }
  for (const e of history) {
    if (e.chapterId !== chapterId) continue;
    if (e.action !== 'help' && e.action !== 'attempt') continue;
    unique.set(e.id, e);
  }
  const contacts = [...unique.values()].sort(compareContacts);
  // Recover the family of an old hint even if its target has since been retired.
  for (const e of contacts) {
    if (e.exerciseId && e.familyId && !families.has(e.exerciseId)) families.set(e.exerciseId, e.familyId);
  }
  const {attempts, last, delayedAt} = effectiveAttempts(contacts, families, editions);
  const byGoal = new Map<string, StudyEvidence[]>();
  for (const e of attempts) {
    if (!e.objectiveId) continue;
    const goal = byGoal.get(e.objectiveId) ?? [];
    goal.push(e);
    byGoal.set(e.objectiveId, goal);
  }
  return {contacts, attempts, byGoal, last, delayed, delayedAt};
}

export function objectiveProgress(chapter: ObjectiveChapter & Partial<CheckChapter>, history: readonly StudyEvidence[]) {
  return chapterProgress(chapter, history).objectives;
}

export function chapterProgress(chapter: ObjectiveChapter & Partial<CheckChapter>, history: readonly StudyEvidence[]) {
  const {attempts, byGoal, delayedAt} = chapterHistory(history, chapter.id, chapter);
  const objectives = chapter.objectives.map(o => {
    const all = byGoal.get(o.id) ?? [];
    const {independent, retained, accuracy, eligible} = retentionSchedule(all, undefined, false, delayedAt);
    const assisted = all.some(e => e.assisted && e.status === 'correct');
    return {id: o.id, label: o.label, attempts: all.length, assisted, independent, retained, accuracy, evidence: eligible};
  });
  return {attempts, objectives};
}

type Family = Pick<DeepExercise, 'id' | 'familyId'>;
export function familiarCheckAt(item: Family, history: readonly StudyEvidence[], historical = false) {
  const attempts = history.filter(e => e.action === 'attempt' && (historical
    ? e.chapterVersion === DEEP_VERSION && e.familyId === item.familyId
    : e.familyId === item.familyId || e.exerciseId === item.id));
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
  const progress = retentionSchedule(items, now, historical, projection.delayedAt);
  const firstDelayed = firstFamilyReady(projection.delayed.get(id), projection.last);
  const exercises = chapter?.exercises.filter(e => e.objectiveId === id && (historical || !isRetiredExercise(e.id))) ?? [];
  const availability = (item: T) => {
    const last = projection.last.get(item.familyId);
    const familiarAt = historical ? familiarCheckAt(item, projection.contacts, true)
      : last === undefined ? undefined : last + familiarWait;
    const readyAt = checkReadyAt(item.mode, progress.eligible.at(-1), progress.independent,
      progress.readyAt, firstDelayed, item.mode === 'practice' ? undefined : familiarAt);
    const role = (historical || !isRetiredExercise(item.id)) && item.mode !== 'practice' && readyAt !== undefined && readyAt <= (now ?? Infinity)
      ? 'evidence' as const : 'training' as const;
    return {item, familiarAt, readyAt, role};
  };
  const checks = exercises.filter(e => e.mode !== 'practice').map(availability);
  const byMode = (mode: string) => checks.filter(c => c.item.mode === mode);
  const firstTime = (mode: string) => Math.min(...byMode(mode).map(c => c.familiarAt ?? -Infinity));
  const nominal = progress.review;
  let review = nominal;
  let retentionFallback: Progress['review'];
  if (nominal && chapter) {
    const first = !historical && nominal.mode === 'retention' ? firstDelayed : firstTime(nominal.mode);
    review = first === Infinity ? undefined : {...nominal, at: Math.max(nominal.at, first)};
    if (review?.mode === 'control' && first !== -Infinity && progress.readyAt !== undefined) {
      const delayed = firstTime('retention');
      const at = Math.max(progress.readyAt, delayed);
      if (at < review.at && (!historical || delayed === -Infinity)) retentionFallback = {at, mode: 'retention'};
    }
  }
  const delayedReadyAt = historical || progress.readyAt === undefined
    ? progress.readyAt : Math.max(progress.readyAt, firstDelayed);
  return {progress, items, checks, availability, review, retentionFallback, delayedReadyAt};
}

export function objectiveReviewSchedules(
  chapter: ObjectiveChapter & CheckChapter, history: readonly StudyEvidence[], now?: number, historical = false,
) {
  const projection = chapterHistory(history, chapter.id, chapter);
  return chapter.objectives.flatMap(({id}) => {
    if (!projection.byGoal.has(id)) return [];
    const {progress, review, retentionFallback, checks} = objectiveAccess(id, projection, chapter, now, historical);
    if (!review) return [];
    const controlAlternative = review.mode === 'retention' && checks.some(check =>
      check.item.mode === 'control' && check.role === 'evidence');
    return [{
      id, review, retentionFallback,
      failed: progress.eligible.at(-1) === progress.lastFailed && progress.lastFailed !== undefined,
      maintenanceAnchor: progress.maintenanceAnchor,
      evidence: progress.eligible,
      ...(!historical && {nominal: progress.review, retentionDue: progress.readyAt, controlAlternative}),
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

export function retentionReadyAt(chapter: CheckChapter & {id: string}, objectiveId: string, history: readonly StudyEvidence[], now?: number, historical = false) {
  return objectiveAccess(objectiveId, chapterHistory(history, chapter.id, chapter), chapter, now, historical).delayedReadyAt;
}

export function retentionAccess(chapter: DeepChapter, item: DeepExercise, history: readonly StudyEvidence[], now: number, explicitHelp = false) {
  const access = objectiveAccess(item.objectiveId, chapterHistory(history, chapter.id, chapter), chapter, now);
  const {familiarAt, readyAt, role} = access.availability(item);
  const available = !isRetiredExercise(item.id) && (item.mode === 'practice' ? readyAt !== undefined && readyAt <= now : !explicitHelp && role === 'evidence');
  return {readyAt, familiarAt, available, role: explicitHelp ? 'training' : role, retained: access.progress.retained};
}

// The journal records attempts and opened help, not passive page views.
function lastExampleContacts(contacts: StudyEvidence[]) {
  const last = new Map<string, number>();
  contacts.forEach((event, index) => {
    const id = event.action === 'help' ? event.targetId : event.exerciseId;
    if (id) last.set(id, index);
  });
  return last;
}

// Keep each family's slots and priority. Only swap the examples in those slots.
function rotateExamples(items: DeepExercise[], last: ReadonlyMap<string, number>) {
  const groups = new Map<string, DeepExercise[]>();
  const key = (item: DeepExercise) => item.mode + ':' + item.familyId;
  for (const item of items) {
    const group = groups.get(key(item)) ?? [];
    group.push(item);
    groups.set(key(item), group);
  }
  for (const group of groups.values()) {
    group.sort((a, b) => (last.get(a.id) ?? -1) - (last.get(b.id) ?? -1));
  }
  return items.map(item => groups.get(key(item))!.shift()!);
}

export function controlSeries(chapter: DeepChapter, history: readonly StudyEvidence[], now = Date.now()) {
  const projection = chapterHistory(history, chapter.id, chapter);
  const ranks = new Map<string, number>();
  for (const {id} of chapter.objectives) {
    const {checks} = objectiveAccess(id, projection, chapter, now);
    for (const {item, role, familiarAt} of checks) {
      ranks.set(item.id, role !== 'evidence' ? 2 : familiarAt === undefined ? 0 : 1);
    }
  }
  const controls = chapter.exercises.filter(item => item.mode === 'control' && !isRetiredExercise(item.id)).sort((a,b) => ranks.get(a.id)! - ranks.get(b.id)!);
  return rotateExamples(controls, lastExampleContacts(projection.contacts));
}

export function retentionSeries(chapter: DeepChapter, history: readonly StudyEvidence[], now = Date.now(), historical = false) {
  const projection = chapterHistory(history, chapter.id, chapter);
  const last = historical ? undefined : lastExampleContacts(projection.contacts);
  const candidates = last ? {
    exercises: rotateExamples(chapter.exercises.filter(item => item.mode !== 'practice' && !isRetiredExercise(item.id)), last),
  } : chapter;
  const result: DeepExercise[] = [];
  for (const {id} of chapter.objectives) {
    const {progress, items, checks} = objectiveAccess(id, projection, candidates, now, historical);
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
    const next = spaced.find(c => c.item.mode === 'retention');
    // Prefer an unseen example only when it is due no later than the check that would come
    // next anyway, so the preference never postpones a reassessment. It stays familiar.
    const unseen = last && next && spaced.find(c =>
      c.item.mode === 'retention' && c.role === 'evidence' && !last.has(c.item.id)
      && c.familiarAt! <= Math.max(now, next.familiarAt!));
    const delayed = unseen || next;
    if (!delayed || (!historical && delayed.role !== 'evidence')) continue;
    const control = spaced.find(c => c.item.mode === 'control');
    if (control && control.familiarAt! <= now && delayed.familiarAt! <= now) result.push(control.item);
    result.push(delayed.item);
  }
  return result;
}
