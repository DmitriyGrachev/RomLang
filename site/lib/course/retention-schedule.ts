import {bucharestDay, DAILY_STUDY_TIME_ZONE, shiftCalendarDay} from './daily-event.ts';
import type {StudyEvidence} from './deep-types.ts';
import {
  DAY_MS, FAMILIAR_CHECK_DAYS, MAINTENANCE_STEPS_DAYS, OBJECTIVE_RETENTION_READY_DAYS, OBJECTIVE_RETRY_DAYS,
  objectiveIntervalDays,
} from './review-schedules.ts';

export const SCHEDULE_POLICY = 2;

const zoneOffset = new Intl.DateTimeFormat('en-CA', {
  timeZone: DAILY_STUDY_TIME_ZONE,
  timeZoneName: 'longOffset',
});

export function maintenanceDue(anchor: StudyEvidence, check: StudyEvidence): number | undefined {
  const start = bucharestDay(anchor.at)!;
  const days = (Date.parse(bucharestDay(check.at)!) - Date.parse(start)) / DAY_MS;
  const repeat = MAINTENANCE_STEPS_DAYS[2];
  const offset = MAINTENANCE_STEPS_DAYS.find(step => step > days) ?? (Math.floor(days / repeat) + 1) * repeat;
  const day = shiftCalendarDay(start, offset);
  if (!day) return;
  const zone = zoneOffset.formatToParts(new Date(day)).find(part => part.type === 'timeZoneName')!.value;
  return Date.parse(`${day}T00:00:00${zone.slice(3)}`);
}

export const familiarWait = FAMILIAR_CHECK_DAYS * DAY_MS;

export function compareContacts(a: StudyEvidence, b: StudyEvidence) {
  // A hint and a submission may come from the same clock tick.
  return Date.parse(a.at) - Date.parse(b.at)
    || Number(b.action === 'help') - Number(a.action === 'help')
    || a.id.localeCompare(b.id);
}

/** Project receipts without mutating the journal or regrading an answer. */
export function effectiveAttempts(contacts: readonly StudyEvidence[], families: ReadonlyMap<string, string>) {
  const last = new Map<string, number>();
  const hints = new Map<string, Set<string>>();
  const attempts: StudyEvidence[] = [];
  for (const e of contacts) {
    const family = e.action === 'help' ? families.get(e.targetId!) : e.familyId;
    if (!family) continue;
    const at = Date.parse(e.at);
    const previous = last.get(family);
    const spaced = previous !== undefined && at - previous >= familiarWait;
    if (spaced) hints.delete(family);
    last.set(family, at);
    if (e.action === 'help') {
      const targets = hints.get(family) ?? new Set<string>();
      targets.add(e.targetId!);
      hints.set(family, targets);
      continue;
    }
    if ((e.schedulePolicy ?? 1) < 2) {
      attempts.push(e);
      continue;
    }
    const novel = previous === undefined;
    const assisted = (e.explicitHelp ?? e.assisted) || !!hints.get(family)?.has(e.exerciseId!);
    const reassessment = spaced && e.mode !== 'practice';
    if (novel === e.novel && assisted === e.assisted && reassessment === !!e.reassessment) {
      attempts.push(e);
    } else {
      const projected = {...e, novel, assisted};
      if (reassessment) projected.reassessment = true;
      else delete projected.reassessment;
      attempts.push(projected);
    }
  }
  return {attempts, last};
}

/** The first independent control series can establish a baseline immediately.
 * Once established, neither another control nor a retention task can bypass
 * the deadline. A failed check opens recovery immediately. */
export function checkRole(
  mode: string | undefined, at: number, readyAt: number | undefined, independent: boolean,
  eligible: boolean,
) {
  const due = mode === 'retention' ? readyAt !== undefined && at >= readyAt
    : mode === 'control' && (!independent || readyAt === undefined || at >= readyAt);
  return due && eligible ? 'evidence' : 'training';
}

type ScheduleState = {
  independent: boolean;
  retained: boolean;
  achieved: boolean;
  baselineDue?: number;
  readyAt?: number;
  maintenanceAnchor?: StudyEvidence;
  lastFailed?: StudyEvidence;
  lastCorrectFamily?: string;
  days: Set<string>;
  legacyDays: Set<string>;
};

