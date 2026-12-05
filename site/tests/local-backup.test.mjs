import assert from 'node:assert/strict';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import {
  createSnapshot, isPortOpen, isSnapshotName, listSnapshots, pruneSnapshots, restoreSnapshot, snapshotName,
} from '../scripts/local-backup.mjs';

function workspace() {
  const root = mkdtempSync(join(tmpdir(), 'romlang-backup-'));
  const stateDir = join(root, '.wrangler', 'state');
  mkdirSync(join(stateDir, 'v3', 'd1'), { recursive: true });
  writeFileSync(join(stateDir, 'v3', 'd1', 'db.sqlite'), 'one');
  return { root, stateDir, backupsDir: join(root, 'backups') };
}

test('snapshot folder names use local time and a sortable format', () => {
  const name = snapshotName(new Date(2026, 11, 6, 4, 5, 9));
  assert.equal(name, 'state-2026-12-06_04-05-09');
  assert.ok(isSnapshotName(name));
  assert.ok(!isSnapshotName('state-before-restore-2026-12-06_04-05-09'));
  assert.ok(!isSnapshotName('../state-2026-12-06_04-05-09'));
});

test('retention keeps the 10 newest snapshots and leaves other folders alone', () => {
  const { root, stateDir, backupsDir } = workspace();
  try {
    mkdirSync(join(backupsDir, 'state-before-restore-2026-01-01_00-00-00'), { recursive: true });
    for (let day = 1; day <= 12; day += 1) {
      createSnapshot(stateDir, backupsDir, new Date(2026, 0, day, 10, 0, 0));
    }
    const names = listSnapshots(backupsDir);
    assert.equal(names.length, 10);
    assert.equal(names[0], 'state-2026-01-03_10-00-00');
    assert.equal(names.at(-1), 'state-2026-01-12_10-00-00');
    assert.ok(existsSync(join(backupsDir, 'state-before-restore-2026-01-01_00-00-00')));
    assert.deepEqual(pruneSnapshots(backupsDir, 10), []);
    assert.equal(readFileSync(join(backupsDir, names[0], 'v3', 'd1', 'db.sqlite'), 'utf8'), 'one');
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('a missing state folder is skipped without creating anything', () => {
  const root = mkdtempSync(join(tmpdir(), 'romlang-backup-'));
  try {
    const result = createSnapshot(join(root, 'nope'), join(root, 'backups'));
    assert.deepEqual(result, { skipped: true });
    assert.equal(existsSync(join(root, 'backups')), false);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('restore moves the current state aside and copies the snapshot back', () => {
  const { root, stateDir, backupsDir } = workspace();
  try {
    const { name } = createSnapshot(stateDir, backupsDir, new Date(2026, 0, 1, 10, 0, 0));
    writeFileSync(join(stateDir, 'v3', 'd1', 'db.sqlite'), 'two');
    const { savedAs } = restoreSnapshot(stateDir, backupsDir, name, new Date(2026, 0, 2, 10, 0, 0));
    assert.equal(savedAs, 'state-before-restore-2026-01-02_10-00-00');
    assert.equal(readFileSync(join(stateDir, 'v3', 'd1', 'db.sqlite'), 'utf8'), 'one');
    assert.equal(readFileSync(join(backupsDir, savedAs, 'v3', 'd1', 'db.sqlite'), 'utf8'), 'two');
    assert.throws(() => restoreSnapshot(stateDir, backupsDir, 'state-2000-01-01_00-00-00'), /не найдена/);
    assert.throws(() => restoreSnapshot(stateDir, backupsDir, '../x'), /Имя копии/);
    assert.equal(readdirSync(backupsDir).length, 2);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test('isPortOpen reports listening and closed ports', async () => {
  const server = createServer();
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  try {
    assert.equal(await isPortOpen(port), true);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
  assert.equal(await isPortOpen(port), false);
});

test('a snapshot leaves no temporary folder and a same-second start keeps the first copy', () => {
  const root = mkdtempSync(join(tmpdir(), 'romlang-snap-'));
  const state = join(root, 'state');
  const backups = join(root, 'backups');
  mkdirSync(state);
  writeFileSync(join(state, 'db.sqlite'), 'first');
  const at = new Date(2026, 11, 6, 14, 5, 9);
  const first = createSnapshot(state, backups, at);
  writeFileSync(join(state, 'db.sqlite'), 'second');
  const again = createSnapshot(state, backups, at);
  assert.equal(again.name, first.name);
  assert.deepEqual(readdirSync(backups), [first.name]);
  assert.equal(readFileSync(join(backups, first.name, 'db.sqlite'), 'utf8'), 'first');
  rmSync(root, { recursive: true, force: true });
});
