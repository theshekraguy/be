import { z } from 'zod';
import { StreakState } from '../learn/session.js';
import {
  Band,
  IsoDateTime,
  LocalDate,
  LocalisedText,
  SkillKey,
  SubLevel,
  Theta,
  TzOffsetMinutes,
  Uuid,
} from '../common/primitives.js';

/** XP, pearls, quests, achievements, rank — `07 §9`, `07 §4.7`. */

export const XpEventKind = z.enum([
  'lesson_correct',
  'lesson_completion',
  'lesson_perfect',
  'lesson_combo',
  'lesson_speed',
  'lesson_legendary',
  'first_today',
  'review',
  'checkpoint',
  'exam',
  /** `07 §9.5`: ad XP does not count toward league rank — otherwise money buys rank. */
  'rewarded_ad',
  'quest',
  'correction',
]);
export type XpEventKind = z.infer<typeof XpEventKind>;

export const DailyGoal = z.enum(['casual', 'regular', 'serious', 'intense']);

/**
 * The hilsha rank insignia — `04 §1.2.2`, `07 §4.7`.
 *
 * Derived, never stored, so it cannot drift out of sync with the band. D18: it tracks
 * `band`, not XP — XP is grindable, and the whole value of "বড় ইলিশ" is that it
 * cannot be farmed.
 */
export const HilshaRank = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]);
export type HilshaRank = z.infer<typeof HilshaRank>;

export const RankBadge = z.object({
  rank: HilshaRank,
  /** `rank.jatka` | `rank.kishor` | `rank.purno` | `rank.boro` — the client localises. */
  nameKey: z.enum(['rank.jatka', 'rank.kishor', 'rank.purno', 'rank.boro']),
  /** The sub-level, so the badge moves 15 times rather than 4 (D18). */
  pips: SubLevel,
  pipsOf: z.literal(5),
});
export type RankBadge = z.infer<typeof RankBadge>;

export const AbilityEstimate = z.object({
  skillKey: SkillKey,
  theta: Theta,
  standardError: z.number().min(0),
  observations: z.number().int().min(0),
  updatedAt: IsoDateTime,
});

export const LearnerLevel = z.object({
  band: Band,
  subLevel: SubLevel,
  thetaOverall: Theta,
  rank: RankBadge,
});
export type LearnerLevel = z.infer<typeof LearnerLevel>;

/** `GET /v1/me/progress` — the learner's day, for the home screen (T-036, P55). */
export const ProgressQuery = z.object({
  tzOffsetMinutes: z.coerce.number().pipe(TzOffsetMinutes),
});

export const ProgressResponse = z.object({
  date: LocalDate,
  today: z.object({
    xp: z.number().int().min(0),
    goalXp: z.number().int().positive(),
    goalMet: z.boolean(),
    lessons: z.number().int().min(0),
    reviews: z.number().int().min(0),
  }),
  /** `currentLength` is the length to SHOW today (`liveStreakLength`, P55). */
  streak: StreakState,
  pearls: z.number().int().min(0),
  totalXp: z.number().int().min(0),
  dueReviews: z.number().int().min(0),
  /** The next lesson on the path, or null when every live lesson is done. */
  nextLessonId: Uuid.nullable(),
  /** Band, sub-level and the rank insignia derived from them (AQ17, `04 §1.2.2`). */
  level: LearnerLevel,
});
export type ProgressResponse = z.infer<typeof ProgressResponse>;
export type DailyGoal = z.infer<typeof DailyGoal>;

export const Wallet = z.object({
  pearls: z.number().int().min(0),
  /** I4: a balance is never reset. Spending debits it; absence does not. */
  lifetimeEarned: z.number().int().min(0),
});

/**
 * What a quest counts (`07 §9.6`). GQ10: this list, the `quests_metric_check`
 * CHECK (`packages/db` migration 0007) and the engine's `QUEST_METRICS` move
 * together or not at all — the exercise-type rule (CLAUDE.md §3.5). A test in
 * `packages/db` and one in `apps/api` fail if they drift.
 */
export const QUEST_METRIC_IDS = [
  'lessons',
  'xp',
  'minutes',
  'speaking_attempts',
  'listening_attempts',
  'writing_attempts',
  'reviews',
  'accuracy',
  'perfect_lesson',
  'mistake_ledger_clear',
  'friend_beat',
] as const;
export const QuestMetric = z.enum(QUEST_METRIC_IDS);
export type QuestMetric = z.infer<typeof QuestMetric>;

export const Quest = z.object({
  id: Uuid,
  title: LocalisedText,
  /** `07 §9.6`: one volume, one skill (biased to the weakest), one quality/social. */
  category: z.enum(['volume', 'skill', 'quality', 'social']),
  target: z.number().int().positive(),
  progress: z.number().int().min(0),
  rewardPearls: z.number().int().min(0),
  claimed: z.boolean(),
  assignedForDate: LocalDate,
});
export type Quest = z.infer<typeof Quest>;

/** `GET /v1/quests/today` — the learner's local day comes from the offset (`07 §9.3`). */
export const DailyQuestsQuery = z.object({
  tzOffsetMinutes: z.coerce.number().pipe(TzOffsetMinutes),
});

