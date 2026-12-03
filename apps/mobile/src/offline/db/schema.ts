/**
 * The on-device database — ring 3 (`20 §5`: expo-sqlite for offline packs, the SRS
 * cache, the outbox and notes). Only the pack table exists so far (T-031b); the
 * outbox arrives with T-032.
 *
 * Every change here needs a matching entry in `migrations.ts`: a phone that already
 * has the database only ever runs the migrations it has not seen.
 */
import { integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';

/** One downloaded unit pack (`05 §8.4`, `24 §5` P96/P97). A unit has at most one. */
export const offlinePacks = sqliteTable('offline_packs', {
  unitId: text('unit_id').primaryKey(),
  packId: text('pack_id').notNull(),
  /** Hex SHA-256 of `body`; checked before the row is written, again before it is read. */
  sha256: text('sha256').notNull(),
  version: integer('version').notNull(),
  sizeBytes: integer('size_bytes').notNull(),
  /** The pack exactly as downloaded: canonical JSON, never re-serialised. */
  body: text('body').notNull(),
  /** Epoch milliseconds. */
  downloadedAt: integer('downloaded_at').notNull(),
  lastOpenedAt: integer('last_opened_at'),
  /** `03 PA-6`: a pinned pack is never auto-pruned. */
  pinned: integer('pinned', { mode: 'boolean' }).notNull().default(false),
});
