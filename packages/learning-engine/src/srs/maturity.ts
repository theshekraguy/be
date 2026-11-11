import { C } from '../constants.js';
import type { Card } from './types.js';

/**
 * Maturity — `07 §2.4`. This is the hinge between the memory engine and the Forest.
 *
 * A card matures the FIRST time it is scheduled at or beyond 21 days from a
 * non-lapse review. When it does, four things happen (`07 §2.4`):
 *   1. `srs_cards.matured_at = now`
 *   2. a `word_matured` GP event fires — 12 GP, the heaviest term in the formula
 *   3. a `tree_word_journal` row is inserted for the currently active tree
 *   4. the word's L1 scaffolding is withdrawn (`02 §6.4`)
 *
 * Once only, ever: `11 §8.2` makes "a word appears in at most one tree journal" a
 * required property test, and that rests entirely on this returning false for an
 * already-matured card.
 */
export const MATURITY_INTERVAL_DAYS = C.srs.maturityDays;

export function checkMaturity(before: Card, after: Card): boolean {
  // Once only, ever.
  if (before.maturedAt !== null) return false;
  // A card in `learning` or `relearning` has not demonstrated retention, whatever
  // interval it happens to be carrying.
  if (after.state !== 'review') return false;
  return after.scheduledDays >= MATURITY_INTERVAL_DAYS;
}

/** `07 §2.4` step 4: scaffolding is withdrawn once the word is held. */
export function l1ScaffoldingWithdrawn(card: Card): boolean {
  return card.maturedAt !== null;
}
