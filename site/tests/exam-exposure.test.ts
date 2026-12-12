import assert from 'node:assert/strict';
import {register} from 'node:module';
import test from 'node:test';
import {createElement} from 'react';
import {renderToStaticMarkup} from 'react-dom/server';
import type {Learning} from '../app/components/useLearning';
import {examRemaining, examScores, examWritingCriteria, writtenReserveStatus} from '../lib/course/exam-engine.ts';
import {exportPage, importEvents} from '../lib/course/learning-io.ts';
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

test('F1g P1-1: only a legacy help and legacy completion together override device time', async () => {
  const baseline = createAccumulator(catalog);
  for (const e of work) baseline.append(validateEvent(e, catalog, baseline.snapshot));
  assert.equal(iso(finish), '2026-01-01T10:42:30.000Z');
  for (const legacySubmit of [true, false]) {
    const journal = structuredClone(baseline.snapshot.events);
    for (const e of journal) delete e.payload.exposurePolicy;
    if (!legacySubmit) journal[finalIndex].payload.exposurePolicy = 2;
    for (const action of ['old-help', 'help', 'reveal']) {
      const help: LearningEvent = {type:'exam', id:'late-help', at:iso(finish + 20_000),
        payload: action === 'old-help' ? {sessionId:first, action:'help'} : {sessionId:first, action, exposurePolicy:2}};
      const assisted = legacySubmit && action === 'old-help';
      for (const before of [true, false]) {
        const events = [...journal];
        events.splice(before ? finalIndex : finalIndex + 2, 0, help);
        const replay = createAccumulator(catalog);
        for (const event of events) replay.append(validateEvent(event, catalog, replay.snapshot, true));
        const {store, user, client} = contactSync(catalog);
        await store.commit(user, 0, events.map((event, i) => ({
          event, key:{at:event.at, id:event.id, createdAt:now + ':' + String(i).padStart(6, '0')},
        })));
        const reader = await client(finish + 2 * 86400_000);
        for (const {exams} of [replay.snapshot, reduceEvents(events, catalog), reader.getState().snapshot]) {
          assert.equal(exams[first].assisted, assisted);
          assert.equal(statusOf(exams).met, !assisted);
          assert.deepEqual(statusOf(exams).eligible.map(s => s.id), assisted ? [second] : [first, second]);
          assert.deepEqual(exams[first].results, baseline.snapshot.exams[first].results);
          assert.deepEqual(exams[first].reviews, baseline.snapshot.exams[first].reviews);
        }
      }
    }
  }
});

const reading = work.findIndex(e => e.payload.part === 'reading');
const language = work.findIndex(e => e.payload.part === 'language');
const cut = start + 30 * 60_000;
const readingDeadline = start + 55 * 60_000;
const atTime = (event: LearningEvent, ms: number) => ({...event, at:iso(ms)});

test('F1g P1-2: a parallel opening changes order only, never the next 45 minutes or the indicator', async () => {
  const seed = work.slice(0, reading);
  const parallel = atTime(opening, cut + 20_000);
  const source = contactSync(catalog);
  await source.post([...seed, parallel]);
  const device = await source.client(cut);
  const receipt = device.send('exam', work[reading].payload);
  assert.equal(receipt.at, iso(cut + 20_001));
  assert.equal(receipt.payload.deviceAt, iso(cut));
  await device.retry();
  assert.deepEqual(device.getState().conflicts, []);

  const control = atTime(work[reading], cut);
  for (const delivery of [[control], [parallel, receipt], [receipt, parallel]]) {
    const {post, load, client} = contactSync(catalog);
    await post([...seed, ...delivery]);
    const section = (await load()).envelope.state.exams[first];
    assert.equal(section.results.reading?.secondsUsed, 1800);
    assert.equal(section.partStartedAt, iso(cut));
    const deadline = cut + 45 * 60_000;
    assert.equal(examRemaining(section, cut-500), 2700);
    assert.equal(examRemaining(section, cut), 2700);
    assert.equal(examRemaining(section, deadline), 0);
    await post(work.slice(reading+1, reading+35).map((e, i) => atTime(e, cut + (i+1)*60_000)));
    const slow = await client(deadline + 10_000);
    assert.throws(() => slow.send('exam', work[reading+35].payload), /Время компонента закончилось/);
    const timer = await client(deadline + (delivery.length === 1 ? 0 : 15_000));
    timer.send('exam', work[language].payload);
    await timer.retry();
    assert.deepEqual(timer.getState().conflicts, []);
    await post(work.slice(language+1, finalIndex+2).map((e, i) =>
      atTime(e, deadline + [900_000, 1800_000, 1810_000, 1820_000][i])));
    await post(work.slice(finalIndex+2));
    const {exams} = (await load()).envelope.state;
    assert.equal(exams[first].results.language?.secondsUsed, 2700);
    assert.equal(exams[first].results.language?.score, 13.6);
    assert.equal(examScores(exams[first]).total, 49.6);
    assert.equal(statusOf(exams).met, false);
  }
});

