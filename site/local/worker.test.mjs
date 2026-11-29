import test from 'node:test';
import assert from 'node:assert/strict';
import { prepareLocalRequest } from './worker.mjs';

test('accepts only loopback hostnames', () => {
  for (const host of ['127.0.0.1:5173', 'localhost:5173', '[::1]:5173']) {
    assert.ok(prepareLocalRequest(new Request(`http://${host}/`)) instanceof Request);
  }
  for (const host of ['example.com', 'localhost.example.com', '127.0.0.2']) {
    assert.equal(prepareLocalRequest(new Request(`http://${host}/`)).status, 403);
  }
});

test('replaces supplied identity headers with the deterministic local profile', () => {
  const request = prepareLocalRequest(new Request('http://127.0.0.1:5173/api/learning', {
    headers: {
      'oai-authenticated-user-id': 'another-user',
      'oai-authenticated-user-email': 'another@example.com',
      'oai-authenticated-user-custom': 'untrusted',
    },
  }));
  assert.equal(request.headers.get('oai-authenticated-user-id'), 'local_seedy');
  assert.equal(request.headers.get('oai-authenticated-user-email'), 'seedy@sites.test');
  assert.equal(request.headers.get('oai-authenticated-user-full-name'), 'Seedy');
  assert.equal(request.headers.get('oai-authenticated-user-full-name-encoding'), 'percent-encoded-utf-8');
  assert.equal(request.headers.get('oai-authenticated-user-custom'), null);
});

test('preserves POST data and Origin for the existing API guards', async () => {
  const request = prepareLocalRequest(new Request('http://127.0.0.1:5173/api/learning', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Origin: 'https://other.example' },
    body: '{"events":[]}',
  }));
  assert.equal(request.url, 'http://127.0.0.1:5173/api/learning');
  assert.equal(request.method, 'POST');
  assert.equal(request.headers.get('origin'), 'https://other.example');
  assert.equal(request.headers.get('content-type'), 'application/json');
  assert.equal(await request.text(), '{"events":[]}');
});

test('local sign-in redirects to a relative application path', () => {
  const response = prepareLocalRequest(new Request('http://127.0.0.1:5173/signin-with-chatgpt?return_to=' + encodeURIComponent('/?page=progress#export')));
  assert.equal(response.status, 302);
  assert.equal(response.headers.get('location'), '/?page=progress#export');
  assert.equal(response.headers.get('cache-control'), 'no-store');
});

test('rejects external and recursive return destinations', () => {
  for (const target of ['https://other.example/', '//other.example/', '/\\other.example/', '/signin-with-chatgpt', '/signout-with-chatgpt']) {
    const response = prepareLocalRequest(new Request('http://127.0.0.1:5173/signin-with-chatgpt?return_to=' + encodeURIComponent(target)));
    assert.equal(response.headers.get('location'), '/');
  }
});

test('local sign-out uses a safe redirect and rejects a foreign Origin', () => {
  const url = 'http://127.0.0.1:5173/signout-with-chatgpt?return_to=/';
  assert.equal(prepareLocalRequest(new Request(url, { method: 'POST' })).status, 303);
  assert.equal(prepareLocalRequest(new Request(url, { method: 'POST', headers: { Origin: 'https://other.example' } })).status, 403);
});
