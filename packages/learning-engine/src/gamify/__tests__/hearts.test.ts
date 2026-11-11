import { describe, expect, it } from 'vitest';
import { C } from '../../constants.js';
import {
  REVIEWS_TO_HEAL,
  applyWrongAttempt,
  currentHearts,
  grantUnlimited,
  heartsEnabled,
  nextRefillAt,
  refill,
  spendHeart,
  type HeartsContext,
  type HeartsState,
} from '../hearts.js';

const T0 = Date.parse('2026-01-01T00:00:00Z');
const REFILL = C.hearts.refillMs;
const lesson: HeartsContext = { accountAgeDays: 30, surface: 'lesson' };

const st = (hearts: number, lastRefillAtMs = T0): HeartsState => ({
  hearts,
  lastRefillAtMs,
  unlimitedUntilMs: null,
});

describe('currentHearts — 07 §9.4', () => {
  it('refills one heart every 2.5 hours', () => {
    expect(C.hearts.refillMs).toBe(2.5 * 60 * 60 * 1000);
    expect(currentHearts(st(0), T0)).toBe(0);
    expect(currentHearts(st(0), T0 + REFILL)).toBe(1);
    expect(currentHearts(st(0), T0 + 3 * REFILL)).toBe(3);
  });

  it('caps at five however long you wait', () => {
    expect(currentHearts(st(0), T0 + 100 * REFILL)).toBe(C.hearts.max);
  });

  it('does not go backwards if the clock does', () => {
    expect(currentHearts(st(3), T0 - 10 * REFILL)).toBe(3);
  });

  it('returns null for unlimited, not Infinity', () => {
    // Infinity does not survive JSON, and a sentinel number invites an off-by-one.
    expect(currentHearts({ ...st(0), unlimitedUntilMs: T0 + 1000 }, T0)).toBeNull();
  });

  it('expires an unlimited grant at its deadline', () => {
    const unlimited = { ...st(2), unlimitedUntilMs: T0 + 1000 };
    expect(currentHearts(unlimited, T0 + 1001)).toBe(2);
  });
});

describe('nextRefillAt', () => {
  it('is null at full and when unlimited', () => {
    expect(nextRefillAt(st(C.hearts.max), T0)).toBeNull();
    expect(nextRefillAt({ ...st(0), unlimitedUntilMs: T0 + 1 }, T0)).toBeNull();
  });

  it('counts from the last whole refill, not from now', () => {
    expect(nextRefillAt(st(0), T0 + REFILL / 2)).toBe(T0 + REFILL);
  });
});

describe('heartsEnabled — 02 §5.4', () => {
  it('is off on practice surfaces, because gating them is hostile', () => {
    for (const surface of ['review', 'lab', 'exam', 'tournament'] as const) {
      expect(heartsEnabled({ accountAgeDays: 30, surface }), surface).toBe(false);
    }
  });

  it('is on in a lesson and at a checkpoint', () => {
    expect(heartsEnabled({ accountAgeDays: 30, surface: 'lesson' })).toBe(true);
    expect(heartsEnabled({ accountAgeDays: 30, surface: 'checkpoint' })).toBe(true);
  });

  it('is off for the first three days — do not punish day-1 learners', () => {
    expect(heartsEnabled({ accountAgeDays: 0, surface: 'lesson' })).toBe(false);
    expect(heartsEnabled({ accountAgeDays: 2, surface: 'lesson' })).toBe(false);
    expect(heartsEnabled({ accountAgeDays: C.hearts.newUserGraceDays, surface: 'lesson' })).toBe(
      true,
    );
  });
});

describe('applyWrongAttempt — a heart is lost only on the SECOND wrong attempt', () => {
  it('costs nothing on the first wrong attempt', () => {
    // First mistakes are learning, not failure (02 §5.4).
    expect(applyWrongAttempt(st(5), T0, 1, lesson).lost).toBe(false);
  });

  it('costs a heart on the second', () => {
    const r = applyWrongAttempt(st(5), T0, 2, lesson);
    expect(r.lost).toBe(true);
    expect(r.heartsAfter).toBe(4);
  });

  it('never takes a heart for a typo or spelling match (07 §3.3)', () => {
    for (const kind of ['typo', 'spelling', 'transliterated'] as const) {
      expect(applyWrongAttempt(st(5), T0, 3, lesson, kind).lost, kind).toBe(false);
    }
  });

  it('never takes a heart when scoring was unavailable (20 §4)', () => {
    // Punishing a learner for our outage is not acceptable.
    expect(applyWrongAttempt(st(5), T0, 3, lesson, 'unscored').lost).toBe(false);
  });

  it('takes nothing when hearts are disabled or unlimited', () => {
    expect(applyWrongAttempt(st(5), T0, 2, { accountAgeDays: 1, surface: 'lesson' }).lost).toBe(
      false,
    );
    expect(applyWrongAttempt({ ...st(5), unlimitedUntilMs: T0 + 1 }, T0, 2, lesson).lost).toBe(
      false,
    );
  });

  it('reports being out of hearts at zero, and never goes negative', () => {
    const r = applyWrongAttempt(st(1), T0, 2, lesson);
    expect(r.heartsAfter).toBe(0);
    expect(r.outOfHearts).toBe(true);
    expect(applyWrongAttempt(st(0), T0, 2, lesson).heartsAfter).toBe(0);
  });
});

describe('refills and grants', () => {
  it('fills to five and restarts the timer', () => {
    const r = refill(st(1, T0 - REFILL), T0);
    expect(r.hearts).toBe(C.hearts.max);
    expect(r.lastRefillAtMs).toBe(T0);
  });

  it('anchors the refill timer at the moment of loss', () => {
    // Otherwise a learner who loses a heart at 14:59 gets the next one at 15:00.
    const spent = spendHeart(st(3, T0 - REFILL), T0);
    expect(spent.hearts).toBe(3);
    expect(spent.lastRefillAtMs).toBe(T0);
  });

  it('leaves an unlimited state alone when spending', () => {
    const unlimited = { ...st(0), unlimitedUntilMs: T0 + 10_000 };
    expect(spendHeart(unlimited, T0)).toBe(unlimited);
  });

  it('grants unlimited to a deadline', () => {
    expect(grantUnlimited(st(0), T0 + 5_000).unlimitedUntilMs).toBe(T0 + 5_000);
  });

  it('promotes practice-to-heal as a refill path (02 §5.4)', () => {
    expect(REVIEWS_TO_HEAL).toBe(15);
  });
});
