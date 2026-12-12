import {CLOCK_RETRY, MAX_CLOCK_SKEW, studyContactTime} from './learning-event.ts';
import {validateEvent, type GradingCatalog} from './record-engine.ts';
import type {LearningEvent, Snapshot} from './types.ts';

export class InvalidRequestError extends Error {}

export class InvalidEventError extends Error {
  readonly eventId: string | null;

  constructor(message: string, eventId: string | null) {
    super(message);
    this.eventId = eventId;
  }
}

export function validateIncomingEvent(event: LearningEvent, catalog: GradingCatalog, snapshot: Snapshot, context: false | 'receipt' = false) {
  try {
    if (!context && event?.type === 'study' && (event.payload?.action === 'attempt' || event.payload?.action === 'help')) {
      const {chapterId, action, exerciseId, targetId} = event.payload;
      const chapter = catalog.studyChapters?.get(String(chapterId));
      const item = chapter?.exercises.find(e => e.id === (action === 'help' ? targetId : exerciseId));
      if (chapter && item && Number.isFinite(Date.parse(event.at))) {
        const at = studyContactTime(chapter, item.objectiveId, snapshot.study, Date.parse(event.at));
        if (at === undefined || at > Date.now() + MAX_CLOCK_SKEW) throw new Error(CLOCK_RETRY);
        if (at > Date.parse(event.at)) event = {...event, at: new Date(at).toISOString()};
      }
    }
    return validateEvent(event, catalog, snapshot, context);
  } catch (error) {
    throw new InvalidEventError(
      error instanceof Error ? error.message : 'Некорректное событие',
      typeof event?.id === 'string' ? event.id : null,
    );
  }
}