function applyCheck(state: ScheduleState, e: StudyEvidence, at: number, legacy: boolean) {
  if (e.status !== 'correct') {
    state.independent = state.retained = false;
    state.lastFailed = e;
    state.lastCorrectFamily = undefined;
    state.days.clear();
    state.legacyDays.clear();
    state.maintenanceAnchor = undefined;
    state.readyAt = legacy && e.mode === 'control' ? state.baselineDue
      : state.baselineDue === undefined ? undefined : Math.max(state.baselineDue, at);
    return;
  }

  // Previous independent demonstrations allow recovery on a fresh parallel task.
  const parallel = state.lastFailed && e.novel && e.familyId !== state.lastFailed.familyId;
  if ((state.lastCorrectFamily && state.lastCorrectFamily !== e.familyId) || (state.achieved && parallel)) {
    state.independent = state.achieved = true;
  }
  state.lastCorrectFamily = e.familyId;
  if (e.mode === 'control') {
    state.baselineDue ??= at + OBJECTIVE_RETENTION_READY_DAYS * DAY_MS;
    // A spaced control warm-up must leave the following retention check open.
    if (!legacy && e.reassessment && state.readyAt !== undefined && at >= state.readyAt) return;
  } else if (state.independent) {
    state.retained = true;
    state.days.add(bucharestDay(at)!);
    // Preserve the short interval already earned across a UTC midnight.
    if (legacy) state.legacyDays.add(e.at.slice(0, 10));
    if (state.days.size === 3) state.maintenanceAnchor ??= e;
  }
  if (state.maintenanceAnchor) {
    if (e.mode === 'retention') state.readyAt = maintenanceDue(state.maintenanceAnchor, e);
  } else {
    const count = legacy ? state.legacyDays.size : state.days.size;
    state.readyAt = at + (state.independent ? objectiveIntervalDays(count) : OBJECTIVE_RETRY_DAYS) * DAY_MS;
  }
}

/** One objective in event time. Every credited legacy transition restores its
 * original state. Contacts in between still affect subsequent policy-2 attempts. */
export function retentionSchedule(items: readonly StudyEvidence[], now?: number, historical = false) {
  const legacySeen = new Set<string>();
  const frozen: ScheduleState = {
    independent: false, retained: false, achieved: false, days: new Set(), legacyDays: new Set(),
  };
  let state = frozen;
  const eligible: StudyEvidence[] = [];
  for (const e of items) {
    if (!e.familyId || (e.mode !== 'control' && e.mode !== 'retention')) continue;
    const at = Date.parse(e.at);
    const legacy = (e.schedulePolicy ?? 1) < 2;
    const first = !legacySeen.has(e.familyId);
    if (legacy) legacySeen.add(e.familyId);
    if (e.assisted || !['correct', 'incorrect', 'spelling'].includes(e.status ?? '')) continue;
    if (legacy) {
      if (!(first && e.novel) && !e.reassessment) continue;
      if (e.mode === 'retention' && (frozen.baselineDue === undefined || at < frozen.baselineDue)) continue;
      state = frozen;
    } else {
      if (checkRole(e.mode, at, state.readyAt, state.independent, !!(e.novel || e.reassessment)) !== 'evidence') continue;
      if (state === frozen) state = {...frozen, days: new Set(frozen.days), legacyDays: new Set(frozen.legacyDays)};
    }
    eligible.push(e);
    applyCheck(state, e, at, legacy);
  }

  const {independent, retained, baselineDue, maintenanceAnchor, lastFailed, legacyDays} = state;
  let {readyAt} = state;
  const last = eligible.at(-1);
  let review: {at: number; mode: 'control' | 'retention'} | undefined;
  if (!last) {
    const practice = items.find(e => e.mode === 'practice' && !e.assisted && e.status !== 'pending');
    if (practice) review = {at: Date.parse(practice.at) + (practice.status === 'correct' ? DAY_MS : 0), mode: 'control'};
  } else if (last.status !== 'correct') {
    // A recorded failure can be seconds ahead of the local clock. Make its
    // retry immediate without changing any answer timestamps during replay.
    const at = Math.min(Date.parse(last.at), historical ? Infinity : now ?? Infinity);
    const mode = last.mode === 'retention' ? 'retention' : 'control';
    review = {at, mode};
    if (mode === 'retention') readyAt = at;
  } else if (historical) {
    // Policy 1 had three separate clocks: initial admission, the chapter's
    // short review interval and the queue's calendar maintenance schedule.
    const interval = independent ? objectiveIntervalDays(legacyDays.size) : OBJECTIVE_RETRY_DAYS;
    review = {at: Date.parse(last.at) + interval * DAY_MS, mode: baselineDue === undefined ? 'control' : 'retention'};
  } else if (readyAt !== undefined) {
    review = {at: readyAt, mode: 'retention'};
  }
  const recent = eligible.slice(-2);
  const accuracy = recent.length ? recent.filter(e => e.status === 'correct').length / recent.length : 0;
  return {
    independent, retained, readyAt: historical ? baselineDue : readyAt, eligible, maintenanceAnchor,
    lastFailed, accuracy, review,
  };
}
