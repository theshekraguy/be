/**
 * When "বুঝিয়ে দাও" opens by itself — `02 §5.3`, AQ28.
 *
 * Pure. The same inputs open the same sheet on the server and on a device that
 * is offline. Counts INCLUDE the answer being decided: a wrong answer is already
 * one of the session's reviews (rating 1) when this runs. A caller that passes
 * the counts from before that review will not see the first wrong as the first.
 *
 * - A correct answer never auto-opens.
 * - The second-or-later wrong on this item opens tier 2 when it exists, otherwise
 *   tier 1. Checked before the skill rule, because that item already had a wrong.
 * - The first wrong on this skill in the session opens tier 1.
 * - Any other wrong does not auto-open. The button is separate: the caller still
 *   has tier 1's id when that explanation exists.
 */

export interface ExplainInput {
  readonly correct: boolean;
  /** Wrong answers (rating 1) for this exercise in this session, including this one. */
  readonly wrongOnThisItemInSession: number;
  /** Wrong answers for this skill in this session, including this one. */
  readonly wrongOnThisSkillInSession: number;
  readonly hasTier1: boolean;
  readonly hasTier2: boolean;
}

export interface ExplainDecision {
  /** Which sheet to open. `null` means nothing opens by itself. */
  readonly tier: 1 | 2 | null;
  readonly autoOpen: boolean;
}

const CLOSED: ExplainDecision = { tier: null, autoOpen: false };

export function explainDecision(input: ExplainInput): ExplainDecision {
  if (input.correct) return CLOSED;

  // A second miss of this item is the simpler sheet, even when the skill has
  // already been explained once.
  if (input.wrongOnThisItemInSession >= 2) {
    if (input.hasTier2) return { tier: 2, autoOpen: true };
    if (input.hasTier1) return { tier: 1, autoOpen: true };
    return CLOSED;
  }

  if (input.wrongOnThisSkillInSession === 1 && input.hasTier1) {
    return { tier: 1, autoOpen: true };
  }

  return CLOSED;
}
