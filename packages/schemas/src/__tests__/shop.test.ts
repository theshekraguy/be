import { describe, expect, it } from 'vitest';
import {
  COSMETIC_KIND_IDS,
  PurchaseCosmeticRequest,
  PurchaseCosmeticResponse,
  ShopItemKey,
  ShopResponse,
} from '../gamify/shop.js';
import { PROBLEM_STATUS } from '../common/problem.js';

describe('the pearl shop (T-037)', () => {
  const item = {
    key: 'pot_terracotta',
    kind: 'pot',
    pricePearls: 120,
    owned: false,
    affordable: true,
  } as const;

  it('parses a listing and refuses a negative balance', () => {
    expect(ShopResponse.parse({ pearls: 130, items: [item] }).items).toHaveLength(1);
    expect(ShopResponse.safeParse({ pearls: -1, items: [] }).success).toBe(false);
    expect(ShopResponse.safeParse({ pearls: 0, items: [{ ...item, kind: 'coral' }] }).success).toBe(
      false,
    );
    expect([...COSMETIC_KIND_IDS]).toEqual(['fish_skin', 'pot', 'lantern', 'colourway']);
  });

  it('accepts only i18n-safe item keys', () => {
    expect(ShopItemKey.safeParse('colourway_boishakh_bloom').success).toBe(true);
    for (const bad of ['', 'Pot', '1pot', 'pot-terracotta', 'shop.item', 'a'.repeat(65)]) {
      expect(ShopItemKey.safeParse(bad).success, bad).toBe(false);
    }
  });

  it('parses a purchase and its receipt; the balance after is never negative', () => {
    expect(PurchaseCosmeticRequest.parse({ itemKey: 'pot_nakshi' })).toEqual({
      itemKey: 'pot_nakshi',
    });
    expect(PurchaseCosmeticRequest.safeParse({}).success).toBe(false);
    const receipt = { itemKey: 'pot_nakshi', pricePearls: 300, pearls: 0 };
    expect(PurchaseCosmeticResponse.parse(receipt)).toEqual(receipt);
    expect(PurchaseCosmeticResponse.safeParse({ ...receipt, pearls: -300 }).success).toBe(false);
  });

  it('serves the shop codes with fixed statuses', () => {
    expect(PROBLEM_STATUS.COSMETIC_NOT_FOUND).toBe(404);
    expect(PROBLEM_STATUS.COSMETIC_ALREADY_OWNED).toBe(409);
    expect(PROBLEM_STATUS.INSUFFICIENT_PEARLS).toBe(403);
  });
});
