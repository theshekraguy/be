import { z } from 'zod';
import { IdempotencyKey, IsoDateTime, TzOffsetMinutes, Uuid } from '../common/primitives.js';

/**
 * The offline outbox — `05 §8.2`–`§8.3`, and I2.
 *
 * Every mutation made offline is queued here and replayed in `clientTs` order. The
 * idempotency key is what makes a replay safe: without it, a retried batch
 * double-awards XP, which `11 §8.2` makes a required property test.
 */

export const OutboxOperation = z.enum([
  'session.create',
  'session.answer',
  'session.complete',
  'review.grade',
  'word.capture',
  'note.upsert',
  'quest.claim',
]);
export type OutboxOperation = z.infer<typeof OutboxOperation>;

export const OutboxEntry = z.object({
  /** Client-generated, stable across retries — this IS the idempotency key. */
  key: IdempotencyKey,
  operation: OutboxOperation,
  /** Ordering is by `clientTs`, so replay reproduces the same card state
   *  (`11 §8.2`, a required property test). */
  clientTs: IsoDateTime,
  tzOffsetMinutes: TzOffsetMinutes,
  deviceInstallId: Uuid,
  /** The original request body. Validated against its own schema on arrival. */
  payload: z.unknown(),
});
export type OutboxEntry = z.infer<typeof OutboxEntry>;

export const SyncBatchRequest = z.object({
  /** Bounded so a month offline cannot produce one unprocessable request. */
  entries: z.array(OutboxEntry).min(1).max(200),
});
export type SyncBatchRequest = z.infer<typeof SyncBatchRequest>;

export const SyncEntryResult = z.object({
  key: IdempotencyKey,
  status: z.enum(['applied', 'replayed', 'rejected', 'superseded']),
  /** Present on `rejected`, so the client can surface or drop the entry. */
  code: z.string().optional(),
  /** The server's authoritative value, which the client reconciles against its
   *  optimistic one (`05 §8.3`: the server is authoritative, I8). */
  result: z.unknown().optional(),
});

export const SyncBatchResponse = z.object({
  results: z.array(SyncEntryResult),
  /** Totals after reconciliation, so the client can correct provisional UI in one go. */
  authoritative: z.object({
    xpTotal: z.number().int().min(0),
    pearls: z.number().int().min(0),
    streakLength: z.number().int().min(0),
    activeTreeGp: z.number().int().min(0),
  }),
  serverTime: IsoDateTime,
});
export type SyncBatchResponse = z.infer<typeof SyncBatchResponse>;
