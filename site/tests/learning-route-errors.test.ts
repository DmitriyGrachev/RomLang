import assert from 'node:assert/strict';
import {register} from 'node:module';
import test from 'node:test';
import {learningAccountScope} from '../lib/course/account-scope.ts';
import {catalog} from '../lib/course/data.ts';
import {GRADING_RULES} from '../lib/course/grading-rules.ts';
import {courseVersion} from '../lib/course/version.ts';
import {MemoryLearningStore} from '../lib/course/learning-store.ts';
import type {LearningEvent} from '../lib/course/types.ts';

const userId = 'route-error-test';
let store = new MemoryLearningStore();

export function getChatGPTUser() {
  return {userId};
}

export function createD1LearningStore() {
  return store;
}

// Load the route modules under node:test, substituting only the auth and D1 boundaries.
const loader = `
  export function resolve(specifier, context, nextResolve) {
    if (context.parentURL?.startsWith(${JSON.stringify(new URL('../app/api/learning/', import.meta.url).href)})) {
      if (specifier.endsWith('/chatgpt-auth') || specifier.endsWith('/db/learning-store')) {
        return {url: ${JSON.stringify(import.meta.url)}, shortCircuit: true};
      }
      if (specifier === 'next/server') specifier = 'next/server.js';
      if (specifier.startsWith('.')) specifier += '.ts';
    }
    return nextResolve(specifier, context);
  }
`;
register('data:text/javascript,' + encodeURIComponent(loader), import.meta.url);

const event = {id: 'answer-1', at: '2026-01-01T12:00:00.000Z', type: 'preference', payload: {minutes: 60}};

async function expectError(response: Response, status: number, fields: {code?: string; eventId?: string | null}) {
  assert.equal(response.status, status);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  const {error, ...data} = await response.json<Record<string, unknown>>();
  assert.ok(typeof error === 'string' && error.length > 0);
  assert.deepEqual(data, fields);
}

test('learning v1, v2 and import return distinguishable write errors', async t => {
  const {POST} = await import('../app/api/learning/route.ts');
  const {POST: importPost} = await import('../app/api/learning/import/route.ts');
  const expectedAccountScope = await learningAccountScope(userId);
  const body = {baseRevision: 0, expectedAccountScope, events: [event]};

  for (const {path, post, limit} of [
    {path: '/api/learning', post: POST, limit: 100},
    {path: '/api/learning?v=2', post: POST, limit: 100},
    {path: '/api/learning/import', post: importPost, limit: 5000},
  ]) {
    await t.test(path, async () => {
      const send = (raw = JSON.stringify(body), headers?: HeadersInit) =>
        post(new Request('https://app.local' + path, {method: 'POST', body: raw, headers}));

      store = new MemoryLearningStore();
      await expectError(await send('{'), 400, {code: 'invalid_request'});
      await expectError(await send('null'), 400, {code: 'invalid_request'});
      await expectError(await send(JSON.stringify({...body, events: {}})), 400, {code: 'invalid_request'});
      await expectError(await send(JSON.stringify({...body, events: Array(limit + 1).fill(event)})),
        400, {code: 'invalid_request'});
      if (path.endsWith('?v=2')) {
        await expectError(await send(JSON.stringify({...body, baseRevision: undefined})), 400, {code: 'invalid_request'});
      }
      await expectError(await send(JSON.stringify({...body, events: [{...event, payload: {minutes: 0}}]})),
        400, {code: 'invalid_event', eventId: event.id});
      await expectError(await send(JSON.stringify({...body, events: [null]})),
        400, {code: 'invalid_event', eventId: null});
      await expectError(await send(undefined, {'content-length': '6000001'}), 413, {});
      await expectError(await send(JSON.stringify({...body, expectedAccountScope: 'other'})),
        409, {code: 'ACCOUNT_CHANGED'});
      assert.equal(await store.count(userId), 0);

      let commits = 0;
      store = new class extends MemoryLearningStore {
        override async commit() {
          commits++;
          return {conflict: true} as const;
        }
      }();
      await expectError(await send(), 409, {code: 'busy'});
      assert.equal(commits, 3);

      store = new class extends MemoryLearningStore {
        override async count(): Promise<number> {
          throw new SyntaxError('Unreadable stored payload');
        }
      }();
      await expectError(await send(), 503, {code: 'unavailable'});

      store = new class extends MemoryLearningStore {
        override async count() {
          return 1;
        }
      }();
      await expectError(await send(), 503, {code: 'unavailable'});
    });
  }
});

