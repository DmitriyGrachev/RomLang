import assert from 'node:assert/strict';
import test from 'node:test';
import {checkpointReceiptIds} from '../lib/course/round-checkpoint.ts';

const now = Date.parse('2026-11-30T12:00:00Z');
const day = 86_400_000;

test('a fresh ending checkpoint asks for its receipts', () => {
  const raw = JSON.stringify({started: now - day, events: ['a', 'b']});
  assert.deepEqual(checkpointReceiptIds(raw, 'events', 12_000, 20, now), ['a', 'b']);
});

test('a fresh word-card checkpoint reads startedAt', () => {
  const raw = JSON.stringify({startedAt: now - day, eventIds: ['w']});
  assert.deepEqual(checkpointReceiptIds(raw, 'eventIds', 60_000, 24, now), ['w']);
});

test('an expired checkpoint asks for nothing, so a new round can start offline', () => {
  const endings = JSON.stringify({started: now - 8 * day, events: ['a']});
  const cards = JSON.stringify({startedAt: now - 8 * day, eventIds: ['w']});
  assert.deepEqual(checkpointReceiptIds(endings, 'events', 12_000, 20, now), []);
  assert.deepEqual(checkpointReceiptIds(cards, 'eventIds', 60_000, 24, now), []);
});

test('future-dated, oversized, malformed or timestamp-less checkpoints ask for nothing', () => {
  assert.deepEqual(checkpointReceiptIds(JSON.stringify({started: now + 2 * 60_000, events: ['a']}), 'events', 12_000, 20, now), []);
  assert.deepEqual(checkpointReceiptIds(JSON.stringify({started: now, events: ['a']}), 'events', 5, 20, now), []);
  assert.deepEqual(checkpointReceiptIds('{', 'events', 12_000, 20, now), []);
  assert.deepEqual(checkpointReceiptIds(JSON.stringify({events: ['a']}), 'events', 12_000, 20, now), []);
  assert.deepEqual(checkpointReceiptIds(JSON.stringify({started: now, events: ['a', 1]}), 'events', 12_000, 20, now), []);
  assert.deepEqual(checkpointReceiptIds(null, 'events', 12_000, 20, now), []);
});
