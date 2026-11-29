import type {LearningEvent} from './types.ts';
import type {OrderKey} from './learning-state.ts';

export type StoredEvent = {event: LearningEvent; key: OrderKey};

export interface LearningStore {
  count(userId: string): Promise<number>;
  readOrdered(userId: string, opts: {after?: OrderKey; limit: number}): Promise<StoredEvent[]>;
  readByIds(userId: string, ids: string[]): Promise<StoredEvent[]>;
  insert(userId: string, rows: StoredEvent[]): Promise<void>;
}
