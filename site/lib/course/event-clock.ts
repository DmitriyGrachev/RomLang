export const MAX_CLOCK_SKEW = 60_000;

/** A shifted event may retain the device clock for deadline calculations. */
export function originalEventTime(at: string, value: unknown) {
  if (typeof value !== 'string') throw new Error('Некорректное время устройства');
  const ms = Date.parse(value);
  const shift = Date.parse(at) - ms;
  if (!Number.isFinite(shift) || shift <= 0 || shift > MAX_CLOCK_SKEW || new Date(ms).toISOString() !== value) {
    throw new Error('Некорректное время устройства');
  }
  return value;
}
