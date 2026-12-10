// Synthetic year of daily study. Outside scheduled actions: 55% deep answers
// (70/20/10 practice/control/retention), 25% word reviews, 14% ending reviews,
// 2% legacy drafts and 4% writing drafts/revisions. About 24 custom cards,
// 6 preference updates and 3 exam listening sessions per year replace slots
// in that mix. Word reviews sometimes use an existing custom card.
// Run from the repo root with node --experimental-strip-types site/scripts/bench-event-log.mjs.
import assert from 'node:assert/strict';
import {writeFileSync} from 'node:fs';
import {arch, cpus, platform, release} from 'node:os';
import {pathToFileURL} from 'node:url';
import {isDeepStrictEqual, parseArgs} from 'node:util';
import {gzipSync} from 'node:zlib';
import {learningAccountScope} from '../lib/course/account-scope.ts';
import {catalog, courseVersion} from '../lib/course/data.ts';
import {endingCards} from '../lib/course/ending-cards.ts';
import {createAccumulator, reduceEvents, validateEvent} from '../lib/course/records.ts';

const runs = 5;
const batchSize = 10;
const days = 365;
const dayMs = 86_400_000;
const start = Date.UTC(2024, 10, 29, 15);
// The seeded pool excludes appended lexicon cards (LX.*) so growing the lexicon does not change the pinned histories.
const words = [...catalog.wordRecall.values()].filter(item => !item.wordId.startsWith('LX.'));
const draftKeys = [...catalog.exercises.keys()];
const writingIds = [...catalog.writingTasks.keys()];
const paper = [...catalog.examPapers.values()].find(item => item.listening.length > 0);
const examItem = paper.listening[0].items[0];
const writingSamples = [
  'Vă scriu pentru a confirma întâlnirea de joi. Dacă ora propusă nu vă convine, vă rog să îmi trimiteți un mesaj. Putem discuta și vineri dimineață.',
  'În opinia mea, biblioteca ar trebui să rămână deschisă și sâmbăta. Mulți elevi au nevoie de un loc liniștit unde să învețe în weekend.',
  'Am vizitat orașul în primăvară și mi-a plăcut piața centrală. Am mers apoi pe jos până la gară și am cumpărat bilete pentru ziua următoare.',
];

// Mulberry32, including deterministic 128-bit hex IDs of the same length as on the client.
export function seededRandom(seed) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = Math.imul(state ^ (state >>> 15), state | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return (value ^ (value >>> 14)) >>> 0;
  };
}

