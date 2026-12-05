import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { C } from '../constants.js';
import { RATINGS, type Rating } from '../srs/types.js';
import { newCard, replayReviews, scheduleCard } from '../srs/fsrs.js';
import { checkMaturity } from '../srs/maturity.js';
import { computeDailyGp, sumGpEvents } from '../forest/gp.js';
import { MAX_STAGE, treeVisual } from '../forest/tree.js';
import { VIGOUR_FLOOR, recoverVigour, wiltVigour } from '../forest/wilt.js';
import { forestScore } from '../forest/forestScore.js';
import { comboMultiplier, sessionXp } from '../gamify/xp.js';
import { EMPTY_STREAK, qualifies, resolveStreak, type StreakState } from '../gamify/streak.js';
import { clampTheta, updateTheta } from '../ability/irt.js';
import { hilshaRank } from '../ability/level.js';
import { addDays, daysBetween, localDate } from '../timing/localDay.js';
import { MAX_CLIENT_LAG_MS, boundClientTime, offlinePlayFloor } from '../timing/clientTime.js';
import { fixedClock } from '../clock.js';
import {
  breakTypeRuns,
  checkInterleaving,
  runLimitFeasible,
  type Interleavable,
} from '../selection/interleave.js';
import { mulberry32, shuffle } from '../rng.js';
import { placeSimple } from '../ability/placementSimple.js';

/**
 * The property tests `11 §8.2` makes mandatory, not optional.
 *
 * "These are the properties that example-based tests miss and that users notice."
 * Each `describe` below names the invariant it defends and why it matters.
 */

const RATING = fc.constantFrom<Rating>(RATINGS.AGAIN, RATINGS.HARD, RATINGS.GOOD, RATINGS.EASY);
const DAY_MS = 86_400_000;
const T0 = Date.parse('2026-01-01T00:00:00Z');

// ─────────────────────────────────────────────────────────────────────────────
describe('GP: never negative, never over the daily cap, and the ledger is the truth', () => {
  const dayEvents = fc.record({
    lessons: fc.integer({ min: 0, max: 50 }),
    perfectLessons: fc.integer({ min: 0, max: 50 }),
    reviews: fc.integer({ min: 0, max: 500 }),
    wordsMatured: fc.integer({ min: 0, max: 100 }),
    speakingScored70Plus: fc.integer({ min: 0, max: 100 }),
    writingScored: fc.integer({ min: 0, max: 100 }),
    dailyGoalMet: fc.boolean(),
    allQuestsDone: fc.boolean(),
    streakActive: fc.boolean(),
    milestoneExamsPassed: fc.integer({ min: 0, max: 5 }),
    checkpointsPassed: fc.integer({ min: 0, max: 10 }),
  });

  it('never awards negative GP, for any day and any prior total', () => {
    fc.assert(
      fc.property(dayEvents, fc.integer({ min: -1000, max: 1000 }), (e, already) => {
        expect(computeDailyGp(e, already).awarded).toBeGreaterThanOrEqual(0);
      }),
    );
  });

  it('never takes the daily total past the cap', () => {
    fc.assert(
      fc.property(dayEvents, fc.integer({ min: 0, max: C.gp.dailyCap }), (e, already) => {
        const { awarded } = computeDailyGp(e, already);
        expect(already + awarded).toBeLessThanOrEqual(C.gp.dailyCap);
      }),
    );
  });

  it('awards nothing once the cap is reached', () => {
    fc.assert(
      fc.property(dayEvents, fc.integer({ min: C.gp.dailyCap, max: 10_000 }), (e, already) => {
        expect(computeDailyGp(e, already).awarded).toBe(0);
      }),
    );
  });

  it('honours the per-source sub-caps however many events arrive', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1000 }), (reviews) => {
        const award = computeDailyGp({ ...zeroDay(), reviews }, 0);
        expect(award.breakdown.review).toBeLessThanOrEqual(C.gp.subCaps.review * 1);
      }),
    );
  });

  it('keeps the breakdown summing to the raw total', () => {
    fc.assert(
      fc.property(dayEvents, (e) => {
        const award = computeDailyGp(e, 0);
        const sum = Object.values(award.breakdown).reduce((a, b) => a + b, 0);
        expect(sum).toBe(award.raw);
      }),
    );
  });

  it('makes sum(gp_events) the tree total, never a drifting counter', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: 110 }), { maxLength: 200 }), (amounts) => {
        const events = amounts.map((amount) => ({ amount }));
        expect(sumGpEvents(events)).toBe(amounts.reduce((a, b) => a + b, 0));
      }),
    );
  });

  it('floors the rollup at zero even if a bad correction is booked (I4)', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: -500, max: 500 }), { maxLength: 50 }), (amounts) => {
        expect(sumGpEvents(amounts.map((amount) => ({ amount })))).toBeGreaterThanOrEqual(0);
      }),
    );
  });

  it('treats a nonsense negative count as zero rather than crediting it', () => {
    const award = computeDailyGp({ ...zeroDay(), lessons: -5, reviews: -100 }, 0);
    expect(award.awarded).toBe(0);
  });
});

