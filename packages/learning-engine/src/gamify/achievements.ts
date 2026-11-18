/**
 * Achievements — `03 GM-10` (the 20 approved for v0.1), T-039.
 *
 * Unlocks are DERIVED from a snapshot of the learner's ledgers and rollups, the same
 * way quest progress is (`07 §15` GQ20): an unlock can never disagree with what the
 * learner actually did, and a missed check heals on the next one. I4: once unlocked,
 * an achievement is never revoked — this function only ever adds.
 */

/**
 * What an achievement's `criteria.metric` can name — `07 §15` GQ22. The last four
 * have no source in v0.1 (no unit completion, Mistake Ledger, reading or grammar
 * labs yet), so their snapshot value is 0 until the feature that feeds them lands.
 */
export const ACHIEVEMENT_METRICS = [
  'lessons_completed',
  'words_introduced',
  'perfect_lessons',
  'srs_reviews',
  'longest_streak',
  'goal_days',
  'journal_words',
  'max_tree_stage',
  'trees_completed',
  'units_completed',
  'mistake_ledger_exits',
  'reading_passages',
  'grammar_topics',
] as const;
export type AchievementMetric = (typeof ACHIEVEMENT_METRICS)[number];

export type AchievementSnapshot = Readonly<Record<AchievementMetric, number>>;

export interface AchievementDef {
  readonly id: string;
  readonly metric: string;
  readonly threshold: number;
}

export function isAchievementMetric(metric: string): metric is AchievementMetric {
  return (ACHIEVEMENT_METRICS as readonly string[]).includes(metric);
}

/**
 * The achievements this snapshot unlocks that are not unlocked yet, in definition
 * order. A definition naming an unknown metric never unlocks — bad content stays
 * locked rather than unlocking for everyone.
 */
export function newlyUnlocked(
  defs: readonly AchievementDef[],
  snapshot: AchievementSnapshot,
  unlocked: ReadonlySet<string>,
): string[] {
  const out: string[] = [];
  for (const d of defs) {
    if (unlocked.has(d.id) || !isAchievementMetric(d.metric)) continue;
    if (d.threshold > 0 && snapshot[d.metric] >= d.threshold) out.push(d.id);
  }
  return out;
}
