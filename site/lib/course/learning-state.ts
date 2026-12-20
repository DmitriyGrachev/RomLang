import {studyDates} from './study-days.ts';
import {exerciseReport, independentMissionId} from './activity.ts';
import {bucharestDay, dailyEventKey, dailyRetentionStart, dialogueActivityKey, shiftCalendarDay, type ActivityKey} from './daily-event.ts';
import {createAccumulator, emptySnapshot, validateEvent, type GradingCatalog} from './record-engine.ts';
import type {LearningEvent, Snapshot} from './types.ts';

export type OrderKey = {at: string; createdAt: string; id: string};
type OrderedEvent = {event: LearningEvent; key: OrderKey};

export function compareOrderKey(a: OrderKey, b: OrderKey): number {
  for (const field of ['at', 'createdAt', 'id'] as const) {
    if (a[field] < b[field]) return -1;
    if (a[field] > b[field]) return 1;
  }
  return 0;
}

export type LearningEnvelope = {
  state: Omit<Snapshot, 'events'>;
  xpItems: string[];
  derived: {
    missionDone: Record<string, true>;
    daily: Record<string, Record<string, string[]>>;
    // Lifetime calendar dates survive card edits and gaps beyond the daily window.
    studyDates?: {dates: string[]; minimum: boolean};
    // Number of consecutive active days ending immediately before the retention window.
    streakBefore: number;
    reports: {id: string; exerciseId: string; text: string}[];
  };
  revision: number;
  watermark: OrderKey | null;
};

export function toWire<T>(value: T): T {
  // Use the actual JSON representation, including nulls for holes in arrays.
  return JSON.parse(JSON.stringify(value));
}

