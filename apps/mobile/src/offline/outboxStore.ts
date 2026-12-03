/**
 * Where queued offline mutations live on the device (`05 §8.2`). Two implementations
 * of one small interface, like `packStore.ts`: SQLite on the phone, a Map for tests.
 * `outbox.ts` decides; this only stores.
 */
import { and, asc, count, eq, inArray, isNotNull, isNull } from 'drizzle-orm';
import type { OfflineDb } from './db/client';
import { outbox } from './db/schema';

export type OutboxRow = typeof outbox.$inferSelect;

export interface OutboxStore {
  /** Idempotent by key: a row already queued is left as it is. */
  add(row: OutboxRow): Promise<void>;
  /** Pending (not quarantined) rows in `(clientTsMs, key)` order — the server's order. */
  pending(limit: number): Promise<OutboxRow[]>;
  pendingCount(): Promise<number>;
  /** Rows the server rejected, kept so nothing a learner did is silently lost. */
  quarantined(): Promise<OutboxRow[]>;
  remove(keys: readonly string[]): Promise<void>;
  quarantine(key: string, code: string): Promise<void>;
  /** Records a failed attempt: these rows are not retried before `nextAttemptAt`. */
  deferred(keys: readonly string[], attempts: number, nextAttemptAt: number): Promise<void>;
}

export function sqliteOutboxStore(db: () => Promise<OfflineDb>): OutboxStore {
  return {
    async add(row) {
      await (await db()).insert(outbox).values(row).onConflictDoNothing();
    },
    async pending(limit) {
      return (await db())
        .select()
        .from(outbox)
        .where(isNull(outbox.quarantinedCode))
        .orderBy(asc(outbox.clientTsMs), asc(outbox.key))
        .limit(limit);
    },
    async pendingCount() {
      const rows = await (
        await db()
      )
        .select({ n: count() })
        .from(outbox)
        .where(isNull(outbox.quarantinedCode));
      return rows[0]?.n ?? 0;
    },
    async quarantined() {
      return (await db())
        .select()
        .from(outbox)
        .where(isNotNull(outbox.quarantinedCode))
        .orderBy(asc(outbox.clientTsMs), asc(outbox.key));
    },
    async remove(keys) {
      if (keys.length === 0) return;
      await (await db()).delete(outbox).where(inArray(outbox.key, [...keys]));
    },
    async quarantine(key, code) {
      await (
        await db()
      )
        .update(outbox)
        .set({ quarantinedCode: code })
        .where(and(eq(outbox.key, key), isNull(outbox.quarantinedCode)));
    },
    async deferred(keys, attempts, nextAttemptAt) {
      if (keys.length === 0) return;
      await (
        await db()
      )
        .update(outbox)
        .set({ attempts, nextAttemptAt })
        .where(inArray(outbox.key, [...keys]));
    },
  };
}

/** `(clientTsMs, key)` — the total order both ends sort by. */
function byClientOrder(a: OutboxRow, b: OutboxRow): number {
  return a.clientTsMs - b.clientTsMs || (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
}

export function memoryOutboxStore(): OutboxStore {
  const rows = new Map<string, OutboxRow>();
  const sorted = (quarantined: boolean): OutboxRow[] =>
    [...rows.values()]
      .filter((r) => (r.quarantinedCode !== null) === quarantined)
      .sort(byClientOrder);
  return {
    add: async (row) => {
      if (!rows.has(row.key)) rows.set(row.key, row);
    },
    pending: async (limit) => sorted(false).slice(0, limit),
    pendingCount: async () => sorted(false).length,
    quarantined: async () => sorted(true),
    remove: async (keys) => {
      for (const k of keys) rows.delete(k);
    },
    quarantine: async (key, code) => {
      const r = rows.get(key);
      if (r !== undefined && r.quarantinedCode === null) {
        rows.set(key, { ...r, quarantinedCode: code });
      }
    },
    deferred: async (keys, attempts, nextAttemptAt) => {
      for (const k of keys) {
        const r = rows.get(k);
        if (r !== undefined) rows.set(k, { ...r, attempts, nextAttemptAt });
      }
    },
  };
}
