import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { DEFAULT_SRS, newCard, replayReviews, scheduleCard } from '../fsrs.js';
import { slotLateReview, type LoggedReview } from '../late.js';
import { RATINGS, type Card, type Rating } from '../types.js';

const T0 = Date.UTC(2026, 0, 1);
const HOUR = 3_600_000;
const DAY = 24 * HOUR;
const DETERMINISTIC = { ...DEFAULT_SRS, enableFuzz: false };
const RATING = fc.constantFrom<Rating>(RATINGS.AGAIN, RATINGS.HARD, RATINGS.GOOD, RATINGS.EASY);

/**
 * A log the way the server writes one: each review scheduled live (fuzz on) on top
 * of the card, at or after the moment it fell due, with a UUIDv7-like sequence.
 */
function liveLog(steps: readonly { rating: Rating; waitMs: number }[]): {
  log: LoggedReview[];
  card: Card;
} {
  let card = newCard(T0);
  let at = T0;
  const log: LoggedReview[] = [];
  steps.forEach((step, i) => {
    at = Math.max(at, card.due) + step.waitMs;
    card = scheduleCard(card, step.rating, at, DEFAULT_SRS).card;
    log.push({
      rating: step.rating,
      reviewedAt: at,
      sequence: `0193-${String(i).padStart(4, '0')}`,
      dueAfter: card.due,
    });
  });
  return { log, card };
}

const at = (log: readonly LoggedReview[], i: number): LoggedReview => {
  const r = log[i];
  if (r === undefined) throw new Error(`no review ${i}`);
  return r;
};

describe('slotLateReview', () => {
  const { log } = liveLog([
    { rating: RATINGS.GOOD, waitMs: 0 },
    { rating: RATINGS.GOOD, waitMs: HOUR },
    { rating: RATINGS.GOOD, waitMs: DAY },
    { rating: RATINGS.GOOD, waitMs: 2 * DAY },
  ]);

  it('refuses a review from before the card was ever reviewed: it was new then', () => {
    expect(slotLateReview(T0, log, RATINGS.GOOD, at(log, 0).reviewedAt - 1, null)).toEqual({
      kind: 'not_due',
    });
  });

  it('refuses a review from before the card fell due, by the due date the server set', () => {
    const first = at(log, 1);
    expect(slotLateReview(T0, log, RATINGS.GOOD, first.dueAfter - 1, null).kind).toBe('not_due');
    expect(slotLateReview(T0, log, RATINGS.GOOD, first.dueAfter, null).kind).toBe('slotted');
  });

  it('schedules the late review from the card as it stood then, and replays the rest after it', () => {
    const lateAt = at(log, 2).dueAfter + HOUR; // due, and before review 3
    expect(lateAt).toBeLessThan(at(log, 3).reviewedAt);
    const out = slotLateReview(T0, log, RATINGS.AGAIN, lateAt, null);
    if (out.kind !== 'slotted') throw new Error('expected slotted');

    const stateThen = replayReviews(T0, log.slice(0, 3), DETERMINISTIC);
    expect(out.review.review.stateBefore).toBe(stateThen.state);
    expect(out.review.review.reviewedAt).toBe(lateAt);
    expect(out.review.card.lapses).toBe(stateThen.lapses + (stateThen.state === 'review' ? 1 : 0));
    // The card is the whole log replayed, the late AGAIN in its place: it now
    // includes the lapse, and its last review is still the latest one.
    expect(out.card.lastReviewAt).toBe(at(log, 3).reviewedAt);
    expect(out.card.reps).toBe(log.length + 1);
    expect(out.card).not.toEqual(replayReviews(T0, log, DETERMINISTIC));
  });

  it('never clears a maturity already recorded (I4), and reports a new one once', () => {
    const lateAt = at(log, 2).dueAfter + HOUR;
    const recorded = T0 + 5 * DAY;
    const kept = slotLateReview(T0, log, RATINGS.AGAIN, lateAt, recorded);
    expect(kept.kind === 'slotted' && kept.card.maturedAt).toBe(recorded);
    expect(kept.kind === 'slotted' && kept.maturedNow).toBe(false);

    // A long, all-EASY history matures; a late review slotted into it reports that
    // maturity only when none was recorded before.
    const easy = liveLog(Array.from({ length: 6 }, () => ({ rating: RATINGS.EASY, waitMs: HOUR })));
    expect(easy.card.maturedAt).not.toBeNull();
    const late = at(easy.log, 1).dueAfter + 1; // due, and before review 2
    const fresh = slotLateReview(T0, easy.log, RATINGS.EASY, late, null);
    expect(fresh.kind === 'slotted' && fresh.maturedNow).toBe(true);
    const again = slotLateReview(T0, easy.log, RATINGS.EASY, late, easy.card.maturedAt);
    expect(again.kind === 'slotted' && again.maturedNow).toBe(false);
  });

  it('refuses a review of a card that was a suspended leech at the time', () => {
    // Graduate, then lapse and recover until the leech threshold suspends it.
    const steps: { rating: Rating; waitMs: number }[] = [
      { rating: RATINGS.GOOD, waitMs: 0 },
      { rating: RATINGS.GOOD, waitMs: 0 },
    ];
    for (let i = 0; i < 12; i += 1) {
      steps.push({ rating: RATINGS.AGAIN, waitMs: 0 }, { rating: RATINGS.GOOD, waitMs: 0 });
    }
    // Stop at the review that suspended it.
    let cut = 0;
    let card = newCard(T0);
    let t = T0;
    for (const [i, step] of steps.entries()) {
      t = Math.max(t, card.due) + step.waitMs;
      card = scheduleCard(card, step.rating, t, DEFAULT_SRS).card;
      if (card.state === 'suspended') {
        cut = i + 1;
        break;
      }
    }
    expect(cut).toBeGreaterThan(0);
    const leech = liveLog(steps.slice(0, cut));
    expect(leech.card.state).toBe('suspended');
    const last = at(leech.log, cut - 1);
    expect(slotLateReview(T0, leech.log, RATINGS.GOOD, last.dueAfter + DAY, null)).toEqual({
      kind: 'not_due',
    });
  });
});

