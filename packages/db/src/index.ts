export { createDb, createSql, ping, wrapSql } from './client.js';
export type { Database, DbConfig, Sql } from './client.js';
export * as schema from './schema/index.js';
export { SEED_IDS, isSeeded, seedLearner, seedMvp } from './seed/mvp.js';
export type { SeedResult } from './seed/mvp.js';
export {
  bumpSessionCounters,
  cardTargets,
  learnerCards,
  learnerReviews,
  createLessonSession,
  findLiveLesson,
  findOpenSession,
  findOrCreateCard,
  listLessonExercises,
  recordReview,
} from './queries/learn.js';
export type {
  CardAfter,
  CardRow,
  CardTarget,
  ExerciseRow,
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
  upgradeGuest,
  upsertDevice,
} from './queries/auth.js';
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
