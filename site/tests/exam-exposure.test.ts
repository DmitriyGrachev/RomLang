import assert from 'node:assert/strict';
import {register} from 'node:module';
import test from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import type {Learning} from '../app/components/useLearning';
import {examScores, examWritingCriteria, writtenReserveStatus} from '../lib/course/exam-engine.ts';
import {examPapers, examPaperRegistry, examProfile, examProfileRegistry, fullExamPapers} from '../lib/course/exams.ts';
import {MemoryLearningStore} from '../lib/course/learning-store.ts';
import {getStateV2, postEventsV2} from '../lib/course/learning-sync-v2.ts';
import {createAccumulator, validateEvent, reduceEvents} from '../lib/course/record-engine.ts';
import {withGradingData} from '../lib/course/records.ts';
import type {LearningEvent} from '../lib/course/types.ts';
import {contactSync} from './fixtures/contact-sync.ts';
import {CLOCK_RETRY, MAX_CLOCK_SKEW} from '../lib/course/learning-event.ts';
import {validateIncomingEvent} from '../lib/course/learning-errors.ts';

const catalog = withGradingData({
  examPapers: examPaperRegistry, examProfile, examProfiles: examProfileRegistry,
  exercises: new Map(), lessonIds: new Set<string>(), wordIds: new Set<string>(),
  missions: new Map(), lessonExercises: new Map(),
});
const start = Date.UTC(2026, 0, 1, 10);
const iso = (ms: number) => new Date(ms).toISOString();
const now = iso(Date.UTC(2026, 2, 1, 10));
const first = 'timed-1';
const second = 'timed-2';

function device() {
  const acc = createAccumulator(catalog);
  function send(sessionId: string, ms: number, payload: LearningEvent['payload']) {
    const id = sessionId + '-' + acc.snapshot.events.length;
    acc.append(validateEvent({type:'exam', id, at:iso(ms), payload:{sessionId, ...payload}}, catalog, acc.snapshot));
  }
  return {send, events:acc.snapshot.events};
}

function timedPair() {
  const {send, events} = device();
  for (const i of [1, 2]) {
    const paper = examPapers[i];
    const sessionId = 'timed-' + i;
    let ms = Date.UTC(2026, 0, i, 10);
    send(sessionId, ms, {action:'start', mode:'timed', paperId:paper.id, paperVersion:paper.version});
    if (i === 1) ms += 20_000;
    for (const part of ['reading','language','writing'] as const) {
      const items = part === 'writing' ? paper.writing : paper[part].flatMap(b => b.items);
      for (const item of items) {
        ms += part === 'writing' ? 910_000 : 10_000;
        send(sessionId, ms, {action:'answer', itemId:item.id, answer:'model' in item ? item.model : item.answers[0]});
      }
      send(sessionId, ms += 10_000, {action:'submit-part', part});
    }
    const scores = Object.fromEntries(paper.writing.flatMap(t => examWritingCriteria.map(c => [t.id+'.'+c.key, 2])));
    send(sessionId, ms + 10_000, {action:'review', part:'writing', source:'teacher-reported', scores});
  }
  return events;
}

const timed = timedPair();
const submitted = Date.parse(timed.find(e => e.payload.action === 'submit-part' && e.payload.part === 'writing')!.at);

function other(ms: number, action?: 'help'|'reveal', at = ms + 10_000, paper = examPapers[1]) {
  const {send, events} = device();
  send('learn', ms, {action:'start', paperId:paper.id, paperVersion:paper.version, mode:'learning'});
  if (action === 'reveal') {
    for (const part of ['reading','language','writing']) send('learn', ++ms, {action:'submit-part', part});
  }
  if (action) send('learn', at, {action});
  return events;
}

