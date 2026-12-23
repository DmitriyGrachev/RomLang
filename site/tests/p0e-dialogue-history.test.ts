import assert from 'node:assert/strict';
import test from 'node:test';
import {studyDays} from '../app/shell/study-days.ts';
import {dailyStudyActivity} from '../lib/course/daily-study.ts';
import {dialogueCompleted, resumeStep} from '../lib/course/dialogues.ts';
import {envelopeFromEvents, resumeEnvelope} from '../lib/course/learning-state.ts';
import {activeMinutes} from '../lib/course/speaking-route.ts';
import {createLearningSyncV2, type LearningTransportV2} from '../lib/course/client-sync-v2.ts';
import type {LearningCache} from '../lib/course/learning-cache.ts';
import {eventsByIds, exportPage, importEvents} from '../lib/course/learning-io.ts';
import {MemoryLearningStore} from '../lib/course/learning-store.ts';
import {getStateV2, postEventsV2} from '../lib/course/learning-sync-v2.ts';
import {emptySnapshot, reduceEvents, validateEvent, type GradingCatalog} from '../lib/course/record-engine.ts';
import {createLearningSync, v1LearningAdapter} from '../lib/course/sync.ts';
import type {LearningEvent} from '../lib/course/types.ts';
import {courseVersion} from '../lib/course/version.ts';

const catalog: GradingCatalog = {
  exercises: new Map(), lessonIds: new Set(), wordIds: new Set(), missions: new Map(),
  lessonExercises: new Map(), endingCards: new Map(), transferPrompt: () => '',
};
const at = '2025-01-01T10:00:00.000Z';
const later = '2025-01-02T10:00:00.000Z';
const old: LearningEvent = {id: 'old', at, type: 'preference', payload: {minutes: 60, level: 'B1', dailyTarget: 15}};
const talk = {chapterId: 'G.A0.09', dialogueId: 'D.A0.09.2', step: 4, ok: true};
function dialogue(id: string, patch: Record<string, unknown> = {}): LearningEvent {
  return {id, at, type: 'dialogue', payload: {...talk, ...patch}};
}
function check(event: LearningEvent) {
  return validateEvent(event, catalog, emptySnapshot(), 'receipt');
}

test('old snapshots stay identical and preference patches preserve other settings', () => {
  const prior = check(old);
  const preferences = {...old.payload, courseVersion};
  assert.deepEqual(reduceEvents([prior], catalog), {...emptySnapshot(), preferences, events: [prior]});
  assert.equal(Object.hasOwn(emptySnapshot(), 'dialogues'), false);
  assert.throws(() => check({...old, payload: {route: 'full', audio: 'extra'}}));
  assert.throws(() => check({...old, payload: {dailyMinutes: 5, level: ['A1']}}));
  for (const route of ['fast', 'full']) {
    for (const dailyMinutes of [5, 10, 20, 30, 45, 60, 90]) {
      const events = [check({...old, id: 'route', payload: {route}}),
        check({...old, id: 'time', payload: {dailyMinutes}}), prior];
      assert.deepEqual(reduceEvents(events, catalog).preferences, {...preferences, route, dailyMinutes});
    }
  }
  for (const value of [null, true, '10', 'FAST', 15, 5.1, [5], ['fast'], {}]) {
    for (const key of ['dailyMinutes', 'route']) assert.throws(() => check({...old, payload: {[key]: value}}));
  }
});

test('only the 202 agreed dialogue and chapter pairs are accepted', () => {
  const accepted: string[] = [];
  for (const level of ['A0', 'A1', 'A2', 'B1', 'B2', 'C1']) {
    for (let i = 0; i <= 41; i++) {
      const key = level + '.' + String(i).padStart(2, '0');
      for (const n of [1, 2, 3]) {
        const dialogueId = 'D.' + key + '.' + n;
        try {
          check(dialogue('id', {chapterId: 'G.' + key, dialogueId}));
          accepted.push(dialogueId);
        } catch { /* outside the course */ }
      }
    }
  }
  assert.equal(accepted.length, 189);
  for (const [level, count] of [['B1', 35], ['B2', 40]] as const) {
    const ids = accepted.filter(id => id.startsWith('D.' + level));
    assert.equal(ids.length, count);
    assert.ok(ids.every(id => id.endsWith('.1')), 'one conversation per lesson');
  }
  assert.deepEqual(accepted.filter(id => id.startsWith('D.A1') && id.endsWith('.2')).map(id => Number(id.split('.')[2])),
    [1, 2, 3, 4, 5, 6, 10, 11, 15, 16, 17, 18, 19, 20, 21, 22, 23, 25, 26]);
  assert.deepEqual(accepted.filter(id => id.startsWith('D.A2') && id.endsWith('.2')).map(id => Number(id.split('.')[2])),
    [2, 3, 8, 13, 14, 26, 27, 31, 33, 35]);
  for (const name of 'FAMILY HOME COLORS JOBS CHORES FOOD WEATHER CITY HOBBIES BODY CLOTHES ANIMALS HOLIDAYS'.split(' ')) {
    const chapterId = 'T.' + name;
    check(dialogue('topic', {chapterId, dialogueId: 'D.' + chapterId + '.1'}));
    assert.throws(() => check(dialogue('topic', {chapterId, dialogueId: 'D.' + chapterId + '.2'})));
  }
});

