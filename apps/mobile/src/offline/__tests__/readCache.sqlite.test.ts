/**
 * The device read cache against a real SQLite engine (`node:sqlite`), with the
 * on-device migrations as written — the same harness as the outbox store's test.
 */
import { DatabaseSync } from 'node:sqlite';
import { drizzle } from 'drizzle-orm/sqlite-proxy';
import { describe, expect, it } from 'vitest';
import type { OfflineDb } from '../db/client';
import { migrations } from '../db/migrations';
import * as schema from '../db/schema';
import { memoryReadCache, sqliteReadCache } from '../readCache';

function open(): { db: OfflineDb; sqlite: DatabaseSync } {
  const sqlite = new DatabaseSync(':memory:');
  for (const m of Object.values(migrations.migrations)) {
    for (const stmt of m.split('--> statement-breakpoint')) sqlite.exec(stmt);
  }
  const db = drizzle(
    async (sql, params, method) => {
      const stmt = sqlite.prepare(sql);
      stmt.setReturnArrays(true);
      if (method === 'run') {
        stmt.run(...(params as never[]));
        return { rows: [] };
      }
      const rows = stmt.all(...(params as never[])) as unknown as unknown[][];
      return { rows: method === 'get' ? (rows[0] ?? []) : rows } as { rows: unknown[] };
    },
    { schema },
  );
  return { db: db as unknown as OfflineDb, sqlite };
}

const USER = '0192f0e4-7b7a-7c3e-8f00-0000000000aa';

describe.each([
  [
    'sqlite',
    () => {
      const { db } = open();
      return sqliteReadCache(async () => db);
    },
  ],
  ['memory', () => memoryReadCache()],
])('%s read cache', (_, make) => {
  it('keeps one copy per key, the newest, with its learner', async () => {
    const cache = make();
    expect(await cache.get('k')).toBeNull();
    await cache.put('k', { userId: USER, value: { data: [1] }, savedAt: 10 });
    await cache.put('k', { userId: USER, value: { data: [2] }, savedAt: 20 });
    expect(await cache.get('k')).toEqual({ userId: USER, value: { data: [2] }, savedAt: 20 });
    expect(await cache.get('other')).toBeNull();
  });
});

describe('sqlite read cache — a row it cannot read', () => {
  it('is no copy, never an error', async () => {
    const { db, sqlite } = open();
    sqlite.exec(`INSERT INTO read_cache (key, body, saved_at) VALUES ('bad', '{oops', 1)`);
    sqlite.exec(`INSERT INTO read_cache (key, body, saved_at) VALUES ('anon', '{"value":1}', 1)`);
    const cache = sqliteReadCache(async () => db);
    expect(await cache.get('bad')).toBeNull();
    expect(await cache.get('anon')).toBeNull();
  });
});
