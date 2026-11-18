import { Logger } from '@nestjs/common';
import type { AchievementsService } from './achievements.service.js';

const logger = new Logger('Achievements');

/**
 * Runs after a reward has COMMITTED. A failure here must not turn a paid reward into
 * an error the client retries into `SESSION_ALREADY_COMPLETE`: it is logged, and the
 * next reward re-derives and unlocks what was missed (unlocks are derived, T-039).
 */
export async function unlockAfterReward(
  achievements: AchievementsService | undefined,
  userId: string,
  at: string,
  tzOffsetMinutes: number,
): Promise<string[]> {
  if (achievements === undefined) return [];
  try {
    return await achievements.unlock(userId, at, tzOffsetMinutes);
  } catch (err: unknown) {
    logger.error({ msg: 'achievement unlock failed; the next reward retries it', userId, err });
    return [];
  }
}
