import { z } from 'zod';
import { IdempotencyKey, IsoDateTime, TzOffsetMinutes, Uuid } from '../common/primitives.js';
import { ClaimChestRequest } from '../gamify/progress.js';
import { CaptureMyWordRequest } from './myWords.js';
import { DeleteNoteRequest, UpsertNoteFolderRequest, UpsertNoteRequest } from './notebook.js';
import { GradeCardRequest } from './review.js';
import { CompleteSessionRequest, SubmitAnswerRequest } from './session.js';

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
  // T-047a (AQ36): the Notebook works offline (`05 §8.1`).
  'note.delete',
  'note_folder.upsert',
  'note_folder.delete',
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

/**
 * What `payload` holds for each operation the server replays (`05 §16` AQ31): the
 * online endpoint's path parameter, and its request `body` exactly as it would have
 * been sent. The body is fingerprinted like the online request, so one that already
 * landed online is replayed, not applied twice.
 */
export const SyncSessionAnswerPayload = z.object({ sessionId: Uuid, body: SubmitAnswerRequest });
export const SyncSessionCompletePayload = z.object({
  sessionId: Uuid,
  body: CompleteSessionRequest,
});
export const SyncReviewGradePayload = z.object({ cardId: Uuid, body: GradeCardRequest });
export const SyncQuestClaimPayload = z.object({ body: ClaimChestRequest });

/**
 * The Notebook's offline operations (T-047a, AQ36). Each is its online endpoint's path
 * parameter and body, unchanged, as AQ31 (1) has it; the device names the note or
 * folder, so later entries can refer to one the server has not seen yet. A folder
 * delete has no body.
 */
export const SyncNoteUpsertPayload = z.object({ noteId: Uuid, body: UpsertNoteRequest });
export const SyncNoteDeletePayload = z.object({ noteId: Uuid, body: DeleteNoteRequest });
export const SyncNoteFolderUpsertPayload = z.object({
  folderId: Uuid,
  body: UpsertNoteFolderRequest,
});
export const SyncNoteFolderDeletePayload = z.object({ folderId: Uuid });

/**
 * My Words capture (T-046, `05 §8.1` "My Words capture (queued for enrichment)"): the
 * online `PUT /v1/my-words/{captureId}`'s path parameter and body, unchanged. Removing
 * a word is online only (P122).
 */
export const SyncWordCapturePayload = z.object({ captureId: Uuid, body: CaptureMyWordRequest });

/**
 * A lesson session the device started offline from a downloaded pack (T-032c, AQ31
 * (8)). The device names the session, so its answers and completion — queued after
 * it — can refer to it before the server has seen it. `itemIds` are the pack's items
 * for that lesson version, in order; the server checks them against the snapshot.
 */
export const OfflineSessionCreate = z.object({
  lessonId: Uuid,
  /** `05 §8.3`: the version the device played, accepted even if content moved on. */
  lessonVersionId: Uuid,
  itemIds: z.array(z.string().min(1)).min(1).max(64),
  clientStartedAt: IsoDateTime,
  tzOffsetMinutes: TzOffsetMinutes,
});
export type OfflineSessionCreate = z.infer<typeof OfflineSessionCreate>;
export const SyncSessionCreatePayload = z.object({ sessionId: Uuid, body: OfflineSessionCreate });

export const OfflineSessionCreated = z.object({
  sessionId: Uuid,
  lessonVersion: z.number().int().min(1),
  itemCount: z.number().int().min(1),
});
export type OfflineSessionCreated = z.infer<typeof OfflineSessionCreated>;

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