async function synced(...batches: LearningEvent[][]) {
  const store = new MemoryLearningStore();
  let baseRevision = 0;
  for (const batch of batches) {
    for (let i = 0; i < batch.length; i += 75) {
      const events = batch.slice(i, i + 75);
      const reply = await postEventsV2(store, 'user', catalog, {baseRevision, events}, now);
      baseRevision = reply.revision;
    }
  }
  const {envelope} = await getStateV2(store, 'user', catalog);
  const exams = envelope.state.exams;
  const status = writtenReserveStatus(Object.values(exams), examPapers, examProfile, start + 60_000);
  return {exams, ...status};
}

test('parallel and late openings exclude timed-1 in either receipt order without editing the work', async () => {
  const clean = await synced(timed);
  assert.equal(clean.met, true);
  for (const learn of [
    other(start + 10_000, 'help'),
    other(start - 3_590_000, 'help'),
    other(start - 3_590_000, undefined, undefined, fullExamPapers[1]),
  ]) {
    for (const batches of [[learn,timed], [timed,learn]]) {
      const status = await synced(...batches);
      assert.equal(status.met, false);
      assert.deepEqual(status.eligible.map(s => s.id), [second]);
      assert.equal(status.first.has(first), Date.parse(learn[0].at) > start);
      assert.equal(status.independent.has(first), false);
      const s = status.exams[first];
      assert.equal(examScores(s).total, 56);
      assert.deepEqual(s.results, clean.exams[first].results);
      assert.deepEqual(s.reviews, clean.exams[first].reviews);
      assert.equal(s.assisted, false);
      if (batches[0] === timed) assert.equal(s.novel, true);
    }
    const pending = await synced(timed.slice(0, 1), learn);
    assert.deepEqual(pending.pending, []);
    assert.equal(pending.independent.has(first), false);
  }
});

test('the first reveal on a finished repeat counts through submission, including a tie, never after', async () => {
  for (const delta of [-1, 0, 1]) {
    const learn = other(start + 10_000, 'reveal', submitted + delta);
    learn.push({...learn.at(-1)!, id:'again', at:iso(submitted + 1000)});
    for (const batches of [[learn,timed], [timed,learn]]) {
      const status = await synced(...batches);
      assert.equal(status.met, delta > 0);
      assert.equal(status.first.has(first), true);
      assert.equal(status.independent.has(first), delta > 0);
      assert.equal(status.exams.learn.assisted, false);
      assert.equal(status.exams.learn.firstRevealAt, iso(submitted + delta));
    }
  }
  for (const action of ['help', 'reveal']) {
    const early = {...timed[1], at:iso(start - 1), payload:{action, sessionId:first}};
    await assert.rejects(synced([timed[0], early]), /раньше начала пробника/);
    await assert.rejects(synced([early]), /Сначала начни/);
  }
});

test('tied starts use the event ID regardless of arrival order and never upgrade a negative receipt', async () => {
  for (const id of ['a','z']) {
    const learn = other(start);
    learn[0].id = id;
    for (const batches of [[learn,timed], [timed,learn]]) {
      const status = await synced(...batches);
      assert.equal(status.met, id === 'z');
      assert.equal(status.first.has(first), id === 'z');
    }
  }
  const familiar = structuredClone(timed);
  familiar[0].payload.novel = false;
  const known = await synced(familiar);
  assert.equal(known.met, false);
  assert.match(known.captions.get(first)!, /знакомый вариант/);
});

