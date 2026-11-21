import { C } from '../constants.js';

/**
 * A word's progress inside a vocabulary pack (`03 LB-3`, AQ29).
 *
 * Product rule (not FSRS `state`): look only at the learner's word-sense cards for
 * that word's senses and their `scheduled_days`.
 *
 * - no cards → `new`
 * - any card with `scheduled_days >= C.srs.maturityDays` → `mature`
 * - otherwise → `learning`
 */
export type PackWordStatus = 'new' | 'learning' | 'mature';

export interface PackWordCardInput {
  /** FSRS `scheduled_days`. Null on a card that has never left the learning steps. */
  readonly scheduledDays: number | null;
}

export function packWordStatus(cards: readonly PackWordCardInput[]): PackWordStatus {
  if (cards.length === 0) return 'new';
  for (const card of cards) {
    if (card.scheduledDays !== null && card.scheduledDays >= C.srs.maturityDays) {
      return 'mature';
    }
  }
  return 'learning';
}

export interface PackProgressCounts {
  readonly wordCount: number;
  readonly startedCount: number;
  readonly matureCount: number;
}

/** Aggregate pack progress from per-word statuses. */
export function packProgressCounts(statuses: readonly PackWordStatus[]): PackProgressCounts {
  let startedCount = 0;
  let matureCount = 0;
  for (const status of statuses) {
    if (status !== 'new') startedCount += 1;
    if (status === 'mature') matureCount += 1;
  }
  return { wordCount: statuses.length, startedCount, matureCount };
}
