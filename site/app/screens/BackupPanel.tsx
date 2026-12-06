'use client';

import { useEffect, useRef, useState } from 'react';
import {
  BACKUP_REMINDER_DAYS, backupStatusText, browserLocalStorage, daysSinceBackup, downloadProgressFile, readLastBackup, type ProgressExport,
} from '../../lib/course/backup.ts';
import { readProgressFile } from '../../lib/course/progress-file.ts';
import { Button } from '../ds/Button.tsx';
import { Panel } from '../ds/Panel.tsx';

export type BackupLearning = {
  exportProgress: () => Promise<ProgressExport>;
  restore: (events: unknown[]) => Promise<unknown>;
};

export function BackupPanel({ accountScope, learning }: { accountScope: string | null; learning: BackupLearning }) {
  const [last, setLast] = useState<number | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const input = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- Read the per-browser backup date after hydration so the server render matches.
    setLast(readLastBackup(browserLocalStorage(), accountScope));
    setNow(Date.now());
    setLoaded(true);
  }, [accountScope]);

  async function download() {
    setBusy(true);
    setNotice('');
    try {
      const warning = await downloadProgressFile(() => learning.exportProgress(), accountScope);
      setLast(readLastBackup(browserLocalStorage(), accountScope));
      setNow(Date.now());
      if (warning) setNotice(warning);
    } catch (error) {
      setNotice((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function restore(file: File) {
    try {
      await learning.restore(await readProgressFile(file));
      setNotice('Записи объединены с текущим прогрессом. Повторы не начислили XP второй раз.');
    } catch (error) {
      setNotice((error as Error).message);
    }
  }

  return <Panel className="rl-progress-panel rl-progress-backup" aria-labelledby="rl-backup-title"
    data-stale={loaded && (last === null || daysSinceBackup(last, now) > BACKUP_REMINDER_DAYS)}>
    <h2 id="rl-backup-title">Резервная копия</h2>
    <p>{backupStatusText(last, now)}</p>
    <p className="rl-progress-backup-note">Аудиозаписи в копию не входят.</p>
    <div className="rl-progress-backup-actions">
      <Button variant="primary" disabled={busy} onClick={download}>{busy ? 'Готовим файл…' : 'Скачать копию'}</Button>
      <Button onClick={() => input.current?.click()}>Восстановить из файла</Button>
      <input ref={input} type="file" accept="application/json,.json" hidden aria-label="Файл прогресса"
        onChange={event => {
          const file = event.target.files?.[0];
          event.target.value = '';
          if (file) void restore(file);
        }} />
    </div>
    {notice && <p role="status">{notice}</p>}
  </Panel>;
}