test('legacy replay preserves the old indicator, stored paper and grade, live ingestion stamps the current policy', async () => {
  const events = structuredClone([...timed, ...other(start + 10_000, 'help')]);
  for (const event of events) delete event.payload.exposurePolicy;
  const reading = events.find(e => e.payload.action === 'submit-part')!;
  (reading.payload.result as {score:number}).score = 18;
  (events[0].payload.paper as {title:string}).title = 'Stored title';
  const replay = createAccumulator(catalog);
  for (const e of events) replay.append(validateEvent(e, catalog, replay.snapshot, true));
  const exams = replay.snapshot.exams;
  assert.deepEqual(exams, reduceEvents(events, catalog).exams);
  assert.equal(exams[first].exposurePolicy, undefined);
  assert.equal(exams[first].paper.title, 'Stored title');
  assert.equal(examScores(exams[first]).total, 54);
  assert.equal(writtenReserveStatus(Object.values(exams), examPapers, examProfile).met, true);
  const reveal: LearningEvent = {type:'exam', id:'open-result', at:now, payload:{action:'reveal', sessionId:first}};
  replay.append(validateEvent(reveal, catalog, replay.snapshot));
  assert.equal(writtenReserveStatus(Object.values(exams), examPapers, examProfile).met, true);
  const live = await synced(events);
  assert.equal(live.exams[first].exposurePolicy, 2);
  assert.equal(examScores(live.exams[first]).total, 56);
  assert.equal(live.met, false);
});

test('legacy pending work switches on new exposure and remains excluded at submission', () => {
  const events = structuredClone([timed[0], ...other(start + 10_000, 'help')]);
  for (const e of events) delete e.payload.exposurePolicy;
  const acc = createAccumulator(catalog, events);
  const status = () => writtenReserveStatus(Object.values(acc.snapshot.exams), examPapers, examProfile, start + 30_000);
  assert.deepEqual(status().pending.map(s => s.id), [first]);
  const more = {...events[2], id:'more', at:iso(start + 30_000)};
  acc.append(validateEvent(more, catalog, acc.snapshot));
  assert.deepEqual(status().pending, []);
  for (const e of timed.slice(1)) acc.append(validateEvent(e, catalog, acc.snapshot));
  assert.equal(status().met, false);
});

test('ExamLab warns before disclosure, hides result keys and models and uses the same caption in both views', async () => {
  register('./fixtures/jsx-loader.mjs', import.meta.url, {data:{lessonInteractions:true}});
  const {default: ExamLab} = await import('../app/components/ExamLab.tsx');
  const exams = (await synced(timed, other(start + 10_000, 'help'))).exams;
  const learning = {snapshot:{exams}} as Learning;
  const render = (id?: string) => renderToStaticMarkup(createElement(ExamLab, {id, learning, navigate:()=>{}}));
  const result = render(first);
  assert.match(result, /Первое открытие · с помощью/);
  assert.doesNotMatch(result, /Ключ ·|Авторский образец/);
  assert.match(result, /незавершённые попытки.*на других устройствах.*Открыть ключи/);
  assert.match(render('learn'), /незавершённые попытки.*на других устройствах.*Открыть ключи/);
  assert.equal(render().match(/Первое открытие(?: · с помощью)?<\/span>/g)?.length, 2);
  assert.equal(render().match(/Первое открытие · с помощью/g)?.length, 1);
});

const opening = other(start + 10_000)[0];
const prefix = [timed[0], opening];
const close = ['reading', 'language', 'writing'].map((part, i): LearningEvent => ({
  type: 'exam', id: 'close-' + part, at: iso(start + 30_000 + i * 15_000),
  payload: {action: 'submit-part', part, sessionId: 'learn'},
}));
const work = timed.map((event, i) => i && event.payload.sessionId === first
  ? {...event, at: iso(Date.parse(event.at) - 20_000)} : event);
const finalIndex = work.findIndex(e => e.payload.action === 'submit-part' && e.payload.part === 'writing');
const finish = Date.parse(work[finalIndex].at);
const statusOf = (exams: ReturnType<typeof reduceEvents>['exams']) =>
  writtenReserveStatus(Object.values(exams), examPapers, examProfile, start + 60_000);

