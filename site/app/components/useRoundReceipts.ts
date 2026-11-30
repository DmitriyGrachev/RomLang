'use client';
import {useEffect, useState} from 'react';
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
      let ids: unknown;
      try {
        raw = key ? sessionStorage.getItem(key) : null;
        if (raw && raw.length <= maxBytes) ids = JSON.parse(raw)?.[field];
      } catch {
        return {raw, events: []};
      }
      if (Array.isArray(ids) && ids.length > 0 && ids.length <= maxIds && ids.every(id => typeof id === 'string')) {
        return {raw, events: await receipts(ids)};
      }
      return {raw, events: []};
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
