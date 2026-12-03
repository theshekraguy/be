/**
 * Opens the on-device database once and brings it up to date — an adapter over
 * expo-sqlite (ring 3). Nothing here decides anything; `packStore.ts` reads and
 * writes through the handle this returns.
 */
import { drizzle, type ExpoSQLiteDatabase } from 'drizzle-orm/expo-sqlite';
import { migrate } from 'drizzle-orm/expo-sqlite/migrator';
import { openDatabaseSync } from 'expo-sqlite';
import { migrations } from './migrations';
import * as schema from './schema';

export type OfflineDb = ExpoSQLiteDatabase<typeof schema>;

const FILE = 'boro.db';

let ready: Promise<OfflineDb> | null = null;

/**
 * The database, migrated. Memoised, so every caller shares one connection and the
 * migrations run once per app process. A failed open is not memoised: the next
 * caller tries again rather than inheriting a rejected promise forever.
 */
export function offlineDb(): Promise<OfflineDb> {
  ready ??= (async () => {
    const db = drizzle(openDatabaseSync(FILE), { schema });
    await migrate(db, migrations);
    return db;
  })().catch((err: unknown) => {
    ready = null;
    throw err;
  });
  return ready;
}