test('F1g P1-2: timed start and auto-submit use original time in either delivery order', async () => {
  const source = contactSync(catalog);
  const parallel = atTime(opening, start + 20_000);
  await source.post([parallel]);
  const slow = await source.client(start);
  const timedStart = slow.send('exam', work[0].payload);
  assert.equal(timedStart.at, iso(start + 20_001));
  await slow.retry();
  const session = slow.getState().snapshot.exams[first];
  assert.equal(examRemaining(session, start), 3300);
  await assert.rejects(source.post([atTime(work[1], start+10_000)]), /раньше начала/);
  const help = {...opening, id:'later-help', at:iso(readingDeadline + 20_000), payload:{action:'help', sessionId:'learn'}};
  await source.post([help]);
  const timer = await source.client(readingDeadline);
  const receipt = timer.send('exam', work[reading].payload);
  assert.equal(receipt.at, iso(readingDeadline + 20_001));
  await timer.retry();
  for (const pair of [[receipt, help], [help, receipt]]) {
    const {exams} = await synced([parallel, timedStart, ...pair]);
    assert.equal(exams[first].partStartedAt, iso(readingDeadline));
    assert.equal(exams[first].results.reading?.secondsUsed, 3300);
    assert.equal(examRemaining(exams[first], readingDeadline), 2700);
  }
});

test('F1g P2-3: known edit A then B saves B and 14/20 with or without an intervening flush', async () => {
  for (const flush of [false, true]) {
    const {post, client, load, store, user} = contactSync(catalog);
    const edit = work[14].payload;
    const item = String(edit.itemId);
    assert.equal(item, 'EX.B2.R1.reading.B.08');
    await post([...work.slice(0, 14), {...atTime(work[14], cut+20_000), payload:{...edit, answer:'A'}}]);
    const device = await client(cut);
    const current = () => device.getState().snapshot.exams[first].answers[item];
    assert.equal(current(), 'A');
    const corrected = device.send('exam', edit);
    assert.equal(corrected.at, iso(cut+20_001));
    if (flush) await device.retry();
    assert.equal(current(), 'B');
    const submit = device.send('exam', work[reading].payload);
    assert.equal(submit.at, iso(cut+20_002));
    await device.retry();
    assert.deepEqual(device.getState().conflicts, []);
    const session = (await load()).envelope.state.exams[first];
    assert.equal(session.answers[item], 'B');
    assert.equal(session.results.reading?.answers[item], 'B');
    assert.equal(session.results.reading?.score, 14);
    assert.equal(session.results.reading?.secondsUsed, 1800);
    assert.equal(session.partStartedAt, iso(cut));
    const dest = contactSync(catalog);
    const {events} = await exportPage(store, user, {limit: 100});
    await importEvents(dest.store, dest.user, catalog, events, now);
    assert.deepEqual((await dest.load()).envelope.state.exams[first], session);
  }
});

