/**
 * Which SRS card an exercise writes to (I3) — EXT-1 / DBQ11.
 *
 * Every graded exercise must map to exactly one card target. Drafts may omit both
 * while authoring; the publish gate and the answer path refuse a null target so a
 * learner never hits `srs_card_target_exactly_one` as a raw 500.
 */

export type CardTargetRef =
  | { readonly targetType: 'word_sense'; readonly wordSenseId: string }
  | { readonly targetType: 'skill'; readonly skillId: string };

/**
 * Sense wins when both are set (today's answer-path behaviour). Null when neither
 * is set — there is nothing to remember.
 *
 * TODO(spec): speech (`phoneme`) and collocation targets once those exercise kinds
 * exist in v0.1; until then only sense and skill are card targets.
 */
export function cardTargetOf(a: {
  readonly senseId: string | null;
  readonly skillId: string | null;
}): CardTargetRef | null {
  if (a.senseId !== null) {
    return { targetType: 'word_sense', wordSenseId: a.senseId };
  }
  if (a.skillId !== null) {
    return { targetType: 'skill', skillId: a.skillId };
  }
  return null;
}
