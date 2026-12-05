import assert from 'node:assert/strict';
import test from 'node:test';
import {
  backupReminderDue, backupStatusText, buildProgressFile, daysSinceBackup, progressFileName,
  readLastBackup, writeLastBackup,
} from '../lib/course/backup.ts';

const at = (iso: string) => Date.parse(iso);
const now = at('2026-12-10T12:00:00Z');

test('status text uses Russian plurals and Bucharest days', () => {
  assert.equal(backupStatusText(null, now), 'Копия ещё не делалась');
  assert.equal(backupStatusText(at('2026-12-10T05:00:00Z'), now), 'Последняя копия: сегодня');
  assert.equal(backupStatusText(at('2026-12-09T12:00:00Z'), now), 'Последняя копия: 1 день назад');
  assert.equal(backupStatusText(at('2026-12-08T12:00:00Z'), now), 'Последняя копия: 2 дня назад');
  assert.equal(backupStatusText(at('2026-12-05T12:00:00Z'), now), 'Последняя копия: 5 дней назад');
  assert.equal(backupStatusText(at('2026-11-29T12:00:00Z'), now), 'Последняя копия: 11 дней назад');
  assert.equal(backupStatusText(at('2026-11-19T12:00:00Z'), now), 'Последняя копия: 21 день назад');
});

test('days are counted on the Bucharest calendar', () => {
  // 22:30Z on the 9th is already the 10th in Bucharest (UTC+2 in winter).
  assert.equal(daysSinceBackup(at('2026-12-09T22:30:00Z'), at('2026-12-10T01:00:00Z')), 0);
  assert.equal(daysSinceBackup(at('2026-12-09T21:30:00Z'), at('2026-12-10T01:00:00Z')), 1);
  assert.equal(daysSinceBackup(now + 86_400_000, now), 0);
});

test('reminder is due only for signed-in learners with progress and an old or missing backup', () => {
  const base = { accountScope: 'acct', hasProgress: true, last: null, now };
  assert.equal(backupReminderDue(base), true);
  assert.equal(backupReminderDue({ ...base, accountScope: null }), false);
  assert.equal(backupReminderDue({ ...base, hasProgress: false }), false);
  assert.equal(backupReminderDue({ ...base, last: at('2026-12-03T12:00:00Z') }), false);
  assert.equal(backupReminderDue({ ...base, last: at('2026-12-02T12:00:00Z') }), true);
});

test('storage is keyed per account and failures are swallowed', () => {
  const map = new Map<string, string>();
  const storage = { getItem: (k: string) => map.get(k) ?? null, setItem: (k: string, v: string) => void map.set(k, v) };
  writeLastBackup(storage, 'a', 123);
  assert.equal(readLastBackup(storage, 'a'), 123);
  assert.equal(readLastBackup(storage, 'b'), null);
  assert.equal(readLastBackup(storage, null), null);
  const broken = { getItem: () => { throw new Error('blocked'); }, setItem: () => { throw new Error('blocked'); } };
  assert.equal(readLastBackup(broken, 'a'), null);
  assert.doesNotThrow(() => writeLastBackup(broken, 'a', 1));
  assert.equal(readLastBackup(null, 'a'), null);
  map.set('romlang:last-backup:a', 'junk');
  assert.equal(readLastBackup(storage, 'a'), null);
});

test('progress file keeps the legacy export format', () => {
  const file = buildProgressFile({ events: [1], conflicts: [], partial: true, partialReason: 'x' }, new Date('2026-12-10T12:00:00Z'));
  assert.equal(file.format, 'romana-progress');
  assert.equal(file.version, 1);
  assert.deepEqual(file.events, [1]);
  assert.equal(file.partial, true);
  assert.equal(progressFileName(new Date('2026-12-10T12:00:00Z')), 'romana-progress-2026-12-10.json');
  assert.equal('partial' in buildProgressFile({ events: [] }, new Date()), false);
});
