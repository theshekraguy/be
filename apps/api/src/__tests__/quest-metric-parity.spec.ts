import { describe, expect, it } from 'vitest';
import { QUEST_METRICS } from '@boro/learning-engine';
import { QUEST_METRIC_IDS, QuestMetric } from '@boro/schemas';

/**
 * GQ10 (`07 §15`): the quest metric vocabulary lives in three places — the Zod enum,
 * the engine's draw map, and the `quests_metric_check` CHECK. `packages/db` ties the
 * CHECK to the Zod enum; this ties the engine to it. `apps/api` is the one package
 * that sees both rings, so the test lives here.
 */
describe('quest metric parity — GQ10', () => {
  it('gives the engine a draw category for exactly the metrics the contract allows', () => {
    expect(Object.keys(QUEST_METRICS).sort()).toEqual([...QUEST_METRIC_IDS].sort());
  });

  it('parses every engine metric and rejects an invented one', () => {
    for (const metric of Object.keys(QUEST_METRICS)) {
      expect(QuestMetric.safeParse(metric).success, metric).toBe(true);
    }
    expect(QuestMetric.safeParse('minutes_listened').success).toBe(false);
  });
});
