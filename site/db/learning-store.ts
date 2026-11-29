import {and, asc, count, eq, inArray, sql} from 'drizzle-orm';
import type {LearningStore, StoredEvent} from '../lib/course/learning-store';
import type {LearningEvent} from '../lib/course/types';
import {getDb} from './index';
import {learningCommits, learningEvents} from './schema';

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

    async commit(userId, baseRevision, rows) {
      if (!rows.length) return {inserted: []};
      const guard = db.insert(learningCommits).values({
        userId, baseRevision, createdAt: new Date().toISOString(),
      });
      // Six bindings per row, below D1's 100-parameter limit.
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
      const writes = [];
      for (let offset = 0; offset < rows.length; offset += 15) writes.push(insert(offset));
      // An all-duplicate batch leaves the revision available for a later write.
      const releaseIfUnchanged = db.delete(learningCommits).where(and(
        eq(learningCommits.userId, userId),
        eq(learningCommits.baseRevision, baseRevision),
        sql`(${db.select({count: count()}).from(learningEvents).where(eq(learningEvents.userId, userId))}) = ${baseRevision}`,
      ));
      try {
        const [, ...results] = await db.batch([guard, ...writes, releaseIfUnchanged]);
        return {inserted: results.slice(0, writes.length).flatMap(result =>
          (result as {id: string}[]).map(({id}) => id),
        )};
      } catch (error) {
        for (let cause = error; cause instanceof Error; cause = cause.cause) {
          if (cause.message.includes('UNIQUE constraint failed: learning_commits.user_id, learning_commits.base_revision')) {
            return {conflict: true};
          }
        }
        throw error;
      }
    },
  };
}
