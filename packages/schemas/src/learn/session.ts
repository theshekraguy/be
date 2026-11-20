import { z } from 'zod';
import {
  CardState,
  IsoDateTime,
  LocalDate,
  SkillKey,
  TzOffsetMinutes,
  Uuid,
} from '../common/primitives.js';
import { Exercise } from '../content/exercise.js';

/** Lesson session DTOs — `05 §4.4`. All three mutations require `Idempotency-Key`. */

/**
 * The six values `session_mode` accepts in the database (`06 §7`). This list is one
 * of the three-sources-of-truth sets `CLAUDE.md §3.5` governs: the DB enum, this Zod
 * enum and the doc must move together.
 *
 * `05 §4.4` shows only `normal | practice | legendary` on the create-session body,
 * which is the subset that endpoint accepts; `lab`, `review` and `journey` sessions
 * are created by their own surfaces.
 */
export const SessionMode = z.enum(['normal', 'practice', 'legendary', 'lab', 'review', 'journey']);
export type SessionMode = z.infer<typeof SessionMode>;

/** Why an item is in the queue. Drives the UI label and the GP/XP attribution. */
export const QueueItemSource = z.enum([
  'new',
  'srs_due',
  'mistake_ledger',
  'phoneme_drill',
  'warmup',
  'challenge',
]);

export const QueueItem = z.object({
  itemId: z.string().min(1),
  exercise: Exercise,
  source: QueueItemSource,
  /** Set when the item is a review of an existing card, so the client can show
   *  provisional SRS feedback offline before the server reconciles. */
  srsCardId: Uuid.nullable(),
  position: z.number().int().min(0),
});
export type QueueItem = z.infer<typeof QueueItem>;

export const CreateSessionRequest = z.object({
  lessonId: Uuid,
  mode: SessionMode.default('normal'),
  clientStartedAt: IsoDateTime,
  /** Captured per event, not read from the device's current zone (CLAUDE.md §5). */
  tzOffsetMinutes: TzOffsetMinutes,
  /** Set when the session was created offline and is being replayed. */
  deviceInstallId: Uuid.optional(),
});
export type CreateSessionRequest = z.infer<typeof CreateSessionRequest>;

export const HeartsState = z.object({
  /** `null` means unlimited — Super, or the first-3-days grace (`02 §5.4`). */
  hearts: z.number().int().min(0).max(5).nullable(),
  max: z.literal(5),
  nextRefillAt: IsoDateTime.nullable(),
  /** `02 §5.4`: disabled in Review, Reading, Writing and Speaking labs, in exams,
   *  and for the first 3 days of a new account. */
  enabled: z.boolean(),
});
export type HeartsState = z.infer<typeof HeartsState>;

export const CreateSessionResponse = z.object({
  sessionId: Uuid,
  mode: SessionMode,
  /** The server builds the queue; the client never chooses items (`05 §4.4`). */
  items: z.array(QueueItem).min(1),
  hearts: HeartsState,
  srsInjected: z.number().int().min(0),
  expiresAt: IsoDateTime,
});
export type CreateSessionResponse = z.infer<typeof CreateSessionResponse>;

/** A learner's answer. Shape depends on the exercise type's input. */
export const SubmittedAnswer = z.union([
  z.object({ kind: z.literal('option'), optionId: z.string().min(1) }),
  z.object({ kind: z.literal('text'), text: z.string().max(4000) }),
  z.object({ kind: z.literal('sequence'), tokenIds: z.array(z.string().min(1)).max(32) }),
  z.object({ kind: z.literal('pairs'), pairs: z.record(z.string(), z.string()) }),
  z.object({ kind: z.literal('parts'), parts: z.record(z.string(), z.string().max(1000)) }),
  z.object({
    kind: z.literal('span_and_text'),
    span: z.object({ start: z.number().int().min(0), end: z.number().int().min(0) }),
    text: z.string().max(1000),
  }),
  z.object({ kind: z.literal('skipped') }),
]);
export type SubmittedAnswer = z.infer<typeof SubmittedAnswer>;

export const SubmitAnswerRequest = z.object({
  itemId: z.string().min(1),
  answer: SubmittedAnswer,
  /**
   * Time on item. `07 §12.6`: measured with a monotonic clock, never wall-clock
   * subtraction, because wall-clock is trivially manipulated — and the server caps it.
   */
  elapsedMs: z.number().int().min(0).max(600_000),
  attemptNo: z.number().int().min(1).max(10),
  usedHint: z.boolean().default(false),
  usedExplain: z.boolean().default(false),
  clientTs: IsoDateTime,
  tzOffsetMinutes: TzOffsetMinutes,
});
export type SubmitAnswerRequest = z.infer<typeof SubmitAnswerRequest>;

/** How an answer matched. A `typo` is correct but maps to FSRS HARD (`07 §3.3`). */
export const MatchKind = z.enum([
  'exact',
  'typo',
  'spelling',
  'transliterated',
  'partial',
  'wrong',
  'unscored',
]);
export type MatchKind = z.infer<typeof MatchKind>;