test('F1g P2-3: only the same item constrains an edit, actual time decides at the deadline', async () => {
  const {post, client, load} = contactSync(catalog);
  await post([work[0], atTime(work[1], readingDeadline-1)]);
  const blocked = await client(readingDeadline - MAX_CLOCK_SKEW - 1);
  assert.throws(() => blocked.send('exam', work[1].payload), {message:CLOCK_RETRY});
  assert.equal(blocked.getState().hasPending, false);
  assert.equal(blocked.send('exam', work[2].payload).at, iso(readingDeadline - MAX_CLOCK_SKEW - 1));
  await blocked.retry();
  const before = await client(readingDeadline - MAX_CLOCK_SKEW);
  const last = before.send('exam', work[1].payload);
  assert.equal(last.at, iso(readingDeadline));
  assert.equal(last.payload.deviceAt, iso(readingDeadline - MAX_CLOCK_SKEW));
  await before.retry();
  const timer = await client(readingDeadline);
  assert.throws(() => timer.send('exam', work[1].payload), /Время компонента закончилось/);
  assert.equal(timer.send('exam', work[reading].payload).at, iso(readingDeadline + 1));
  await timer.retry();
  const session = (await load()).envelope.state.exams[first];
  assert.equal(session.results.reading?.correct, 2);
  assert.equal(session.results.reading?.secondsUsed, 3300);
  assert.equal(session.partStartedAt, iso(readingDeadline));
});

test('F1g P2-3: a late old timer receipt cannot erase the next section’s edit time', async () => {
  const {client, post} = contactSync(catalog);
  const firstAnswer = work[reading+1];
  await post([work[0], atTime(work[reading], readingDeadline+20_000), atTime(firstAnswer, readingDeadline+10_000)]);
  const device = await client(readingDeadline+5_000);
  assert.equal(device.getState().snapshot.exams[first].answerAt?.[String(firstAnswer.payload.itemId)], iso(readingDeadline+10_000));
  const corrected = device.send('exam', firstAnswer.payload);
  assert.equal(corrected.at, iso(readingDeadline+20_000));
  assert.equal(corrected.payload.deviceAt, iso(readingDeadline+5_000));
  await device.retry();
  assert.deepEqual(device.getState().conflicts, []);
});

test('F1g P3-4: reject invalid timer flags and device timestamps on client and receipt ingress', async () => {
  const {client, post} = contactSync(catalog);
  await post([work[0]]);
  const device = await client(readingDeadline);
  const raw = atTime(work[reading], readingDeadline);
  for (const timerClamp of ['yes', 0, 1, null, false, undefined]) {
    const payload = {...raw.payload, timerClamp};
    assert.throws(() => device.send('exam', payload), /признак автосдачи/);
    await assert.rejects(post([{...raw, payload}]), /признак автосдачи/);
  }
  for (const deviceAt of [null, 1, false, '2026-01-01', 'bad', raw.at, iso(readingDeadline+1), iso(readingDeadline-60_001)]) {
    const payload = {...raw.payload, deviceAt};
    assert.throws(() => device.send('exam', payload), /время устройства/);
    await assert.rejects(post([{...raw, payload}]), /время устройства/);
  }
  await assert.rejects(post([{...raw, payload:{...raw.payload, timerClamp:true, deviceAt:iso(readingDeadline-1)}}]), /время устройства/);
  assert.equal(device.getState().hasPending, false);
  assert.equal(device.send('exam', {...raw.payload, timerClamp:true}).payload.timerClamp, true);
  await device.retry();
  assert.deepEqual(device.getState().conflicts, []);
});