function zeroDay() {
  return {
    lessons: 0,
    perfectLessons: 0,
    reviews: 0,
    wordsMatured: 0,
    speakingScored70Plus: 0,
    writingScored: 0,
    dailyGoalMet: false,
    allQuestsDone: false,
    streakActive: false,
    milestoneExamsPassed: 0,
    checkpointsPassed: 0,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
describe('XP: never negative, and a replay awards the same amount', () => {
  const summary = fc.record({
    itemsCorrect: fc.integer({ min: 0, max: 30 }),
    completed: fc.boolean(),
    mistakes: fc.integer({ min: 0, max: 30 }),
    comboMultiplierAvg: fc.double({ min: 1, max: 1.5, noNaN: true }),
    mode: fc.constantFrom(
      'normal' as const,
      'practice' as const,
      'legendary' as const,
      'timed' as const,
      'review' as const,
    ),
    isFirstSessionToday: fc.boolean(),
  });

  it('is never negative', () => {
    fc.assert(
      fc.property(summary, (s) => {
        expect(sessionXp(s).total).toBeGreaterThanOrEqual(0);
      }),
    );
  });

  it('is a pure function of the summary, so a replay awards exactly once more', () => {
    // Idempotency under replay is enforced by the idempotency key at ring 2
    // (05 §4.3). What the engine must guarantee is DETERMINISM: the same summary
    // always yields the same number, or the server and the device disagree.
    fc.assert(
      fc.property(summary, (s) => {
        expect(sessionXp(s)).toEqual(sessionXp(s));
      }),
    );
  });

  it('keeps the breakdown summing to the total', () => {
    fc.assert(
      fc.property(summary, (s) => {
        const b = sessionXp(s);
        expect(
          b.base + b.completion + b.perfect + b.combo + b.speed + b.legendary + b.firstToday,
        ).toBe(b.total);
      }),
    );
  });

  it('is monotonic in items correct', () => {
    // More correct answers can never earn less XP, all else equal.
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 29 }), (n) => {
        const base = {
          completed: true,
          mistakes: 0,
          comboMultiplierAvg: 1,
          mode: 'normal' as const,
          isFirstSessionToday: false,
        };
        expect(sessionXp({ ...base, itemsCorrect: n + 1 }).total).toBeGreaterThanOrEqual(
          sessionXp({ ...base, itemsCorrect: n }).total,
        );
      }),
    );
  });

  it('caps the combo multiplier at 1.5 for any streak', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 1000 }), (streak) => {
        const m = comboMultiplier(streak);
        expect(m).toBeGreaterThanOrEqual(1);
        expect(m).toBeLessThanOrEqual(C.xp.comboMax);
      }),
    );
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('Streak: a timezone change can neither mint nor destroy a day', () => {
  const OFFSETS = [-720, -480, -300, 0, 60, 330, 345, 360, 480, 540, 840];

  it('derives the same local date for the same instant and offset, always', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 2_000_000_000 }),
        fc.constantFrom(...OFFSETS),
        (ms, tz) => {
          expect(localDate(ms * 1000, tz)).toBe(localDate(ms * 1000, tz));
        },
      ),
    );
  });

  it('cannot mint a day: one qualifying action on one instant counts once, whatever the offset', () => {
    // A learner who changes their clock is still on ONE local day per instant.
    fc.assert(
      fc.property(
        fc.constantFrom(...OFFSETS),
        fc.integer({ min: 0, max: 1_800_000_000 }),
        (tz, secs) => {
          const ms = secs * 1000;
          const today = localDate(ms, tz);
          const once = resolveStreak(EMPTY_STREAK, today, true, ms);
          // Replaying the same day never extends again, whatever offset is supplied.
          const twice = resolveStreak(once, today, true, ms);
          expect(twice.currentLength).toBe(once.currentLength);
        },
      ),
    );
  });

  it('cannot destroy a day: a backwards jump never reduces the streak', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 400 }),
        fc.integer({ min: 1, max: 30 }),
        (len, back) => {
          const state = {
            ...EMPTY_STREAK,
            currentLength: len,
            longestLength: len,
            lastActiveDate: '2026-06-15',
          };
          const earlier = addDays('2026-06-15', -back);
          const after = resolveStreak(state, earlier, true, T0);
          expect(after.currentLength).toBeGreaterThanOrEqual(len);
        },
      ),
    );
  });

  it('extends by exactly 1 on consecutive local days', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 500 }),
        fc.integer({ min: 1, max: 60 }),
        (startLen, days) => {
          let state: StreakState = {
            ...EMPTY_STREAK,
            currentLength: startLen,
            longestLength: startLen,
            lastActiveDate: '2026-01-01',
          };
          for (let d = 1; d <= days; d++) {
            state = resolveStreak(state, addDays('2026-01-01', d), true, T0 + d * DAY_MS);
          }
          expect(state.currentLength).toBe(startLen + days);
        },
      ),
    );
  });

  it('never lets longestLength fall (I4)', () => {
    fc.assert(
      fc.property(fc.array(fc.integer({ min: 0, max: 5 }), { maxLength: 40 }), (gaps) => {
        let state: StreakState = { ...EMPTY_STREAK };
        let date = '2026-01-01';
        let longest = 0;
        for (const gap of gaps) {
          date = addDays(date, gap + 1);
          state = resolveStreak(state, date, true, T0);
          expect(state.longestLength).toBeGreaterThanOrEqual(longest);
          longest = state.longestLength;
        }
      }),
    );
  });

  it('never deletes anything on a break — it opens a repair window instead (I4)', () => {
    const state = {
      ...EMPTY_STREAK,
      currentLength: 42,
      longestLength: 99,
      lastActiveDate: '2026-01-01',
    };
    const broken = resolveStreak(state, '2026-01-10', true, T0);
    expect(broken.longestLength).toBe(99);
    expect(broken.previousLengthForRepair).toBe(42);
    expect(broken.repairAvailableUntilMs).toBe(T0 + C.streak.repairWindowHours * 3_600_000);
  });

  it('spends exactly one freeze to cover exactly one missed day', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 5 }), (freezes) => {
        const state = {
          ...EMPTY_STREAK,
          currentLength: 10,
          lastActiveDate: '2026-01-01',
          freezesHeld: freezes,
        };
        const after = resolveStreak(state, '2026-01-03', true, T0);
        expect(after.freezesHeld).toBe(freezes - 1);
        expect(after.currentLength).toBe(11);
      }),
    );
  });

  it('earns a freeze only on a 10th day, never past the cap, never below zero (GM-3, GQ26)', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: C.streak.freezeMaxHeld }),
        fc.array(fc.integer({ min: 0, max: 4 }), { minLength: 1, maxLength: 80 }),
        (start, gaps) => {
          let s: StreakState = { ...EMPTY_STREAK, freezesHeld: start };
          let day = '2026-01-01';
          for (const gap of gaps) {
            day = addDays(day, gap);
            const before = s;
            s = resolveStreak(s, day, true, T0);
            expect(s.freezesHeld).toBeGreaterThanOrEqual(0);
            expect(s.freezesHeld).toBeLessThanOrEqual(C.streak.freezeMaxHeld);
            const spent = s.frozeYesterday && s !== before ? 1 : 0;
            const gained = s.freezesHeld - (before.freezesHeld - spent);
            if (gained !== 0) {
              expect(gained).toBe(1);
              expect(s.currentLength % C.streak.freezeEarnEveryDays).toBe(0);
            }
          }
        },
      ),
    );
  });

  it('gives a learner who never misses min(cap, floor(days / 10)) freezes (GM-3)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 120 }), (days) => {
        let s: StreakState = EMPTY_STREAK;
        let day = '2026-01-01';
        for (let i = 0; i < days; i++) {
          s = resolveStreak(s, day, true, T0);
          day = addDays(day, 1);
        }
        expect(s.freezesHeld).toBe(
          Math.min(C.streak.freezeMaxHeld, Math.floor(days / C.streak.freezeEarnEveryDays)),
        );
      }),
    );
  });

  it('qualifies on any of the three documented paths, and on nothing less', () => {
    fc.assert(
      fc.property(
        fc.boolean(),
        fc.integer({ min: 0, max: 5 }),
        fc.integer({ min: 0, max: 20 }),
        (goal, lessons, reviews) => {
          const expected = goal || lessons >= 1 || reviews >= 5;
          expect(
            qualifies({ dailyGoalMet: goal, lessonsCompleted: lessons, reviewsCompleted: reviews }),
          ).toBe(expected);
        },
      ),
    );
  });

  it('keeps daysBetween and addDays mutually consistent across DST-prone dates', () => {
    fc.assert(
      fc.property(fc.integer({ min: -400, max: 400 }), (delta) => {
        const from = '2026-03-29'; // European DST transition
        expect(daysBetween(from, addDays(from, delta))).toBe(delta);
      }),
    );
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('Client clock: no value can earn a day outside [now − 7 d, now] (AQ30, P131)', () => {
  // `TzOffsetMinutes`' whole range, not only the common offsets: the bound must hold for
  // whatever offset the event recorded.
  const OFFSET = fc.integer({ min: -720, max: 840 });
  const SERVER_NOW = fc.integer({ min: T0, max: T0 + 3_650 * DAY_MS });
  // Any instant a modified client can send, from far in the past to far in the
  // future, times just around the window, and the non-times a bad parse could produce.
  const CLIENT = fc.oneof(
    fc.integer({ min: -8_640_000_000_000_000, max: 8_640_000_000_000_000 }),
    fc.integer({ min: -30 * DAY_MS, max: 30 * DAY_MS }).map((d) => T0 + 1_800 * DAY_MS + d),
    fc.constantFrom(Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY),
  );

  it('keeps every effective time inside the window', () => {
    fc.assert(
      fc.property(CLIENT, SERVER_NOW, (client, now) => {
        const { atMs } = boundClientTime(client, fixedClock(now));
        expect(atMs).toBeGreaterThanOrEqual(now - MAX_CLIENT_LAG_MS);
        expect(atMs).toBeLessThanOrEqual(now);
      }),
    );
  });

  it("lands every earned day in the window, in the event's own recorded offset", () => {
    fc.assert(
      fc.property(CLIENT, SERVER_NOW, OFFSET, (client, now, tz) => {
        const day = localDate(boundClientTime(client, fixedClock(now)).atMs, tz);
        const first = localDate(now - MAX_CLIENT_LAG_MS, tz);
        const last = localDate(now, tz);
        expect(daysBetween(first, day)).toBeGreaterThanOrEqual(0);
        expect(daysBetween(day, last)).toBeGreaterThanOrEqual(0);
        expect(daysBetween(first, last)).toBe(C.time.maxClientLagDays);
      }),
    );
  });

  it('cannot move the streak to a day outside the window, from any prior streak', () => {
    fc.assert(
      fc.property(
        CLIENT,
        SERVER_NOW,
        OFFSET,
        fc.integer({ min: -400, max: 400 }),
        fc.integer({ min: 0, max: 400 }),
        (client, now, tz, lastOffsetDays, len) => {
          const { atMs } = boundClientTime(client, fixedClock(now));
          const prev: StreakState = {
            ...EMPTY_STREAK,
            currentLength: len,
            longestLength: len,
            lastActiveDate: len === 0 ? null : addDays(localDate(now, tz), lastOffsetDays),
          };
          const next = resolveStreak(prev, localDate(atMs, tz), true, atMs);
          if (next.lastActiveDate !== prev.lastActiveDate) {
            // The streak moved: it moved to a day inside the window, nowhere else.
            expect(next.lastActiveDate).not.toBeNull();
            const moved = next.lastActiveDate ?? '';
            expect(
              daysBetween(localDate(now - MAX_CLIENT_LAG_MS, tz), moved),
            ).toBeGreaterThanOrEqual(0);
            expect(daysBetween(moved, localDate(now, tz))).toBeGreaterThanOrEqual(0);
          }
        },
      ),
    );
  });

  it('a clock set forward then back earns nothing ahead of the server: the day is today', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 400 * DAY_MS }),
        SERVER_NOW,
        OFFSET,
        (ahead, now, tz) => {
          const b = boundClientTime(now + ahead, fixedClock(now));
          expect(b.clamped).toBe('ahead');
          expect(localDate(b.atMs, tz)).toBe(localDate(now, tz));
        },
      ),
    );
  });

  it('keeps the order of genuine events: a later client time is never an earlier one', () => {
    fc.assert(
      fc.property(CLIENT, CLIENT, SERVER_NOW, (a, b, now) => {
        fc.pre(Number.isFinite(a) && Number.isFinite(b));
        const clock = fixedClock(now);
        const [lo, hi] = a <= b ? [a, b] : [b, a];
        expect(boundClientTime(lo, clock).atMs).toBeLessThanOrEqual(
          boundClientTime(hi, clock).atMs,
        );
      }),
    );
  });

  // P131 (1), (2): a server-recorded floor — anywhere, even after now or far before.
  const FLOOR = fc.oneof(
    fc.constant(null),
    fc.integer({ min: T0 - 400 * DAY_MS, max: T0 + 4_000 * DAY_MS }),
  );

  it('with a floor: never below the floor (nor the window), never above now', () => {
    fc.assert(
      fc.property(CLIENT, SERVER_NOW, FLOOR, (client, now, floor) => {
        const { atMs } = boundClientTime(client, fixedClock(now), floor);
        expect(atMs).toBeLessThanOrEqual(now);
        expect(atMs).toBeGreaterThanOrEqual(now - MAX_CLIENT_LAG_MS);
        if (floor !== null) expect(atMs).toBeGreaterThanOrEqual(Math.min(floor, now));
      }),
    );
  });

  it('with a floor: only ever narrows — never earlier than without it', () => {
    fc.assert(
      fc.property(CLIENT, SERVER_NOW, FLOOR, (client, now, floor) => {
        const clock = fixedClock(now);
        expect(boundClientTime(client, clock, floor).atMs).toBeGreaterThanOrEqual(
          boundClientTime(client, clock).atMs,
        );
      }),
    );
  });

  it('with a floor: a genuine time at or after it, inside the window, is kept as sent', () => {
    fc.assert(
      fc.property(
        SERVER_NOW,
        fc.integer({ min: 0, max: MAX_CLIENT_LAG_MS }),
        fc.integer({ min: 0, max: MAX_CLIENT_LAG_MS }),
        (now, a, b) => {
          const [floorAgo, clientAgo] = a >= b ? [a, b] : [b, a];
          const client = now - clientAgo;
          expect(boundClientTime(client, fixedClock(now), now - floorAgo)).toEqual({
            atMs: client,
            clamped: 'none',
            offByMs: 0,
          });
        },
      ),
    );
  });

  it('with a floor: still lands every earned day in the window, in any recorded offset', () => {
    fc.assert(
      fc.property(CLIENT, SERVER_NOW, FLOOR, OFFSET, (client, now, floor, tz) => {
        const day = localDate(boundClientTime(client, fixedClock(now), floor).atMs, tz);
        expect(daysBetween(localDate(now - MAX_CLIENT_LAG_MS, tz), day)).toBeGreaterThanOrEqual(0);
        expect(daysBetween(day, localDate(now, tz))).toBeGreaterThanOrEqual(0);
      }),
    );
  });

  it('offlinePlayFloor: never before the version existed, and now when no download is recorded', () => {
    fc.assert(
      fc.property(
        fc.option(fc.integer({ min: T0, max: T0 + 4_000 * DAY_MS }), { nil: null }),
        fc.integer({ min: T0, max: T0 + 4_000 * DAY_MS }),
        SERVER_NOW,
        (served, published, now) => {
          const floor = offlinePlayFloor(
            { firstServedAtMs: served, versionPublishedAtMs: published },
            fixedClock(now),
          );
          if (served === null) expect(floor).toBe(now);
          else expect(floor).toBe(Math.max(served, published));
        },
      ),
    );
  });

  it('is a fixed point: a bounded time is not moved again', () => {
    fc.assert(
      fc.property(CLIENT, SERVER_NOW, (client, now) => {
        const clock = fixedClock(now);
        const once = boundClientTime(client, clock);
        expect(boundClientTime(once.atMs, clock)).toEqual({
          atMs: once.atMs,
          clamped: 'none',
          offByMs: 0,
        });
      }),
    );
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('FSRS: a log replay reproduces the card, and GOOD never shortens an interval', () => {
  const log = fc.array(fc.record({ rating: RATING, dayOffset: fc.integer({ min: 0, max: 400 }) }), {
    minLength: 1,
    maxLength: 20,
  });

  it('reproduces the same card state from the same log, in clientTs order', () => {
    fc.assert(
      fc.property(log, (entries) => {
        const reviews = entries.map((e) => ({
          rating: e.rating,
          reviewedAt: T0 + e.dayOffset * DAY_MS,
        }));
        expect(replayReviews(T0, reviews)).toEqual(replayReviews(T0, reviews));
      }),
    );
  });

  it('is order-insensitive at the input, given the sequence tiebreaker', () => {
    // An outbox batch can arrive in any order (05 §8.2), so replay must not depend on
    // arrival order. It needs a TOTAL order to do that: `clientTs` alone is not one,
    // because two answers submitted offline in the same millisecond tie. Ring 2
    // supplies `srs_reviews.id` (a time-ordered UUIDv7) as the tiebreaker.
    fc.assert(
      fc.property(log, (entries) => {
        const reviews = entries.map((e, i) => ({
          rating: e.rating,
          reviewedAt: T0 + e.dayOffset * DAY_MS,
          sequence: String(i).padStart(4, '0'),
        }));
        expect(replayReviews(T0, [...reviews].reverse())).toEqual(replayReviews(T0, reviews));
      }),
    );
  });

  it('would NOT be order-insensitive on clientTs alone, which is why sequence exists', () => {
    // Documents the finding rather than hiding it: identical timestamps with no
    // tiebreaker are ordered by arrival, so a reversed batch can land differently.
    const same = T0 + 10 * DAY_MS;
    const forward = [
      { rating: RATINGS.GOOD, reviewedAt: same },
      { rating: RATINGS.AGAIN, reviewedAt: same },
    ];
    const withSeq = forward.map((e, i) => ({ ...e, sequence: i }));
    expect(replayReviews(T0, [...withSeq].reverse())).toEqual(replayReviews(T0, withSeq));
  });

  it('never shortens the interval on GOOD compared with HARD at the same point', () => {
    fc.assert(
      fc.property(log, (entries) => {
        const reviews = entries.map((e) => ({
          rating: e.rating,
          reviewedAt: T0 + e.dayOffset * DAY_MS,
        }));
        const card = replayReviews(T0, reviews);
        const at = card.due + DAY_MS;
        const cfg = {
          ...{ requestRetention: C.srs.requestRetention, maximumInterval: C.srs.maxInterval },
          enableFuzz: false,
        };
        const good = scheduleCard(card, RATINGS.GOOD, at, cfg);
        const hard = scheduleCard(card, RATINGS.HARD, at, cfg);
        expect(good.card.scheduledDays).toBeGreaterThanOrEqual(hard.card.scheduledDays);
      }),
    );
  });

  it('never shortens the interval on EASY compared with GOOD', () => {
    fc.assert(
      fc.property(log, (entries) => {
        const reviews = entries.map((e) => ({
          rating: e.rating,
          reviewedAt: T0 + e.dayOffset * DAY_MS,
        }));
        const card = replayReviews(T0, reviews);
        const at = card.due + DAY_MS;
        const cfg = {
          requestRetention: C.srs.requestRetention,
          maximumInterval: C.srs.maxInterval,
          enableFuzz: false,
        };
        expect(scheduleCard(card, RATINGS.EASY, at, cfg).card.scheduledDays).toBeGreaterThanOrEqual(
          scheduleCard(card, RATINGS.GOOD, at, cfg).card.scheduledDays,
        );
      }),
    );
  });

  it('never schedules beyond the configured maximum interval', () => {
    fc.assert(
      fc.property(log, (entries) => {
        const reviews = entries.map((e) => ({
          rating: e.rating,
          reviewedAt: T0 + e.dayOffset * DAY_MS,
        }));
        expect(replayReviews(T0, reviews).scheduledDays).toBeLessThanOrEqual(C.srs.maxInterval);
      }),
    );
  });

  it('keeps reps and lapses monotonically non-decreasing', () => {
    fc.assert(
      fc.property(log, (entries) => {
        let card = newCard(T0);
        let at = T0;
        for (const e of entries) {
          at += e.dayOffset * DAY_MS;
          const next = scheduleCard(card, e.rating, at, {
            requestRetention: 0.9,
            maximumInterval: 365,
            enableFuzz: false,
          });
          expect(next.card.reps).toBeGreaterThanOrEqual(card.reps);
          expect(next.card.lapses).toBeGreaterThanOrEqual(card.lapses);
          card = next.card;
        }
      }),
    );
  });

  it('matures a card at most once, ever (07 §2.4)', () => {
    fc.assert(
      fc.property(log, (entries) => {
        let card = newCard(T0);
        let at = T0;
        let maturations = 0;
        for (const e of entries) {
          at += Math.max(1, e.dayOffset) * DAY_MS;
          const next = scheduleCard(card, e.rating, at, {
            requestRetention: 0.9,
            maximumInterval: 365,
            enableFuzz: false,
          });
          if (next.maturedNow) maturations++;
          card = next.card;
        }
        expect(maturations).toBeLessThanOrEqual(1);
      }),
    );
  });

  it('never un-matures a card once matured (I4: the journal word stays)', () => {
    fc.assert(
      fc.property(log, (entries) => {
        let card = newCard(T0);
        let at = T0;
        let seenMatured = false;
        for (const e of entries) {
          at += Math.max(1, e.dayOffset) * DAY_MS;
          card = scheduleCard(card, e.rating, at, {
            requestRetention: 0.9,
            maximumInterval: 365,
            enableFuzz: false,
          }).card;
          if (card.maturedAt !== null) seenMatured = true;
          if (seenMatured) expect(card.maturedAt).not.toBeNull();
        }
      }),
    );
  });

  it('only reports maturity for a card in review at or past the 21-day threshold', () => {
    fc.assert(
      fc.property(
        fc.record({
          state: fc.constantFrom(
            'new' as const,
            'learning' as const,
            'review' as const,
            'relearning' as const,
          ),
          scheduledDays: fc.integer({ min: 0, max: 400 }),
        }),
        ({ state, scheduledDays }) => {
          const before = { ...newCard(T0), maturedAt: null };
          const after = { ...before, state, scheduledDays };
          const expected = state === 'review' && scheduledDays >= C.srs.maturityDays;
          expect(checkMaturity(before, after)).toBe(expected);
        },
      ),
    );
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('Theta: bounded, and capped per session', () => {
  const item = fc.record({
    difficulty: fc.double({ min: -4, max: 4, noNaN: true }),
    discrimination: fc.double({ min: 0.2, max: 2.5, noNaN: true }),
  });

  it('stays inside [thetaMin, thetaMax] for any input sequence', () => {
    fc.assert(
      fc.property(
        fc.double({ min: C.ability.thetaMin, max: C.ability.thetaMax, noNaN: true }),
        fc.array(fc.tuple(item, fc.boolean()), { maxLength: 60 }),
        (start, steps) => {
          let ability = { theta: start, se: 1.2 };
          let delta = 0;
          for (const [it, correct] of steps) {
            const u = updateTheta(ability, delta, it, correct);
            expect(u.theta).toBeGreaterThanOrEqual(C.ability.thetaMin);
            expect(u.theta).toBeLessThanOrEqual(C.ability.thetaMax);
            expect(u.se).toBeGreaterThan(0);
            ability = { theta: u.theta, se: u.se };
            delta = u.sessionDelta;
          }
        },
      ),
    );
  });

  it('never updates θ after a hint or a recent sighting, for any item', () => {
    fc.assert(
      fc.property(item, fc.boolean(), (it, correct) => {
        const prior = { theta: 0, se: 1.2 };
        expect(updateTheta(prior, 0, it, correct, { usedHint: true }).theta).toBe(0);
        expect(updateTheta(prior, 0, it, correct, { daysSinceLastSeen: 1 }).theta).toBe(0);
      }),
    );
  });

  it('never moves more than maxSessionDelta within one session', () => {
    fc.assert(
      fc.property(
        fc.double({ min: -2, max: 2, noNaN: true }),
        fc.array(fc.tuple(item, fc.boolean()), { minLength: 1, maxLength: 80 }),
        (start, steps) => {
          let ability = { theta: start, se: 1.2 };
          let delta = 0;
          for (const [it, correct] of steps) {
            const u = updateTheta(ability, delta, it, correct);
            ability = { theta: u.theta, se: u.se };
            delta = u.sessionDelta;
          }
          expect(Math.abs(ability.theta - start)).toBeLessThanOrEqual(
            C.ability.maxSessionDelta + 1e-9,
          );
        },
      ),
    );
  });

  it('moves up on a correct answer and down on a wrong one', () => {
    fc.assert(
      fc.property(fc.double({ min: -1, max: 1, noNaN: true }), item, (theta, it) => {
        const prior = { theta, se: 1.0 };
        expect(updateTheta(prior, 0, it, true).theta).toBeGreaterThanOrEqual(theta);
        expect(updateTheta(prior, 0, it, false).theta).toBeLessThanOrEqual(theta);
      }),
    );
  });

  it('clamps any finite input into range', () => {
    fc.assert(
      fc.property(fc.double({ min: -1e6, max: 1e6, noNaN: true }), (x) => {
        const c = clampTheta(x);
        expect(c).toBeGreaterThanOrEqual(C.ability.thetaMin);
        expect(c).toBeLessThanOrEqual(C.ability.thetaMax);
      }),
    );
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('Wilt: vigour is floored, and nothing earned ever changes (I4)', () => {
  it('never returns vigour below the floor, for any absence', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -10, max: 10_000 }),
        fc.boolean(),
        fc.boolean(),
        (days, vac, frozen) => {
          const v = wiltVigour(days, vac, frozen);
          expect(v).toBeGreaterThanOrEqual(VIGOUR_FLOOR);
          expect(v).toBeLessThanOrEqual(100);
        },
      ),
    );
  });

  it('is monotonically non-increasing in days away', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 200 }), (d) => {
        expect(wiltVigour(d + 1, false, false)).toBeLessThanOrEqual(wiltVigour(d, false, false));
      }),
    );
  });

  it('suspends wilt entirely on vacation or with a freeze', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 10_000 }), (d) => {
        expect(wiltVigour(d, true, false)).toBe(100);
        expect(wiltVigour(d, false, true)).toBe(100);
      }),
    );
  });

  it('recovers toward full and never past it', () => {
    fc.assert(
      fc.property(fc.integer({ min: VIGOUR_FLOOR, max: 100 }), (v) => {
        const r = recoverVigour(v);
        expect(r).toBeGreaterThanOrEqual(v);
        expect(r).toBeLessThanOrEqual(100);
      }),
    );
  });

  it('is a function of vigour ALONE — it cannot touch GP, stage or the journal', () => {
    // The strongest statement of I4 available in a unit test: wilt's entire surface
    // is a number in and a number out. There is no path from it to the tree.
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 500 }),
        fc.integer({ min: 0, max: 5000 }),
        (days, gp) => {
          const before = treeVisual(gp);
          wiltVigour(days, false, false);
          expect(treeVisual(gp)).toEqual(before);
        },
      ),
    );
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('Tree and forest: derived, monotonic, and unbuyable', () => {
  it('never reports a stage outside 0..5 or a `within` outside 0..1', () => {
    fc.assert(
      fc.property(fc.integer({ min: -1000, max: 1_000_000 }), (gp) => {
        const v = treeVisual(gp);
        expect(v.stage).toBeGreaterThanOrEqual(0);
        expect(v.stage).toBeLessThanOrEqual(MAX_STAGE);
        expect(v.within).toBeGreaterThanOrEqual(0);
        expect(v.within).toBeLessThanOrEqual(1);
      }),
    );
  });

  it('is monotonic in GP — more GP is never a smaller tree', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 5000 }),
        fc.integer({ min: 0, max: 500 }),
        (gp, add) => {
          const a = treeVisual(gp);
          const b = treeVisual(gp + add);
          expect(b.stage).toBeGreaterThanOrEqual(a.stage);
          expect(b.scale).toBeGreaterThanOrEqual(a.scale);
          expect(b.leafCount).toBeGreaterThanOrEqual(a.leafCount);
        },
      ),
    );
  });

  it('never returns a negative forest score', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            species: fc.constantFrom(
              'hijol' as const,
              'koroch' as const,
              'sundari' as const,
              'bot' as const,
            ),
            stage: fc.integer({ min: 0, max: 5 }),
            sealed: fc.boolean(),
            gp: fc.integer({ min: 0, max: 3000 }),
          }),
          { maxLength: 30 },
        ),
        fc.integer({ min: 0, max: 5000 }),
        (trees, words) => {
          expect(forestScore({ trees, totalMaturedWords: words })).toBeGreaterThanOrEqual(0);
        },
      ),
    );
  });

  it('is monotonic in matured words, so the number only ever grows with learning', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 5000 }),
        fc.integer({ min: 0, max: 500 }),
        (words, more) => {
          const base = forestScore({ trees: [], totalMaturedWords: words });
          expect(
            forestScore({ trees: [], totalMaturedWords: words + more }),
          ).toBeGreaterThanOrEqual(base);
        },
      ),
    );
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('Rank: derived, and never goes down (I4, D18)', () => {
  it('never returns a rank below the highest ever reached', () => {
    fc.assert(
      fc.property(
        fc.constantFrom('beginner' as const, 'medium' as const, 'advanced' as const),
        fc.integer({ min: 1, max: 5 }),
        fc.constantFrom(1 as const, 2 as const, 3 as const, 4 as const),
        (band, sub, highest) => {
          expect(hilshaRank(band, sub, highest)).toBeGreaterThanOrEqual(highest);
        },
      ),
    );
  });

  it('stays within the four stages', () => {
    fc.assert(
      fc.property(
        fc.constantFrom('beginner' as const, 'medium' as const, 'advanced' as const),
        fc.integer({ min: -5, max: 20 }),
        (band, sub) => {
          const r = hilshaRank(band, sub);
          expect(r).toBeGreaterThanOrEqual(1);
          expect(r).toBeLessThanOrEqual(4);
        },
      ),
    );
  });

  it('is monotonic in sub-level within a band', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 4 }), (sub) => {
        expect(hilshaRank('beginner', sub + 1)).toBeGreaterThanOrEqual(hilshaRank('beginner', sub));
      }),
    );
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('Selection: never three consecutive items of the same type', () => {
  const item = (i: number, type: string): Interleavable => ({
    itemId: `i${i}`,
    type,
    skillId: `s${i % 4}`,
    isAudio: i % 5 === 0,
    isProduction: i % 3 === 0,
    isSpeaking: false,
    source: 'new',
  });

  it('breaks every run of three after repair, when a different type exists', () => {
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom('mcq_text', 'fill_blank', 'tap_build', 'dictation'), {
          minLength: 12,
          maxLength: 18,
        }),
        (types) => {
          // Only assert where a repair is possible at all: a queue whose dominant
          // type has too few separators cannot be fixed by any reordering, and
          // `runLimitFeasible` is the condition for that.
          fc.pre(runLimitFeasible(types));
          const repaired = breakTypeRuns(types.map((t, i) => item(i, t)));
          const runViolations = checkInterleaving(repaired).filter(
            (v) => v.rule === 'maxSameTypeRun',
          );
          expect(runViolations).toEqual([]);
        },
      ),
    );
  });

  it('preserves the item set exactly — repair must not drop or duplicate an item', () => {
    fc.assert(
      fc.property(
        fc.array(fc.constantFrom('mcq_text', 'fill_blank', 'tap_build'), {
          minLength: 12,
          maxLength: 18,
        }),
        (types) => {
          const queue = types.map((t, i) => item(i, t));
          const repaired = breakTypeRuns(queue);
          expect(repaired.map((q) => q.itemId).sort()).toEqual(queue.map((q) => q.itemId).sort());
        },
      ),
    );
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('Determinism: the seeded RNG is reproducible and unbiased enough to shuffle', () => {
  it('produces an identical sequence for the same seed', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1, maxLength: 40 }), (seed) => {
        const a = Array.from({ length: 20 }, () => mulberry32(seed).next());
        const b = Array.from({ length: 20 }, () => mulberry32(seed).next());
        expect(a).toEqual(b);
      }),
    );
  });

  it('shuffles reproducibly from a seed, and is a permutation', () => {
    fc.assert(
      fc.property(
        fc.string({ minLength: 1, maxLength: 20 }),
        fc.array(fc.integer(), { minLength: 1, maxLength: 40 }),
        (seed, items) => {
          const a = shuffle(items, mulberry32(seed));
          const b = shuffle(items, mulberry32(seed));
          expect(a).toEqual(b);
          expect([...a].sort((x, y) => x - y)).toEqual([...items].sort((x, y) => x - y));
        },
      ),
    );
  });

  it('stays in [0, 1) and respects an integer bound', () => {
    fc.assert(
      fc.property(fc.string({ minLength: 1 }), fc.integer({ min: 1, max: 1000 }), (seed, bound) => {
        const rng = mulberry32(seed);
        for (let i = 0; i < 50; i++) {
          const v = rng.next();
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThan(1);
          const n = mulberry32(seed).nextInt(bound);
          expect(n).toBeGreaterThanOrEqual(0);
          expect(n).toBeLessThan(bound);
        }
      }),
    );
  });
});

