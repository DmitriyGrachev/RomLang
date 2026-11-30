'use client';
import {useEffect, useState} from 'react';
import {checkpointReceiptIds} from '../../lib/course/round-checkpoint';
import type {LearningEvent} from '../../lib/course/types';
import type {Learning} from './useLearning';

type CheckpointHistory = {raw: string | null; events: LearningEvent[]};

export function useRoundReceipts(
  key: string | null, field: 'eventIds' | 'events', maxBytes: number, maxIds: number, receipts: Learning['receipts'],
) {
  const [result, setResult] = useState<CheckpointHistory | Error | null>(null);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let active = true;
    async function read(): Promise<CheckpointHistory> {
      let raw: string | null = null;
      try {
        raw = key ? sessionStorage.getItem(key) : null;
      } catch {
        return {raw, events: []};
      }
      // Expiry is checked before any receipt request, so an old round never blocks a new one offline.
      const ids = checkpointReceiptIds(raw, field, maxBytes, maxIds, Date.now());
      return {raw, events: ids.length ? await receipts(ids) : []};
    }
    void read().then(value => {if (active) setResult(value)}, () => {
      if (active) setResult(new Error('Не удалось загрузить ответы сохранённого подхода.'));
    });
    return () => {active = false};
  }, [key, field, maxBytes, maxIds, receipts, attempt]);
  return {
    result,
    retry: () => {
      setResult(null);
      setAttempt(value => value + 1);
    },
  };
}