export const SrsUpdate = z.object({
  cardId: Uuid,
  stability: z.number().min(0),
  difficulty: z.number().min(1).max(10),
  due: IsoDateTime,
  state: CardState,
  scheduledDays: z.number().min(0),
  /** `07 §2.4`: true the FIRST time a card is scheduled >= 21 days out. Once, ever. */
  maturedNow: z.boolean(),
});
export type SrsUpdate = z.infer<typeof SrsUpdate>;

export const SubmitAnswerResponse = z.object({
  correct: z.boolean(),
  matchKind: MatchKind,
  /** Returned only once the learner can no longer earn the item. */
  expected: z.union([z.string(), z.array(z.string())]).optional(),
  /**
   * `match_pairs`, and only after a wrong answer (P71). Left id → right id.
   * `expected` stays `key.correct`, which is empty for this type.
   */
  expectedPairs: z.record(z.string(), z.string()).optional(),
  /** Set when the explain sheet should open — `02 §5.3`, once per skill per session. */
  explanationId: Uuid.nullable(),
  autoOpenExplanation: z.boolean(),
  hearts: HeartsState,
  /** `07 §9.1`: 5 correct in a row ramps 1.0 -> 1.5; one wrong resets to 1.0. */
  comboMultiplier: z.number().min(1).max(1.5),
  srsUpdate: SrsUpdate.nullable(),
  /** `07 §5.4`: the within-session tier shift, so the client can label difficulty. */
  tierShift: z.number().int().min(-2).max(2),
});
export type SubmitAnswerResponse = z.infer<typeof SubmitAnswerResponse>;

export const AnswerSummary = z.object({
  itemId: z.string().min(1),
  correct: z.boolean(),
  attempts: z.number().int().min(1),
  elapsedMs: z.number().int().min(0),
  skillKey: SkillKey,
});

export const CompleteSessionRequest = z.object({
  clientCompletedAt: IsoDateTime,
  tzOffsetMinutes: TzOffsetMinutes,
  answers: z.array(AnswerSummary).min(1),
});
export type CompleteSessionRequest = z.infer<typeof CompleteSessionRequest>;

export const XpBreakdown = z.object({
  base: z.number().int().min(0),
  completion: z.number().int().min(0),
  perfect: z.number().int().min(0),
  combo: z.number().int().min(0),
  speed: z.number().int().min(0),
  legendary: z.number().int().min(0),
  firstToday: z.number().int().min(0),
  total: z.number().int().min(0),
});
export type XpBreakdown = z.infer<typeof XpBreakdown>;

export const StreakState = z.object({
  currentLength: z.number().int().min(0),
  longestLength: z.number().int().min(0),
  lastActiveDate: LocalDate.nullable(),
  freezesHeld: z.number().int().min(0),
  frozeYesterday: z.boolean(),
  /** I4: a break opens a 48 h repair window; it never zeroes anything earned. */
  repairAvailableUntil: IsoDateTime.nullable(),
  previousLengthForRepair: z.number().int().min(0).nullable(),
  extendedToday: z.boolean(),
});
export type StreakState = z.infer<typeof StreakState>;

export const TreeDelta = z.object({
  treeId: Uuid,
  gpBefore: z.number().int().min(0),
  gpAfter: z.number().int().min(0),
  gpAwarded: z.number().int().min(0),
  /** `07 §13.1`: the raw figure before the 110/day cap, so the UI can say "capped". */
  gpRaw: z.number().int().min(0),
  capped: z.boolean(),
  stageBefore: z.number().int().min(0).max(5),
  stageAfter: z.number().int().min(0).max(5),
  withinStage: z.number().min(0).max(1),
  /** Words that matured in this session and joined this tree's journal. */
  wordsAddedToJournal: z.array(Uuid),
  sealed: z.boolean(),
});
export type TreeDelta = z.infer<typeof TreeDelta>;

/**
 * A unit checkpoint's result (`02 §8.2`, GQ25). The path moves on either way; a fail
 * offers `repairLessonIds`, at most three lessons of the same unit.
 */
export const CheckpointResult = z.object({
  scorePercent: z.number().int().min(0).max(100),
  passed: z.boolean(),
  repairLessonIds: z.array(Uuid).max(3),
});
export type CheckpointResult = z.infer<typeof CheckpointResult>;

export const CompleteSessionResponse = z.object({
  xp: XpBreakdown,
  pearls: z.number().int().min(0),
  streak: StreakState,
  tree: TreeDelta.nullable(),
  questProgress: z.array(
    z.object({
      questId: Uuid,
      progress: z.number().int().min(0),
      target: z.number().int().positive(),
      complete: z.boolean(),
    }),
  ),
  achievementsUnlocked: z.array(Uuid),
  dailyGoal: z.object({
    targetXp: z.number().int().positive(),
    earnedXp: z.number().int().min(0),
    met: z.boolean(),
  }),
  nextSuggestion: z.object({
    kind: z.enum(['lesson', 'review', 'mistake_ledger', 'rest']),
    lessonId: Uuid.nullable(),
  }),
  /** Present only when the completed lesson is a unit checkpoint. */
  checkpoint: CheckpointResult.nullable(),
});
export type CompleteSessionResponse = z.infer<typeof CompleteSessionResponse>;