test('F1f P1-1: queued disclosures survive a section change and completion in either delivery order', async () => {
  for (const action of ['help', 'reveal']) {
    for (const parts of [1, 3]) {
      for (const offline of [false, true]) {
        const {post, client, load} = contactSync(catalog);
        await post(prefix);
        const device = await client(start + 20_000);
        device.online(!offline);
        const receipt = device.send('exam', {action, sessionId: 'learn'});
        assert.equal(await device.whenQueued(), true);
        await device.retry();
        await post(close.slice(0, parts));
        device.online(true);
        await device.retry();
        assert.deepEqual(device.getState().conflicts, []);
        await post(work.slice(1).map(e => e.payload.sessionId === first
          ? {...e, at: iso(Date.parse(e.at) + 60_000)} : e));
        const {exams} = (await load()).envelope.state;
        assert.equal(exams.learn.firstRevealAt, receipt.at);
        assert.equal(exams.learn.assisted, true);
        assert.equal(exams.learn.partIndex, parts);
        assert.deepEqual(statusOf(exams).eligible.map(s => s.id), [second]);
        assert.equal(statusOf(exams).met, false);
      }
    }
  }
});

test('F1f P1-1: disclosure after submission never edits the work, including a delayed final submission', async () => {
  const baseline = (await synced(timed)).exams[first];
  for (const action of ['help', 'reveal']) {
    const show = {...timed[0], id:'show', at:iso(submitted + 1), payload:{action, sessionId:first}};
    for (const batches of [[[show], timed.slice(finalIndex)], [timed.slice(finalIndex), [show]]]) {
      const state = await synced(timed.slice(0, finalIndex), ...batches);
      const saved = state.exams[first];
      assert.equal(saved.assisted, false);
      assert.equal(saved.firstRevealAt, show.at);
      assert.deepEqual(saved.results, baseline.results);
      assert.deepEqual(saved.reviews, baseline.reviews);
      assert.equal(state.met, true);
    }
  }
});

test('F1f P1-2: a known disclosure precedes a slower submission and vice versa', async () => {
  for (const helpFirst of [true, false]) {
    const {post, client, load} = contactSync(catalog);
    await post([...prefix, ...work.slice(1, finalIndex)]);
    const slow = await client(helpFirst ? finish : finish - 20_000);
    const fast = await client(helpFirst ? finish + 20_000 : finish);
    const help = {action:'help', sessionId:'learn'};
    fast.send('exam', helpFirst ? help : work[finalIndex].payload);
    await fast.retry();
    if (!helpFirst) await post([work[finalIndex + 1]]);
    await slow.refresh();
    const sent = slow.send('exam', helpFirst ? work[finalIndex].payload : help);
    assert.equal(sent.at, iso(finish + (helpFirst ? 20_000 : 10_000) + 1));
    await slow.retry();
    if (helpFirst) await post(work.slice(finalIndex + 1));
    const {exams} = (await load()).envelope.state;
    const status = statusOf(exams);
    assert.deepEqual(status.eligible.map(s => s.id), [helpFirst ? second : first]);
    assert.equal(status.met, false);
    assert.equal(examScores(exams[first]).total, 56);
    assert.deepEqual(slow.getState().conflicts, []);
  }
});

test('F1f P2-3: earlier R1 replaces only the current indicator, retaining the historical work', async () => {
  const legacy = structuredClone(work);
  for (const e of legacy) delete e.payload.exposurePolicy;
  const earlier = other(start - 3_590_000);
  delete earlier[0].payload.exposurePolicy;
  const before = reduceEvents(legacy, catalog).exams;
  assert.equal(statusOf(before).met, true);
  for (const late of [false, true]) {
    const {store, user, post, client} = contactSync(catalog);
    if (!late) await post(earlier);
    await store.commit(user, await store.count(user), legacy.map((event, i) => ({
      event, key:{at:event.at, id:event.id, createdAt:now + ':' + String(i).padStart(6, '0')},
    })));
    const reader = await client(start);
    if (late) await post(earlier);
    await reader.refresh();
    const {exams} = reader.getState().snapshot;
    const status = statusOf(exams);
    assert.deepEqual([...status.first].sort(), ['learn', second]);
    assert.equal(status.met, false);
    assert.deepEqual(status.pending, []);
    assert.deepEqual(status.eligible.map(s => s.id), [second]);
    assert.match(status.captions.get(first)!, /Исторический зачёт/);
    assert.equal(status.captions.get('learn'), 'Первое открытие');
    assert.equal(exams[first].novel, true);
    assert.deepEqual(exams[first].results, before[first].results);
    assert.deepEqual(exams[first].reviews, before[first].reviews);
  }
});

