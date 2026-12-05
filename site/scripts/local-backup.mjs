import { cpSync, existsSync, mkdirSync, readdirSync, renameSync, rmSync, statSync } from 'node:fs';
import { createConnection } from 'node:net';
import { join } from 'node:path';

export const SNAPSHOT_PREFIX = 'state-';
export const KEEP_SNAPSHOTS = 10;
const SNAPSHOT_NAME = /^state-\d{4}-\d{2}-\d{2}_\d{2}-\d{2}-\d{2}$/;

const pad = value => String(value).padStart(2, '0');

/** Local-time stamp, e.g. 2026-12-06_14-05-09. */
export function timestamp(date = new Date()) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
    + `_${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`;
}

export function snapshotName(date = new Date()) {
  return `${SNAPSHOT_PREFIX}${timestamp(date)}`;
}

export function isSnapshotName(name) {
  return SNAPSHOT_NAME.test(name);
}

/** Names of automatic snapshots (not "before-restore" copies), oldest first. */
export function listSnapshots(backupsDir) {
  if (!existsSync(backupsDir)) return [];
  return readdirSync(backupsDir)
    .filter(name => isSnapshotName(name) && statSync(join(backupsDir, name)).isDirectory())
    .sort();
}

/** Deletes all but the newest `keep` snapshots; returns the deleted names. */
export function pruneSnapshots(backupsDir, keep = KEEP_SNAPSHOTS) {
  const names = listSnapshots(backupsDir);
  const doomed = names.slice(0, Math.max(0, names.length - keep));
  for (const name of doomed) rmSync(join(backupsDir, name), { recursive: true, force: true });
  return doomed;
}

/**
 * Copies the state folder to backups/state-<timestamp>/ and prunes old ones.
 * Returns { skipped: true } when there is no state yet, otherwise { name, pruned }.
 */
export function createSnapshot(stateDir, backupsDir, date = new Date(), keep = KEEP_SNAPSHOTS) {
  if (!existsSync(stateDir)) return { skipped: true };
  const name = snapshotName(date);
  const target = join(backupsDir, name);
  // Two starts in the same second: the first copy already holds this state.
  if (existsSync(target)) return { name, pruned: [] };
  mkdirSync(backupsDir, { recursive: true });
  // Copy under a temporary name so a failed copy never looks like a good snapshot.
  const temporary = join(backupsDir, `.tmp-${name}`);
  try {
    cpSync(stateDir, temporary, { recursive: true });
    renameSync(temporary, target);
  } catch (error) {
    rmSync(temporary, { recursive: true, force: true });
    throw error;
  }
  return { name, pruned: pruneSnapshots(backupsDir, keep) };
}

/** Resolves true when something accepts connections on host:port. */
export function isPortOpen(port, host = '127.0.0.1', timeoutMs = 1000) {
  return new Promise(resolve => {
    const socket = createConnection({ port, host });
    const done = result => { socket.destroy(); resolve(result); };
    socket.setTimeout(timeoutMs, () => done(false));
    socket.once('connect', () => done(true));
    socket.once('error', () => done(false));
  });
}

/**
 * Moves the current state to backups/state-before-restore-<timestamp>/ and copies the snapshot back.
 * Never deletes the current state: it is moved aside first.
 */
export function restoreSnapshot(stateDir, backupsDir, name, date = new Date()) {
  if (!isSnapshotName(name)) throw new Error(`Имя копии должно выглядеть как state-ГГГГ-ММ-ДД_чч-мм-сс: ${name}`);
  const source = join(backupsDir, name);
  if (!existsSync(source)) throw new Error(`Копия не найдена: ${source}`);
  let savedAs = null;
  if (existsSync(stateDir)) {
    savedAs = `${SNAPSHOT_PREFIX}before-restore-${timestamp(date)}`;
    mkdirSync(backupsDir, { recursive: true });
    renameSync(stateDir, join(backupsDir, savedAs));
  }
  try {
    cpSync(source, stateDir, { recursive: true });
  } catch (error) {
    rmSync(stateDir, { recursive: true, force: true });
    if (savedAs) renameSync(join(backupsDir, savedAs), stateDir);
    throw error;
  }
  return { restored: name, savedAs };
}