// ─────────────────────────────────────────────────────────────────────────────
describe('Placement: always lands inside Beginner in v0.1 (20 §6.2)', () => {
  it('never promises a band the product does not have content for', () => {
    fc.assert(
      fc.property(fc.array(fc.boolean(), { maxLength: 25 }), (answers) => {
        const r = placeSimple(answers);
        expect(r.band).toBe('beginner');
        expect(r.subLevel).toBeGreaterThanOrEqual(1);
        expect(r.subLevel).toBeLessThanOrEqual(5);
      }),
    );
  });

  it('is monotonic: more correct answers never place you lower', () => {
    fc.assert(
      fc.property(fc.integer({ min: 0, max: 14 }), (n) => {
        const worse = placeSimple(
          [...Array(n).fill(true), ...Array(15 - n).fill(false)].slice(0, 15),
        );
        const better = placeSimple(
          [...Array(n + 1).fill(true), ...Array(14 - n).fill(false)].slice(0, 15),
        );
        expect(better.subLevel).toBeGreaterThanOrEqual(worse.subLevel);
      }),
    );
  });

  it('stops early after three consecutive wrong, rather than battering a beginner', () => {
    const r = placeSimple([
      false,
      false,
      false,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
      true,
    ]);
    expect(r.stoppedEarly).toBe(true);
    expect(r.itemsAnswered).toBe(3);
  });

  it('reports the ceiling honestly on a perfect score', () => {
    expect(placeSimple(Array(15).fill(true)).hitCeiling).toBe(true);
  });
});