test('F1h P1-1: an offline submission freezes A or B before the other device edits it', async () => {
  const item = String(work[14].payload.itemId);
  const submitTime = readingDeadline - 10_000;
  for (const original of ['A', 'B']) {
    const seed = [...work.slice(0, 14), {...work[14], payload:{...work[14].payload, answer:original}}];
    for (const editFirst of [true, false]) {
      const {post, client, load, store, user} = contactSync(catalog);
      await post(seed);
      const offline = await client(submitTime);
      const otherDevice = await client(readingDeadline - 4_000);
      offline.online(false);
      offline.send('exam', work[reading].payload);
      await offline.retry();
      otherDevice.online(editFirst);
      otherDevice.send('exam', {...work[14].payload, answer:original === 'A' ? 'B' : 'A'});
      await otherDevice.retry();
      offline.online(true);
      await offline.retry();
      otherDevice.online(true);
      await otherDevice.retry();
      await post(work.slice(reading+1, finalIndex+2).map(e =>
        atTime(e, Date.parse(e.at) + submitTime - Date.parse(work[reading].at))));
      await post(work.slice(finalIndex+2));
      const {exams} = (await load()).envelope.state;
      const session = exams[first];
      assert.equal(session.results.reading!.submittedAt, iso(submitTime));
      assert.equal(session.results.reading!.answers[item], original);
      assert.equal(session.answers[item], original);
      assert.equal(session.results.reading!.score, original === 'A' ? 13 : 14);
      assert.equal(examScores(session).total, original === 'A' ? 49 : 50);
      assert.equal(statusOf(exams).met, original === 'B');
      assert.equal(session.priorAnswers, undefined);
      assert.equal(session.answerAt, undefined);
      const {events} = await exportPage(store, user, {limit: 500});
      const target = contactSync(catalog);
      await importEvents(target.store, target.user, catalog, events, now);
      assert.deepEqual((await target.load()).envelope.state.exams[first].results, session.results);
    }
  }
});

test('F1h P1-1: one batch uses the last known edit through at, ignores forged scores and keeps old receipts', async () => {
  const edit = (id: string, offset: number, answer: string) => ({
    ...atTime(work[14], cut + offset), id, payload:{...work[14].payload, answer},
  });
  const saved = atTime(work[reading], cut);
  const submit = {...saved, payload:{...saved.payload, deviceAt:iso(cut-100), result:{score:20, answers:{}}}};
  const batch = [...work.slice(0, 14), edit('later', 20, 'A'), edit('earlier', -20, 'A'),
    edit('chosen', -1, 'B'), edit('last', 30, 'C'), atTime(work[15], cut+1), submit];
  const {exams} = await synced(batch);
  assert.equal(exams[first].results.reading!.score, 14);
  assert.equal(exams[first].results.reading!.answers[String(work[15].payload.itemId)], '');
  const frozen = structuredClone(saved);
  (frozen.payload.result as {score:number}).score = 17;
  const replay = reduceEvents([...batch.slice(0, -1), frozen], catalog);
  assert.equal(replay.exams[first].results.reading!.score, 17);
});

test('F1i P2-1: a legacy part keeps 9fd259e answers even when the final submit is new', async () => {
  const submitAt = readingDeadline - 10_000;
  const item = String(work[14].payload.itemId);
  for (const initial of ['A', 'B', undefined]) {
    const last = initial === 'B' ? 'A' : 'B';
    const {send, events} = device();
    for (const e of work.slice(0, 14)) send(first, Date.parse(e.at), e.payload);
    if (initial) send(first, Date.parse(work[14].at), {...work[14].payload, answer:initial});
    // Generate the stored receipt with the last accepted edit, then restore
    // that edit's actual device timestamp, six seconds after submission.
    send(first, submitAt - 1, {...work[14].payload, answer:last});
    const edit = events.at(-1)!;
    send(first, submitAt, work[reading].payload);
    edit.at = iso(submitAt + 6_000);
    for (const e of work.slice(reading + 1)) {
      const shift = e.payload.sessionId === first ? submitAt - Date.parse(work[reading].at) : 0;
      send(String(e.payload.sessionId), Date.parse(e.at) + shift, e.payload);
    }
    for (const e of events) delete e.payload.exposurePolicy;
    const rows = events.filter(e => e.payload.sessionId === first).sort((a,b) => a.at.localeCompare(b.at));
    // 9fd259e replay writes every accepted answer and copies each stored result.
    const answers = Object.fromEntries(rows.filter(e => e.payload.action === 'answer')
      .map(e => [e.payload.itemId, e.payload.answer]));
    const results = Object.fromEntries(rows.filter(e => e.payload.action === 'submit-part')
      .map(e => [e.payload.part, e.payload.result]));
    for (const mixed of [false, true]) {
      if (mixed) rows.find(e => e.payload.action === 'submit-part' && e.payload.part === 'writing')!.payload.exposurePolicy = 2;
      const {store, user, client} = contactSync(catalog);
      await store.commit(user, 0, events.map((event, i) => ({
        event, key:{at:event.at, id:event.id, createdAt:now + ':' + String(i).padStart(6,'0')},
      })));
      const reader = await client(start + 2 * 86400_000);
      const afterCompletion = reduceEvents([...events.filter(e => e !== edit), edit], catalog);
      for (const {exams} of [reduceEvents(events, catalog), afterCompletion, reader.getState().snapshot]) {
        assert.deepEqual(exams[first].answers, answers);
        assert.deepEqual(exams[first].results, results);
        assert.equal(exams[first].results.reading!.answers[item], last);
        assert.equal(exams[first].results.reading!.score, last === 'B' ? 14 : 13);
        assert.equal(statusOf(exams).met, last === 'B');
      }
    }
  }
});

