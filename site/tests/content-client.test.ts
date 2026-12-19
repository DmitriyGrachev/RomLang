import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { academyUnits } from '../lib/course/academy.ts';
import { ContentLoadError, createContentClient, type ContentIndex } from '../lib/course/content-client.ts';
import { coverageLink } from '../lib/course/coverage-material.ts';
import { catalog, examB2, lifeUnits, modules } from '../lib/course/data.ts';
import { endingCards } from '../lib/course/ending-cards.ts';
import { ContentVersionBehind, ContentVersionChanged, LazyCatalog, LazyCatalogReplayUnsupported } from '../lib/course/lazy-catalog.ts';
import { createAccumulator, reduceEvents, validateEvent } from '../lib/course/records.ts';
import type { LearningEvent } from '../lib/course/types.ts';
import { generate } from '../scripts/bench-event-log.mjs';
import { buildContentBundles } from '../scripts/build-content-bundles.mjs';
import { supplementalEvents } from './fixtures/learning-events.ts';

const directory = mkdtempSync(join(tmpdir(), 'romlang-content-client-'));
after(() => rmSync(directory, { recursive: true, force: true }));
const { contentHash, bundlePaths } = buildContentBundles(directory);
const indexPath = '/content/index.json';
const itemPath = (group: string, id: string) => `/content/${encodeURI(bundlePaths[`${group}/${id}.json`])}`;

function indexFixtureFragment(index: ContentIndex, key: string, bundle: unknown) {
  const body = JSON.stringify(bundle) + '\n';
  const hash = createHash('sha256').update(body).digest('hex');
  index.bundlePaths[key] = hash + '/' + key;
  return { path: '/content/' + index.bundlePaths[key], body };
}

