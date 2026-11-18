import {
  dailyGoalXp,
  localDate,
  newlyUnlocked,
  speciesForOrdinal,
  type AchievementSnapshot,
  type Clock,
} from '@boro/learning-engine';
import { AchievementsResponse } from '@boro/schemas';
import { listAchievements, unlockAchievements, type Database } from '@boro/db';
import { parseOwnResponse } from '../learn/learn.service.js';

/** `db` `tier` 1–3 onto the DTO's names. */
const TIERS = ['bronze', 'silver', 'gold'] as const;
const CATEGORIES = ['learning', 'streak', 'social', 'forest', 'exam', 'exploration'] as const;

/**
 * Achievements — ring 2. `03 GM-10`, T-039.
 *
 * `unlock` runs after every reward (a lesson's `complete`, a review's `grade`, the
 * quest chest): it reads the learner's snapshot, asks the engine what it unlocks,
 * and records and pays each one once. Derived, so a missed run heals on the next.
 */
export class AchievementsService {
  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
  ) {}

  /** Ids unlocked by this call. Never throws for an unlock problem the next run can heal. */
  async unlock(userId: string, at: string, tzOffsetMinutes: number): Promise<string[]> {
    return unlockAchievements(this.db, {
      userId,
      at,
      localDate: localDate(Date.parse(at), tzOffsetMinutes),
      newTreeSpecies: speciesForOrdinal(1),
      defaultGoalXp: dailyGoalXp('regular'),
      decide: (defs, snapshot, unlocked) =>
        newlyUnlocked(defs, snapshot as AchievementSnapshot, unlocked),
    });
  }

  async list(userId: string): Promise<AchievementsResponse> {
    const rows = await listAchievements(this.db, userId);
    return parseOwnResponse(AchievementsResponse, {
      achievements: rows.map((r) => ({
        id: r.id,
        key: r.slug,
        category: (CATEGORIES as readonly string[]).includes(r.category) ? r.category : 'learning',
        tier: TIERS[Math.min(TIERS.length, Math.max(1, r.tier)) - 1],
        rewardPearls: r.rewardPearls,
        // Postgres returns `timestamptz` as text in its own format; the contract is ISO 8601.
        unlockedAt: r.unlockedAt === null ? null : new Date(r.unlockedAt).toISOString(),
      })),
    });
  }

  /** For callers that only have the clock. */
  now(): string {
    return new Date(this.clock.now()).toISOString();
  }
}