const full = fullExamPapers[1];
const play = (index: number) => ({sessionId:first, action:'listen', blockId:full.listening[index].id});
const submitListening = {sessionId:first, action:'submit-part', part:'listening'};

function listeningStart() {
  const {send, events} = device();
  send(first, start, {action:'start', mode:'timed', paperId:full.id, paperVersion:full.version, profileVersion:full.profileVersion});
  send(first, start + 60_000, play(0));
  send(first, start + 120_000, play(1));
  return events;
}

test('F1i P2-2: a play after offline submission never removes assistance in either delivery order', async () => {
  for (const playFirst of [true, false]) {
    const {post, client, load, store, user} = contactSync(catalog);
    await post(listeningStart());
    const offline = await client(cut - 10_000);
    const player = await client(cut - 4_000);
    offline.online(false);
    const submit = offline.send('exam', submitListening);
    assert.equal(submit.payload.unheard, true);
    await offline.retry();
    player.online(playFirst);
    player.send('exam', play(2));
    await player.retry();
    offline.online(true);
    await offline.retry();
    player.online(true);
    await player.retry();
    await offline.refresh();
    await player.refresh();
    assert.equal((await store.readByIds(user, [submit.id]))[0].event.payload.unheard, true);
    const {exams} = (await load()).envelope.state;
    assert.deepEqual(offline.getState().snapshot.exams, exams);
    assert.deepEqual(player.getState().snapshot.exams, exams);
    assert.equal(exams[first].assisted, true);
    assert.equal(exams[first].firstListenAt, undefined);
    assert.equal(exams[first].lastListenAt, undefined);
    assert.equal(statusOf(exams).captions.get(first), 'Первое открытие · с помощью');
  }
});

test('F1i P2-2: the first play through submit counts, including reverse delivery and clock skew', async () => {
  const third = (ms: number): LearningEvent => ({id:'play-' + ms, type:'exam', at:iso(ms), payload:play(2)});
  const submit: LearningEvent = {id:'submit', type:'exam', at:iso(cut - 10_000), payload:submitListening};
  for (const earlier of [cut - 16_000, cut - 10_000]) {
    const {exams} = await synced(listeningStart(), [third(cut - 4_000), third(earlier), submit]);
    assert.equal(exams[first].assisted, false);
    assert.equal(exams[first].listens[play(2).blockId], 2);
  }
  const {post, client, store, user, load} = contactSync(catalog);
  await post([...listeningStart(), third(cut - 4_000), third(cut - 2_000)]);
  const slower = await client(cut - 10_000);
  const shifted = slower.send('exam', submitListening);
  assert.equal(shifted.at, iso(cut - 1_999));
  assert.equal(shifted.payload.deviceAt, submit.at);
  assert.equal(shifted.payload.unheard, false);
  await slower.retry();
  assert.equal((await store.readByIds(user, [shifted.id]))[0].event.payload.unheard, false);
  const session = (await load()).envelope.state.exams[first];
  assert.equal(session.assisted, false);
  assert.equal(session.partStartedAt, submit.at);
  assert.equal(session.results.listening!.secondsUsed, 1790);
});

