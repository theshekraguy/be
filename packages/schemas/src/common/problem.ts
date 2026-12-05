import { z } from 'zod';

/**
 * RFC 9457 problem+json. `05 §4.3`: `code` is a stable machine string; the client maps
 * it to localised Bangla copy. The server NEVER returns user-facing prose (I1).
 *
 * `detail` exists because RFC 9457 defines it, but it is for developers and logs —
 * it is in English, it is not shown to a learner, and clients must not render it.
 */
export const ProblemCode = z.enum([
  // generic
  'VALIDATION_FAILED',
  'UNAUTHENTICATED',
  'TOKEN_EXPIRED',
  'TOKEN_REUSED',
  'FORBIDDEN',
  'NOT_FOUND',
  'CONFLICT',
  'RATE_LIMITED',
  'INTERNAL',
  'SERVICE_UNAVAILABLE',
  'IDEMPOTENCY_KEY_REQUIRED',
  'IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_BODY',
  'UNSUPPORTED_API_VERSION',

  // auth
  'EMAIL_ALREADY_REGISTERED',
  'CREDENTIALS_INVALID',
  'GOOGLE_TOKEN_INVALID',
  'ACCOUNT_DELETED',
  'GUEST_MERGE_ALREADY_DONE',

  // learning
  'LESSON_NOT_FOUND',
  'LESSON_NOT_LIVE',
  'LESSON_LOCKED',
  'SESSION_NOT_FOUND',
  'SESSION_ALREADY_COMPLETE',
  'SESSION_INCOMPLETE',
  'SESSION_ITEM_NOT_IN_QUEUE',
  'OUT_OF_HEARTS',
  'EXERCISE_TYPE_UNSUPPORTED',
  /**
   * An answer for an exercise with neither `sense_id` nor `skill_id` (EXT-1 / DBQ11).
   * Refused before any write so the learner never sees a raw DB 500.
   */
  'EXERCISE_TARGET_MISSING',
  /** `GET /v1/learn/explanations/{id}` — missing, not live, or a rule locale is absent (AQ28). */
  'EXPLANATION_NOT_FOUND',

  // review
  'SRS_CARD_NOT_FOUND',
  'SRS_CARD_NOT_DUE',
  'SRS_CARD_SUSPENDED',
  'REVIEW_SESSION_CAP_REACHED',
  /**
   * `POST /v1/review/senses/{senseId}/grade`: today's new-card allowance
   * (`07 §2.3`) is spent, so this sense is not introduced. Nothing was written (P114).
   */
  'NEW_CARD_LIMIT_REACHED',
  /** An answer to a mistake the learner does not have open (`03 RV-2`). */
  'MISTAKE_NOT_FOUND',
  /** No such note for THIS learner: missing, deleted, or another learner's (T-047a). */
  'NOTE_NOT_FOUND',
  /** No such folder for THIS learner (T-047a). */
  'NOTE_FOLDER_NOT_FOUND',
  /** My Words: the text is not one English word or short phrase (T-046, P121). */
  'MY_WORD_INVALID',
  /** My Words: no such capture for THIS learner — missing, removed, or another's (T-046). */
  'MY_WORD_NOT_FOUND',

  // placement
  'PLACEMENT_ALREADY_COMPLETE',
  'PLACEMENT_NOT_STARTED',
  'PLACEMENT_UNAVAILABLE',

  // forest
  'FOREST_NOT_FOUND',
  'TREE_NOT_FOUND',
  'TREE_ALREADY_SEALED',
  'GP_DAILY_CAP_REACHED',

  // gamification
  'QUEST_NOT_ASSIGNED',
  'QUEST_ALREADY_CLAIMED',
  'QUEST_NOT_COMPLETE',
  'ACHIEVEMENT_ALREADY_UNLOCKED',
  'INSUFFICIENT_PEARLS',
  /** `POST /v1/shop/purchases` — the key names nothing the shop sells (T-037). */
  'COSMETIC_NOT_FOUND',
  /** The learner already owns it; nothing was charged (T-037). */
  'COSMETIC_ALREADY_OWNED',
  'STREAK_REPAIR_WINDOW_CLOSED',
  'STREAK_REPAIR_NOT_AVAILABLE',

  // ads — I8: the server verifies before granting
  'AD_REWARD_UNVERIFIED',
  'AD_REWARD_ALREADY_GRANTED',
  'AD_FREQUENCY_CAP_REACHED',

  // entitlements
  'ENTITLEMENT_REQUIRED',
  'QUOTA_EXCEEDED',

  // offline sync
  'OUTBOX_BATCH_TOO_LARGE',
  'CLIENT_CLOCK_IMPLAUSIBLE',
  /** An outbox operation this server cannot replay yet (`05 §16` AQ31). Kept, not dropped. */
  'SYNC_OPERATION_UNSUPPORTED',

  // content
  'CONTENT_PACK_NOT_FOUND',
  'CONTENT_PACK_CHECKSUM_MISMATCH',
  /** `GET /v1/vocab/packs/{slug}/words` — unknown or non-live pack (AQ29). */
  'VOCAB_PACK_NOT_FOUND',
  /**
   * Admin word editor: approve refused — the word fails `09 §4.1`'s definition of live
   * (NQ5). `fields` lists each missing item: a path into the word and an
   * `AdminWordLiveGap` code. Nothing was written.
   */
  'WORD_NOT_READY',
]);
export type ProblemCode = z.infer<typeof ProblemCode>;

