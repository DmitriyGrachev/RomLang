import {exerciseReport, independentMissionId} from './activity.ts';
import {bucharestDay, dailyEventKey, dailyRetentionStart} from './daily-study.ts';
import {createAccumulator, emptySnapshot, type Catalog} from './records.ts';
import type {LearningEvent, Snapshot} from './types.ts';

export type OrderKey = {at: string; createdAt: string; id: string};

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
    reports: {id: string; exerciseId: string; text: string}[];
  };
  revision: number;
  watermark: OrderKey | null;
};

export function toWire<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

function fold(c: Catalog, snapshot: Snapshot, env: Omit<LearningEnvelope, 'state'>) {
  const {derived} = env;
  const accumulator = createAccumulator(c, [], {snapshot, xpItems: env.xpItems}, false);
  const missionDone = new Set(Object.keys(derived.missionDone));
  const daily = new Map(Object.entries(derived.daily).map(([day, categories]) => [
    day, new Map(Object.entries(categories).map(([kind, keys]) => [kind, new Set(keys)])),
  ]));
  const reports = derived.reports;
  let {revision, watermark} = env;

  // Both entry points fold caller-deduplicated events. Initial replay also
  // accepts equal keys in the order supplied.
  function apply(event: LearningEvent, key: OrderKey) {
    accumulator.append(event);
    const missionId = independentMissionId(event);
    if (missionId !== undefined) missionDone.add(missionId);
    const report = exerciseReport(event);
    if (report) reports.push(report);

    const action = dailyEventKey(event);
    const day = action && bucharestDay(event.at);
    if (action && day) {
      const [kind, id] = action;
      let categories = daily.get(day);
      if (!categories) daily.set(day, categories = new Map());
      let keys = categories.get(kind);
      if (!keys) categories.set(kind, keys = new Set());
      keys.add(id);
    }
    revision++;
    watermark = {...key};
  }

  function envelope(): LearningEnvelope {
    const state: Omit<Snapshot, 'events'> & {events?: LearningEvent[]} = {...accumulator.snapshot};
    delete state.events;
    const latestDay = watermark && bucharestDay(watermark.at);
    const firstDay = latestDay && dailyRetentionStart(latestDay, day => daily.has(day));
    const days = [...daily].filter(([day]) => !firstDay || day >= firstDay);
    return toWire({
      state,
      xpItems: [...accumulator.xpItems],
      derived: {
        missionDone: Object.fromEntries([...missionDone].map(id => [id, true])),
        daily: Object.fromEntries(days.map(([day, categories]) => [
          day, Object.fromEntries([...categories].map(([kind, keys]) => [kind, [...keys].sort()])),
        ])),
        reports,
      },
      revision,
      watermark,
    });
  }

  return {apply, envelope, snapshot: () => toWire(accumulator.snapshot), watermark: () => watermark};
}

export function envelopeFromEvents(c: Catalog, ordered: {event: LearningEvent; key: OrderKey}[]): LearningEnvelope {
  const accumulator = fold(c, emptySnapshot(), {
    xpItems: [],
    derived: {missionDone: {}, daily: {}, reports: []},
    revision: 0,
    watermark: null,
  });
  for (const {event, key} of ordered) accumulator.apply(event, key);
  return accumulator.envelope();
}

export function resumeEnvelope(c: Catalog, env: LearningEnvelope): {
  append(event: LearningEvent, key: OrderKey): 'applied' | 'needs-rebuild';
  envelope(): LearningEnvelope;
  snapshot(): Snapshot;
} {
  const {state, ...metadata} = toWire(env);
  const accumulator = fold(c, {...state, events: []}, metadata);
  return {
    append(event, key) {
      const watermark = accumulator.watermark();
      if (watermark && compareOrderKey(key, watermark) <= 0) return 'needs-rebuild';
      accumulator.apply(event, key);
      return 'applied';
    },
    envelope: accumulator.envelope,
    snapshot: accumulator.snapshot,
  };
}