test('receipt and import reject malformed self-assessments and extra data', async () => {
  const store = new MemoryLearningStore();
  for (const patch of [
    {chapterId: 'G.A0.10'}, {dialogueId: '__proto__'}, {chapterId: 'T.UNKNOWN', dialogueId: 'D.T.UNKNOWN.1'},
    {dialogueId: [talk.dialogueId]}, {ok: 'false'}, {ok: 1}, {ok: undefined}, {step: 0}, {step: 5},
    {step: 2.5}, {step: '1'}, {step: null}, {step: [1]}, {recording: 'audio'}, {grade: true}, {completedAt: at},
  ]) {
    const bad = dialogue('bad', patch);
    assert.throws(() => check(bad));
    await assert.rejects(importEvents(store, 'test', catalog, [old, bad], later));
  }
  assert.equal((await getStateV2(store, 'test', catalog)).revision, 0);
});

test('late arrivals, retries and ties preserve the latest step per dialogue without awarding credit', () => {
  const latest = check({...dialogue('latest', {step: 1, ok: false}), at: later});
  const other = check(dialogue('other', {dialogueId: 'D.A0.09.1', step: 3}));
  const snapshot = reduceEvents([latest, check(dialogue('older')), other, latest], catalog);
  const {events, dialogues, dialogueActivity, ...rest} = snapshot;
  assert.deepEqual(dialogues, {
    [talk.dialogueId]: {...talk, step: 1, ok: false, at: later, completedAt: at},
    'D.A0.09.1': {...talk, dialogueId: 'D.A0.09.1', step: 3, at},
  });
  assert.equal(events.length, 3);
  assert.equal(Object.keys(dialogueActivity ?? {}).length, 2);
  assert.deepEqual({...rest, events: []}, emptySnapshot());
  assert.equal(reduceEvents([dialogue('first'), dialogue('second', {step: 2})], catalog).dialogues?.[talk.dialogueId].step, 2);
});

function client(initial: LearningEvent[]) {
  const store = new MemoryLearningStore();
  let pending = [...initial];
  const cache: LearningCache = {
    read: async () => ({pending, base: null, conflicts: []}),
    readQueue: async () => ({pending, conflicts: []}),
    readReceipts: async () => [],
    update: async ({remove, add}) => {
      pending = pending.filter(event => !remove?.includes(event.id)).concat(add ?? []);
      return true;
    },
  };
  const transport: LearningTransportV2 = {
    load: async () => ({envelope: (await getStateV2(store, 'test', catalog)).envelope, etag: null}),
    save: (events, baseRevision) => postEventsV2(store, 'test', catalog, {baseRevision, events}, later),
    receipts: ids => eventsByIds(store, 'test', ids),
    exportPage: after => exportPage(store, 'test', {after: after ?? undefined, limit: 2}),
    importBatch: events => importEvents(store, 'test', catalog, events, later),
  };
  return createLearningSyncV2(transport, catalog, () => cache, undefined, () => later);
}

test('v1 recovery, v2 queue, paged export and duplicate import preserve the journal', async () => {
  const history: LearningEvent[] = [];
  const legacy = v1LearningAdapter(createLearningSync({
    load: async () => history,
    save: async events => {history.push(...events); return history},
  }, catalog, {read: () => ({confirmed: [], pending: [old, dialogue('start')]}), write: () => {}}));
  await legacy.initialize();
  const copy = await legacy.exportProgress();
  assert.deepEqual(copy.events, [check(old), check(dialogue('start'))]);
  const sync = client(copy.events);
  await sync.initialize();
  assert.equal(sync.getState().snapshot.dialogues?.[talk.dialogueId].step, 4);
  sync.send('preference', {dailyMinutes: 20});
  sync.send('preference', {route: 'full'});
  sync.send('dialogue', {...talk, step: 2, ok: false});
  await sync.retry();
  const exported = await sync.exportProgress();
  assert.equal(exported.partial, false);
  assert.equal(exported.events.length, 5);
  const target = client([]);
  await target.initialize();
  await target.restore(exported.events);
  await target.restore(exported.events);
  assert.deepEqual((await target.exportProgress()).events, exported.events);
  const {preferences, dialogues} = target.getState().snapshot;
  assert.deepEqual(preferences, {...old.payload, courseVersion, dailyMinutes: 20, route: 'full'});
  assert.deepEqual(dialogues?.[talk.dialogueId], {...talk, at: later, completedAt: at, step: 2, ok: false});
});