describe('slotLateReview: properties (`05 §8.3`, `11 §8.2`)', () => {
  const history = fc.array(
    fc.record({ rating: RATING, waitMs: fc.integer({ min: HOUR, max: 30 * DAY }) }),
    { minLength: 2, maxLength: 12 },
  );
  const placement = fc.record({
    index: fc.nat(),
    fraction: fc.double({ min: 0, max: 1, noNaN: true }),
  });

  /** A moment after review i fell due and before review i+1: due, and really late. */
  const lateMoment = (log: readonly LoggedReview[], p: { index: number; fraction: number }) => {
    const i = p.index % (log.length - 1);
    const from = at(log, i).dueAfter;
    const to = at(log, i + 1).reviewedAt - 1;
    return Math.floor(from + (to - from) * p.fraction);
  };

  it('agrees with replaying the stored log once the late row is in it', () => {
    fc.assert(
      fc.property(history, placement, RATING, (steps, p, rating) => {
        const { log } = liveLog(steps);
        const lateAt = lateMoment(log, p);
        const out = slotLateReview(T0, log, rating, lateAt, null);
        fc.pre(out.kind === 'slotted');
        if (out.kind !== 'slotted') return;
        // The row as the database will hold it: a UUIDv7 larger than every earlier one.
        const stored = [...log, { rating, reviewedAt: lateAt, sequence: '0193-9999' }];
        expect(out.card).toEqual(replayReviews(T0, stored, DETERMINISTIC));
      }),
    );
  });

  it('is convergent: two late reviews end in the same card whichever arrives first', () => {
    fc.assert(
      fc.property(history, placement, placement, RATING, RATING, (steps, p1, p2, r1, r2) => {
        const { log } = liveLog(steps);
        const a = { rating: r1, at: lateMoment(log, p1) };
        const b = { rating: r2, at: lateMoment(log, p2) };
        fc.pre(a.at !== b.at);

        const apply = (first: typeof a, second: typeof a): Card | null => {
          const one = slotLateReview(T0, log, first.rating, first.at, null);
          if (one.kind !== 'slotted') return null;
          const logged: LoggedReview = {
            rating: first.rating,
            reviewedAt: first.at,
            sequence: '0193-9998',
            dueAfter: one.review.card.due,
          };
          const two = slotLateReview(T0, [...log, logged], second.rating, second.at, null);
          return two.kind === 'slotted' ? two.card : null;
        };
        const ab = apply(a, b);
        const ba = apply(b, a);
        fc.pre(ab !== null && ba !== null);
        expect(ab).toEqual(ba);
      }),
    );
  });

  it('never clears a recorded maturity', () => {
    fc.assert(
      fc.property(
        history,
        placement,
        RATING,
        fc.integer({ min: 0, max: 400 }),
        (steps, p, rating, d) => {
          const { log } = liveLog(steps);
          const recorded = T0 + d * DAY;
          const out = slotLateReview(T0, log, rating, lateMoment(log, p), recorded);
          if (out.kind === 'slotted') {
            expect(out.card.maturedAt).toBe(recorded);
            expect(out.maturedNow).toBe(false);
          }
        },
      ),
    );
  });
});
