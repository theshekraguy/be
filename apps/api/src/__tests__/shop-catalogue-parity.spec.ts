import { describe, expect, it } from 'vitest';
import { COSMETIC_KINDS, SHOP_CATALOGUE } from '@boro/learning-engine';
import { COSMETIC_KIND_IDS, CosmeticKind, ShopItemKey } from '@boro/schemas';

/**
 * The cosmetic kinds live in the engine (`COSMETIC_KINDS`, which prices them) and in the
 * contract (`CosmeticKind`). `apps/api` sees both rings, so the parity test lives here
 * (the GQ10 pattern, CLAUDE.md §3.5).
 */
describe('shop catalogue parity — T-037', () => {
  it('gives the engine and the contract the same cosmetic kinds', () => {
    expect([...COSMETIC_KINDS].sort()).toEqual([...COSMETIC_KIND_IDS].sort());
  });

  it('only sells items whose key and kind the contract accepts', () => {
    for (const item of SHOP_CATALOGUE) {
      expect(ShopItemKey.safeParse(item.key).success, item.key).toBe(true);
      expect(CosmeticKind.safeParse(item.kind).success, item.kind).toBe(true);
    }
  });
});
