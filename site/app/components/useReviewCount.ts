'use client';

import {useEffect, useState} from 'react';
import type {Snapshot} from '../../lib/course/types.ts';
import {loadReviewQueueData} from '../../lib/course/view-data/review.ts';

const retryDelays = [5_000, 30_000, 120_000] as const;

export function useReviewCount(snapshot: Snapshot, accountScope: string | null, enabled: boolean) {
  const [last, setLast] = useState<{scope: string | null; count: number}>();
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let retryIndex = 0;
    let timer = setTimeout(refresh, 500);

    async function refresh() {
      try {
        const {data} = await loadReviewQueueData(snapshot, Date.now(), accountScope);
        if (!active) return;
        retryIndex = 0;
        const count = data.dueItems.length; // legacy exercises are queue items too
        setLast(previous => previous?.scope === accountScope && previous.count === count
          ? previous : {scope: accountScope, count});
        if (Number.isFinite(data.nextDue)) {
          timer = setTimeout(refresh, Math.min(2_147_483_647, Math.max(0, data.nextDue - Date.now())));
        }
      } catch {
        if (!active) return;
        timer = setTimeout(refresh, retryDelays[retryIndex]);
        retryIndex = Math.min(retryIndex + 1, retryDelays.length - 1);
      }
    }

    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [snapshot, accountScope, enabled]);

  return last?.scope === accountScope ? last.count : 0;
}
