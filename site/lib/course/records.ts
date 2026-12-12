import {coverageLink} from './coverage-material.ts';
import {endingCardMap} from './ending-practice.ts';
import * as engine from './record-engine.ts';
import type {Catalog,GradingCatalog} from './record-engine.ts';
import type {LearningEvent,Snapshot} from './types.ts';

export {emptySnapshot} from './record-engine.ts';
export type {Catalog} from './record-engine.ts';

export function withGradingData<T extends Catalog>(catalog: T): T & Pick<GradingCatalog, 'endingCards' | 'transferPrompt'> {
  return {
    ...catalog,
    endingCards: catalog.endingCards ?? endingCardMap,
    transferPrompt: catalog.transferPrompt ?? (id => coverageLink(id).transferPrompt),
  };
}

export function validateEvent(event: LearningEvent, catalog: Catalog, snapshot: Snapshot, context: false | 'receipt' | 'import' = false): LearningEvent {
  return engine.validateEvent(event, withGradingData(catalog), snapshot, context);
}

export function createAccumulator(
  catalog: Catalog,
  events?: LearningEvent[],
  initial?: Parameters<typeof engine.createAccumulator>[2],
  keepEvents?: boolean,
) {
  return engine.createAccumulator(withGradingData(catalog), events, initial, keepEvents);
}

export function reduceEvents(events: LearningEvent[], catalog: Catalog): Snapshot {
  return engine.reduceEvents(events, withGradingData(catalog));
}