test('v1 success still returns a snapshot with additive grading receipt fields', async () => {
  const {POST} = await import('../app/api/learning/route.ts');
  const chapterId = 'G.A0.02';
  const exerciseId = 'G.A0.02.retention.02';
  const answer = catalog.studyChapters!.get(chapterId)!.exercises.find(item => item.id === exerciseId)!.answers[0];
  store = new MemoryLearningStore();
  const expectedAccountScope = await learningAccountScope(userId);
  const response = await POST(new Request('https://app.local/api/learning', {
    method: 'POST',
    body: JSON.stringify({expectedAccountScope, events: [{
      ...event, type: 'study', payload: {chapterId, exerciseId, action: 'attempt', answer},
    }]}),
  }));
  assert.equal(response.status, 200);
  const data = await response.json<{courseVersion: string; accountScope: string; snapshot: {events: LearningEvent[]}}>();
  assert.equal(data.courseVersion, courseVersion);
  assert.equal(data.accountScope, expectedAccountScope);
  const [receipt] = data.snapshot.events;
  assert.equal(receipt.id, event.id);
  assert.equal(receipt.payload.rules, GRADING_RULES);
  assert.equal(receipt.payload.canonical, answer);
});

test('learning read routes return unavailable for store failures', async () => {
  const {GET} = await import('../app/api/learning/route.ts');
  const {GET: exportGet} = await import('../app/api/learning/export/route.ts');
  const {GET: eventsGet} = await import('../app/api/learning/events/route.ts');

  store = new class extends MemoryLearningStore {
    override async count(): Promise<number> {
      throw new Error('Read failure');
    }
    override readOrdered(): never {
      throw new Error('Read failure');
    }
    override readByIds(): never {
      throw new Error('Read failure');
    }
  }();

  await expectError(await GET(new Request('https://app.local/api/learning')), 503, {code: 'unavailable'});
  await expectError(await GET(new Request('https://app.local/api/learning?v=2')), 503, {code: 'unavailable'});
  const headers = {'X-Learning-Account-Scope': 'other', 'If-None-Match': '*'};
  await expectError(await GET(new Request('https://app.local/api/learning?v=2', {headers})), 409, {code: 'ACCOUNT_CHANGED'});
  await expectError(await exportGet(new Request('https://app.local/api/learning/export', {headers})), 409, {code: 'ACCOUNT_CHANGED'});
  await expectError(await eventsGet(new Request('https://app.local/api/learning/events?ids=answer-1', {headers})), 409, {code: 'ACCOUNT_CHANGED'});
  await expectError(await exportGet(new Request('https://app.local/api/learning/export')), 503, {code: 'unavailable'});
  await expectError(await eventsGet(new Request('https://app.local/api/learning/events?ids=answer-1')), 503, {code: 'unavailable'});
  await expectError(await exportGet(new Request('https://app.local/api/learning/export?limit=0')), 400, {code: 'invalid_request'});
  await expectError(await eventsGet(new Request('https://app.local/api/learning/events')), 400, {code: 'invalid_request'});
});

test('a v2 ETag from before the replay version forces a fresh GET at the same revision', async () => {
  const {GET} = await import('../app/api/learning/route.ts');
  const scope = await learningAccountScope(userId);
  const request = (tag: string) => new Request('https://app.local/api/learning?v=2', {
    headers: {'If-None-Match': tag, 'X-Learning-Account-Scope': scope},
  });
  store = new MemoryLearningStore();
  const obsolete = `"r0-${courseVersion}-${scope}"`;
  const fresh = await GET(request(obsolete));
  assert.equal(fresh.status, 200);
  assert.equal((await fresh.json<{revision: number}>()).revision, 0);
  const etag = fresh.headers.get('ETag');
  assert.ok(etag && etag !== obsolete);
  assert.equal((await GET(request(etag))).status, 304);
});

test('v1 and v2 accept a live review dated before its card and later unrelated writes', async t => {
  const {POST} = await import('../app/api/learning/route.ts');
  const expectedAccountScope = await learningAccountScope(userId);
  const cardId = 'custom.backdated';
  const card = {
    id: 'create-card', type: 'customCard', at: event.at,
    payload: {cardId, action: 'upsert', ro: 'mere', ru: 'яблоки'},
  };
  const review = {
    id: 'review-card', type: 'wordReview',
    at: new Date(Date.parse(card.at) - 30_000).toISOString(),
    payload: {wordId: cardId, mode: 'recall', answer: 'mere'},
  };
  const later = {...event, at: new Date(Date.parse(card.at) + 30_000).toISOString()};

  for (const path of ['/api/learning', '/api/learning?v=2']) {
    await t.test(path, async () => {
      store = new MemoryLearningStore();
      for (const [baseRevision, entry] of [card, review, later].entries()) {
        const response = await POST(new Request('https://app.local' + path, {
          method: 'POST',
          body: JSON.stringify({baseRevision, expectedAccountScope, events: [entry]}),
        }));
        assert.equal(response.status, 200, await response.text());
        assert.equal(await store.count(userId), baseRevision + 1);
      }
    });
  }
});