/** A field-level validation failure. `path` is dotted, matching Zod's issue path. */
export const ProblemField = z.object({
  path: z.string(),
  code: z.string(),
});
export type ProblemField = z.infer<typeof ProblemField>;

export const Problem = z.object({
  /** A URI reference identifying the problem type. */
  type: z.string(),
  /** Short, human-readable, English, developer-facing. Not for display. */
  title: z.string(),
  status: z.number().int().min(400).max(599),
  detail: z.string().optional(),
  instance: z.string().optional(),
  /** The stable machine code the client localises. */
  code: ProblemCode,
  fields: z.array(ProblemField).optional(),
  traceId: z.string(),
  /** Set on 429 and on 503 where a retry is sensible. */
  retryAfterSeconds: z.number().int().positive().optional(),
});
export type Problem = z.infer<typeof Problem>;

/** The HTTP status each code is served with, so a controller cannot pick a new one. */
export const PROBLEM_STATUS: Record<ProblemCode, number> = {
  VALIDATION_FAILED: 422,
  UNAUTHENTICATED: 401,
  TOKEN_EXPIRED: 401,
  TOKEN_REUSED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  RATE_LIMITED: 429,
  INTERNAL: 500,
  SERVICE_UNAVAILABLE: 503,
  IDEMPOTENCY_KEY_REQUIRED: 400,
  IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_BODY: 422,
  UNSUPPORTED_API_VERSION: 400,

  EMAIL_ALREADY_REGISTERED: 409,
  CREDENTIALS_INVALID: 401,
  GOOGLE_TOKEN_INVALID: 401,
  ACCOUNT_DELETED: 410,
  GUEST_MERGE_ALREADY_DONE: 409,

  LESSON_NOT_FOUND: 404,
  LESSON_NOT_LIVE: 404,
  LESSON_LOCKED: 403,
  SESSION_NOT_FOUND: 404,
  SESSION_ALREADY_COMPLETE: 409,
  SESSION_INCOMPLETE: 422,
  SESSION_ITEM_NOT_IN_QUEUE: 422,
  OUT_OF_HEARTS: 403,
  EXERCISE_TYPE_UNSUPPORTED: 422,
  EXERCISE_TARGET_MISSING: 422,
  EXPLANATION_NOT_FOUND: 404,

  SRS_CARD_NOT_FOUND: 404,
  SRS_CARD_NOT_DUE: 409,
  SRS_CARD_SUSPENDED: 409,
  REVIEW_SESSION_CAP_REACHED: 429,
  NEW_CARD_LIMIT_REACHED: 409,
  MISTAKE_NOT_FOUND: 404,
  NOTE_NOT_FOUND: 404,
  NOTE_FOLDER_NOT_FOUND: 404,
  MY_WORD_INVALID: 422,
  MY_WORD_NOT_FOUND: 404,

  PLACEMENT_ALREADY_COMPLETE: 409,
  PLACEMENT_NOT_STARTED: 409,
  /** No live placement form exists; the app skips placement (Beginner 1, `02 §8.1`). */
  PLACEMENT_UNAVAILABLE: 404,

  FOREST_NOT_FOUND: 404,
  TREE_NOT_FOUND: 404,
  TREE_ALREADY_SEALED: 409,
  GP_DAILY_CAP_REACHED: 409,

  QUEST_NOT_ASSIGNED: 404,
  QUEST_ALREADY_CLAIMED: 409,
  QUEST_NOT_COMPLETE: 422,
  ACHIEVEMENT_ALREADY_UNLOCKED: 409,
  INSUFFICIENT_PEARLS: 403,
  COSMETIC_NOT_FOUND: 404,
  COSMETIC_ALREADY_OWNED: 409,
  STREAK_REPAIR_WINDOW_CLOSED: 409,
  STREAK_REPAIR_NOT_AVAILABLE: 403,

  AD_REWARD_UNVERIFIED: 403,
  AD_REWARD_ALREADY_GRANTED: 409,
  AD_FREQUENCY_CAP_REACHED: 429,

  ENTITLEMENT_REQUIRED: 402,
  QUOTA_EXCEEDED: 429,

  OUTBOX_BATCH_TOO_LARGE: 413,
  CLIENT_CLOCK_IMPLAUSIBLE: 422,
  SYNC_OPERATION_UNSUPPORTED: 422,

  CONTENT_PACK_NOT_FOUND: 404,
  CONTENT_PACK_CHECKSUM_MISMATCH: 422,
  VOCAB_PACK_NOT_FOUND: 404,
  WORD_NOT_READY: 422,
};
