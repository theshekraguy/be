/**
 * `packages/learning-engine` — ring 1, the DOMAIN. PURE.
 *
 * Every product rule lives here: FSRS scheduling, answer checking, ability
 * estimation, item selection, XP, streaks, hearts, daily quests, GP and the Forest.
 *
 * It runs TWICE — once on the server, once on the device while offline — and both
 * runs must produce the identical result from identical inputs, or a learner's XP
 * goes down after a sync. That is the worst bug this product can ship, and it is an
 * architecture bug rather than a code bug (CLAUDE.md §3.2). Hence: no I/O, no
 * `Date.now()`, no `Math.random()`, no framework imports, no database client, no
 * `fetch`. Time comes from a `Clock`, randomness from a seed, data from arguments.
 *
 * Every function here returns the decision AND the events to persist; ring 2 writes
 * them.
 */

export {
  C,
  CHECKPOINT,
  CONTENT_QUALITY,
  COSMETIC_KINDS,
  FOREST_SCORE,
  GP_WEIGHTS,
  INTRO_TYPES_RECOGNITION,
  MISTAKE_LEDGER,
  PEARL_COSTS,
  PEARLS,
  QUEST_METRICS,
  REPORT,
  REPORT_SKILL_KEYS,
  REVIEW_TYPES_LEARNING,
  REVIEW_TYPES_MATURE,
  REVIEW_TYPES_YOUNG_EXTRA,
  SHOP_CATALOGUE,
  SPECIES_ORDER,
  WORD_LIVE,
} from './constants.js';
export type { CosmeticKind, QuestMetric, ReportSkillKey, Species } from './constants.js';

export { fixedClock, systemClock } from './clock.js';
export type { Clock } from './clock.js';

export { hashSeed, mulberry32, shuffle } from './rng.js';
export type { Rng } from './rng.js';

// timing
export {
  OFFSET_JUMP_LIMIT_MINUTES,
  OFFSET_JUMP_WINDOW_MS,
  addDays,
  checkOffsetJump,
  daysBetween,
  localDate,
  localDateOf,
  startOfLocalDayUtc,
  wholeDaysElapsed,
} from './timing/localDay.js';
export type { LocalDate, OffsetJump } from './timing/localDay.js';
export { MAX_CLIENT_LAG_MS, boundClientTime, offlinePlayFloor } from './timing/clientTime.js';
export type { BoundedClientTime, ClientTimeClamp } from './timing/clientTime.js';

// notebook
export {
  EMPTY_NOTE,
  NOTE_CLOCK_FIELDS,
  NOTE_CONTENT_FIELDS,
  canonical,
  mergeNoteEdit,
  normaliseLinks,
  noteDeleted,
  noteVersion,
} from './notebook/noteMerge.js';
export type {
  NoteBody,
  NoteClockField,
  NoteClocks,
  NoteContentField,
  NoteEdit,
  NoteLinkRef,
  NoteMerge,
  NoteState,
  NoteValues,
} from './notebook/noteMerge.js';

// srs
export { DEFAULT_SRS, newCard, replayReviews, scheduleCard } from './srs/fsrs.js';
export { slotLateReview, type LateReview, type LoggedReview } from './srs/late.js';
export { RATINGS } from './srs/types.js';
export type {
  Card,
  CardDirection,
  CardState,
  ExerciseStats,
  Outcome,
  Rating,
  ReviewLogEntry,
  ScheduleResult,
  SrsConfig,
} from './srs/types.js';
export { defaultMedian, deriveRating, ratingFor, thresholds } from './srs/rating.js';
export type { ResponseThresholds } from './srs/rating.js';
export { MATURITY_INTERVAL_DAYS, checkMaturity, l1ScaffoldingWithdrawn } from './srs/maturity.js';
export { mistakeStep, type MistakeState, type MistakeStep } from './srs/mistakes.js';
export {
  DIRECTION_ORDER,
  DIRECTION_TYPES,
  NEW_CARDS_MAX,
  NEW_CARDS_MIN,
  isLeech,
  maxNewCardsPerDay,
  newCardsRemaining,
  nextDirectionToIntroduce,
  reintroduceLeech,
} from './srs/cards.js';
export type { DirectionAvailability } from './srs/cards.js';
export { buildReviewQueue, overdueRatio } from './srs/load.js';
export type { DueCard, QueueOptions, ReviewQueue } from './srs/load.js';

