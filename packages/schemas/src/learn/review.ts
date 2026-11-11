import { z } from 'zod';
import {
  IdempotencyKey,
  IsoDateTime,
  LocalisedText,
  SkillKey,
  TzOffsetMinutes,
  Uuid,
} from '../common/primitives.js';
import { Exercise } from '../content/exercise.js';
import { SrsUpdate } from './session.js';

/** SRS review queue and the Mistake Ledger — `05 §4.4`, `07 §2.6`, `03 RV-2`. */

/** FSRS ratings. The learner never sees these words; they are derived (`07 §2.2`). */
export const FsrsRating = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]);
export type FsrsRating = z.infer<typeof FsrsRating>;

export const CardState = z.enum(['new', 'learning', 'review', 'relearning']);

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

export const GradeCardRequest = z.object({
  rating: FsrsRating,
  elapsedMs: z.number().int().min(0).max(600_000),
  clientTs: IsoDateTime,
  tzOffsetMinutes: TzOffsetMinutes,
});
export type GradeCardRequest = z.infer<typeof GradeCardRequest>;

export const GradeCardResponse = z.object({
  card: SrsCard,
  srsUpdate: SrsUpdate,
  xpAwarded: z.number().int().min(0),
  gpAwarded: z.number().int().min(0),
});

/** `03 RV-2`: grouped by pattern, with an exit after 2 consecutive corrects. */
export const Mistake = z.object({
  id: Uuid,
  exerciseId: Uuid,
  skillKey: SkillKey,
  errorPatternId: Uuid.nullable(),
  patternLabel: LocalisedText.nullable(),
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
