import { C } from '../constants.js';
import { buildReviewQueue, type DueCard } from '../srs/load.js';

/**
 * A Vocabulary Lab deck (`03 LB-3`, `20 LB-3`, P114): one pack, studied as a short
 * session of server-graded exercises, every answer written to the one SRS store (I3).
 *
 * The deck is the pack's due cards first — ordered, capped and diversified exactly as
 * the review queue is (`07 §2.6`) — then the pack's unstarted words in pack order,
 * as many as the new-card throttle still allows today (`07 §2.3`) and the session
 * cap has room for. No new number: the cap is `C.srs.maxReviewsPerSession`, and the
 * throttle is the caller's `newCardsRemaining`.
 *
 * Reviews come first because they are the ones at risk of being forgotten; a deck
 * that is all backlog introduces nothing, which is the load rule doing its job.
 */
export interface VocabDeckInput<D extends DueCard, N> {
  /** The learner's due cards for this pack's senses, each with an exercise to show. */
  readonly due: readonly D[];
  /** Unstarted words in pack order, each already holding an intro exercise. */
  readonly newWords: readonly N[];
  /** `newCardsRemaining(dailyGoalXp, introducedToday)`. */
  readonly newAllowedToday: number;
  readonly now: number;
}

export interface VocabDeck<D extends DueCard, N> {
  readonly due: readonly D[];
  readonly newWords: readonly N[];
  /** Due cards in the pack before the cap: the real figure, not what is served. */
  readonly dueTotal: number;
}

export function planVocabDeck<D extends DueCard, N>(input: VocabDeckInput<D, N>): VocabDeck<D, N> {
  const limit = C.srs.maxReviewsPerSession;
  const queue = buildReviewQueue(input.due, input.now, { limit });
  // `buildReviewQueue` returns the objects it was given, so the caller's extra
  // fields (the exercise) survive the narrowing.
  const due = queue.cards as readonly D[];
  const room = Math.max(0, limit - due.length);
  const take = Math.min(room, Math.max(0, Math.floor(input.newAllowedToday)));
  return { due, newWords: input.newWords.slice(0, take), dueTotal: queue.dueTotal };
}

/**
 * When the next card among a deck's words falls due, for a deck with nothing to
 * study now: the earliest due time strictly after `now`, or null when no card is
 * waiting (P130). A card already due is the deck's business, not this answer's.
 */
export function nextDeckReviewAt(dueAts: readonly number[], now: number): number | null {
  let next: number | null = null;
  for (const at of dueAts) {
    if (!Number.isFinite(at) || at <= now) continue;
    if (next === null || at < next) next = at;
  }
  return next;
}
