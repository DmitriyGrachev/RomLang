import {validateEvent, type Catalog} from './records.ts';
import type {LearningEvent, Snapshot} from './types.ts';

export class InvalidRequestError extends Error {}

export class InvalidEventError extends Error {
  readonly eventId: string | null;

  constructor(message: string, eventId: string | null, cause?: unknown) {
    super(message, {cause});
    this.eventId = eventId;
  }
}

export function validateIncomingEvent(event: LearningEvent, catalog: Catalog, snapshot: Snapshot) {
  try {
    return validateEvent(event, catalog, snapshot);
  } catch (error) {
    throw new InvalidEventError(
      error instanceof Error ? error.message : 'Некорректное событие',
      typeof event?.id === 'string' ? event.id : null,
      error,
    );
  }
}
