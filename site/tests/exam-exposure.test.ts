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
      assert.equal(status.first.has(first), false);
      const s = status.exams[first];
      assert.equal(examScores(s).total, 56);
      assert.deepEqual(s.results, clean.exams[first].results);
      assert.deepEqual(s.reviews, clean.exams[first].reviews);
      assert.equal(s.assisted, false);
      if (batches[0] === timed) assert.equal(s.novel, true);
    }
    const pending = await synced(timed.slice(0, 1), learn);
    assert.deepEqual(pending.pending, []);
    assert.equal(pending.first.has(first), false);
  }
});

test('the first reveal on a finished repeat counts through submission, including a tie, never after', async () => {
  for (const delta of [-1, 0, 1]) {
    const learn = other(start + 10_000, 'reveal', submitted + delta);
    learn.push({...learn.at(-1)!, id:'again', at:iso(submitted + 1000)});
    for (const batches of [[learn,timed], [timed,learn]]) {
      const status = await synced(...batches);
      assert.equal(status.met, delta > 0);
      assert.equal(status.first.has(first), delta > 0);
      assert.equal(status.exams.learn.assisted, false);
      assert.equal(status.exams.learn.firstRevealAt, iso(submitted + delta));
    }
  }
  await assert.rejects(synced([timed[0], {...timed[1], payload:{action:'reveal', sessionId:first}}]));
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
  assert.equal((await synced(familiar)).met, false);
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
  assert.match(result, /Знакомый вариант/);
  assert.doesNotMatch(result, /Первое открытие|Ключ ·|Авторский образец/);
  assert.match(result, /незавершённые попытки.*на других устройствах.*Открыть ключи/);
  assert.match(render('learn'), /незавершённые попытки.*на других устройствах.*Открыть ключи/);
  assert.equal(render().match(/Первое открытие</g)?.length, 1);
});