export function generate(size, seed, observeRaw, sourceCatalog = catalog) {
  const studyItems = {practice: [], control: [], retention: []};
  for (const chapter of sourceCatalog.studyChapters.values()) {
    for (const item of chapter.exercises) {
      studyItems[item.mode].push({chapterId: chapter.id, item});
    }
  }
  const next = seededRandom(seed);
  const random = () => next() / 2 ** 32;
  const pick = values => values[Math.floor(random() * values.length)];
  const answer = correct => random() < 0.85 ? correct : 'nu știu';
  const accumulator = createAccumulator(sourceCatalog);
  const events = [];
  const batch = [];
  const rejections = {};
  const mix = {};
  const scheduled = new Map();
  const schedule = (fraction, type, ...payloads) => {
    let slot = Math.floor(fraction * size);
    while (payloads.some((_, offset) => scheduled.has(slot + offset))) slot++;
    for (const payload of payloads) scheduled.set(slot++, {type, payload});
  };

  // Keep small custom --sizes useful by scaling down the scheduled actions.
  for (let i = 0; i < Math.min(24, Math.floor(size / 10)); i++) {
    const word = pick(words);
    schedule((i + 0.5) / 24, 'customCard', {
      action: 'upsert', cardId: `custom.bench.${i}`, ro: word.answers[0],
      ru: 'Слово из прочитанного текста', example: `Am notat cuvântul „${word.answers[0]}”.`,
    });
  }
  for (let i = 0; i < Math.min(6, Math.floor(size / 20)); i++) {
    schedule((i + 0.5) / 6, 'preference', {minutes: pick([60, 75, 90]), dailyTarget: pick([5, 10, 15])});
  }
  if (size >= 100) {
    for (let i = 0; i < 3; i++) {
      const sessionId = `bench-exam-${i}`;
      schedule((i + 2) / 5, 'exam',
        {action: 'start', sessionId, paperId: paper.id, paperVersion: paper.version, mode: 'learning'},
        {action: 'answer', sessionId, itemId: examItem.id, answer: examItem.answers[0]},
        {action: 'submit-part', sessionId, part: 'listening'});
    }
  }

  let lastCard;
  function activity() {
    const kind = random();
    if (kind < 0.55) {
      const roll = random();
      const mode = roll < 0.7 ? 'practice' : roll < 0.9 ? 'control' : 'retention';
      const {chapterId, item} = pick(studyItems[mode]);
      return {type: 'study', payload: {
        chapterId, action: 'attempt', exerciseId: item.id,
        answer: answer(item.answers[0] ?? 'Este o formulare potrivită în acest context.'),
        assisted: mode === 'practice' && random() < 0.05,
      }};
    }
    if (kind < 0.8) {
      const custom = lastCard && random() < 0.08 ? lastCard : undefined;
      const word = pick(words);
      const wordId = custom?.cardId ?? word.wordId;
      const payload = random() < 0.7
        ? {wordId, mode: 'recall', answer: answer(custom?.ro ?? word.answers[0])}
        : {wordId, mode: 'recognition', recalled: random() < 0.85};
      return {type: 'wordReview', payload};
    }
    if (kind < 0.94) {
      const card = pick(endingCards);
      return {type: 'endingReview', payload: {cardId: card.id, answer: answer(card.answers[0])}};
    }
    if (kind < 0.96) {
      return {type: 'draft', payload: {key: pick(draftKeys), text: 'Aș dori să programez o întâlnire.'}};
    }
    return {type: 'writing', payload: {
      taskId: pick(writingIds), action: random() < 0.8 ? 'draft' : 'revision',
      text: pick(writingSamples), criteria: [], modelViewed: false,
    }};
  }

  for (let i = 0; i < size + batchSize; i++) {
    const progress = i < size ? i * days / size : days + (i - size) / 60;
    const day = Math.floor(progress);
    const at = new Date(start + day * dayMs + Math.floor((progress - day) * 7_200_000)).toISOString();
    const id = Array.from({length: 4}, () => next().toString(16).padStart(8, '0')).join('');
    const raw = {id, at, ...(scheduled.get(i) ?? activity())};
    observeRaw?.(raw);
    if (i >= size) {
      batch.push(raw);
      continue;
    }
    let event;
    try {
      event = validateEvent(raw, sourceCatalog, accumulator.snapshot);
    } catch (error) {
      const reason = `${raw.type}: ${error.message}`;
      rejections[reason] = (rejections[reason] ?? 0) + 1;
      continue;
    }
    accumulator.append(event);
    events.push(event);
    if (event.type === 'customCard') lastCard = event.payload;
    const category = event.type === 'study' ? `study.${event.payload.mode}` : event.type;
    mix[category] = (mix[category] ?? 0) + 1;
  }
  assert.equal(accumulator.snapshot.events.length, events.length);
  return {events, batch, mix, rejections};
}

function measure(operation) {
  const before = process.memoryUsage().heapUsed;
  const begin = performance.now();
  const snapshot = operation();
  const ms = performance.now() - begin;
  return {snapshot, ms, heapBytes: process.memoryUsage().heapUsed - before};
}

function responseSize(snapshot, accountScope) {
  const body = JSON.stringify({courseVersion, accountScope, snapshot});
  return {rawBytes: Buffer.byteLength(body), gzipBytes: gzipSync(body).length};
}

function verifyJson(snapshot) {
  const parsed = JSON.parse(JSON.stringify(snapshot));
  let undefinedFields = 0;
  let firstUndefinedPath = null;
  // Verify that omitted undefined object properties are the only round-trip loss.
  const normalized = (value, path) => {
    if (value === null || ['string', 'boolean'].includes(typeof value)) return value;
    if (typeof value === 'number') {
      assert(Number.isFinite(value), path);
      return value;
    }
    if (Array.isArray(value)) return value.map((item, index) => normalized(item, `${path}[${index}]`));
    assert(value && Object.getPrototypeOf(value) === Object.prototype, path);
    return Object.fromEntries(Object.entries(value).flatMap(([key, item]) => {
      const field = `${path}.${key}`;
      if (item !== undefined) return [[key, normalized(item, field)]];
      undefinedFields++;
      firstUndefinedPath ??= field;
      return [];
    }));
  };
  assert.deepStrictEqual(parsed, normalized(snapshot, 'snapshot'));
  return {strictEqual: isDeepStrictEqual(parsed, snapshot), undefinedFields, firstUndefinedPath};
}

function median(values) {
  return values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)];
}

