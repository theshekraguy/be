/**
 * The device's last copy of a read that must open offline (I2, P147) — ring 3, like
 * `packStore.ts`: SQLite on the phone, a Map for tests and Expo web. It stores what the
 * server last said and nothing else; deciding what to show from it is the screen's
 * pure helper (`myWords/state.ts` `myWordsOffline`).
 *
 * A copy belongs to the learner who fetched it. A device that changes learner (a
 * deleted account, a sign-in) must not show the last one's words, so a copy is read
 * back only for the same learner id.
 */
import { eq } from 'drizzle-orm';
import type { OfflineDb } from './db/client';
import { readCache } from './db/schema';

export interface CachedRead {
  readonly userId: string;
  /** The server's response, as it was parsed. */
  readonly value: unknown;
  /** Epoch milliseconds. */
  readonly savedAt: number;
}

export interface ReadCache {
  get(key: string): Promise<CachedRead | null>;
  /** Replaces the key's copy. */
  put(key: string, copy: CachedRead): Promise<void>;
}

export function sqliteReadCache(db: () => Promise<OfflineDb>): ReadCache {
  return {
    async get(key) {
      const rows = await (await db()).select().from(readCache).where(eq(readCache.key, key));
      const row = rows[0];
      return row === undefined ? null : decode(row.body, row.savedAt);
    },
    async put(key, copy) {
      const body = JSON.stringify({ userId: copy.userId, value: copy.value });
      await (
        await db()
      )
        .insert(readCache)
        .values({ key, body, savedAt: copy.savedAt })
        .onConflictDoUpdate({ target: readCache.key, set: { body, savedAt: copy.savedAt } });
    },
  };
}

export function memoryReadCache(): ReadCache {
  const rows = new Map<string, CachedRead>();
  return {
    get: async (key) => rows.get(key) ?? null,
    put: async (key, copy) => {
      rows.set(key, copy);
    },
  };
}

/** A row this version cannot read is no copy at all, never an error on an offline screen. */
function decode(body: string, savedAt: number): CachedRead | null {
  try {
    const parsed = JSON.parse(body) as { userId?: unknown; value?: unknown };
    if (typeof parsed.userId !== 'string') return null;
    return { userId: parsed.userId, value: parsed.value, savedAt };
  } catch {
    return null;
  }
}
