import {
  QUEST_METRICS,
  TRACKED_QUEST_METRICS,
  PEARLS,
  addDays,
  chestClaimable,
  chestReward,
  dailyGoalXp,
  dailyQuestSeed,
  drawDailyQuests,
  isTrackedQuestMetric,
  localDate,
  questProgress,
  speciesForOrdinal,
  type ChestReward,
  type Clock,
  type QuestDay,
} from '@boro/learning-engine';
import { ClaimChestResponse, DailyQuestsResponse, type ClaimChestRequest } from '@boro/schemas';
import {
  assignDailyQuests,
  claimDailyChest,
  markQuestsComplete,
  questDay,
  type AssignedQuest,
  type Database,
} from '@boro/db';
import { AppError, NotFoundError } from '../../common/errors/app-error.js';
import { clientInstant } from '../../common/time/client-time.js';
import { parseOwnResponse, streakWrites, toEngineStreak } from '../learn/learn.service.js';
import type { AchievementsService } from '../achievements/achievements.service.js';
import { unlockAfterReward } from '../achievements/unlock.js';

/**
 * Daily quests — ring 2. `07 §9.6`, `03 GM-8`, T-038b.
 *
 * `today` assigns on first read and derives progress from the day's ledgers
 * (`07 §15` GQ20); `claimChest` pays the chest once all assigned quests are done.
 * Every decision is the engine's: the draw, the progress, the chest's reward.
 */
export class QuestsService {
  constructor(
    private readonly db: Database,
    private readonly clock: Clock,
    /** T-039. Optional so a test can build the service without achievements. */
    private readonly achievements?: AchievementsService,
  ) {}

  async today(userId: string, tzOffsetMinutes: number): Promise<DailyQuestsResponse> {
    const nowMs = this.clock.now();
    const today = localDate(nowMs, tzOffsetMinutes);

    const assigned = await assignDailyQuests(this.db, {
      userId,
      localDate: today,
      weekAgo: addDays(today, -FAILED_TWICE_WINDOW_DAYS),
      tracked: TRACKED_QUEST_METRICS,
      draw: (ctx) =>
        drawDailyQuests({
          pool: ctx.pool,
          band: ctx.band,
          // No skill mastery is computed in v0.1, and no follows exist (social is
          // v0.2), so neither biases the draw yet.
          weakestSkill: null,
          followCount: 0,
          failedTwiceIds: ctx.failedTwiceIds,
          seed: dailyQuestSeed(userId, today),
        }).quests.map((q) => q.quest.id),
    });

    const day = await questDay(this.db, userId, today);
    const withProgress = assigned.map((q) => ({ q, progress: progressOf(q, day) }));
    // Completion is recorded once, so "failed twice in seven days" has history to read.
    await markQuestsComplete(
      this.db,
      userId,
      today,
      withProgress.filter((x) => x.progress >= x.q.target).map((x) => x.q.id),
      new Date(nowMs).toISOString(),
    );

    const claimed = assigned.some((q) => q.claimedAt !== null);
    return parseOwnResponse(DailyQuestsResponse, {
      date: today,
      quests: withProgress.map(({ q, progress }) => ({
        id: q.id,
        title: q.title,
        category: categoryOf(q.metric),
        target: q.target,
        progress,
        rewardPearls: q.rewardPearls,
        claimed: q.claimedAt !== null,
        assignedForDate: today,
      })),
      chest: {
        claimable: chestClaimable(
          withProgress.map(({ q, progress }) => ({ progress, target: q.target })),
          claimed,
        ),
        claimed,
        rewardPearls: PEARLS.allThreeQuests,
      },
    });
  }

  async claimChest(
    userId: string,
    req: ClaimChestRequest,
    idempotencyKey: string,
  ): Promise<ClaimChestResponse> {
    // The day whose chest this is: the device's, inside the AQ30 window (P131).
    const atMs = clientInstant(req.clientTs, this.clock, 'quest.claim');
    const today = localDate(atMs, req.tzOffsetMinutes);

    let reward: ChestReward | null = null;
    const outcome = await claimDailyChest(this.db, {
      userId,
      localDate: today,
      newTreeSpecies: speciesForOrdinal(1),
      defaultGoalXp: dailyGoalXp('regular'),
      tzOffsetMinutes: req.tzOffsetMinutes,
      idempotencyKey,
      at: new Date(atMs).toISOString(),
      complete: (assigned, day) =>
        chestClaimable(
          assigned.map((q) => ({ progress: progressOf(q, day), target: q.target })),
          false,
        ),
      decide: (day) => {
        const r = chestReward({ gpAwardedToday: day.day.gpAwarded, treeGpBefore: day.tree.gp });
        reward = r;
        return {
          xpRows: [],
          xpTotal: 0,
          goalXp: day.day.goalXp,
          goalMet: day.day.xp >= day.day.goalXp,
          // No XP, so no qualifying action: the streak is written back unchanged.
          streak: streakWrites(toEngineStreak(day.streak), day.streak, false),
          gpRows: r.gpRows,
          tree: r.tree,
          pearlRows: r.pearls,
        };
      },
    });

    if (outcome.kind === 'not_assigned') throw new NotFoundError('QUEST_NOT_ASSIGNED');
    if (outcome.kind === 'already_claimed') throw new AppError('QUEST_ALREADY_CLAIMED');
    if (outcome.kind === 'incomplete') throw new AppError('QUEST_NOT_COMPLETE');
    const r = reward as ChestReward | null;
    if (r === null) throw new AppError('INTERNAL', { detail: 'chest reward was not decided' });

    await unlockAfterReward(
      this.achievements,
      userId,
      new Date(atMs).toISOString(),
      req.tzOffsetMinutes,
    );

    return parseOwnResponse(ClaimChestResponse, {
      pearls: r.pearls.reduce((s, p) => s + p.amount, 0),
      gpAwarded: r.gp.awarded,
    });
  }
}

/** `07 §9.6`: "failed twice in the last 7 days". */
const FAILED_TWICE_WINDOW_DAYS = 7;

function progressOf(q: AssignedQuest, day: QuestDay): number {
  return isTrackedQuestMetric(q.metric) ? questProgress(q.metric, q.target, day) : 0;
}

/** `07 §9.6` / GQ10: the metric decides the category. */
function categoryOf(metric: string): 'volume' | 'skill' | 'quality' | 'social' {
  const entry = (QUEST_METRICS as Record<string, { category: string } | undefined>)[metric];
  const c = entry?.category;
  return c === 'skill' || c === 'quality' || c === 'social' ? c : 'volume';
}
