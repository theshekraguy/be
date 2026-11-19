import { describe, expect, it } from 'vitest';
import { ENTITLEMENTS } from '@boro/learning-engine';
import { EntitlementFeatures } from '@boro/schemas';

/**
 * MQ10 (`08 §17`): `08 §6` is canonical. The contract (`EntitlementFeatures`) and the
 * engine's per-tier values (`ENTITLEMENTS`) live in rings that cannot import each
 * other; `apps/api` sees both, so the parity test lives here — like GQ10's.
 */
describe('entitlement parity — MQ10', () => {
  for (const tier of ['free', 'super'] as const) {
    it(`the engine's ${tier} values satisfy the contract exactly`, () => {
      const parsed = EntitlementFeatures.strict().safeParse(ENTITLEMENTS[tier]);
      expect(parsed.success, JSON.stringify(parsed.error?.issues)).toBe(true);
      expect(Object.keys(ENTITLEMENTS[tier]).sort()).toEqual(
        Object.keys(EntitlementFeatures.shape).sort(),
      );
    });
  }
});