test('F1f P3-6: unsupported exposure policy is rejected before live normalization', async () => {
  for (const [seed, event] of [
    [[], opening], [prefix, close[0]], [prefix, other(start + 10_000, 'help')[1]],
    [[...prefix, ...close], other(start + 10_000, 'reveal', start + 61_000).at(-1)!],
  ] as const) {
    const {client, post} = contactSync(catalog);
    await post([...seed]);
    const device = await client(Date.parse(event.at));
    for (const exposurePolicy of [0, 1, 3, '2', 'oops', null, false]) {
      const payload = {...event.payload, exposurePolicy};
      assert.throws(() => device.send('exam', payload), /верс.*правил/);
      await assert.rejects(post([{...event, payload}]), /верс.*правил/);
    }
  }
});

test('F1f A: all exam contacts follow the latest known contact across sessions and enforce the skew limit', async () => {
  const review = work[finalIndex + 1];
  const latest = Date.parse(review.at) + 500;
  const seed = [...prefix, ...work.slice(1, finalIndex + 2), ...close.slice(0, 2),
    ...[100, 500].map(delta => ({...opening, id:'help-' + delta, at:iso(Date.parse(review.at) + delta),
      payload:{sessionId:'learn', action:'help'}}))];
  for (const payload of [
    {...opening.payload, sessionId:'new'}, {action:'help', sessionId:first},
    {action:'reveal', sessionId:first}, close[2].payload, review.payload,
  ]) {
    const {client, post} = contactSync(catalog);
    await post(seed);
    const blocked = await client(latest - MAX_CLOCK_SKEW);
    assert.throws(() => blocked.send('exam', payload), {message:CLOCK_RETRY});
    assert.equal(blocked.getState().hasPending, false);
    const device = await client(latest - MAX_CLOCK_SKEW + 1);
    assert.equal(device.send('exam', payload).at, iso(latest + 1));
    await device.retry();
    assert.deepEqual(device.getState().conflicts, []);
  }
});

test('F1f A: a timer at the skew boundary submits once with the original deadline and grades', async t => {
  const {client, post, load} = contactSync(catalog);
  const deadline = start + examProfile.parts[0].minutes * 60_000;
  const latest = deadline + MAX_CLOCK_SKEW;
  t.mock.method(Date, 'now', () => deadline);
  const reading = work.findIndex(e => e.payload.action === 'submit-part');
  await post([...prefix, ...work.slice(1, reading), other(start + 10_000, 'help', latest)[1]]);
  const device = await client(deadline);
  const raw = {...work[reading], payload:{...work[reading].payload, timerClamp:true}, at:iso(latest + 2)};
  assert.throws(() => validateIncomingEvent(raw, catalog, device.getState().snapshot, 'receipt'), /дата/);
  const receipt = device.send('exam', {sessionId:first, action:'submit-part', part:'reading'});
  assert.equal(receipt.at, iso(latest + 1));
  assert.equal(receipt.payload.timerClamp, true);
  assert.equal(await device.whenQueued(), true);
  await device.retry();
  await device.retry();
  assert.deepEqual(device.getState().conflicts, []);
  const session = (await load()).envelope.state.exams[first];
  assert.equal(session.partIndex, 1);
  assert.equal(session.partStartedAt, iso(deadline));
  assert.equal(session.results.reading!.score, 20);
  assert.equal(session.results.reading!.secondsUsed, examProfile.parts[0].minutes * 60);
});
