import { z } from 'zod';
import {
  CardState,
  IdempotencyKey,
  IsoDateTime,
  LocalisedText,
  SkillKey,
  Uuid,
  paginated,
} from '../common/primitives.js';
import { Exercise } from '../content/exercise.js';
import { MatchKind, QueueItem, SrsUpdate, SubmitAnswerRequest } from './session.js';

/** SRS review queue and the Mistake Ledger — `05 §4.4`, `07 §2.6`, `03 RV-2`. */

/** FSRS ratings. The learner never sees these words; they are derived (`07 §2.2`). */
export const FsrsRating = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]);
export type FsrsRating = z.infer<typeof FsrsRating>;

/** `07 §2.3`: up to four cards per word sense, introduced progressively. */
export const CardDirection = z.enum(['recognition', 'listening', 'production', 'speaking']);
export type CardDirection = z.infer<typeof CardDirection>;

export const SrsCard = z.object({
  id: Uuid,
  wordSenseId: Uuid.nullable(),
  skillId: Uuid.nullable(),
  direction: CardDirection,
  state: CardState,
  stability: z.number().min(0),
  difficulty: z.number().min(1).max(10),
  due: IsoDateTime,
  lastReviewedAt: IsoDateTime.nullable(),
  reps: z.number().int().min(0),
  lapses: z.number().int().min(0),
  scheduledDays: z.number().min(0),
  /** Set once, ever, the first time the card is scheduled >= 21 days out. */
  maturedAt: IsoDateTime.nullable(),
  /** `07 §2.6`: auto-suspended after 8 lapses and surfaced in the Mistake Ledger
   *  with a different teaching approach. Never silently flogged. */
  suspended: z.boolean(),
});
export type SrsCard = z.infer<typeof SrsCard>;

export const SrsCardWithItem = z.object({
  card: SrsCard,
  exercise: Exercise,
  itemId: z.string().min(1),
});

export const ReviewQueueQuery = z.object({
  /** `07 §14` srs.maxReviewsPerSession = 40. The cap is the point: never show "487 due". */
  limit: z.coerce.number().int().min(1).max(40).default(30),
});

export const ReviewQueueResponse = z.object({
  cards: z.array(SrsCardWithItem),
  /** The true figure, for the badge. The UI shows "আজকের ৩০টা", not this (`07 §2.6`). */
  dueTotal: z.number().int().min(0),
  newAvailable: z.number().int().min(0),
  /** `07 §2.3`: clamp(round(dailyGoalXp / 5), 5, 25). */
  newCardsAllowedToday: z.number().int().min(0).max(25),
});
export type ReviewQueueResponse = z.infer<typeof ReviewQueueResponse>;

/**
 * `05 §4.4` AQ13 (founder, 2026-11-18): grading takes the learner's ANSWER, not an
 * FSRS rating. The server grades it and derives the rating (`07 §2.2`), exactly as a
 * lesson answer — a client-chosen rating would let a modified app mature cards, and
 * earn their GP, at will (I8). The same shape as `SubmitAnswerRequest`.
 */
export const GradeCardRequest = SubmitAnswerRequest;
export type GradeCardRequest = z.infer<typeof GradeCardRequest>;

export const GradeCardResponse = z.object({
  correct: z.boolean(),
  matchKind: MatchKind,
  /** `05 §4.4`: revealed only once the learner can no longer earn the item. */
  expected: z.union([z.string(), z.array(z.string())]).optional(),
  /** Same as `SubmitAnswerResponse.expectedPairs` (P71). */
  expectedPairs: z.record(z.string(), z.string()).optional(),
  card: SrsCard,
  srsUpdate: SrsUpdate,
  /** `07 §15` GQ13: 2 for a correct review, 0 for a wrong one. */
  xpAwarded: z.number().int().min(0),
  gpAwarded: z.number().int().min(0),
});
export type GradeCardResponse = z.infer<typeof GradeCardResponse>;

/** `03 RV-2`: grouped by pattern, with an exit after 2 consecutive corrects. */
export const Mistake = z.object({
  id: Uuid,
  exerciseId: Uuid,
  skillKey: SkillKey,
  errorPatternId: Uuid.nullable(),
  patternLabel: LocalisedText.nullable(),
  /**
   * The exercise prompt from the item payload. `null` when the payload has none
   * or it fails `LocalisedText` — the card then omits the question line.
   */
  prompt: LocalisedText.nullable(),
  givenAnswer: z.string(),
  expectedAnswer: z.string(),
  occurredAt: IsoDateTime,
  consecutiveCorrects: z.number().int().min(0),
  resolvedAt: IsoDateTime.nullable(),
});
export type Mistake = z.infer<typeof Mistake>;

export const MistakeGroup = z.object({
  errorPatternId: Uuid.nullable(),
  label: LocalisedText,
  count: z.number().int().positive(),
  mistakes: z.array(Mistake),
});

/** `GET /v1/review/mistakes` — open rows, newest first (`03 RV-2`). */
export const MistakeListResponse = paginated(Mistake);
export type MistakeListResponse = z.infer<typeof MistakeListResponse>;

/**
 * `GET /v1/review/mistakes/retry` — up to 10 open mistakes as a queue (`02 §8.2`).
 * The answer key is not on `QueueItem`.
 */
export const MistakeRetryResponse = z.object({
  items: z.array(QueueItem),
});
export type MistakeRetryResponse = z.infer<typeof MistakeRetryResponse>;

/**
 * `POST /v1/review/mistakes/{exerciseId}/answer`. No XP, GP, pearls, hearts or
 * streak in v0.1 — the answer is still a review of the card (I3). `expected` and
 * `expectedPairs` are present only when the answer was wrong, as on
 * `SubmitAnswerResponse`.
 */
export const MistakeAnswerResponse = z.object({
  correct: z.boolean(),
  matchKind: MatchKind,
  expected: z.union([z.string(), z.array(z.string())]).optional(),
  /** Same as `SubmitAnswerResponse.expectedPairs` (P71). */
  expectedPairs: z.record(z.string(), z.string()).optional(),
  srsUpdate: SrsUpdate,
  consecutiveCorrects: z.number().int().min(0),
  resolved: z.boolean(),
});
export type MistakeAnswerResponse = z.infer<typeof MistakeAnswerResponse>;

/** `02 §6.6` / `20 §3.2`: typed, pasted and tap-to-gloss capture only in v0.1. */
export const CaptureWordRequest = z.object({
  text: z.string().min(1).max(64),
  source: z.enum(['typed', 'pasted', 'tap_gloss', 'reading_passage']),
  contextSentence: z.string().max(500).optional(),
  lessonId: Uuid.optional(),
});

export const UserWord = z.object({
  id: Uuid,
  lemma: z.string(),
  glossBn: z.string().nullable(),
  ipa: z.string().nullable(),
  /** `03 RV-4`: an unreviewed enrichment is badged "AI draft" — I6's visible edge. */
  isAiDraft: z.boolean(),
  capturedAt: IsoDateTime,
  srsCardId: Uuid.nullable(),
});
export type UserWord = z.infer<typeof UserWord>;

export { IdempotencyKey };
