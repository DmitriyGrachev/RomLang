const maxAge = 7 * 86_400_000;
const maxSkew = 60_000;

// At ten seconds per card, a 15-minute portion holds at most 90 cards.
export const reviewPortionMaxItems = 90;
export const reviewCheckpointMaxIds = reviewPortionMaxItems * 2;
export const reviewCheckpointMaxBytes = 192_000;
export const reviewCheckpointKey = (accountScope: string) => `romana:review:v1:${encodeURIComponent(accountScope)}`;

// Event IDs whose receipts are needed to resume a saved round.
// An expired, future-dated or malformed checkpoint needs none, so the round starts fresh
// even when receipts cannot be fetched (offline).
export function checkpointReceiptIds(
  raw: string | null, field: 'eventIds' | 'events', maxBytes: number, maxIds: number, now: number,
): string[] {
  if (!raw || raw.length > maxBytes) return [];
  let saved: Record<string, unknown> | null;
  try {
    saved = JSON.parse(raw);
  } catch {
    return [];
  }
  // Word-card checkpoints store `startedAt`; ending checkpoints store `started`.
  const started = field === 'eventIds' ? saved?.startedAt : saved?.started;
  if (typeof started !== 'number' || !Number.isFinite(started) || started > now + maxSkew || now - started > maxAge) return [];
  const ids = saved?.[field];
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > maxIds || !ids.every(id => typeof id === 'string')) return [];
  return ids;
}
