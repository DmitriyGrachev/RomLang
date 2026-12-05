import type {LearningEvent} from './types.ts';

export function newLearningEvent(
  type: LearningEvent['type'],
  payload: LearningEvent['payload'],
  at = new Date().toISOString(),
): LearningEvent {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const id = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return {id, type, payload, at};
}