test('F1i P2-2: legacy listening replay trusts stored unheard regardless of play times', () => {
  for (const unheard of [true, false]) {
    const {send, events} = device();
    for (const e of listeningStart()) send(first, Date.parse(e.at), e.payload);
    send(first, cut - 16_000, play(2));
    send(first, cut - 10_000, submitListening);
    for (const e of events) delete e.payload.exposurePolicy;
    events.at(-1)!.payload.unheard = unheard;
    if (!unheard) events.at(-2)!.at = iso(cut - 4_000);
    events.sort((a,b) => a.at.localeCompare(b.at));
    assert.equal(reduceEvents(events, catalog).exams[first].assisted, unheard);
  }
});

test('F1h P1-2: a handoff keeps exactly 45 minutes open for manual and timer submission', async () => {
  for (const offset of [0, 20_000]) for (const manual of [true, false]) {
    const {post, client, load} = contactSync(catalog);
    const begin = cut + offset;
    const deadline = begin + 45 * 60_000;
    await post([...work.slice(0, reading), atTime(work[reading], begin)]);
    const early = await client(cut+1000);
    const initial = work[reading+1];
    if (offset) {
      assert.throws(() => early.send('exam', initial.payload), {message:CLOCK_RETRY});
      assert.equal(early.getState().hasPending, false);
      await assert.rejects(post([atTime(initial, begin-1)]), /раньше начала/);
      await assert.rejects(post([{...atTime(initial, begin), payload:{...initial.payload, deviceAt:iso(begin-1)}}]), /раньше начала/);
    } else {
      early.send('exam', initial.payload);
      await early.retry();
    }
    await post(work.slice(reading+2, reading+35).map((e, i) => atTime(e, cut+(i+2)*60_000)));
    const last = await client(cut + 45*60_000 + 10_000);
    const answer = work[reading+35].payload;
    if (offset) {
      // 11:15:10 is ten seconds before the delayed deadline. The first input was blocked instead.
      last.send('exam', answer);
      await last.retry();
    } else assert.throws(() => last.send('exam', answer), /закончилось/);
    const expired = await client(deadline);
    assert.throws(() => expired.send('exam', answer), /закончилось/);
    await post([atTime(work[language], manual && offset ? deadline-5000 : deadline)]);
    await post(work.slice(language+1, finalIndex+2).map((e, i) =>
      atTime(e, cut + 45*60_000 + [900_000, 1800_000, 1810_000, 1820_000][i])));
    await post(work.slice(finalIndex+2));
    const {exams} = (await load()).envelope.state;
    assert.equal(exams[first].results.language!.secondsUsed, manual && offset ? 2695 : 2700);
    assert.equal(exams[first].results.language!.score, 13.6);
    assert.equal(examScores(exams[first]).total, 49.6);
    assert.equal(statusOf(exams).met, false);
  }
});

test('F1h P1-2: a clamped local submit opens input at device time before ordering time', async () => {
  const {post, client, load} = contactSync(catalog);
  await post([work[0], atTime(opening, cut+20_000)]);
  const device = await client(cut);
  const submit = device.send('exam', work[reading].payload);
  const edit = device.send('exam', work[reading+1].payload);
  assert.equal(edit.at, submit.at);
  assert.equal(edit.payload.deviceAt, iso(cut));
  await device.retry();
  assert.deepEqual(device.getState().conflicts, []);
  assert.equal((await load()).envelope.state.exams[first].answers[String(edit.payload.itemId)], edit.payload.answer);
});