/**
 * Today's quests, assigned on first read (`07 §9.6`), and the chest they open
 * (`03 GM-8`). Progress is derived from the day's ledgers (`07 §15` GQ20).
 */
export const DailyQuestsResponse = z.object({
  date: LocalDate,
  quests: z.array(Quest),
  chest: z.object({
    claimable: z.boolean(),
    claimed: z.boolean(),
    /** `07 §9.2`: 15 pearls for all three daily quests. */
    rewardPearls: z.number().int().min(0),
  }),
});
export type DailyQuestsResponse = z.infer<typeof DailyQuestsResponse>;

export const ClaimChestRequest = z.object({
  clientTs: IsoDateTime,
  tzOffsetMinutes: TzOffsetMinutes,
});
export type ClaimChestRequest = z.infer<typeof ClaimChestRequest>;

export const ClaimChestResponse = z.object({
  pearls: z.number().int().min(0),
  /** `07 §13.1` `all_quests`, capped against the day. */
  gpAwarded: z.number().int().min(0),
});
export type ClaimChestResponse = z.infer<typeof ClaimChestResponse>;

/**
 * `03 GM-10`, T-039. `key` is the slug; the client localises `achievement.<key>.title`
 * and `.desc` (I1 — the server never returns prose; `07 §15` GQ22).
 */
export const Achievement = z.object({
  id: Uuid,
  key: z.string().min(1),
  category: z.enum(['learning', 'streak', 'social', 'forest', 'exam', 'exploration']),
  tier: z.enum(['bronze', 'silver', 'gold']),
  rewardPearls: z.number().int().min(0),
  /** I4: once unlocked, never revoked. */
  unlockedAt: IsoDateTime.nullable(),
});
export type Achievement = z.infer<typeof Achievement>;

/** `GET /v1/achievements`: every live achievement, unlocked or not, in display order. */
export const AchievementsResponse = z.object({ achievements: z.array(Achievement) });
export type AchievementsResponse = z.infer<typeof AchievementsResponse>;

/** `20 §6.2`: fixed 15 items, no adaptive IRT, and a Beginner ceiling in v0.1. */
export const PlacementResult = z.object({
  band: Band,
  subLevel: SubLevel,
  theta: Theta,
  itemsAnswered: z.number().int().min(1).max(25),
  score: z.number().int().min(0).max(25),
  /** True when the learner topped out the test. The copy is honest about the limit:
   *  "তুমি এই কোর্সের জন্য তৈরি — Medium লেভেল শীঘ্রই আসছে।" */
  hitCeiling: z.boolean(),
  stoppedEarly: z.boolean(),
});
export type PlacementResult = z.infer<typeof PlacementResult>;

/**
 * `08 §6` is canonical (MQ10, founder 2026-11-17): fifteen features, camelCase in JSON
 * (`05 §4.3`). Numeric quotas are per day unless named otherwise; 9999 means unlimited,
 * as `08 §6`'s Super table writes it. The VALUES per tier live in the engine
 * (`ENTITLEMENTS` in `learning-engine`), which decides what a learner gets (I8).
 */
export const EntitlementFeatures = z.object({
  adsFree: z.boolean(),
  unlimitedHearts: z.boolean(),
  speechQuotaPerDay: z.number().int().min(0),
  writingQuotaPerDay: z.number().int().min(0),
  addaQuotaPerDay: z.number().int().min(0),
  ieltsMocksUnlimited: z.boolean(),
  ieltsPracticePerDay: z.number().int().min(0),
  activeJourneys: z.number().int().min(0),
  /** AD-FREE hosts in a rolling 7-day window (`07 §12.7`). */
  tournamentHostPerWeek: z.number().int().min(0),
  /** Extra hosts funded by rewarded ads, per rolling 7 days. */
  tournamentHostAdGrantsPerWeek: z.number().int().min(0),
  offlinePacks: z.number().int().min(0),
  fullHistory: z.boolean(),
  vacationMode: z.boolean(),
  exclusiveCosmetics: z.boolean(),
  monthlyFreezes: z.number().int().min(0),
});
export type EntitlementFeatures = z.infer<typeof EntitlementFeatures>;

/** `06` `entitlements.source`. */
export const EntitlementSource = z.enum([
  'none',
  'subscription',
  'promo',
  'comp',
  'family',
  'trial',
]);
export type EntitlementSource = z.infer<typeof EntitlementSource>;

/**
 * `GET /v1/billing/entitlements` — the ONLY source of truth for premium (`08 §6`, I8).
 * v0.1 always returns the free tier (`20 §4`), but clients read it from day one so
 * adding Super later changes one server function, not every screen.
 */
export const Entitlements = z.object({
  tier: z.enum(['free', 'super']),
  features: EntitlementFeatures,
  expiresAt: IsoDateTime.nullable(),
  source: EntitlementSource,
  /** `08 §6` rule 4: three days of full access after a failed renewal. */
  graceUntil: IsoDateTime.nullable(),
});
export type Entitlements = z.infer<typeof Entitlements>;
