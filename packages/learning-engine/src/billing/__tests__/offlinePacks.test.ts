import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ENTITLEMENTS, entitlementsFor } from '../entitlements.js';
import { offlineDownloadAllowed } from '../offlinePacks.js';

const NOW = Date.parse('2026-12-05T10:00:00Z');
const DAY = 86_400_000;

describe('offlineDownloadAllowed — 08 §6 offline_packs, AQ32', () => {
  it('is a Super feature: free has none, Super is unlimited (founder, 2026-12-05)', () => {
    expect(ENTITLEMENTS.free.offlinePacks).toBe(0);
    expect(ENTITLEMENTS.super.offlinePacks).toBe(9999);
    expect(offlineDownloadAllowed(ENTITLEMENTS.free.offlinePacks)).toBe(false);
    expect(offlineDownloadAllowed(ENTITLEMENTS.super.offlinePacks)).toBe(true);
  });

  it('property: from any set of paid periods, downloading is allowed exactly when the learner is Super', () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            source: fc.constantFrom('subscription', 'promo', 'comp', 'family', 'trial'),
            expiresAtMs: fc.integer({ min: NOW - 10 * DAY, max: NOW + 10 * DAY }),
          }),
          { maxLength: 5 },
        ),
        (periods) => {
          const d = entitlementsFor(periods, NOW);
          expect(offlineDownloadAllowed(d.features.offlinePacks)).toBe(d.tier === 'super');
        },
      ),
    );
  });
});
