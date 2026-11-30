import {and, asc, count, desc, eq, inArray, sql} from 'drizzle-orm';
import {fittingRowCount, LEARNING_PAGE_LIMIT, type LearningStore, type StoredEvent} from '../lib/course/learning-store';
import type {OrderKey} from '../lib/course/learning-state';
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
  const {at, createdAt, id, payload} = learningEvents;
  const key = {at, createdAt, id};
  const rowId = sql<number>`${learningEvents}._rowid_`;

  return {
    async count(userId) {
      const [result] = await db.select({count: count()}).from(learningEvents)
        .where(eq(learningEvents.userId, userId));
      return result.count;
    },

    async lastKey(userId) {
      const [last] = await db.select(key).from(learningEvents)
        .where(eq(learningEvents.userId, userId))
        .orderBy(desc(at), desc(createdAt), desc(id)).limit(1);
      return last;
    },

    async *readOrdered(userId, {after, limit, order}) {
      const owner = eq(learningEvents.userId, userId);
      const columns = order === 'commit' ? [createdAt, id] : [at, createdAt, id];
      const ordering = columns.map(column => asc(column));
      const tuple = sql.join(columns, sql`, `);
      const values = (key: OrderKey) => order === 'commit'
        ? sql`${key.createdAt}, ${key.id}` : sql`${key.at}, ${key.createdAt}, ${key.id}`;
      const afterKey = (key?: OrderKey) => key ? sql`(${tuple}) > (${values(key)})` : undefined;
      const metadataLimit = Math.min(limit + 1, LEARNING_PAGE_LIMIT);
      while (true) {
        const metadata = await db.select({...key, rowId, bytes: sql<number>`length(cast(${payload} as blob))`})
          .from(learningEvents).where(and(owner, afterKey(after)))
          .orderBy(...ordering).limit(metadataLimit);
        if (!metadata.length) return;

        let hasMore = false;
        for (let offset = 0; offset < metadata.length;) {
          const length = fittingRowCount(metadata, limit, row => row.bytes, offset);
          const end = offset + length;
          const last = metadata[end - 1];
          // The journal is append-only. Exclude inserts made after the size scan.
          const maxRowId = Math.max(...metadata.slice(offset, end).map(row => row.rowId));
          const rows = await db.select().from(learningEvents)
            .where(and(owner, afterKey(after),
              sql`(${tuple}) <= (${values(last)})`,
              sql`${rowId} <= ${maxRowId}`,
            ))
            .orderBy(...ordering);
          hasMore = end < metadata.length;
          if (!hasMore && metadata.length === metadataLimit) {
            const [next] = await db.select({id}).from(learningEvents)
              .where(and(owner, afterKey(last))).orderBy(...ordering).limit(1);
            hasMore = next !== undefined;
          }
          after = last;
          offset = end;
          yield {rows: rows.map(fromRow), hasMore};
        }
        if (!hasMore) return;
      }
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
      const journalCount = db.select({count: count()}).from(learningEvents).where(eq(learningEvents.userId, userId));
      // Legacy workers can advance the journal without a guard row.
      const guard = db.insert(learningCommits).values({
        userId,
        baseRevision: sql`(SELECT CASE WHEN (${journalCount}) = ${baseRevision} THEN ${baseRevision} ELSE NULL END)`,
        createdAt: new Date().toISOString(),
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
        sql`(${journalCount}) = ${baseRevision}`,
      ));
      try {
        const [, ...results] = await db.batch([guard, ...writes, releaseIfUnchanged]);
        return {inserted: results.slice(0, writes.length).flatMap(result =>
          (result as {id: string}[]).map(({id}) => id),
        )};
      } catch (error) {
        for (let cause = error; cause instanceof Error; cause = cause.cause) {
          if (cause.message.includes('UNIQUE constraint failed: learning_commits.user_id, learning_commits.base_revision') ||
              cause.message.includes('NOT NULL constraint failed: learning_commits.base_revision')) {
            return {conflict: true};
          }
        }
        throw error;
      }
    },
  };
}