function ordered(event: LearningEvent) {
  return {event, key: {at: event.at, createdAt: event.at, id: event.id}};
}

test('completion survives a replay, a late success and an old compact snapshot', () => {
  const repeat = {...dialogue('again', {step: 1}), at: later};
  for (const events of [[dialogue('done'), repeat], [repeat, dialogue('done')]]) {
    const snapshot = reduceEvents(events, catalog);
    assert.equal(dialogueCompleted(snapshot, talk.chapterId), true);
    assert.equal(resumeStep(snapshot, talk.dialogueId), 2);
    assert.equal(snapshot.dialogues?.[talk.dialogueId].completedAt, at);
  }
  const legacy = envelopeFromEvents(catalog, [ordered(dialogue('done'))]);
  delete legacy.state.dialogues![talk.dialogueId].completedAt;
  delete legacy.state.dialogueActivity;
  legacy.derived.daily = {};
  const fold = resumeEnvelope(catalog, legacy);
  assert.equal(dialogueCompleted(fold.snapshot(), talk.chapterId), true);
  fold.append(repeat, ordered(repeat).key);
  assert.equal(dialogueCompleted(fold.snapshot(), talk.chapterId), true);
  assert.equal(studyDays(fold.snapshot(), later.slice(0, 10), fold.envelope()).count, 2);
  assert.equal(dialogueCompleted(reduceEvents([dialogue('failed', {ok: false})], catalog), talk.chapterId), false);
});

test('V2 counts distinct steps per Bucharest day and every timed attempt across resume', () => {
  const start = Date.parse('2025-01-01T21:59:00Z');
  const events = [0, 1, 2, 3, 4, 7].map((minute, i) => ({
    ...dialogue(String(i), {step: Math.min(i + 1, 4), ok: i !== 4}),
    at: new Date(start + minute * 60000).toISOString(),
  }));
  const full = reduceEvents(events, catalog);
  const envelope = envelopeFromEvents(catalog, events.map(ordered));
  const resumed = resumeEnvelope(catalog, envelopeFromEvents(catalog, events.slice(0, 2).map(ordered)));
  for (const event of events.slice(2)) assert.equal(resumed.append(event, ordered(event).key), 'applied');
  assert.deepEqual(resumed.envelope(), envelope);
  const compact = resumed.snapshot();
  assert.equal(envelope.derived.daily['2025-01-02'].dialogues.length, 3);
  assert.equal(studyDays(compact, '2025-01-02', envelope).count, 2);
  for (const minute of [1, 3, 4, 7]) {
    const now = new Date(start + minute * 60000);
    const expected = dailyStudyActivity(full, now);
    assert.equal(expected.streak, 2);
    assert.equal(expected.today.dialogues, Math.min(minute, 3));
    assert.deepEqual(dailyStudyActivity(compact, now, envelope), expected);
    assert.deepEqual(dailyStudyActivity(compact, now), expected);
    assert.equal(activeMinutes(compact, +now), Math.min(minute - 1, 3));
    assert.equal(activeMinutes(full, +now), activeMinutes(compact, +now));
  }
});

test('expired dialogue days retain dates without timestamps even across gaps', () => {
  const events = [1, 3, 14].map(day => ({
    ...dialogue(String(day)), at: new Date(Date.UTC(2025, 0, day)).toISOString(),
  }));
  const fold = resumeEnvelope(catalog, envelopeFromEvents(catalog, events.slice(0, 2).map(ordered)));
  fold.append(events[2], ordered(events[2]).key);
  assert.deepEqual(fold.envelope(), envelopeFromEvents(catalog, events.map(ordered)));
  assert.deepEqual(fold.snapshot().dialogueActivity?.['2025-01-01'], {});
  assert.equal(studyDays(fold.snapshot(), '2025-01-14', fold.envelope()).count, 3);
});

test('a saved dialogue just before the V2 window does not shorten a long streak', () => {
  const events = Array.from({length: 12}, (_, i) => ({
    ...dialogue(String(i), i === 3 ? {dialogueId: 'D.A0.09.1'} : {}),
    at: new Date(Date.UTC(2025, 0, i + 1)).toISOString(),
  }));
  const env = envelopeFromEvents(catalog, events.map(ordered));
  const now = new Date(events.at(-1)!.at);
  const compact = resumeEnvelope(catalog, env).snapshot();
  assert.equal(dailyStudyActivity(compact, now, env).streak, 12);
  assert.equal(studyDays(compact, '2025-01-12', env).count, 12);
});
