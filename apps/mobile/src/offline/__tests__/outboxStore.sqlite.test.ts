/**
 * The SQLite store against a real SQLite engine (`node:sqlite`), with the on-device
 * migrations as written: the SQL a phone runs is the SQL tested here. drizzle's
 * sqlite-proxy builds the same queries the expo-sqlite driver does.
 */
import { DatabaseSync } from 'node:sqlite';
import { drizzle } from 'drizzle-orm/sqlite-proxy';
import { describe, expect, it } from 'vitest';
import type { OfflineDb } from '../db/client';
import { migrations } from '../db/migrations';
import * as schema from '../db/schema';
import { sqliteOutboxStore, type OutboxRow } from '../outboxStore';

function open(): OfflineDb {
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
  // Same query builder as the expo driver; only the transport differs.
  return db as unknown as OfflineDb;
}

function row(key: string, clientTsMs: number, patch: Partial<OutboxRow> = {}): OutboxRow {
  return {
    key,
    operation: 'quest.claim',
    clientTs: new Date(clientTsMs).toISOString(),
    clientTsMs,
    tzOffsetMinutes: 360,
    deviceInstallId: '01932000-0000-7000-8000-0000000000e1',
    payload: '{}',
    attempts: 0,
    nextAttemptAt: 0,
    quarantinedCode: null,
    createdAt: clientTsMs,
    ...patch,
  };
}

describe('sqliteOutboxStore', () => {
  it('runs the migrations and keeps rows in (clientTsMs, key) order', async () => {
    const db = open();
    const store = sqliteOutboxStore(async () => db);
    await store.add(row('k-b', 200));
    await store.add(row('k-c', 100));
    await store.add(row('k-a', 200));
    expect((await store.pending(10)).map((r) => r.key)).toEqual(['k-c', 'k-a', 'k-b']);
    expect((await store.pending(2)).map((r) => r.key)).toEqual(['k-c', 'k-a']);
    expect(await store.pendingCount()).toBe(3);
  });

  it('is idempotent by key: a second add leaves the first row as it was', async () => {
    const db = open();
    const store = sqliteOutboxStore(async () => db);
    await store.add(row('k-a', 100, { payload: '{"first":true}' }));
    await store.add(row('k-a', 999, { payload: '{"first":false}' }));
    const [only] = await store.pending(10);
    expect(only).toEqual(row('k-a', 100, { payload: '{"first":true}' }));
  });

  it('quarantines, defers and removes', async () => {
    const db = open();
    const store = sqliteOutboxStore(async () => db);
    await store.add(row('k-a', 100));
    await store.add(row('k-b', 200));
    await store.add(row('k-c', 300));

    await store.quarantine('k-a', 'OUT_OF_HEARTS');
    await store.quarantine('k-a', 'LATER_CODE'); // the first verdict stands
    await store.deferred(['k-b'], 2, 5_000);
    await store.remove(['k-c']);
    await store.remove([]);
    await store.deferred([], 9, 9);

    expect(await store.quarantined()).toEqual([
      row('k-a', 100, { quarantinedCode: 'OUT_OF_HEARTS' }),
    ]);
    expect(await store.pending(10)).toEqual([
      row('k-b', 200, { attempts: 2, nextAttemptAt: 5_000 }),
    ]);
    expect(await store.pendingCount()).toBe(1);
  });
});
