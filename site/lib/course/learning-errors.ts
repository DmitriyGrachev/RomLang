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

export function validateIncomingEvent(event: LearningEvent, catalog: GradingCatalog, snapshot: Snapshot) {
  try {
    return validateEvent(event, catalog, snapshot);
  } catch (error) {
    throw new InvalidEventError(
      error instanceof Error ? error.message : 'Некорректное событие',
      typeof event?.id === 'string' ? event.id : null,
    );
  }
}
