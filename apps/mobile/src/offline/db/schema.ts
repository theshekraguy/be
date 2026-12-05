/**
 * The on-device database — ring 3 (`20 §5`: expo-sqlite for offline packs, the SRS
 * cache, the outbox and notes). Packs (T-031b), the outbox (T-032d), the Notebook
 * (T-047b) and the last copy of a read the app must open offline (My Words) so far.
 *
 * Every change here needs a matching entry in `migrations.ts`: a phone that already
 * has the database only ever runs the migrations it has not seen.
 */
import { index, integer, sqliteTable, text } from 'drizzle-orm/sqlite-core';
import type { OutboxOperation } from '@boro/schemas';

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
  /** Unused since P109 (the pin was dropped); kept rather than migrated away. */
  pinned: integer('pinned', { mode: 'boolean' }).notNull().default(false),
});

/**
 * Mutations made offline, waiting to reach `POST /v1/sync/batch` (`05 §8.2`, I2).
 * One row per `OutboxEntry`; `key` is its idempotency key. A row leaves the table
 * when the server answers `applied` or `replayed`; a `rejected` one stays, marked,
 * so nothing a learner did is silently dropped.
 */
export const outbox = sqliteTable(
  'outbox',
  {
    key: text('key').primaryKey(),
    operation: text('operation').$type<OutboxOperation>().notNull(),
    clientTs: text('client_ts').notNull(),
    /** `clientTs` as epoch ms: the send order is `(clientTsMs, key)`. */
    clientTsMs: integer('client_ts_ms').notNull(),
    tzOffsetMinutes: integer('tz_offset_minutes').notNull(),
    deviceInstallId: text('device_install_id').notNull(),
    /** The entry's payload as JSON. */
    payload: text('payload').notNull(),
    attempts: integer('attempts').notNull().default(0),
    /** Epoch ms before which the head of the queue is not retried. */
    nextAttemptAt: integer('next_attempt_at').notNull().default(0),
    /** The server's code when it rejected the entry; null while pending. */
    quarantinedCode: text('quarantined_code'),
    createdAt: integer('created_at').notNull(),
  },
  (t) => [index('outbox_pending_idx').on(t.quarantinedCode, t.clientTsMs, t.key)],
);

/**
 * The Notebook on this device (`03 RV-7`, I2, T-047b, `24 §5` P127). The device's copy
 * of every note: what the list, the search and the editor read, online or not. A write
 * lands here and in the outbox together; a catch-up with the server (`notebook/sync.ts`)
 * replaces a row only once the server has every edit made here.
 */
export const notebookNotes = sqliteTable(
  'notebook_notes',
  {
    id: text('id').primaryKey(),
    folderId: text('folder_id'),
    title: text('title'),
    /** The `NoteDoc` as JSON; null while a note edited elsewhere is not yet downloaded. */
    bodyRich: text('body_rich'),
    bodyPlain: text('body_plain').notNull().default(''),
    /** The newest client edit time this device knows: the next edit's `baseUpdatedAt`. */
    clientUpdatedAt: text('client_updated_at').notNull(),
    /** Epoch ms the list sorts by, newest first: the server's `updatedAt`, or the local edit. */
    sortAt: integer('sort_at').notNull(),
    /** Deleted on this device; the row goes once the server has the delete. */
    deleted: integer('deleted', { mode: 'boolean' }).notNull().default(false),
  },
  (t) => [index('notebook_notes_list_idx').on(t.deleted, t.sortAt)],
);

/** The learner's folders, as this device last had them. */
export const notebookFolders = sqliteTable('notebook_folders', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  ordinal: integer('ordinal').notNull().default(0),
  /** Epoch ms; folders sort by `ordinal`, then age, as the server's list does. */
  createdAt: integer('created_at').notNull(),
});

/**
 * The last answer to a read that must open with the radio off (I2): one row per read,
 * replaced on every successful fetch. My Words' first page so far (P147). Nothing here
 * is sent anywhere; the server's next answer replaces it.
 */
export const readCache = sqliteTable('read_cache', {
  key: text('key').primaryKey(),
  /** The response as JSON, with the learner it belongs to (see `readCache.ts`). */
  body: text('body').notNull(),
  /** Epoch milliseconds. */
  savedAt: integer('saved_at').notNull(),
});