async function fetchFromDisk(path: string) {
  assert(path.startsWith('/content/'), path);
  try {
    return new Response(await readFile(join(directory, decodeURIComponent(path.slice('/content/'.length))), 'utf8'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return new Response(null, { status: 404 });
    throw error;
  }
}

function fixture() {
  const requests: string[] = [];
  const client = createContentClient((path) => {
    requests.push(path);
    return fetchFromDisk(path);
  });
  return { client, requests, lazy: new LazyCatalog(client) };
}

test('Ключ фразы загружается отдельно для проверки и импорта', async () => {
  const {client, requests, lazy} = fixture();
  const wordId = 'phrase.A0.09.01';
  const state = createAccumulator(catalog).snapshot;
  const event: LearningEvent = {id: 'phrase.review', at: '2026-12-19T10:00:00Z', type: 'wordReview',
    payload: {wordId, mode: 'recall', answer: 'Buna ziua!', assisted: false}};
  const checked = await lazy.validatePending(event, state);
  assert.deepEqual(checked, validateEvent(event, catalog, state));
  assert.deepEqual(requests, [indexPath, itemPath('phrases', 'A0')]);
  assert.ok((await client.loadToday()).wordIds.includes(wordId));
  const forged = {...checked, payload: {...checked.payload, answer: 'greșit'}};
  const imported = validateEvent(forged, catalog, state, 'import');
  assert.equal(reduceEvents([imported], catalog).wordAttempts[wordId][0].correct, false);
  assert.equal(reduceEvents([checked], catalog).wordAttempts[wordId][0].correct, true);
});

test('caches the index and deduplicates concurrent and repeated chapter loads', async () => {
  const { client, requests } = fixture();
  const id = catalog.studyChapters.keys().next().value!;
  const [first, second, index] = await Promise.all([
    client.loadChapter(id), client.loadChapter(id), client.loadIndex(),
  ]);
  assert.equal(first.chapter.id, id);
  assert.equal(index.contentHash, contentHash);
  assert.equal(first, second);
  assert.equal(first, await client.loadChapter(id));
  assert.deepEqual(requests, [indexPath, itemPath('deep', id)]);
});

test('resolves the first A0 chapter’s CEFR link without loading the textbook search shard', async () => {
  const { client, requests } = fixture();
  const id = 'G.A0.01';
  const { chapter, sources } = await client.loadChapter(id);
  assert(chapter.sourceIds.includes('cefr'));
  assert.equal(new URL(sources.cefr.url).hostname, 'www.coe.int');
  assert.deepEqual(requests, [indexPath, itemPath('deep', id)]);
});

test('loads Today and Route from the immutable paths in the index', async () => {
  const { client, requests } = fixture();
  const index = await client.loadIndex();
  const [today, route] = await Promise.all([client.loadToday(), client.loadRoute()]);
  assert.equal(today.chapters[0].id, index.deep[0].id);
  assert.equal(route.modules[0].id, index.modules[0].id);
  for (const key of ['today.json', 'route.json']) {
    assert.match(index.bundlePaths[key], /^[a-f0-9]{64}\//);
  }
  assert.deepEqual(requests, [indexPath,
    `/content/${index.bundlePaths['today.json']}`, `/content/${index.bundlePaths['route.json']}`,
  ]);
});

test('reports an unknown ID as missing', async () => {
  const { client, requests } = fixture();
  await assert.rejects(client.loadLesson('absent'), (error: unknown) =>
    error instanceof ContentLoadError && error.kind === 'missing' && error.path === 'lesson/absent.json');
  // An id absent from the cached index triggers exactly one index refresh before failing.
  assert.deepEqual(requests, [indexPath, indexPath]);
});

test('refreshes a stale index once and signals the new content version', async () => {
  const id = catalog.studyChapters.keys().next().value!;
  const stale = `old/deep/${id}.json`;
  const requests: [string, RequestCache | undefined][] = [];
  const client = createContentClient(async (path, init) => {
    requests.push([path, init?.cache]);
    if (path === indexPath && init?.cache !== 'no-store') {
      return Response.json({ contentHash: 'old', bundlePaths: { [`deep/${id}.json`]: stale } });
    }
    return fetchFromDisk(path);
  });
  const updates: string[] = [];
  const unsubscribe = client.onContentUpdated(index => updates.push(index.contentHash));
  const [first, second] = await Promise.all([client.loadChapter(id), client.loadChapter(id)]);
  assert.equal(first.chapter.id, id);
  assert.equal(first, second);
  assert.equal((await client.loadIndex()).contentHash, contentHash);
  assert.deepEqual(updates, [contentHash]);
  assert.deepEqual(requests, [
    [indexPath, 'no-cache'], [`/content/${encodeURI(stale)}`, undefined],
    [indexPath, 'no-store'], [itemPath('deep', id), undefined],
  ]);
  unsubscribe();
});

test('reports network failures and retries the failed load', async () => {
  const cause = new TypeError('offline');
  let offline = true;
  const client = createContentClient(path => {
    if (offline) throw cause;
    return fetchFromDisk(path);
  });
  await assert.rejects(client.loadIndex(), (error: unknown) =>
    error instanceof ContentLoadError && error.kind === 'network' && error.cause === cause);
  offline = false;
  assert.equal((await client.loadIndex()).contentHash, contentHash);
});

test('signals a new content version on the first successful index load after a failed refresh', async () => {
  const id = 'G.A0.01';
  let indexRequests = 0;
  const client = createContentClient(async path => {
    if (path === indexPath) {
      indexRequests++;
      if (indexRequests === 1) return Response.json({ contentHash: 'old', bundlePaths: {} });
      if (indexRequests === 2) return new Response(null, { status: 503 });
    }
    return fetchFromDisk(path);
  });
  const updates: string[] = [];
  client.onContentUpdated(index => updates.push(index.contentHash));
  await assert.rejects(client.loadChapter(id), { kind: 'network' });
  assert.deepEqual(updates, []);
  assert.equal((await client.loadChapter(id)).chapter.id, id);
  await client.loadIndex();
  assert.deepEqual(updates, [contentHash]);
  assert.equal(indexRequests, 3);
});

function validateWithBoth(rawEvents: LearningEvent[], lazy: LazyCatalog) {
  const full = createAccumulator(catalog);
  for (const raw of rawEvents) {
    const expected = validateEvent(raw, catalog, full.snapshot);
    const actual = validateEvent(raw, lazy, full.snapshot);
    assert.equal(JSON.stringify(actual), JSON.stringify(expected), `${raw.type}/${raw.id}`);
    full.append(expected);
  }
  return full.snapshot.events;
}

test('preloads a cold attempt from its life bundle despite its teaching lesson owner', async () => {
  const { client, lazy, requests } = fixture();
  const exerciseId = 'A1.22.e501';
  assert.equal((await client.loadIndex()).exerciseOwner[exerciseId], 'A1.22');
  const attempt: LearningEvent = {
    id: 'pending.life',
    at: '2025-12-01T15:00:00.000Z',
    type: 'attempt',
    payload: { exerciseId, answer: catalog.exercises.get(exerciseId)!.answers[0] },
  };
  await lazy.preloadForEvents([attempt]);
  assert.deepEqual(requests, [indexPath, itemPath('life', 'LIFE.A1.SHOP')]);
  assert.equal(validateWithBoth([attempt], lazy).length, 1);
});

test('keeps a new exercise pending until the newer release index is available', async () => {
  const current = await fixture().client.loadIndex();
  const exercise = catalog.exercises.get('A1.01.e1')!;
  const old = structuredClone(current);
  old.contentHash = 'old';
  delete old.fragmentOwners.exerciseBundles[exercise.id];
  const indexRequests: (RequestCache | undefined)[] = [];
  let published = false;
  const client = createContentClient(async (path, init) => {
    if (path !== indexPath) return fetchFromDisk(path);
    indexRequests.push(init?.cache);
    return Response.json(published ? current : old);
  });
  const lazy = new LazyCatalog(client);
  await lazy.preloadForEvents([]);
  const attempt: LearningEvent = {
    id: 'new-release-attempt', at: '2025-12-01T15:00:00.000Z', type: 'attempt',
    payload: { exerciseId: exercise.id, answer: exercise.answers[0] },
  };
  const accumulator = createAccumulator(catalog);
  const before = JSON.stringify(accumulator.snapshot);
  const validate = () => lazy.validatePending(attempt, accumulator.snapshot);
  await assert.rejects(validate(), ContentVersionBehind);
  assert.equal(JSON.stringify(accumulator.snapshot), before);
  assert.deepEqual(indexRequests, ['no-cache', 'no-store']);
  published = true;
  assert.deepEqual(await validate(), validateEvent(attempt, catalog, accumulator.snapshot));
  assert.deepEqual(indexRequests, ['no-cache', 'no-store', 'no-store']);
});

test('a cold index 404 uses the one refresh available to pending validation', async () => {
  const event: LearningEvent = {
    id: 'cold-index', at: '2025-12-01T15:00:00.000Z', type: 'attempt',
    payload: { exerciseId: 'A1.01.e1', answer: '' },
  };
  const state = createAccumulator(catalog).snapshot;
  const lessonPath = itemPath('lesson', 'A1.01');
  for (const failure of [null, indexPath, lessonPath]) {
    const requests: [string, RequestCache | undefined][] = [];
    const lazy = new LazyCatalog(createContentClient((path, init) => {
      requests.push([path, init?.cache]);
      if (requests.length === 1 || path === failure) return Promise.resolve(new Response(null, { status: 404 }));
      return fetchFromDisk(path);
    }));
    if (failure) {
      await assert.rejects(lazy.validatePending(event, state), { name: 'ContentVersionBehind', id: failure });
    } else {
      assert.deepEqual(await lazy.validatePending(event, state), validateEvent(event, catalog, state));
    }
    assert.deepEqual(requests, [
      [indexPath, 'no-cache'], [indexPath, 'no-store'],
      ...(failure === indexPath ? [] : [[lessonPath, undefined]]),
    ]);
  }
});

test('validatePending retries an unresolved exercise and keeps the input intact', async () => {
  const { lazy, requests } = fixture();
  const attempt: LearningEvent = {
    id: 'unknown-attempt', at: '2025-12-01T15:00:00.000Z', type: 'attempt',
    payload: { exerciseId: 'unknown-exercise', answer: '' },
  };
  const original = structuredClone(attempt);
  const state = createAccumulator(catalog).snapshot;
  await assert.rejects(lazy.validatePending(attempt, state), { name: 'ContentVersionBehind', id: 'unknown-exercise' });
  assert.deepEqual(requests, [indexPath, indexPath]);
  assert.deepEqual(attempt, original);
  assert.deepEqual(state, createAccumulator(catalog).snapshot);
});

test('rejects cached grading keys after another client load switches the content version', async () => {
  const source = fixture().client;
  const current = await source.loadIndex();
  const exercise = catalog.exercises.get('A1.01.e1')!;
  const old = structuredClone(current);
  old.contentHash = 'old';
  const bundle = await source.loadLesson('A1.01');
  bundle.lesson.exercises.find(item => item.id === exercise.id)!.answers = ['answer from release A'];
  const fragment = indexFixtureFragment(old, 'lesson/A1.01.json', bundle);
  let published = false;
  const client = createContentClient(async path => {
    if (path === indexPath) return Response.json(published ? current : old);
    return path === fragment.path ? new Response(fragment.body) : fetchFromDisk(path);
  });
  const attempt: LearningEvent = {
    id: 'changed-answer', at: '2025-12-01T15:00:00.000Z', type: 'attempt',
    payload: { exerciseId: exercise.id, answer: exercise.answers[0] },
  };
  const lazy = new LazyCatalog(client);
  await lazy.preloadForEvents([attempt]);
  const accumulator = createAccumulator(catalog);
  const before = JSON.stringify(accumulator.snapshot);
  const validate = () => validateEvent(attempt, lazy, accumulator.snapshot);
  assert.equal((validate().payload.result as { correct: boolean }).correct, false);

  published = true;
  await client.revalidateIndex(old.contentHash);
  assert.throws(() => lazy.assertPreloaded([attempt]), ContentVersionChanged);
  await assert.rejects(lazy.preloadForEvents([attempt]), ContentVersionChanged);
  assert.throws(validate, ContentVersionChanged);
  assert.equal(JSON.stringify(accumulator.snapshot), before);

  const fresh = new LazyCatalog(client);
  await fresh.preloadForEvents([attempt]);
  assert.equal(validateWithBoth([attempt], fresh).length, 1);
});

test('rejects replay with a cold or loaded LazyCatalog before inspecting events', async () => {
  const { lazy, requests } = fixture();
  const attempt: LearningEvent = {
    id: 'historical-attempt', at: '2025-12-01T15:00:00.000Z', type: 'attempt',
    payload: { exerciseId: 'A1.01.e1', answer: '' },
  };
  const unreadable: LearningEvent = {
    ...attempt,
    get id() { return assert.fail('replay inspected a stored event'); },
  };
  const assertGuard = () => {
    assert.throws(() => reduceEvents([unreadable], lazy), LazyCatalogReplayUnsupported);
    assert.throws(() => createAccumulator(lazy, [unreadable]), LazyCatalogReplayUnsupported);
    assert.throws(() => createAccumulator(lazy), LazyCatalogReplayUnsupported);
  };
  assertGuard();
  assert.deepEqual(requests, []);
  await lazy.preloadForEvents([attempt]);
  assertGuard();
});

test('revalidates when a new study exercise is missing from an existing chapter', async () => {
  const chapterId = 'G.A0.01';
  const exercise = catalog.studyChapters.get(chapterId)!.exercises.find(item =>
    item.mode === 'practice' && item.answers.length > 0)!;
  const source = fixture().client;
  const current = await source.loadIndex();
  const old = structuredClone(current);
  old.contentHash = 'old';
  delete old.exerciseOwner[exercise.id];
  const bundle = await source.loadChapter(chapterId);
  bundle.chapter.exercises = bundle.chapter.exercises.filter(item => item.id !== exercise.id);
  const fragment = indexFixtureFragment(old, 'deep/' + chapterId + '.json', bundle);
  let published = false;
  const requests: string[] = [];
  const client = createContentClient(async path => {
    requests.push(path);
    if (path === indexPath) return Response.json(published ? current : old);
    return path === fragment.path ? new Response(fragment.body) : fetchFromDisk(path);
  });
  const lazy = new LazyCatalog(client);
  const attempt: LearningEvent = {
    id: 'new-chapter-exercise', at: '2025-12-01T15:00:00.000Z', type: 'study',
    payload: { chapterId, action: 'attempt', exerciseId: exercise.id, answer: exercise.answers[0] },
  };
  const accumulator = createAccumulator(catalog);
  await assert.rejects(lazy.validatePending(attempt, accumulator.snapshot), { name: 'ContentVersionBehind', id: exercise.id });
  assert.deepEqual(requests, [indexPath, fragment.path, indexPath, fragment.path]);
  const before = JSON.stringify(accumulator.snapshot);
  assert.throws(() => validateEvent(attempt, lazy, accumulator.snapshot), ContentVersionBehind);
  assert.equal(JSON.stringify(accumulator.snapshot), before);

  published = true;
  await assert.rejects(lazy.validatePending(attempt, accumulator.snapshot), ContentVersionChanged);
  const fresh = new LazyCatalog(client);
  await fresh.preloadForEvents([attempt]);
  assert.deepEqual(requests.slice(-2), [indexPath, itemPath('deep', chapterId)]);
  assert.equal(validateWithBoth([attempt], fresh)[0].payload.status, 'correct');
});

for (const [action, field] of [
  ['help', 'targetId'],
  ['review', 'targetId'],
  ['review', 'objectiveId'],
] as const) {
  test(`rejects missing study ${action} ${field} during pending validation`, async () => {
    const { lazy, requests } = fixture();
    const chapterId = 'G.A0.01';
    const id = 'missing-chapter-item';
    const event: LearningEvent = {
      id: 'missing-study-reference', at: '2025-12-01T15:00:00.000Z', type: 'study',
      payload: { chapterId, action, [field]: id, answer: 'Am fost la piata.' },
    };
    const error = { name: 'ContentVersionBehind', id };
    const accumulator = createAccumulator(catalog);
    await assert.rejects(lazy.validatePending(event, accumulator.snapshot), error);
    assert.deepEqual(requests, [indexPath, itemPath('deep', chapterId), indexPath, itemPath('deep', chapterId)]);
    const before = JSON.stringify(accumulator.snapshot);
    const original = structuredClone(event);
    assert.throws(() => validateEvent(event, lazy, accumulator.snapshot), error);
    assert.equal(JSON.stringify(accumulator.snapshot), before);
    assert.deepEqual(event, original);
  });
}

test('accepts exercise and chapter-level help targets and reviews without a target', async () => {
  const { lazy } = fixture();
  const chapterId = 'G.A0.01';
  const exerciseId = catalog.studyChapters.get(chapterId)!.exercises[0].id;
  const targets = [exerciseId, ...['listen', 'writing', 'speaking'].flatMap(skill =>
    ['main', 'transfer'].map(scenario => `${chapterId}.${skill}.${scenario}`))];
  const help: LearningEvent[] = targets.map(targetId => ({
    id: targetId, at: '2025-12-01T15:00:00.000Z', type: 'study',
    payload: { chapterId, action: 'help', targetId },
  }));
  const review: LearningEvent = {
    id: 'untargeted-review', at: '2025-12-01T15:00:00.000Z', type: 'study',
    payload: { chapterId, action: 'review', answer: 'Am fost la piata.' },
  };
  const events = [...help, review];
  await lazy.preloadForEvents(events);
  assert.equal(validateWithBoth(events, lazy).length, events.length);
});

test('validates 5,000 seeded pending events byte for byte with the full catalog', async () => {
  const raw: LearningEvent[] = [];
  const { events, rejections } = generate(5000, 1, (event: LearningEvent) => raw.push(event));
  assert.deepEqual(rejections, {});
  assert.equal(events.length, 5000);
  const { lazy } = fixture();
  await lazy.preloadForEvents(raw);
  validateWithBoth(raw.slice(0, events.length), lazy);
});

test('pending validation preserves full-catalog bytes or reports a damaged fragment', async t => {
  const types = new Set<LearningEvent['type']>();
  const counts = { identical: 0, missing: 0, integrity: 0, recovered: 0 };
  const trusted = createContentClient(fetchFromDisk);
  const index = await trusted.loadIndex();

  for (const seed of [1, 17, 293]) {
    const rawEvents: LearningEvent[] = [];
    const { events, rejections } = generate(120, seed, (raw: LearningEvent) => rawEvents.push(raw));
    assert.deepEqual(rejections, {});
    rawEvents.length = events.length;
    if (seed === 1) {
      supplementalEvents((type, payload) => {
        const id = 'property.' + rawEvents.length;
        rawEvents.push({ id, type, at: '2025-12-01T15:00:00.000Z', payload });
        return id;
      });
    }

    // Use the actual preload calls to associate each event with its grading fragment.
    const representatives = new Map<string, LearningEvent>();
    const paths: (string | undefined)[] = [];
    for (const raw of rawEvents) {
      let path: string | undefined;
      const probe = new LazyCatalog({
        ...trusted,
        loadFragment: (release, group, id, reload) => {
          path = itemPath(group, id);
          return trusted.loadFragment(release, group, id, reload);
        },
      });
      await probe.preloadForEvents([raw]);
      if (path) representatives.set(path, raw);
      paths.push(path);
    }
    const referencedPaths = [...representatives.keys()];
    const full = createAccumulator(catalog);
    let roll = seed;
    for (const [i, raw] of rawEvents.entries()) {
      types.add(raw.type);
      roll = (Math.imul(roll, 1664525) + 1013904223) >>> 0;
      const dependency = paths[i];
      const damagedPath = (roll % 4 !== 0 && dependency) || referencedPaths[roll % referencedPaths.length];
      const fault = (roll & 8) === 0 ? 'missing' : 'integrity';
      const repair = (roll & 16) === 0;
      const label = 'seed=' + seed + ', event=' + raw.type + '/' + raw.id;
      let faults = 0;
      const damagedClient = createContentClient(async (path, init) => {
        assert.equal(path, damagedPath, label);
        if (repair && init?.cache === 'no-store') return fetchFromDisk(path);
        faults++;
        if (fault === 'missing') return new Response(null, { status: 404 });
        const bundle = await (await fetchFromDisk(path)).json();
        const body = JSON.stringify(bundle, (key, value) => {
          if (key === 'answers' && Array.isArray(value) && value.every(item => typeof item === 'string')) {
            return ['stale answer key'];
          }
          if (key === 'title' || key === 'transferPrompt' || key === 'tag') return 'Stale text';
          return value;
        });
        return new Response(body + '\n');
      });
      const lazy = new LazyCatalog({
        ...trusted,
        loadIndex: () => Promise.resolve(index),
        revalidateIndex: () => Promise.resolve(index),
        loadFragment: (release, group, id, reload) =>
          (itemPath(group, id) === damagedPath ? damagedClient : trusted).loadFragment(release, group, id, reload),
      });
      await lazy.preloadForEvents(
        [...representatives].filter(([path]) => path !== damagedPath).map(([, event]) => event),
      );

      const state = full.snapshot;
      const expected = validateEvent(raw, catalog, state);
      const before = JSON.stringify(state);
      if (damagedPath === dependency && !repair) {
        await assert.rejects(lazy.validatePending(raw, state), error => {
          assert(error instanceof ContentVersionBehind, label);
          assert(error.cause instanceof ContentLoadError, label);
          assert.equal(error.cause.kind, fault, label);
          return true;
        });
        counts[fault]++;
        assert.equal(faults, 2, label);
      } else {
        const actual = await lazy.validatePending(raw, state);
        assert.equal(JSON.stringify(actual), JSON.stringify(expected), label);
        counts.identical++;
        if (damagedPath === dependency) counts.recovered++;
        assert.equal(faults, damagedPath === dependency ? 1 : 0, label);
      }
      assert.equal(JSON.stringify(state), before, label);
      full.append(expected);
    }
  }
  assert.equal(types.size, 20);
  assert(counts.missing > 0 && counts.integrity > 0 && counts.recovered > 0);
  t.diagnostic(
    (counts.identical + counts.missing + counts.integrity) + ' cases across ' + types.size + ' types. ' +
    counts.identical + ' byte-identical (' + counts.recovered + ' recovered), ' +
    counts.missing + ' missing and ' + counts.integrity + ' altered fragments rejected.',
  );
});

test('validates a transfer submission against the loaded chapter prompt', async () => {
  const chapter = [...catalog.studyChapters.values()].find(item =>
    item.objectives.some(({ id }) => coverageLink(id).transferPrompt))!;
  const { id: objectiveId } = chapter.objectives.find(({ id }) => coverageLink(id).transferPrompt)!;
  const { lazy } = fixture();
  const event: LearningEvent = {
    id: 'transfer-review', at: '2025-12-01T15:00:00.000Z', type: 'study',
    payload: { chapterId: chapter.id, objectiveId, action: 'review', answer: 'Am fost la piata.' },
  };
  const snapshot = createAccumulator(catalog).snapshot;
  const validated = await lazy.validatePending(event, snapshot);
  assert.deepEqual(validated, validateEvent(event, catalog, snapshot));
  assert.equal(validated.payload.prompt, coverageLink(objectiveId).transferPrompt);
});

test('pending events recover after a one-time fragment reload', async () => {
  const chapterId = 'G.A0.01';
  const objectiveId = 'G.A0.01.o2';
  const raw: LearningEvent = {
    id: 'recover-transfer', at: '2025-12-01T15:00:00.000Z', type: 'study',
    payload: { chapterId, objectiveId, action: 'review', answer: 'Am fost la piata.' },
  };
  const state = createAccumulator(catalog).snapshot;
  const stored = validateEvent(raw, catalog, state);
  const bundlePath = itemPath('deep', chapterId);
  const requests: [string, RequestCache | undefined][] = [];
  const lazy = new LazyCatalog(createContentClient(async (path, init) => {
    requests.push([path, init?.cache]);
    const response = await fetchFromDisk(path);
    if (path !== bundlePath || init?.cache === 'no-store') return response;
    const bundle = await response.json() as { coverage: Record<string, unknown> };
    delete bundle.coverage[objectiveId];
    return Response.json(bundle);
  }));
  assert.deepEqual(await lazy.validatePending(raw, state), stored);
  assert.deepEqual(requests, [[indexPath, 'no-cache'], [bundlePath, undefined],
    [indexPath, 'no-store'], [bundlePath, 'no-store']]);
});

test('bad answer shape keeps its validation error without refreshing the index', async () => {
  const { lazy, requests } = fixture();
  const bad: LearningEvent = {
    id: 'bad-answer', at: '2025-12-01T15:00:00.000Z', type: 'attempt',
    payload: { exerciseId: 'A1.01.e1', answer: [] },
  };
  await assert.rejects(lazy.validatePending(bad, createAccumulator(catalog).snapshot), { name: 'Error', message: 'Некорректный текст' });
  assert.deepEqual(requests, [indexPath, itemPath('lesson', 'A1.01')]);
});

test('refreshes a stale production rubric before filtering criteria', async () => {
  const requests: [string, RequestCache | undefined][] = [];
  const lazy = new LazyCatalog(createContentClient(async (path, init) => {
    requests.push([path, init?.cache]);
    const response = await fetchFromDisk(path);
    if (path !== indexPath || init?.cache === 'no-store') return response;
    const index: ContentIndex = await response.json();
    index.productionCriteria['A1.01'] = 2;
    return Response.json(index);
  }));
  const event: LearningEvent = {
    id: 'production-criteria', at: '2025-12-01T15:00:00.000Z', type: 'production',
    payload: { lessonId: 'A1.01', text: 'Scriu un mesaj.', criteria: [2] },
  };
  const state = createAccumulator(catalog).snapshot;
  const expected = validateEvent(event, catalog, state);
  assert.deepEqual(expected.payload.criteria, [2]);
  assert.deepEqual(await lazy.validatePending(event, state), expected);
  assert.deepEqual(requests, [[indexPath, 'no-cache'], [indexPath, 'no-store']]);

  event.payload.criteria = [2, 2, -1, 999, '1'];
  assert.deepEqual(await lazy.validatePending(event, state), validateEvent(event, catalog, state));
  assert.deepEqual(requests, [[indexPath, 'no-cache'], [indexPath, 'no-store'], [indexPath, 'no-store']]);
});

test('refreshes a cached academy writing schema before rejecting a criterion', async () => {
  const { lazy, requests } = fixture();
  const taskId = 'ACA.A1.01.write';
  const schema = lazy.writingTasks;
  const path = itemPath('academy', 'ACA.A1.01');
  const event: LearningEvent = {
    id: 'writing-criteria', at: '2025-12-01T15:00:00.000Z', type: 'writing',
    payload: { taskId, action: 'revision', text: 'Scriu un mesaj.', criteria: [], modelViewed: false },
  };
  const state = createAccumulator(catalog).snapshot;
  await lazy.preloadForEvents([event]);
  const current = schema.get(taskId)!;
  event.payload.criteria = [current.main - 1];
  schema.set(taskId, { ...current, main: current.main - 1 });
  assert.deepEqual(await lazy.validatePending(event, state), validateEvent(event, catalog, state));
  assert.deepEqual(requests, [indexPath, path, indexPath, path]);

  event.payload.criteria = [current.main];
  await assert.rejects(lazy.validatePending(event, state), { name: 'Error', message: 'Некорректные критерии письма' });
  assert.deepEqual(requests, [indexPath, path, indexPath, path, indexPath, path]);
});

test('preserves the validation error for an incompatible exam paper and profile', async () => {
  const { lazy, requests } = fixture();
  const start: LearningEvent = {
    id: 'incompatible-exam-profile', at: '2025-12-01T15:00:00.000Z', type: 'exam',
    payload: {
      action: 'start', sessionId: 'incompatible-paper', paperId: 'EX.B2.P1', paperVersion: '1.0.0',
      profileVersion: '2026-11-23-written', mode: 'learning',
    },
  };
  const state = createAccumulator(catalog).snapshot;
  const error = { name: 'Error', message: 'Вариант относится к другой версии профиля' };
  assert.throws(() => validateEvent(start, catalog, state), error);
  await assert.rejects(lazy.validatePending(start, state), error);
  const paperPath = itemPath('exam', 'EX.B2.P1');
  assert.deepEqual(requests, [indexPath, paperPath, indexPath, paperPath]);
});

test('rejects an exam start when its paper edition exists but its archived profile is missing', async () => {
  const { examProfile } = catalog;
  const paper = [...catalog.examPapers.values()].find(item =>
    item.profileVersion && item.profileVersion !== examProfile.version)!;
  const profileVersion = paper.profileVersion!;
  const source = fixture().client;
  const index = await source.loadIndex();
  const bundle = await source.loadExam(paper.id);
  assert('profiles' in bundle);
  delete bundle.profiles[profileVersion];
  const fragment = indexFixtureFragment(index, 'exam/' + paper.id + '.json', bundle);
  const requests: string[] = [];
  const client = createContentClient(async path => {
    requests.push(path);
    if (path === indexPath) return Response.json(index);
    return path === fragment.path ? new Response(fragment.body) : fetchFromDisk(path);
  });
  const lazy = new LazyCatalog(client);
  const start: LearningEvent = {
    id: 'missing-exam-profile', at: '2025-12-01T15:00:00.000Z', type: 'exam',
    payload: { action: 'start', sessionId: 'archived-paper', paperId: paper.id, paperVersion: paper.version, mode: 'learning' },
  };
  const validated = validateEvent(start, catalog, createAccumulator(catalog).snapshot);
  assert.equal(validated.payload.profileVersion, profileVersion);
  const error = { name: 'ContentVersionBehind', id: profileVersion };
  const accumulator = createAccumulator(catalog);
  await assert.rejects(lazy.validatePending(start, accumulator.snapshot), error);
  assert.deepEqual(requests, [indexPath, fragment.path, indexPath, fragment.path]);
  assert.deepEqual(lazy.examPapers.get(`${paper.id}@${paper.version}`), paper);
  const before = JSON.stringify(accumulator.snapshot);
  const original = structuredClone(validated);
  assert.throws(() => validateEvent(start, lazy, accumulator.snapshot), error);
  assert.equal(JSON.stringify(accumulator.snapshot), before);
  assert.deepEqual(validated, original);
});

test('preloads only the dependencies of a cold pending queue across units', async () => {
  const { lazy, requests } = fixture();
  const pending: LearningEvent[] = [];
  const add = (type: LearningEvent['type'], payload: LearningEvent['payload']) => {
    pending.push({ id: `pending.${pending.length}`, at: '2025-12-01T15:00:00.000Z', type, payload });
  };
  const chapters = [...catalog.studyChapters.values()];
  const chapterIds = [chapters[0], chapters.at(-1)!].map(chapter => {
    const item = chapter.exercises.find(item => item.mode === 'practice' && item.answers.length)!;
    add('study', { chapterId: chapter.id, action: 'attempt', exerciseId: item.id, answer: item.answers[0] });
    return chapter.id;
  });
  const lessonId = catalog.lessonExercises.keys().next().value!;
  const lessonExercise = catalog.exercises.get(catalog.lessonExercises.get(lessonId)![0])!;
  add('attempt', { exerciseId: lessonExercise.id, answer: lessonExercise.answers[0] });
  const mission = catalog.missions.values().next().value!;
  const checkpointId = modules.find(module => module.id === mission.moduleId)!.checkpoint_id;
  add('realLife', { missionId: mission.id, text: 'Am fost la piață.' });
  const academy = academyUnits[0];
  add('writing', { taskId: academy.writing.id, action: 'draft', text: '', criteria: [], modelViewed: false });
  const life = lifeUnits[0];
  add('attempt', { exerciseId: life.exercises[0].id, answer: life.exercises[0].answers[0] });
  const word = [...catalog.wordRecall.values()].find(item => item.wordId.startsWith('ACA.B2.'))!;
  add('wordReview', { wordId: word.wordId, mode: 'recall', answer: word.answers[0] });
  add('customCard', { action: 'upsert', cardId: 'custom.pending', ro: 'carte', ru: 'книга' });
  add('wordReview', { wordId: 'custom.pending', mode: 'recall', answer: 'carte' });
  const ending = endingCards.find(card => card.group === 'î')!;
  add('endingReview', { cardId: ending.id, answer: ending.answers[0] });
  const paper = catalog.examPapers.values().next().value!;
  add('exam', { action: 'start', sessionId: 'pending-exam', paperId: paper.id, paperVersion: paper.version,
    profile: { version: paper.profileVersion }, mode: 'learning' });
  const legacyExercise = examB2.grammar[0];
  add('attempt', { exerciseId: legacyExercise.id, answer: legacyExercise.answers[0] });

  await Promise.all([lazy.preloadForEvents(pending), lazy.preloadForEvents(pending)]);
  const expectedPaths = [
    indexPath,
    ...chapterIds.map(id => itemPath('deep', id)),
    itemPath('lesson', lessonId), itemPath('lesson', checkpointId), itemPath('academy', academy.id),
    itemPath('life', life.id), itemPath('dict', 'B2'),
    itemPath('endings', ending.group), itemPath('exam', paper.id), itemPath('exam', 'legacy-b2'),
  ];
  assert.deepEqual(requests.sort(), expectedPaths.sort());
  assert.deepEqual(lazy.endingCards.get(ending.id), ending);

  assert.equal(validateWithBoth(pending, lazy).length, pending.length);
});
