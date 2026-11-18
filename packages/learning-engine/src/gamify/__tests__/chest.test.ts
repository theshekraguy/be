import { describe, expect, it } from 'vitest';
import { C, PEARLS } from '../../constants.js';
import { STAGE_THRESHOLDS } from '../../forest/tree.js';
import { chestReward } from '../chest.js';

describe('chestReward — 03 GM-8, 07 §9.2, §13.1', () => {
  it('pays 15 pearls and the 5 GP all-quests term', () => {
    const r = chestReward({ gpAwardedToday: 0, treeGpBefore: 0 });
    expect(r.pearls).toEqual([{ reason: 'chest', amount: PEARLS.allThreeQuests }]);
    expect(r.gp.awarded).toBe(5);
    expect(r.gpRows).toEqual([{ source: 'all_quests', amount: 5, cappedFrom: null }]);
  });

  it('still pays the pearls when the day is at the GP cap', () => {
    const r = chestReward({ gpAwardedToday: C.gp.dailyCap, treeGpBefore: 0 });
    expect(r.gp.awarded).toBe(0);
    expect(r.gpRows).toEqual([]);
    expect(r.pearls).toContainEqual({ reason: 'chest', amount: PEARLS.allThreeQuests });
  });

  it('pays a stage when the chest GP crosses one', () => {
    const r = chestReward({ gpAwardedToday: 0, treeGpBefore: (STAGE_THRESHOLDS[1] ?? 0) - 2 });
    expect(r.tree.stagesReached).toEqual([1]);
    expect(r.pearls).toContainEqual({ reason: 'tree_stage', amount: PEARLS.treeStageUp });
  });
});
