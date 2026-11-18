import { PEARLS } from '../constants.js';
import { computeDailyGp, EMPTY_DAY, type GpAward } from '../forest/gp.js';
import { MAX_STAGE, treeVisual } from '../forest/tree.js';
import { allocateGp, type GpRow } from './completion.js';

/**
 * The daily-quest chest — `03 GM-8`, `07 §9.2`, `07 §13.1`.
 *
 * All three quests done opens it: 15 pearls (`PEARLS.allThreeQuests`) and the
 * `all_quests` GP term (5), capped against the day like every other GP. No XP, so
 * the goal and the streak are untouched. Pure, like every reward (CLAUDE.md §3.2).
 */
export interface ChestRewardInput {
  readonly gpAwardedToday: number;
  readonly treeGpBefore: number;
}

export interface ChestReward {
  readonly gp: GpAward;
  readonly gpRows: readonly GpRow[];
  readonly tree: {
    readonly gpAfter: number;
    readonly stageAfter: number;
    readonly stagesReached: readonly number[];
    readonly completedNow: boolean;
  };
  readonly pearls: readonly {
    readonly reason: 'chest' | 'tree_stage' | 'tree_completed';
    readonly amount: number;
  }[];
}

export function chestReward(input: ChestRewardInput): ChestReward {
  const gp = computeDailyGp({ ...EMPTY_DAY, allQuestsDone: true }, input.gpAwardedToday);
  const before = treeVisual(input.treeGpBefore);
  const gpAfter = input.treeGpBefore + gp.awarded;
  const after = treeVisual(gpAfter);
  const stagesReached: number[] = [];
  for (let s = before.stage + 1; s <= after.stage; s++) stagesReached.push(s);
  const completedNow = before.stage < MAX_STAGE && after.stage === MAX_STAGE;

  return {
    gp,
    gpRows: allocateGp(gp),
    tree: { gpAfter, stageAfter: after.stage, stagesReached, completedNow },
    pearls: [
      { reason: 'chest' as const, amount: PEARLS.allThreeQuests },
      { reason: 'tree_stage' as const, amount: stagesReached.length * PEARLS.treeStageUp },
      { reason: 'tree_completed' as const, amount: completedNow ? PEARLS.treeCompleted : 0 },
    ].filter((p) => p.amount > 0),
  };
}
