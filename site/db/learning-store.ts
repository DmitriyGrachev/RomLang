import {and, asc, count, eq, inArray, sql} from 'drizzle-orm';
import type {LearningStore, StoredEvent} from '../lib/course/learning-store';
import type {LearningEvent} from '../lib/course/types';
import {getDb} from './index';
import {learningEvents} from './schema';

function fromRow(row: typeof learningEvents.$inferSelect): StoredEvent {
  const {id, type, at, createdAt, payload} = row;
  return {
    event: {id, type: type as LearningEvent['type'], at, payload: JSON.parse(payload)},
    key: {at, createdAt, id},
  };
}

export function createD1LearningStore(db = getDb()): LearningStore {
  return {
    async count(userId) {
      const [result] = await db.select({count: count()}).from(learningEvents)
        .where(eq(learningEvents.userId, userId));
      return result.count;
    },

    async readOrdered(userId, {after, limit}) {
      const {at, createdAt, id} = learningEvents;
      const cursor = after
        ? sql`(${at}, ${createdAt}, ${id}) > (${after.at}, ${after.createdAt}, ${after.id})`
        : undefined;
      const rows = await db.select().from(learningEvents)
        .where(and(eq(learningEvents.userId, userId), cursor))
        .orderBy(asc(at), asc(createdAt), asc(id))
        .limit(limit);
      return rows.map(fromRow);
    },

    async readByIds(userId, ids) {
      const unique = [...new Set(ids)];
      const rows: StoredEvent[] = [];
      for (let i = 0; i < unique.length; i += 89) {
        const page = await db.select().from(learningEvents).where(and(
          eq(learningEvents.userId, userId),
          inArray(learningEvents.id, unique.slice(i, i + 89)),
        ));
        rows.push(...page.map(fromRow));
      }
      return rows;
    },

    async insert(userId, rows) {
      const inserted: string[] = [];
      // Six bindings per row. A 100-event POST fits in one atomic D1 batch.
      const insert = (offset: number) => db.insert(learningEvents)
        .values(rows.slice(offset, offset + 15).map(({event, key}) => ({
          userId,
          id: event.id,
          type: event.type,
          at: event.at,
          payload: JSON.stringify(event.payload),
          createdAt: key.createdAt,
        })))
        .onConflictDoNothing()
        .returning({id: learningEvents.id});
      for (let offset = 0; offset < rows.length;) {
        const first = insert(offset);
        offset += 15;
        const rest: (typeof first)[] = [];
        while (offset < rows.length && rest.length < 49) {
          rest.push(insert(offset));
          offset += 15;
        }
        const results = await db.batch([first, ...rest]);
        for (const result of results) {
          for (const {id} of result) inserted.push(id);
        }
      }
      return inserted;
    },
  };
}
