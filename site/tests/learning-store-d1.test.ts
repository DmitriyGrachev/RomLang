import assert from 'node:assert/strict';
import {readFileSync, readdirSync} from 'node:fs';
import {register} from 'node:module';
import {DatabaseSync, type SQLInputValue} from 'node:sqlite';
import test from 'node:test';
import {drizzle} from 'drizzle-orm/d1';
import {catalog} from '../lib/course/data.ts';
import {postEventsV2} from '../lib/course/learning-sync-v2.ts';
import * as schema from '../db/schema.ts';

// Resolve the store's bundler imports and replace the Cloudflare runtime binding.
const loader = `
  export function resolve(specifier, context, nextResolve) {
    if (specifier === 'cloudflare:workers') {
      return {url: 'data:text/javascript,export const env = {}', shortCircuit: true};
    }
    if (context.parentURL?.startsWith(${JSON.stringify(new URL('../db/', import.meta.url).href)})
      && specifier.startsWith('.') && !specifier.endsWith('.ts')) specifier += '.ts';
    return nextResolve(specifier, context);
  }
`;
register('data:text/javascript,' + encodeURIComponent(loader), import.meta.url);
const {createD1LearningStore} = await import('../db/learning-store.ts');

test('D1 commit retries when a legacy writer inserts after validation without a guard', async t => {
  const sqlite = new DatabaseSync(':memory:');
  t.after(() => sqlite.close());
  const migrations = new URL('../drizzle/', import.meta.url);
  for (const file of readdirSync(migrations).filter(name => name.endsWith('.sql')).sort()) {
    sqlite.exec(readFileSync(new URL(file, migrations), 'utf8'));
  }

  const user = 'legacy-race';
  const at = '2026-01-01T12:00:00.000Z';
  let attempts = 0;
  const countsAfterConflict: unknown[] = [];
  const binding = {
    prepare(query: string) {
      const statement = sqlite.prepare(query);
      return {bind: (...params: SQLInputValue[]) => ({
        all: async () => ({results: statement.all(...params)}),
        raw: async () => statement.all(...params).map(row => Object.values(row)),
      })};
    },
    async batch(statements: {all(): Promise<unknown>}[]) {
      if (++attempts === 1) {
        sqlite.prepare('INSERT INTO learning_events (user_id, event_id, type, payload, occurred_at, created_at) VALUES (?, ?, ?, ?, ?, ?)')
          .run(user, 'legacy', 'preference', '{"minutes":60}', at, at);
      }
      sqlite.exec('BEGIN');
      try {
        const results = [];
        for (const statement of statements) results.push(await statement.all());
        sqlite.exec('COMMIT');
        return results;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        countsAfterConflict.push(sqlite.prepare('SELECT event_id FROM learning_events').all().map(row => row.event_id));
        throw error;
      }
    },
  } as unknown as D1Database;
  const store = createD1LearningStore(drizzle(binding, {schema}));
  const ack = await postEventsV2(store, user, catalog, {baseRevision: 0, events: [
    {id: 'new', type: 'preference', at, payload: {minutes: 90}},
  ]}, at);

  assert.equal(attempts, 2);
  assert.deepEqual(countsAfterConflict, [['legacy']]);
  assert.equal(ack.revision, 2);
  assert.equal(ack.rebase, true);
  assert.deepEqual(ack.accepted.map(event => event.id), ['new']);
  assert.equal(await store.count(user), 2);
  assert.deepEqual(sqlite.prepare('SELECT base_revision FROM learning_commits').all().map(row => row.base_revision), [1]);
});