test('F1h P1-3: historical novelty survives clock and ID inversions and a later result view', async () => {
  for (const [offset, id] of [[-20_000,'learn'], [0,'learn'], [0,'zz'], [20_000,'learn']] as const) {
    const repeat: LearningEvent = {...opening, id, at:iso(start+offset), payload:{...opening.payload, sessionId:id, novel:false}};
    const legacy = structuredClone([work[0], repeat, ...work.slice(1)]);
    for (const e of legacy) delete e.payload.exposurePolicy;
    const {store, user, client, post} = contactSync(catalog);
    await store.commit(user, 0, legacy.map((event, i) => ({
      event, key:{at:event.at, id:event.id, createdAt:now + ':' + String(i).padStart(6,'0')},
    })));
    const reader = await client(start + 2*86400_000);
    const earlier = offset < 0 || (offset === 0 && id < first);
    for (const view of [false, true]) {
      if (view) {
        await post([{...opening, id:'result', at:now, payload:{action:'reveal', sessionId:first}}]);
        await reader.refresh();
      }
      const {exams} = reader.getState().snapshot;
      const status = statusOf(exams);
      assert.equal(exams[first].novel, true);
      assert.equal(exams[id].novel, false);
      assert.equal(status.met, true);
      assert.deepEqual(status.eligible.map(s => s.id), [first, second]);
      assert.equal(status.first.size, 2);
      assert.ok(status.first.has(earlier ? id : first));
      assert.equal(status.captions.get(first), earlier ? 'Новый вариант по прежним правилам' : 'Первое открытие');
      const help = view ? ' · с помощью' : '';
      assert.equal(status.captions.get(id), earlier ? 'Первое открытие в журнале · знакомый вариант' + help : 'Знакомый вариант');
    }
  }
});

test('F1h P1-3: only the new disclosure before completion displaces legacy credit', async () => {
  const legacy = structuredClone([...work, ...other(start+1000, 'help')]);
  for (const e of legacy) delete e.payload.exposurePolicy;
  for (const delta of [-1, 0, 1]) {
    const newer = {...legacy.at(-1)!, id:'new-help', at:iso(finish+delta),
      payload:{sessionId:'learn', action:'help', exposurePolicy:2}};
    const status = statusOf(reduceEvents([...legacy, newer], catalog).exams);
    assert.equal(status.met, delta > 0);
    if (delta <= 0) assert.match(status.captions.get(first)!, /Первое открытие.*Исторический зачёт/);
  }
});

test('F1h P3-4: a direct POST cannot justify a late answer with an arbitrary deviceAt', async () => {
  const {post, load} = contactSync(catalog);
  await post(work.slice(0, 14));
  const late = atTime(work[14], readingDeadline+59_000);
  await assert.rejects(post([late]), /закончилось/);
  await assert.rejects(post([{...late, payload:{...late.payload, deviceAt:iso(readingDeadline-1000)}}]), /не подтверждён/);
  await assert.rejects(post([{...atTime(late, readingDeadline+1), payload:{...late.payload, deviceAt:iso(readingDeadline-1)}}]), /не подтверждён/);
  await post([atTime(work[reading], readingDeadline+59_010)]);
  const session = (await load()).envelope.state.exams[first];
  assert.equal(session.results.reading!.score, 13);
  assert.equal(session.partStartedAt, iso(readingDeadline));
});

test('F1h P3-4: a correction ordered at the exact deadline survives reversed delivery', async () => {
  const {post, client} = contactSync(catalog);
  const seed = work.slice(0, 14);
  const wrong = {...atTime(work[14], readingDeadline-1), payload:{...work[14].payload, answer:'A'}};
  await post([...seed, wrong]);
  const device = await client(readingDeadline-20_000);
  const corrected = device.send('exam', work[14].payload);
  await device.retry();
  assert.equal(corrected.at, iso(readingDeadline));
  const {exams} = await synced(seed, [corrected], [wrong], [atTime(work[reading], readingDeadline+1)]);
  assert.equal(exams[first].results.reading!.score, 14);
});

test('F1h P3-4: shifted corrections retain the preceding edit in the queue at the deadline', async () => {
  const {post, client, load} = contactSync(catalog);
  await post([...work.slice(0, 14), atTime(work[14], readingDeadline-1)]);
  const slow = await client(readingDeadline-20_000);
  slow.online(false);
  const wrong = slow.send('exam', {...work[14].payload, answer:'A'});
  const corrected = slow.send('exam', work[14].payload);
  assert.equal(wrong.at, iso(readingDeadline));
  assert.equal(corrected.at, iso(readingDeadline+1));
  await slow.retry();
  slow.online(true);
  await slow.retry();
  assert.deepEqual(slow.getState().conflicts, []);
  await post([atTime(work[reading], readingDeadline+2)]);
  assert.equal((await load()).envelope.state.exams[first].results.reading!.score, 14);
});
