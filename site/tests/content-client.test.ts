import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { academyUnits } from '../lib/course/academy.ts';
import { ContentLoadError, createContentClient } from '../lib/course/content-client.ts';
import { coverageLink } from '../lib/course/coverage-material.ts';
import { catalog, examB2, lifeUnits, modules } from '../lib/course/data.ts';
import { endingCards } from '../lib/course/ending-cards.ts';
import { ContentVersionBehind, ContentVersionChanged, FragmentNotLoaded, LazyCatalog } from '../lib/course/lazy-catalog.ts';
import { createAccumulator, reduceEvents, validateEvent } from '../lib/course/records.ts';
import type { LearningEvent } from '../lib/course/types.ts';
import { generate } from '../scripts/bench-event-log.mjs';
import { buildContentBundles } from '../scripts/build-content-bundles.mjs';

const directory = mkdtempSync(join(tmpdir(), 'romlang-content-client-'));
after(() => rmSync(directory, { recursive: true, force: true }));
const { contentHash, bundlePaths } = buildContentBundles(directory);
const indexPath = '/content/index.json';
const itemPath = (group: string, id: string) => `/content/${encodeURI(bundlePaths[`${group}/${id}.json`])}`;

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
  const partial = createAccumulator(lazy);
  for (const raw of rawEvents) {
    const expected = validateEvent(raw, catalog, full.snapshot);
    const actual = validateEvent(raw, lazy, partial.snapshot);
    assert.equal(JSON.stringify(actual), JSON.stringify(expected), `${raw.type}/${raw.id}`);
    full.append(expected);
    partial.append(actual);
  }
  assert.equal(JSON.stringify(partial.snapshot), JSON.stringify(full.snapshot));
  return full.snapshot.events;
}

for (const action of ['review', 'attempt'] as const) {
  test(`blocks replay of a study ${action} with stale objective content`, async () => {
    const chapterId = 'G.A0.01';
    const objectiveId = 'G.A0.01.o2';
    const exercise = catalog.studyChapters.get(chapterId)!.exercises.find(
      item => item.objectiveId === objectiveId && item.answers.length > 0,
    )!;
    const event = validateEvent({
      id: `stale-study-${action}`, at: '2025-12-01T15:00:00.000Z', type: 'study',
      payload: action === 'review'
        ? { chapterId, action, objectiveId, answer: 'Am fost la piata.' }
        : { chapterId, action, exerciseId: exercise.id, answer: exercise.answers[0] },
    }, catalog, createAccumulator(catalog).snapshot);
    const client = createContentClient(async path => {
      const response = await fetchFromDisk(path);
      if (path !== itemPath('deep', chapterId)) return response;
      const bundle = await response.json() as Awaited<ReturnType<typeof client.loadChapter>>;
      if (action === 'review') {
        delete bundle.coverage[objectiveId];
      } else {
        bundle.chapter.objectives = bundle.chapter.objectives.filter(item => item.id !== objectiveId);
        bundle.chapter.exercises.find(item => item.id === exercise.id)!.objectiveId = 'G.A0.01.o1';
      }
      return Response.json(bundle);
    });
    const lazy = new LazyCatalog(client);
    await lazy.preloadForEvents([event]);
    const accumulator = createAccumulator(lazy);
    const before = JSON.stringify(accumulator.snapshot);
    assert.throws(() => accumulator.append(event), ContentVersionBehind);
    assert.equal(JSON.stringify(accumulator.snapshot), before);
  });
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
  const accumulator = createAccumulator(lazy);
  const before = JSON.stringify(accumulator.snapshot);
  const replay = async () => {
    await lazy.preloadForEvents([attempt]);
    accumulator.append(attempt);
  };
  await assert.rejects(replay(), ContentVersionBehind);
  assert.equal(JSON.stringify(accumulator.snapshot), before);
  assert.deepEqual(indexRequests, ['no-cache', 'no-store']);
  published = true;
  await replay();
  assert.equal(accumulator.snapshot.xp, 5);
  assert.deepEqual(accumulator.snapshot, reduceEvents([attempt], catalog));
  assert.deepEqual(indexRequests, ['no-cache', 'no-store', 'no-store']);
});