// scoring
export { normalizeEn, tokenizeEn } from './scoring/normalise.js';
export { levenshtein, similarity } from './scoring/levenshtein.js';
export { EN_FUZZY_THRESHOLD, exactMatch, fuzzyMatch } from './scoring/fuzzy.js';
export {
  BN_FUZZY_THRESHOLD,
  EQUIV_CLASSES,
  canonicalizeBn,
  checkBnAnswer,
  normalizeBn,
} from './scoring/bangla.js';
export { avroCandidates, avroToUnicode, looksRomanised } from './scoring/avro.js';
export type { MatchKind, MatchResult } from './scoring/types.js';

// ability
export {
  DAMP,
  PRIOR,
  RECENT_EXPOSURE_DAYS,
  UNCALIBRATED_WEIGHT,
  clampTheta,
  overallTheta,
  pCorrect,
  standardError,
  updateTheta,
} from './ability/irt.js';
export type { Ability, ScoredItem, ThetaUpdate, UpdateContext } from './ability/irt.js';
export { RANK_NAME_KEYS, hilshaRank, rankBadge } from './ability/level.js';
export type { HilshaRank, RankBadge, RankNameKey } from './ability/level.js';
export {
  EARLY_STOP_CONSECUTIVE_WRONG,
  PLACEMENT_ITEM_COUNT,
  levelAfterPlacement,
  placeSimple,
  placementFinished,
} from './ability/placementSimple.js';
export type { LearnerLevel as PlacementLevel } from './ability/placementSimple.js';
export type { Band, PlacementResult } from './ability/types.js';

// selection
export {
  ROLLING_WINDOW,
  TARGET_SUCCESS,
  TIER_SHIFT_CAP,
  accuracyVerdict,
  adaptWithinSession,
  targetDifficulty,
} from './selection/difficultyTarget.js';
export type { SessionAdaptation } from './selection/difficultyTarget.js';
export {
  AUDIO_EVERY,
  MAX_SAME_TYPE_RUN,
  PRODUCTION_EVERY,
  breakTypeRuns,
  checkInterleaving,
} from './selection/interleave.js';
export type { Interleavable, InterleaveViolation } from './selection/interleave.js';
export { buildLessonQueue, reviewSlotCount } from './selection/lessonQueue.js';
export { pathStatuses, type PathNodeStatus } from './selection/path.js';
export {
  allowedReviewExerciseTypes,
  isIntroExerciseType,
  pickIntroExercise,
  pickReviewExercise,
} from './selection/reviewExercise.js';
export type { ReviewExerciseCandidate } from './selection/reviewExercise.js';

// gamification
export {
  LEAGUE_EXCLUDED_XP_KINDS,
  comboMultiplier,
  countsTowardLeague,
  dailyGoalFromXp,
  dailyGoalXp,
  dailyGoalMinutes,
  sessionXp,
} from './gamify/xp.js';
export type { SessionSummary, XpBreakdown } from './gamify/xp.js';
export {
  liveStreakLength,
  EMPTY_STREAK,
  MIN_REVIEWS_TO_QUALIFY,
  applyRepair,
  atRisk,
  qualifies,
  repairEligibility,
  resolveStreak,
} from './gamify/streak.js';
export type { DayActivity, RepairEligibility, StreakState } from './gamify/streak.js';
export { buildReport, reportBounds } from './gamify/report.js';
export type { Report, ReportInput, ReportPeriod } from './gamify/report.js';
export {
  REVIEWS_TO_HEAL,
  applyWrongAttempt,
  currentHearts,
  grantUnlimited,
  heartsEnabled,
  nextRefillAt,
  refill,
  spendHeart,
} from './gamify/hearts.js';
export type { HeartLoss, HeartsContext, HeartsState } from './gamify/hearts.js';
export {
  TRACKED_QUEST_METRICS,
  chestClaimable,
  dailyQuestSeed,
  drawDailyQuests,
  isTrackedQuestMetric,
  questProgress,
} from './gamify/quests.js';
export type { QuestDay, TrackedQuestMetric } from './gamify/quests.js';
export { allocateGp, completeLesson, tallyAnswers } from './gamify/completion.js';
export { reviewReward } from './gamify/reviewReward.js';
export { checkpointGpDue, checkpointOutcome, repairLessons } from './gamify/checkpoint.js';
export type { CheckpointAnswer, CheckpointOutcome, RepairCandidate } from './gamify/checkpoint.js';
export {
  SERVER_GRADED_TYPES,
  expectedOf,
  expectedPairsOf,
  gradeAnswer,
  isProductionAnswer,
  isServerGraded,
} from './scoring/grade.js';
export type {
  GradableAnswer,
  GradableItem,
  GradableKey,
  ServerGradedType,
  Span,
} from './scoring/grade.js';
export { chestReward } from './gamify/chest.js';
export {
  canPurchase,
  cosmeticKeyFromLedger,
  cosmeticLedgerKey,
  findShopItem,
  purchase,
  shopListing,
} from './gamify/shop.js';
export type {
  PurchaseDecision,
  PurchaseRefusal,
  ShopItem,
  ShopItemKey,
  ShopListing,
  ShopState,
  WalletDebit,
} from './gamify/shop.js';
export { ACHIEVEMENT_METRICS, isAchievementMetric, newlyUnlocked } from './gamify/achievements.js';
export type {
  AchievementDef,
  AchievementMetric,
  AchievementSnapshot,
} from './gamify/achievements.js';
export type { ChestReward, ChestRewardInput } from './gamify/chest.js';
export type { ReviewReward, ReviewRewardInput } from './gamify/reviewReward.js';
export type {
  AnswerTally,
  DayBefore,
  GpRow,
  GpSource,
  LessonCompletion,
  LessonCompletionInput,
  PearlReason,
  RecordedAnswer,
  XpSource,
} from './gamify/completion.js';
export type {
  DailyQuestDraw,
  DrawDailyQuestsInput,
  DrawnDailyQuest,
  QuestCandidate,
  QuestSkill,
  QuestSlot,
} from './gamify/quests.js';