function fold(c: GradingCatalog, snapshot: Snapshot, env: Omit<LearningEnvelope, 'state'>, history?: {lastKey?: OrderKey}) {
  const {derived} = env;
  const {days, minimum} = derived.studyDates
    ? {days: new Set(derived.studyDates.dates), minimum: derived.studyDates.minimum}
    : studyDates(snapshot, history ? undefined : env);
  const missionDone = new Set(Object.keys(derived.missionDone));
  const daily = new Map(Object.entries(derived.daily).map(([day, categories]) => [
    day, new Map(Object.entries(categories).map(([kind, keys]) => [kind, new Set(keys)])),
  ]));
  const reports = derived.reports;
  let {revision, watermark} = env;
  let watermarkDay = watermark ? bucharestDay(watermark.at) : undefined;
  const finalDay = history?.lastKey ? bucharestDay(history.lastKey.at) : watermarkDay;
  let firstDay = finalDay && dailyRetentionStart(finalDay);
  let {streakBefore} = derived;

  function recordActivity(action: ActivityKey | undefined, activityDay: string | undefined) {
    if (!action || !activityDay) return;
    days.add(activityDay);
    if (!firstDay || Date.parse(activityDay) >= Date.parse(firstDay)) {
      const [kind, id] = action;
      let categories = daily.get(activityDay);
      if (!categories) daily.set(activityDay, categories = new Map());
      let keys = categories.get(kind);
      if (!keys) categories.set(kind, keys = new Set());
      keys.add(id);
    }
  }

  // A pre-upgrade snapshot still knows the last answer of each conversation.
  if (!snapshot.dialogueActivity && snapshot.dialogues) {
    for (const item of Object.values(snapshot.dialogues)) {
      const key = dialogueActivityKey(item);
      if (key) recordActivity(['dialogues', key], bucharestDay(item.at));
    }
  }

  const legacyEndings = !snapshot.endingActivity;
  const accumulator = createAccumulator(c, [], {snapshot, xpItems: env.xpItems}, false);
  // Older envelopes can still identify days that the latest card state lost.
  if (legacyEndings) {
    for (const [day, bucket] of Object.entries(derived.daily)) {
      if (bucket.endings?.length) (snapshot.endingActivity ??= {})[day] ??= [];
    }
  }

  function apply(event: LearningEvent, key: OrderKey, day: string | undefined, activityDay: string | undefined) {
    accumulator.append(event);
    const missionId = independentMissionId(event);
    if (missionId !== undefined) missionDone.add(missionId);
    const report = exerciseReport(event);
    if (report) reports.push(report);

    const action = dailyEventKey(event);
    recordActivity(action, activityDay);
    revision++;
    watermark = {...key};
    watermarkDay = day;
  }

  function trim(nextFirst: string) {
    if (firstDay === nextFirst) return;
    const previousBoundary = firstDay && shiftCalendarDay(firstDay, -1);
    let day = shiftCalendarDay(nextFirst, -1);
    let streak = 0;
    while (day && daily.has(day)) {
      streak++;
      day = shiftCalendarDay(day, -1);
    }
    streakBefore = streak + (day && day === previousBoundary ? streakBefore : 0);
    const firstTime = Date.parse(nextFirst);
    for (const retainedDay of daily.keys()) {
      if (Date.parse(retainedDay) < firstTime) {
        daily.delete(retainedDay);
      }
    }
    firstDay = nextFirst;
  }

  function appendStored({event, key}: OrderedEvent) {
    const day = key.at === watermark?.at ? watermarkDay : bucharestDay(key.at);
    apply(event, key, day, event.at === key.at ? day : bucharestDay(event.at));
  }

  function append(event: LearningEvent, key: OrderKey): 'applied' | 'needs-rebuild' {
    if (watermark && compareOrderKey(key, watermark) <= 0) return 'needs-rebuild';
    const day = key.at === watermark?.at ? watermarkDay : bucharestDay(key.at);
    const eventDay = event.at === key.at ? day : bucharestDay(event.at);
    const previousTime = Date.parse(watermarkDay ?? '');
    const eventTime = Date.parse(eventDay ?? '');
    const nextFirst = day && dailyRetentionStart(day);
    if (Date.parse(day ?? '') < previousTime || eventTime < previousTime
      || (nextFirst && eventTime < Date.parse(nextFirst))) return 'needs-rebuild';
    if (nextFirst) trim(nextFirst);
    apply(event, key, day, eventDay);
    return 'applied';
  }

  function envelope(): LearningEnvelope {
    let streak = streakBefore;
    let day = firstDay && shiftCalendarDay(firstDay, -1);
    // Replay can receive dates out of order. Resume already carries the preceding streak.
    while (history && day && days.has(day)) {
      streak++;
      day = shiftCalendarDay(day, -1);
    }
    const state: Omit<Snapshot, 'events'> & {events?: LearningEvent[]} = {...accumulator.snapshot};
    delete state.events;
    return toWire({
      state,
      xpItems: [...accumulator.xpItems],
      derived: {
        missionDone: Object.fromEntries([...missionDone].map(id => [id, true])),
        daily: Object.fromEntries([...daily].map(([day, categories]) => [
          day, Object.fromEntries([...categories].map(([kind, keys]) => [kind, [...keys].sort()])),
        ])),
        studyDates: {dates: [...days].sort(), minimum},
        streakBefore: streak,
        reports,
      },
      revision,
      watermark,
    });
  }

  return {
    append,
    appendStored,
    appendProvisional(event: LearningEvent, key: OrderKey) {
      const latest = watermark ?? key;
      apply(event, latest, watermarkDay ?? bucharestDay(latest.at), bucharestDay(event.at));
    },
    appendForValidation: accumulator.append,
    envelope,
    snapshot: () => toWire(accumulator.snapshot),
    validate: (event: LearningEvent) => validateEvent(event, c, accumulator.snapshot, 'receipt'),
  };
}

// The journal's last key fixes the daily retention window before replay starts.
export function createLearningReplay(c: GradingCatalog, lastKey: OrderKey | undefined) {
  return fold(c, emptySnapshot(), {
    xpItems: [],
    derived: {missionDone: {}, daily: {}, streakBefore: 0, reports: []},
    revision: 0,
    watermark: null,
  }, {lastKey});
}

export function envelopeFromEvents(c: GradingCatalog, ordered: OrderedEvent[]): LearningEnvelope {
  const replay = createLearningReplay(c, ordered.at(-1)?.key);
  ordered.forEach(replay.appendStored);
  return replay.envelope();
}

// The caller retains its accepted IDs across resume. Check a pending event's ID
// before append, then record it only after 'applied'. Rebuild from the deduplicated
// journal on 'needs-rebuild'. The envelope carries no record of discarded IDs.
export function resumeEnvelope(c: GradingCatalog, env: LearningEnvelope): {
  append(event: LearningEvent, key: OrderKey): 'applied' | 'needs-rebuild';
  appendProvisional(event: LearningEvent, key: OrderKey): void;
  envelope(): LearningEnvelope;
  snapshot(): Snapshot;
  validate(event: LearningEvent): LearningEvent;
} {
  const {state, ...metadata} = toWire(env);
  return fold(c, {...state, events: []}, metadata);
}
