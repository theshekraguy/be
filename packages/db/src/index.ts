export { createDb, createSql, ping, wrapSql } from './client.js';
export type { Database, DbConfig, Sql } from './client.js';
export * as schema from './schema/index.js';
export { CONTENT_LOCALE, CONTENT_LOCALES } from './contentLocale.js';
export {
  SEED_IDS,
  SEED_QUESTS,
  isSeeded,
  seedLearner,
  seedMvp,
  seedQuestFixtures,
} from './seed/mvp.js';
export type { SeedResult } from './seed/mvp.js';
export {
  seedReviewCard,
  seedReviewExercise,
  seedReviewLearner,
  seedReviewSense,
  seedReviewSkill,
  seedReviewTeaching,
  setLearnerReviewContext,
} from './seed/review.js';
export type { ReviewCardSeed, ReviewExerciseSeed } from './seed/review.js';
export {
  backdateLessonVersion,
  clearExerciseCardTarget,
  seedJournal,
  seedLessonCompleted,
  seedLevel,
  seedLiveLesson,
  seedStreak,
  seedTitle,
  seedTypedLesson,
  setAccountCreatedAt,
  setExerciseTelemetry,
} from './seed/session.js';
export { seedCheckpointUnit } from './seed/checkpoint.js';
export { seedPearls } from './seed/wallet.js';
export {
  inspectDevicePush,
  inspectPushSends,
  listLearnerDevices,
  seedPushDevice,
  seedPushLearner,
  seedPushSend,
  seedTreeGrowth,
} from './seed/push.js';
export type { InspectedPushSend, PushLearnerSeed, SeededPushLearner } from './seed/push.js';
export { seedSkillExplanation } from './seed/explanations.js';
export { seedVocabCard, seedVocabPack } from './seed/vocab.js';
export type { SeededVocabPack } from './seed/vocab.js';
export type { SeededExplanation } from './seed/explanations.js';
export { seedDemoExplanations, DEMO_EXPLAIN_IDS } from './seed/demoExplanations.js';
export type { DemoExplanationSeedResult } from './seed/demoExplanations.js';
export type { CheckpointFixture } from './seed/checkpoint.js';
export {
  SHOWCASE_IDS,
  SHOWCASE_SKIPPED_TYPES,
  SHOWCASE_TYPES,
  makeCardsDue,
  recentLearners,
  seedShowcase,
  showcasePlan,
} from './seed/showcase.js';
export type {
  LearnerWithCards,
  ShowcaseAnswer,
  ShowcaseLesson,
  ShowcasePlan,
  ShowcaseResult,
} from './seed/showcase.js';
export {
  bumpSessionCounters,
  cardTargets,
  ensureHeartsState,
  learnerCards,
  learnerReviews,
  listExercisesByIds,
  listSessionRatings,
  createLessonSession,
  findLessonVersion,
  insertOfflineSession,
  findCardIdsForSenses,
  findSessionByIdempotencyKey,
  findLiveLesson,
  findOpenSession,
  findOrCreateCard,
  listLessonExercises,
  recordReview,
  saveHeartsState,
} from './queries/learn.js';
export type {
  CardAfter,
  CardRow,
  CardTarget,
  ExerciseRow,
  HeartsRow,
  LessonRow,
  NewSession,
  ReviewRow,
  ReviewToRecord,
  SessionRow,
} from './queries/learn.js';
export {
  MONTHS_AHEAD,
  PARTITIONED_TABLES,
  RETENTION_MONTHS,
  isExpired,
  monthRange,
  partitionName,
  plannedMonths,
  suffixOf,
} from './partitions.js';
export type { MonthRange, PartitionedTable } from './partitions.js';
export {
  anonymiseUser,
  linkIdentity,
  createAccount,
  findRefreshToken,
  findSessionUser,
  findUserByEmail,
  findUserById,
  findUserByIdentity,
  insertRefreshToken,
  revokeAllSessions,
  revokeRefreshFamily,
  rotateRefreshToken,
  saveOnboarding,
  upgradeGuest,
  upsertDevice,
} from './queries/auth.js';
export {
  countIntroducedBetween,
  countNewCards,
  findReviewLearner,
  listDueCards,
  listEarliestUnitsForSenses,
  listReviewExercises,
} from './queries/review.js';
export type { ReviewCardRow, ReviewExerciseRow, ReviewLearner } from './queries/review.js';
export {
  completeLessonSession,
  gradeReviewCard,
  learnerGpBySource,
  learnerRewardTotals,
  lockLearner,
} from './queries/completion.js';
export type {
  CompleteLessonArgs,
  CompleteLessonOutcome,
  CompletionState,
  CompletionWrites,
  DayState,
  GradeReviewArgs,
  GradeReviewOutcome,
  RewardWrites,
  MaturedWord,
  RewardTotals,
  StreakRow,
} from './queries/completion.js';
export {
  findLearnerCard,
  findLiveExercise,
  findSenseCard,
  loadCardReviewLog,
} from './queries/grade.js';
export { exportLearnerData } from './queries/export.js';
export { listJournal, loadForest } from './queries/forest.js';
export {
  findLivePackBySlug,
  listLivePacks,
  listLiveSenseIdsForWords,
  listLiveWordContent,
  listPackWords,
  listSenseCards,
} from './queries/vocab.js';
export type {
  LiveWordContentRow,
  PackWordCursor,
  SenseCardRow,
  VocabPackRow,
  VocabPackWordRow,
} from './queries/vocab.js';
export { loadProgress } from './queries/progress.js';
export { loadReport } from './queries/report.js';
export type { ReportRows } from './queries/report.js';
export { loadPath } from './queries/path.js';
export { findOfflinePlayRecord, loadUnitPack, recordPackServed } from './queries/lessonPack.js';
export type { OfflinePlayRecord, PackLessonRow, UnitPackRows } from './queries/lessonPack.js';
export {
  countSessionWrongs,
  listServableSkillExplanations,
  loadLiveExplanation,
} from './queries/explanations.js';
export type {
  ExplanationText,
  LiveExplanationRow,
  ServableExplanation,
} from './queries/explanations.js';
export { refreshExerciseQuality } from './queries/contentStats.js';
export {
  lastActiveBefore,
  listWiltDays,
  listWiltLearners,
  setForestVigour,
} from './queries/wilt.js';
export type { WiltDayRow, WiltLearnerRow } from './queries/wilt.js';
export { findLearners, loadLearnerSummary } from './queries/learners.js';
export type { LearnerMatch, LearnerRow, LearnerSummary } from './queries/learners.js';
export {
  canonicalJson,
  listLessonVersions,
  nextLessonVersion,
  publishLessonVersion,
} from './queries/publish.js';
export {
  ADMIN_ROLES,
  bumpTokenVersion,
  findAdminByEmail,
  findAdminById,
  insertAudit,
  listAudit,
  listLessonExerciseTargets,
  pageAudit,
  seedAdmin,
  listContent,
  setContentStatus,
} from './queries/admin.js';
export { listQualityItems } from './queries/quality.js';
export type { QualityFlagFilter, QualityListRow, QualityThresholds } from './queries/quality.js';
export type {
  AdminRole,
  AdminRow,
  AuditEntry,
  AuditRow,
  ContentKind,
  ContentListRow,
  ContentStatusValue,
  LessonExerciseTargetRow,
  SetStatusOutcome,
} from './queries/admin.js';
export {
  UNRANKED_WORD,
  countWordsByStatus,
  listWordQueue,
  loadAdminWord,
  loadWordLiveSnapshot,
  reviewWord,
  updateAdminWord,
} from './queries/adminWords.js';
export type {
  AdminWordReviewRow,
  AdminWordRow,
  FieldProblem,
  WordActor,
  WordChangeOutcome,
  WordEdit,
  WordLiveSnapshot,
  WordQueueCursor,
  WordQueueRow,
  WordReviewOutcome,
} from './queries/adminWords.js';
export { listApprovedWords } from './queries/contentExport.js';
export type { ApprovedWordRow } from './queries/contentExport.js';
export { inspectReviewWord, seedReviewWord } from './seed/reviewWord.js';
export type { ReviewWordState, SeededReviewWord } from './seed/reviewWord.js';
export {
  createPlacementAttempt,
  expirePlacement,
  findActivePlacement,
  findLastScoredPlacement,
  findLearnerLevel,
  findLivePlacementForm,
  finishPlacement,
  loadPlacementAttempt,
  recordPlacementAnswer,
} from './queries/placement.js';
export type {
  PlacementAttemptRow,
  PlacementFormItem,
  PlacementItemRow,
} from './queries/placement.js';
export { retirePlacementExams, seedPlacementExam } from './seed/placement.js';
export {
  SHOWCASE_PLACEMENT_IDS,
  seedShowcasePlacement,
  showcasePlacementPlan,
} from './seed/showcasePlacement.js';
export type { ShowcasePlacementItem } from './seed/showcasePlacement.js';
export type { PathLessonRow, PathUnitRow, Titles } from './queries/path.js';
export {
  findLearnerMistake,
  learnerMistakes,
  listOpenMistakes,
  listRetryMistakes,
  writeMistake,
} from './queries/mistakes.js';
export type {
  MistakeDecision,
  MistakeOutcome,
  MistakeRow,
  MistakeRowState,
  MistakeWrite,
  OpenMistakeRow,
  RetryMistakeRow,
} from './queries/mistakes.js';
export type { ForestTreeRow, JournalRow } from './queries/forest.js';
export type { LearnerExport } from './queries/export.js';
export {
  achievementSnapshot,
  listAchievements,
  unlockAchievements,
} from './queries/achievements.js';
export type { AchievementRow, UnlockArgs } from './queries/achievements.js';
export {
  assignDailyQuests,
  claimDailyChest,
  markQuestsComplete,
  questDay,
} from './queries/quests.js';
export type {
  AssignedQuest,
  ClaimChestOutcome,
  DrawContext,
  QuestDayRow,
  QuestPoolRow,
} from './queries/quests.js';
export type { CardReviewLog, GradableCard, GradableExercise } from './queries/grade.js';
export type {
  AuthUserRow,
  CreateAccountResult,
  GuestUpgrade,
  UpgradeGuestResult,
  IdentityProvider,
  NewAccount,
  NewRefreshToken,
  RefreshTokenRow,
  SessionUserRow,
  UserStatus,
} from './queries/auth.js';
export { getSettings, updateSettings } from './queries/settings.js';
export {
  clearDevicePushToken,
  countRecentPushes,
  ensureMonthlyPartitions,
  findSessionDevice,
  finishPush,
  getNotificationSettings,
  invalidatePushTokens,
  listPushPrefs,
  listPushTargets,
  listReviewSummaries,
  listTreeGrowth,
  quietHoursFromRange,
  quietHoursToRange,
  recordPush,
  setDevicePushToken,
  updateNotificationSettings,
} from './queries/notify.js';
export type {
  NewPush,
  NotificationSettingsPatch,
  NotificationSettingsRow,
  PushCounts,
  PushDecision,
  PushDevice,
  PushTarget,
  RecordPushResult,
  ReviewSummary,
  StoredQuietHours,
  TreeGrowthRow,
} from './queries/notify.js';
export { purchaseCosmetic, shopWallet } from './queries/shop.js';
export type {
  CosmeticDebit,
  PurchaseArgs,
  PurchaseDecided,
  PurchaseOutcome,
  ShopWallet,
} from './queries/shop.js';
export type { SettingsColumns, SettingsPatch, SettingsRow } from './queries/settings.js';
export {
  deleteNoteFolder,
  findNote,
  listNoteFolders,
  listNoteRevisions,
  listNotes,
  searchNotes,
  upsertNoteFolder,
  writeNote,
} from './queries/notebook.js';
export {
  captureMyWord,
  findCapturedAmong,
  findLiveWordsByLemmas,
  findMyWord,
  learnerCaptureTexts,
  listCapturedWordIds,
  listMyWords,
  removeMyWord,
} from './queries/myWords.js';
export type {
  CaptureArgs,
  CaptureCursor,
  CaptureOutcome,
  CaptureRow,
  CaptureStatusValue,
  StoredCaptureText,
} from './queries/myWords.js';
export type {
  NoteCursor,
  NoteFolderRow,
  NoteLinkRow,
  NoteRecord,
  NoteRevisionCursor,
  NoteRevisionRow,
  NoteSummaryRow,
  NoteWrite,
  WriteNoteArgs,
  WriteNoteOutcome,
} from './queries/notebook.js';
