/**
 * The three range-partitioned tables — `06 §0`, `§7`, `§12`.
 *
 * HAND-WRITTEN, unlike every other file in this folder: `drizzle-kit pull` does not
 * emit partitioned parents, so introspection returns 122 of the 125 tables and
 * silently omits these three. A test asserts that the union of this folder covers
 * all 125, so the omission cannot go unnoticed again.
 *
 * `06 §0` partitions these from day one — cheap now, impossible to retrofit cheaply.
 * Each one's primary key is `(id, created_at)`, because Postgres requires the
 * partition key to be part of every unique constraint. That is why the generated id
 * alone is not the PK, and why a lookup by id must carry a date range to stay
 * partition-pruned (`06 §16`).
 *
 * Drizzle has no `PARTITION BY` in its table builder, so these definitions describe
 * the shape for queries; the partitioning itself lives in the migration and in
 * `scripts/partitions.ts`, which creates next month's partitions ahead of time.
 */
import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  primaryKey,
  real,
  smallint,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';
import { sql } from 'drizzle-orm';

/** Every scored answer, anywhere in the product. The highest-volume table. */
export const exerciseAttempts = pgTable(
  'exercise_attempts',
  {
    id: uuid()
      .default(sql`uuidv7()`)
      .notNull(),
    userId: uuid('user_id').notNull(),
    sessionId: uuid('session_id'),
    exerciseId: uuid('exercise_id').notNull(),
    /** `02 §5.4`: a heart is lost only on the SECOND wrong attempt at an item. */
    attemptNo: smallint('attempt_no').default(1).notNull(),
    answer: jsonb(),
    correct: boolean().notNull(),
    /** Set where a type scores partially — `order_paragraph`, `match_pairs`. */
    partialScore: real('partial_score'),
    /** `07 §12.6`: from a monotonic clock, server-capped. Never wall-clock subtraction. */
    elapsedMs: integer('elapsed_ms'),
    /** Both of these force the FSRS rating down to HARD (`07 §2.2`). */
    usedHint: boolean('used_hint').default(false).notNull(),
    usedExplain: boolean('used_explain').default(false).notNull(),
    skillId: uuid('skill_id'),
    wordId: uuid('word_id'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.id, t.createdAt] }),
    index('exercise_attempts_user_created_idx').on(t.userId, t.createdAt),
    index('exercise_attempts_exercise_idx').on(t.exerciseId),
  ],
);

/**
 * `05 §11.1`: `domain.object_action`. An event must be registered in
 * `packages/analytics/src/events.ts` with a Zod schema before it can be emitted —
 * `emit()` will not compile otherwise (CLAUDE.md §5).
 */
export const analyticsEvents = pgTable(
  'analytics_events',
  {
    id: uuid()
      .default(sql`uuidv7()`)
      .notNull(),
    /** Client-generated, so a retried batch does not double-count an event. */
    eventUuid: uuid('event_uuid').notNull(),
    userId: uuid('user_id'),
    sessionId: uuid('session_id'),
    name: text().notNull(),
    props: jsonb().default({}).notNull(),
    platform: text(),
    appVersion: text('app_version'),
    locale: text(),
    experiments: jsonb().default({}).notNull(),
    tsClient: timestamp('ts_client', { withTimezone: true, mode: 'string' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.id, t.createdAt] }),
    index('analytics_events_name_created_idx').on(t.name, t.createdAt),
    index('analytics_events_user_created_idx').on(t.userId, t.createdAt),
  ],
);

/** Every push and email. `status`/`suppressReason` are how a frequency cap is audited. */
export const notificationSends = pgTable(
  'notification_sends',
  {
    id: uuid()
      .default(sql`uuidv7()`)
      .notNull(),
    userId: uuid('user_id').notNull(),
    channel: text().notNull(),
    category: text().notNull(),
    templateKey: text('template_key').notNull(),
    variant: text(),
    dedupeKey: text('dedupe_key'),
    payload: jsonb(),
    providerRef: text('provider_ref'),
    status: text().default('queued').notNull(),
    /** 'preference' | 'quiet_hours' | 'cap' | 'dedupe' — `07 §14` notify caps. */
    suppressReason: text('suppress_reason'),
    scheduledFor: timestamp('scheduled_for', { withTimezone: true, mode: 'string' }),
    sentAt: timestamp('sent_at', { withTimezone: true, mode: 'string' }),
    openedAt: timestamp('opened_at', { withTimezone: true, mode: 'string' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .defaultNow()
      .notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.id, t.createdAt] }),
    index('notification_sends_user_created_idx').on(t.userId, t.createdAt),
  ],
);

/** The tables `06 §0` range-partitions by month. Read by `scripts/partitions.ts`. */
export const PARTITIONED_TABLES = [
  'exercise_attempts',
  'analytics_events',
  'notification_sends',
] as const;
export type PartitionedTable = (typeof PARTITIONED_TABLES)[number];
