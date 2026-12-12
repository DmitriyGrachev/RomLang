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

function maintenanceDue(anchor: StudyEvidence, check: StudyEvidence): number | undefined {
  const start = bucharestDay(anchor.at)!;
  const days = (Date.parse(bucharestDay(check.at)!) - Date.parse(start)) / DAY_MS;
  const repeat = MAINTENANCE_STEPS_DAYS[2];
  const offset = MAINTENANCE_STEPS_DAYS.find(step => step > days) ?? (Math.floor(days / repeat) + 1) * repeat;
  const day = shiftCalendarDay(start, offset);
  if (!day) return;
  const zone = zoneOffset.formatToParts(new Date(day)).find(part => part.type === 'timeZoneName')!.value;
  return Date.parse(`${day}T00:00:00${zone.slice(3)}`);
}

/** One objective, deduplicated and ordered by answer time (including late deliveries).
 * Check each answer against the deadline *before* that answer. Never trust a client
 * decision about whether its tab was current when the answer was submitted.
 */
export function retentionSchedule(items: readonly StudyEvidence[], now?: number) {
  const seen = new Map<string, number>();
  const eligible: StudyEvidence[] = [];
  const days = new Set<string>();
  // Only for replay: preserve the old short interval even across a UTC midnight.
  const legacyDays = new Set<number>();
  let baselineDue: number | undefined;
  let readyAt: number | undefined;
  let maintenanceAnchor: StudyEvidence | undefined;
  let lastFailed: StudyEvidence | undefined;
  let lastCorrectFamily: string | undefined;
  let independent = false, retained = false, achieved = false;

  for (const e of items) {
    if (!e.familyId || (e.mode !== 'control' && e.mode !== 'retention')) continue;
    const at = Date.parse(e.at);
    const previous = seen.get(e.familyId);
    seen.set(e.familyId, at);
    if (e.assisted || !['correct', 'incorrect', 'spelling'].includes(e.status ?? '')) continue;
    if (!(previous === undefined && e.novel) && !e.reassessment) continue;

    const legacy = (e.schedulePolicy ?? 1) < 2;
    // A delayed delivery can reveal a more recent exposure than the one the
    // validator knew about when it stamped the spaced reassessment.
    if (!legacy && previous !== undefined && at - previous < FAMILIAR_CHECK_DAYS * DAY_MS) continue;
    const due = legacy ? baselineDue : readyAt;
    if (e.mode === 'retention' && (due === undefined || at < due)) continue;
    eligible.push(e);
    if (e.status !== 'correct') {
      independent = retained = false;
      lastFailed = e;
      lastCorrectFamily = undefined;
      days.clear();
      legacyDays.clear();
      maintenanceAnchor = undefined;
      readyAt = baselineDue === undefined ? undefined : Math.max(baselineDue, at);
      continue;
    }

    // Previous independent demonstrations allow recovery on a fresh parallel task.
    const parallel = lastFailed && e.novel && e.familyId !== lastFailed.familyId;
    if ((lastCorrectFamily && lastCorrectFamily !== e.familyId) || (achieved && parallel)) independent = true;
    if (independent) achieved = true;
    lastCorrectFamily = e.familyId;
    if (e.mode === 'control') {
      baselineDue ??= at + OBJECTIVE_RETENTION_READY_DAYS * DAY_MS;
      // When all families have been seen, the series can start with a control
      // warm-up. It must not move an already due check out of that same series.
      if (!legacy && e.reassessment && readyAt !== undefined && at >= readyAt) continue;
    } else if (independent) {
      retained = true;
      days.add(bucharestDay(at)!);
      if (legacy) legacyDays.add(Math.floor(at / DAY_MS));
      if (days.size === 3) maintenanceAnchor ??= e;
    }
    if (maintenanceAnchor) {
      if (e.mode === 'retention') readyAt = maintenanceDue(maintenanceAnchor, e);
    } else {
      const interval = independent ? objectiveIntervalDays(legacy ? legacyDays.size : days.size) : OBJECTIVE_RETRY_DAYS;
      readyAt = at + interval * DAY_MS;
    }
  }

  const last = eligible.at(-1);
  let review: {at: number; mode: 'control' | 'retention'} | undefined;
  if (!last) {
    const practice = items.find(e => e.mode === 'practice' && !e.assisted && e.status !== 'pending');
    if (practice) review = {at: Date.parse(practice.at) + (practice.status === 'correct' ? DAY_MS : 0), mode: 'control'};
  } else if (last.status !== 'correct') {
    // A recorded failure can be seconds ahead of the local clock. Make its
    // retry immediate without changing any answer timestamps during replay.
    const at = Math.min(Date.parse(last.at), now ?? Infinity);
    const mode = last.mode === 'retention' ? 'retention' : 'control';
    review = {at, mode};
    if (mode === 'retention') readyAt = at;
  } else if (readyAt !== undefined) {
    review = {at: readyAt, mode: 'retention'};
  }
  const recent = eligible.slice(-2);
  const accuracy = recent.length ? recent.filter(e => e.status === 'correct').length / recent.length : 0;
  return {independent, retained, readyAt, eligible, maintenanceAnchor, lastFailed, accuracy, review};
}