test('an unresolved exercise still fails the preload assertion after revalidation', async () => {
  const { lazy, requests } = fixture();
  const attempt: LearningEvent = {
    id: 'unknown-attempt', at: '2025-12-01T15:00:00.000Z', type: 'attempt',
    payload: { exerciseId: 'unknown-exercise', answer: '' },
  };
  await assert.rejects(lazy.preloadForEvents([attempt]), { name: 'ContentVersionBehind', id: 'unknown-exercise' });
  assert.deepEqual(requests, [indexPath, indexPath]);
  assert.throws(() => lazy.assertPreloaded([attempt]), ContentVersionBehind);
});

test('rejects cached grading keys after another client load switches the content version', async () => {
  const current = await fixture().client.loadIndex();
  const exercise = catalog.exercises.get('A1.01.e1')!;
  const old = structuredClone(current);
  old.contentHash = 'old';
  old.bundlePaths['lesson/A1.01.json'] = 'old/lesson/A1.01.json';
  let published = false;
  const client = createContentClient(async path => {
    if (path === indexPath) return Response.json(published ? current : old);
    if (path !== '/content/old/lesson/A1.01.json') return fetchFromDisk(path);
    const bundle = await (await fetchFromDisk(itemPath('lesson', 'A1.01'))).json() as Awaited<ReturnType<typeof client.loadLesson>>;
    bundle.lesson.exercises.find(item => item.id === exercise.id)!.answers = ['answer from release A'];
    return Response.json(bundle);
  });
  const attempt: LearningEvent = {
    id: 'changed-answer', at: '2025-12-01T15:00:00.000Z', type: 'attempt',
    payload: { exerciseId: exercise.id, answer: exercise.answers[0] },
  };
  const lazy = new LazyCatalog(client);
  await lazy.preloadForEvents([attempt]);
  const accumulator = createAccumulator(lazy);
  const before = JSON.stringify(accumulator.snapshot);
  const validate = () => validateEvent(attempt, lazy, accumulator.snapshot);
  assert.equal((validate().payload.result as { correct: boolean }).correct, false);

  published = true;
  await client.revalidateIndex(old.contentHash);
  assert.throws(() => lazy.assertPreloaded([attempt]), ContentVersionChanged);
  await assert.rejects(lazy.preloadForEvents([attempt]), ContentVersionChanged);
  assert.throws(validate, ContentVersionChanged);
  assert.throws(() => accumulator.append(attempt), ContentVersionChanged);
  assert.equal(JSON.stringify(accumulator.snapshot), before);

  const fresh = new LazyCatalog(client);
  await fresh.preloadForEvents([attempt]);
  assert.equal(validateWithBoth([attempt], fresh).length, 1);
  assert.equal(reduceEvents([attempt], fresh).xp, 5);
});

test('rejects partial replay before an unloaded indexed exercise can lose XP', async () => {
  const { lazy } = fixture();
  const exercise = catalog.exercises.get('A1.01.e1')!;
  const attempt: LearningEvent = {
    id: 'historical-attempt', at: '2025-12-01T15:00:00.000Z', type: 'attempt',
    payload: { exerciseId: exercise.id, answer: exercise.answers[0] },
  };
  assert.throws(() => reduceEvents([attempt], lazy), FragmentNotLoaded);
  await lazy.preloadForEvents([]);
  assert.equal(lazy.exercises.get('unknown-id'), undefined);
  assert.throws(() => lazy.exercises.has(exercise.id), FragmentNotLoaded);
  assert.throws(() => reduceEvents([attempt], lazy), FragmentNotLoaded);
  const accumulator = createAccumulator(lazy);
  assert.throws(() => lazy.assertPreloaded([attempt]), FragmentNotLoaded);
  const before = JSON.stringify(accumulator.snapshot);
  assert.throws(() => accumulator.append(attempt), FragmentNotLoaded);
  assert.equal(JSON.stringify(accumulator.snapshot), before);
  await lazy.preloadForEvents([attempt]);
  lazy.assertPreloaded([attempt]);
  accumulator.append(attempt);
  assert.equal(accumulator.snapshot.xp, 5);
  assert.deepEqual(accumulator.snapshot, reduceEvents([attempt], catalog));
});

