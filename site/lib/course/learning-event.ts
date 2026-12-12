import type {LearningEvent} from './types.ts';
import type {StudyEvidence} from './deep-types.ts';
import type {StudyValidationChapter} from './study-validation.ts';

export const MAX_CLOCK_SKEW = 60_000;
export const CLOCK_RETRY = 'Часы устройств расходятся. Попробуй ещё раз через минуту.';

/** Only the submitting device orders new contacts after what it already knows.
 * Never shift timestamps of imported, queued or remotely delivered events. */
export function studyContactTime(
  chapter: Pick<StudyValidationChapter, 'id' | 'exercises'>, objectiveId: string,
  history: readonly StudyEvidence[], now: number,
) {
  const targets = new Set(chapter.exercises.filter(item => item.objectiveId === objectiveId).map(item => item.id));
  let at = now;
  for (const e of history) {
    if (e.chapterId !== chapter.id) continue;
    if (e.action === 'help' ? targets.has(e.targetId!) :
      e.action === 'attempt' && (e.objectiveId === objectiveId || targets.has(e.exerciseId!))) {
      at = Math.max(at, Date.parse(e.at) + 1);
    }
  }
  return at <= now + MAX_CLOCK_SKEW ? at : undefined;
}

export function newLearningEvent(
  type: LearningEvent['type'],
  payload: LearningEvent['payload'],
  at = new Date().toISOString(),
): LearningEvent {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  const id = Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
  return {id, type, payload, at};
}
