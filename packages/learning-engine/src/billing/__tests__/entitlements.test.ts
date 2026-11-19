import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ENTITLEMENTS, ENTITLEMENT_GRACE_MS, entitlementsFor } from '../entitlements.js';

const NOW = Date.parse('2026-11-19T10:00:00Z');
const DAY = 86_400_000;

describe('entitlementsFor — 08 §6, I8', () => {
  it('gives every learner the free tier when they hold nothing (v0.1, 20 §4)', () => {
    expect(entitlementsFor([], NOW)).toEqual({
      tier: 'free',
      features: ENTITLEMENTS.free,
      source: 'none',
      expiresAtMs: null,
      graceUntilMs: null,
    });
  });

  it('gives Super while a period is live, and names its source', () => {
    const r = entitlementsFor([{ source: 'subscription', expiresAtMs: NOW + 10 * DAY }], NOW);
    expect(r).toMatchObject({ tier: 'super', source: 'subscription', graceUntilMs: null });
    expect(r.features.adsFree).toBe(true);
  });

  it('keeps Super for 3 days of grace after a missed renewal, then drops to free', () => {
    const lapsed = { source: 'subscription' as const, expiresAtMs: NOW - DAY };
    expect(entitlementsFor([lapsed], NOW)).toMatchObject({
      tier: 'super',
      graceUntilMs: lapsed.expiresAtMs + ENTITLEMENT_GRACE_MS,
    });
    expect(entitlementsFor([lapsed], NOW + 3 * DAY).tier).toBe('free');
  });

  it('picks the latest-ending live period', () => {
    const r = entitlementsFor(
      [
        { source: 'promo', expiresAtMs: NOW + DAY },
        { source: 'comp', expiresAtMs: NOW + 9 * DAY },
      ],
      NOW,
    );
    expect(r.source).toBe('comp');
  });

  it('matches 08 §6: free hosts 3 ad-free tournaments a week, Super never pays with an ad', () => {
    expect(ENTITLEMENTS.free.tournamentHostPerWeek).toBe(3);
    expect(ENTITLEMENTS.super.tournamentHostAdGrantsPerWeek).toBe(0);
  });

  it('is a recompute: order of periods never changes the answer (08 §6 rule 3)', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            source: fc.constantFrom('subscription', 'promo', 'comp'),
            expiresAtMs: fc.integer({ min: NOW - 10 * DAY, max: NOW + 10 * DAY }),
          }),
          { maxLength: 5 },
        ),
        (periods) => {
          const a = entitlementsFor(periods, NOW);
          const b = entitlementsFor([...periods].reverse(), NOW);
          expect(b.tier).toBe(a.tier);
          expect(b.expiresAtMs).toBe(a.expiresAtMs);
        },
      ),
    );
  });
});
