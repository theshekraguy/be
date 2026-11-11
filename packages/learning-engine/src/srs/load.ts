import { C } from '../constants.js';
import type { Card } from './types.js';

/**
 * Review-load management — `07 §2.6`.
 *
 * The problem this solves is motivational, not computational. A learner who takes a
 * fortnight off comes back to 487 due cards; showing them that number is how you
 * lose them. So: cap the session, order by how overdue each card is relative to its
 * own interval, and show "আজকের ৩০টা" rather than the backlog.
 */

export interface DueCard {
  readonly card: Card;
  /** Of the card's target, so a session can be diversified across skills. */
  readonly skillKey: string;
}

/**
 * How overdue a card is as a multiple of its own scheduled interval.
 *
 * Relative, not absolute: a card scheduled 2 days out and 2 days late is in far more
 * danger of being forgotten than a card scheduled 200 days out and 2 days late, even
 * though both are "2 days overdue".
 */
export function overdueRatio(card: Card, now: number): number {
  if (now <= card.due) return 0;
  const lateDays = (now - card.due) / 86_400_000;
  // A card with no interval yet (learning steps) is compared against one day, not
  // divided by zero.
  const interval = card.scheduledDays > 0 ? card.scheduledDays : 1;
  return lateDays / interval;
}

export interface QueueOptions {
  /** `07 §14` srs.maxReviewsPerSession = 40. */
  readonly limit?: number;
  /** Never six article items in a row. */
  readonly maxPerSkill?: number;
}

export interface ReviewQueue {
  readonly cards: readonly DueCard[];
  /** The real figure, for the badge — not what the session screen shows. */
  readonly dueTotal: number;
  readonly capped: boolean;
}

/**
 * Builds a review session: most-overdue-relative-to-interval first, then capped, then
 * diversified so no one skill dominates.
 *
 * Order matters. Sorting first and capping second means the cards most at risk are
 * the ones that get in; diversifying third keeps the session from feeling like a
 * drill on one grammar point.
 */
export function buildReviewQueue(
  due: readonly DueCard[],
  now: number,
  opts: QueueOptions = {},
): ReviewQueue {
  const limit = opts.limit ?? C.srs.maxReviewsPerSession;

  const eligible = due.filter((d) => d.card.state !== 'suspended' && d.card.due <= now);
  const byUrgency = [...eligible].sort((a, b) => {
    const diff = overdueRatio(b.card, now) - overdueRatio(a.card, now);
    // A stable tie-break keeps the queue reproducible between the device and the
    // server, which matters for the offline mirror.
    return diff !== 0 ? diff : a.card.due - b.card.due;
  });

  const maxPerSkill = opts.maxPerSkill ?? Math.max(1, Math.ceil(limit / 3));
  const perSkill = new Map<string, number>();
  const picked: DueCard[] = [];
  const deferred: DueCard[] = [];

  for (const d of byUrgency) {
    if (picked.length >= limit) break;
    const used = perSkill.get(d.skillKey) ?? 0;
    if (used >= maxPerSkill) {
      deferred.push(d);
      continue;
    }
    perSkill.set(d.skillKey, used + 1);
    picked.push(d);
  }

  // If diversification left the session short — a learner whose whole backlog is one
  // skill — fill from the deferred pile rather than serving a 6-card session.
  for (const d of deferred) {
    if (picked.length >= limit) break;
    picked.push(d);
  }

  return { cards: picked, dueTotal: eligible.length, capped: eligible.length > picked.length };
}