test('revalidates when a new study exercise is missing from an existing chapter', async () => {
  const chapterId = 'G.A0.01';
  const exercise = catalog.studyChapters.get(chapterId)!.exercises.find(item =>
    item.mode === 'practice' && item.answers.length > 0)!;
  const current = await fixture().client.loadIndex();
  const old = structuredClone(current);
  old.contentHash = 'old';
  old.bundlePaths[`deep/${chapterId}.json`] = `old/deep/${chapterId}.json`;
  delete old.exerciseOwner[exercise.id];
  let published = false;
  const requests: string[] = [];
  const client = createContentClient(async path => {
    requests.push(path);
    if (path === indexPath) return Response.json(published ? current : old);
    if (path !== `/content/old/deep/${chapterId}.json`) return fetchFromDisk(path);
    const bundle = await (await fetchFromDisk(itemPath('deep', chapterId))).json() as Awaited<ReturnType<typeof client.loadChapter>>;
    bundle.chapter.exercises = bundle.chapter.exercises.filter(item => item.id !== exercise.id);
    return Response.json(bundle);
  });
  const lazy = new LazyCatalog(client);
  const attempt: LearningEvent = {
    id: 'new-chapter-exercise', at: '2025-12-01T15:00:00.000Z', type: 'study',
    payload: { chapterId, action: 'attempt', exerciseId: exercise.id, answer: exercise.answers[0] },
  };
  await assert.rejects(lazy.preloadForEvents([attempt]), { name: 'ContentVersionBehind', id: exercise.id });
  assert.deepEqual(requests, [indexPath, `/content/old/deep/${chapterId}.json`, indexPath]);
  const accumulator = createAccumulator(lazy);
  const before = JSON.stringify(accumulator.snapshot);
  assert.throws(() => lazy.assertPreloaded([attempt]), ContentVersionBehind);
  assert.throws(() => validateEvent(attempt, lazy, accumulator.snapshot), ContentVersionBehind);
  assert.throws(() => accumulator.append(attempt), ContentVersionBehind);
  assert.equal(JSON.stringify(accumulator.snapshot), before);

  published = true;
  await assert.rejects(lazy.preloadForEvents([attempt]), ContentVersionChanged);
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
  test(`rejects missing study ${action} ${field} before validation or replay`, async () => {
    const { lazy, requests } = fixture();
    const chapterId = 'G.A0.01';
    const id = 'missing-chapter-item';
    const event: LearningEvent = {
      id: 'missing-study-reference', at: '2025-12-01T15:00:00.000Z', type: 'study',
      payload: { chapterId, action, [field]: id, answer: 'Am fost la piata.' },
    };
    const error = { name: 'ContentVersionBehind', id };
    await assert.rejects(lazy.preloadForEvents([event]), error);
    assert.deepEqual(requests, [indexPath, itemPath('deep', chapterId), indexPath]);
    const accumulator = createAccumulator(lazy);
    const before = JSON.stringify(accumulator.snapshot);
    const original = structuredClone(event);
    assert.throws(() => validateEvent(event, lazy, accumulator.snapshot), error);
    assert.throws(() => accumulator.append(event), error);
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

test('validates and replays 5,000 seeded events byte for byte with the full catalog', async () => {
  const raw: LearningEvent[] = [];
  const { events, rejections } = generate(5000, 1, (event: LearningEvent) => raw.push(event));
  assert.deepEqual(rejections, {});
  assert.equal(events.length, 5000);
  const { lazy } = fixture();
  await lazy.preloadForEvents(raw);
  validateWithBoth(raw.slice(0, events.length), lazy);
  assert.equal(JSON.stringify(reduceEvents(events, lazy)), JSON.stringify(reduceEvents(events, catalog)));
});

test('validates a transfer submission against the loaded chapter prompt', async () => {
  const chapter = [...catalog.studyChapters.values()].find(item =>
    item.objectives.some(({ id }) => coverageLink(id).transferPrompt))!;
  const { id: objectiveId } = chapter.objectives.find(({ id }) => coverageLink(id).transferPrompt)!;
  const bundlePath = itemPath('deep', chapter.id);
  const replacement = 'Describe a different situation.';
  const client = createContentClient(async path => {
    const response = await fetchFromDisk(path);
    if (path !== bundlePath) return response;
    const bundle = await response.json() as Awaited<ReturnType<typeof client.loadChapter>>;
    bundle.coverage[objectiveId].transferPrompt = replacement;
    return Response.json(bundle);
  });
  const event: LearningEvent = {
    id: 'transfer-review', at: '2025-12-01T15:00:00.000Z', type: 'study',
    payload: { chapterId: chapter.id, objectiveId, action: 'review', answer: 'Am fost la piata.' },
  };
  const lazy = new LazyCatalog(client);
  await lazy.preloadForEvents([event]);
  const snapshot = createAccumulator(catalog).snapshot;
  assert.equal(validateEvent(event, lazy, snapshot).payload.prompt, replacement);
  assert.equal(validateEvent(event, catalog, snapshot).payload.prompt, coverageLink(objectiveId).transferPrompt);
});

test('rejects an exam start when its paper edition exists but its archived profile is missing', async () => {
  const { examProfile } = catalog;
  const paper = [...catalog.examPapers.values()].find(item =>
    item.profileVersion && item.profileVersion !== examProfile.version)!;
  const profileVersion = paper.profileVersion!;
  const pathToPaper = itemPath('exam', paper.id);
  const requests: string[] = [];
  const client = createContentClient(async path => {
    requests.push(path);
    const response = await fetchFromDisk(path);
    if (path !== pathToPaper) return response;
    const bundle = await response.json() as Awaited<ReturnType<typeof client.loadExam>>;
    assert('profiles' in bundle);
    delete bundle.profiles[profileVersion];
    return Response.json(bundle);
  });
  const lazy = new LazyCatalog(client);
  const start: LearningEvent = {
    id: 'missing-exam-profile', at: '2025-12-01T15:00:00.000Z', type: 'exam',
    payload: { action: 'start', sessionId: 'archived-paper', paperId: paper.id, paperVersion: paper.version, mode: 'learning' },
  };
  const validated = validateEvent(start, catalog, createAccumulator(catalog).snapshot);
  assert.equal(validated.payload.profileVersion, profileVersion);
  const error = { name: 'ContentVersionBehind', id: profileVersion };
  await assert.rejects(lazy.preloadForEvents([start]), error);
  assert.deepEqual(requests, [indexPath, pathToPaper, indexPath]);
  assert.deepEqual(lazy.examPapers.get(`${paper.id}@${paper.version}`), paper);
  const accumulator = createAccumulator(lazy);
  const before = JSON.stringify(accumulator.snapshot);
  const original = structuredClone(validated);
  assert.throws(() => validateEvent(start, lazy, accumulator.snapshot), error);
  assert.throws(() => accumulator.append(validated), error);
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

  const validated = validateWithBoth(pending, lazy);
  // Old replay rows can lack a stored grade and attempt metadata.
  const historical = validated.map(event => {
    if (event.type !== 'attempt' && event.type !== 'wordReview' && event.type !== 'endingReview') return event;
    const { result, tag, skill, ...payload } = event.payload;
    return { ...event, payload };
  });
  assert.equal(JSON.stringify(reduceEvents(historical, lazy)), JSON.stringify(reduceEvents(historical, catalog)));
});
