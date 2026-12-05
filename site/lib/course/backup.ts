import { bucharestDay } from './daily-event.ts';
import { russianCount } from './curriculum.ts';
import { courseVersion } from './version.ts';

/** Backups older than this many days trigger the reminder on Today. */
export const BACKUP_REMINDER_DAYS = 7;

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

export function backupStorageKey(accountScope: string | null): string {
  return `romlang:last-backup:${accountScope ?? 'guest'}`;
}

/** Reads the last backup time (ms). Never throws: storage may be missing or blocked. */
export function readLastBackup(storage: StorageLike | null | undefined, accountScope: string | null): number | null {
  try {
    const raw = storage?.getItem(backupStorageKey(accountScope));
    const value = raw == null ? NaN : Number(raw);
    return Number.isFinite(value) && value > 0 ? value : null;
  } catch {
    return null;
  }
}

export function writeLastBackup(storage: StorageLike | null | undefined, accountScope: string | null, at: number): void {
  try {
    storage?.setItem(backupStorageKey(accountScope), String(at));
  } catch {
    // Per-viewer convenience only; the backup itself already happened.
  }
}

export function browserLocalStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage;
  } catch {
    return null;
  }
}

/** Whole Europe/Bucharest calendar days between the backup and now (never negative). */
export function daysSinceBackup(last: number, now: number): number {
  const from = bucharestDay(last);
  const to = bucharestDay(now);
  if (!from || !to) return 0;
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;
  return Math.max(0, Math.round(days));
}

export function backupStatusText(last: number | null, now: number): string {
  if (last === null) return 'Копия ещё не делалась';
  const days = daysSinceBackup(last, now);
  if (days === 0) return 'Последняя копия: сегодня';
  return `Последняя копия: ${russianCount(days, ['день', 'дня', 'дней'])} назад`;
}

/** One quiet reminder: signed-in learner with progress and no backup in the last week. */
export function backupReminderDue(input: {
  accountScope: string | null; hasProgress: boolean; last: number | null; now: number;
}): boolean {
  if (input.accountScope === null || !input.hasProgress) return false;
  if (input.last === null) return true;
  return daysSinceBackup(input.last, input.now) > BACKUP_REMINDER_DAYS;
}

export type ProgressExport = {
  events: unknown[]; conflicts?: unknown; partial?: boolean; partialReason?: string;
};

export function progressFileName(now: Date): string {
  return `romana-progress-${now.toISOString().slice(0, 10)}.json`;
}

export function buildProgressFile(result: ProgressExport, now: Date) {
  const { events, conflicts, partial, partialReason } = result;
  return {
    format: 'romana-progress', version: 1, courseVersion, exportedAt: now.toISOString(),
    events, conflicts, ...(partial ? { partial: true, partialReason } : {}),
  };
}

/**
 * Exports through the learning sync and saves the file via a browser download.
 * Returns a warning when the export was partial (empty string otherwise).
 * Throws when the export fails. A partial export is not recorded as a backup.
 */
export async function downloadProgressFile(
  exportProgress: () => Promise<ProgressExport>,
  accountScope: string | null,
): Promise<string> {
  const result = await exportProgress();
  const now = new Date();
  const url = URL.createObjectURL(new Blob([JSON.stringify(buildProgressFile(result, now), null, 2)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = progressFileName(now);
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  if (!result.partial) writeLastBackup(browserLocalStorage(), accountScope, now.getTime());
  return result.partial ? result.partialReason ?? '' : '';
}