// forest
export { EMPTY_DAY, computeDailyGp, gpHeadroom, sumGpEvents } from './forest/gp.js';
export type { DayEvents, GpAward } from './forest/gp.js';
export {
  MAX_STAGE,
  STAGE_THRESHOLDS,
  crossedStage,
  gpToNextStage,
  speciesForOrdinal,
  treeScale,
  treeVisual,
} from './forest/tree.js';
export type { TreeVisual } from './forest/tree.js';
export {
  VIGOUR_FLOOR,
  VIGOUR_FULL,
  daysToFullVigour,
  recoverVigour,
  vigourFromHistory,
  wiltVigour,
} from './forest/wilt.js';
export type { VigourHistory } from './forest/wilt.js';
export { forestScore } from './forest/forestScore.js';
export type { Forest, ScoredTree } from './forest/forestScore.js';

// content workflow
export { qualityFlags } from './content/quality.js';
export type { QualityFlag, QualityStats } from './content/quality.js';
export { explainDecision } from './content/explain.js';
export type { ExplainDecision, ExplainInput } from './content/explain.js';
export {
  CONTENT_EDITORS,
  CONTENT_TRANSITIONS,
  canEditContent,
  canTransition,
} from './content/workflow.js';
export type {
  AdminRole as ContentAdminRole,
  ContentStatus,
  TransitionDecision,
} from './content/workflow.js';
export { WORD_LIVE_GAP_CODES, wordLiveGaps } from './content/wordLive.js';
export type {
  WordLiveExample,
  WordLiveGap,
  WordLiveGapCode,
  WordLiveInput,
  WordLiveSense,
} from './content/wordLive.js';
export { cardTargetOf } from './content/cardTarget.js';
export type { CardTargetRef } from './content/cardTarget.js';
export { packProgressCounts, packWordStatus } from './content/packWordStatus.js';
export { nextDeckReviewAt, planVocabDeck } from './content/vocabDeck.js';
export type { VocabDeck, VocabDeckInput } from './content/vocabDeck.js';
export {
  classifyCaptureInput,
  extractCaptureTokens,
  lemmaCandidates,
  myWordState,
  normaliseCapture,
} from './content/myWords.js';
export type { CaptureInput, CaptureStatus, MyWordState } from './content/myWords.js';
export type {
  PackProgressCounts,
  PackWordCardInput,
  PackWordStatus,
} from './content/packWordStatus.js';

// billing
export { ENTITLEMENTS, ENTITLEMENT_GRACE_MS, entitlementsFor } from './billing/entitlements.js';
export type { EntitlementDecision, EntitlementValues, PaidPeriod } from './billing/entitlements.js';
export { offlineDownloadAllowed } from './billing/offlinePacks.js';

// notifications (`03 NT-*`, `05 §12`, T-055)
export {
  DEFAULT_PUSH_PREFS,
  HARD_QUIET_HOURS,
  NOTIFY_CATEGORIES,
  categoryCap,
  gatePush,
  isQuietTime,
  isTransactional,
  minuteOfDay,
  pushPrefsWithDefaults,
  reviewsDue,
  slotCandidates,
  slotDay,
  stageUpCandidates,
} from './notify/notify.js';
export type {
  GateDecision,
  GateInput,
  NotifyCategory,
  PushCandidate,
  PushTemplate,
  QuietHours,
  SendCategory,
  SlotState,
  SuppressReason,
  TreeGrowth,
} from './notify/notify.js';