function benchmark(size, seed, accountScope) {
  const {events, batch, mix, rejections} = generate(size, seed);
  const samples = [];
  let batchRejections = {};
  let roundTrip;
  for (let run = 0; run < runs; run++) {
    const get = measure(() => reduceEvents(events, catalog));
    const rejected = {};
    const post = measure(() => {
      const seen = new Set(events.map(event => event.id));
      const accumulator = createAccumulator(catalog, events);
      const fresh = [];
      for (const raw of batch) {
        if (seen.has(raw.id)) continue;
        let event;
        try {
          event = validateEvent(raw, catalog, accumulator.snapshot);
        } catch (error) {
          const reason = `${raw.type}: ${error.message}`;
          rejected[reason] = (rejected[reason] ?? 0) + 1;
          break; // The route rejects the whole batch before writing any events.
        }
        fresh.push(event);
        seen.add(event.id);
        accumulator.append(event);
      }
      return Object.keys(rejected).length ? null : reduceEvents([...events, ...fresh], catalog);
    });
    if (run === 0) batchRejections = rejected;
    else assert.deepStrictEqual(rejected, batchRejections);
    if (post.snapshot) assert.equal(post.snapshot.events.length, events.length + batchSize);
    const {events: history, ...withoutEvents} = get.snapshot;
    assert.equal(history.length, events.length);
    const full = responseSize(get.snapshot, accountScope);
    const compact = responseSize(withoutEvents, accountScope);
    if (run === 0) roundTrip = verifyJson(withoutEvents);
    samples.push({
      getMs: get.ms, postMs: post.ms, getHeapBytes: get.heapBytes, postHeapBytes: post.heapBytes,
      fullRawBytes: full.rawBytes, fullGzipBytes: full.gzipBytes,
      withoutEventsRawBytes: compact.rawBytes, withoutEventsGzipBytes: compact.gzipBytes,
    });
  }
  const medians = Object.fromEntries(Object.keys(samples[0]).map(key => [key, median(samples.map(sample => sample[key]))]));
  if (Object.keys(batchRejections).length) {
    medians.postMs = null;
    medians.postHeapBytes = null;
  }
  return {size, accepted: events.length, mix, rejections, batchRejections, roundTrip, medians};
}

async function main() {
  const accountScope = await learningAccountScope('synthetic-benchmark');
  const {values} = parseArgs({options: {
    sizes: {type: 'string', default: '1000,5000,20000,50000'},
    seed: {type: 'string', default: '1'},
    json: {type: 'string'},
  }});
  const sizes = values.sizes.split(',').map(Number);
  const seed = Number(values.seed);
  assert(sizes.every(size => Number.isSafeInteger(size) && size > 0), 'Expected positive integer --sizes');
  assert(/^\d+$/.test(values.seed) && seed <= 0xffffffff, 'Expected an unsigned 32-bit integer --seed');
  const rows = sizes.map(size => benchmark(size, seed, accountScope));
  const report = {seed, runs, batchSize, courseVersion, machine: {
    node: process.version, platform: platform(), release: release(), arch: arch(), cpu: cpus()[0]?.model,
  }, rows};

  const count = reasons => Object.values(reasons).reduce((sum, value) => sum + value, 0);
  const ms = value => value === null ? '—' : value.toFixed(2);
  const mib = value => value === null ? '—' : (value / 2 ** 20).toFixed(2);
  console.log('| N | Rejected history / batch | GET ms | POST ms | Full raw B | Full gzip B | Without events raw B | Without events gzip B | GET heap Δ MiB | POST heap Δ MiB |');
  console.log('| ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |');
  for (const {size, rejections, batchRejections, medians: m} of rows) {
    console.log(`| ${size} | ${count(rejections)} / ${count(batchRejections)} | ${ms(m.getMs)} | ${ms(m.postMs)} | ${m.fullRawBytes} | ${m.fullGzipBytes} | ${m.withoutEventsRawBytes} | ${m.withoutEventsGzipBytes} | ${mib(m.getHeapBytes)} | ${mib(m.postHeapBytes)} |`);
  }
  for (const {size, mix, rejections, batchRejections, roundTrip} of rows) {
    console.log(`\nN=${size} mix ${JSON.stringify(mix)}`);
    console.log(`N=${size} JSON round-trip ${JSON.stringify(roundTrip)}`);
    if (count(rejections) || count(batchRejections)) {
      console.error(`N=${size} validation failures ${JSON.stringify({history: rejections, post: batchRejections})}`);
      process.exitCode = 1;
    }
  }
  if (values.json) writeFileSync(values.json, JSON.stringify(report, null, 2) + '\n');
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main();
