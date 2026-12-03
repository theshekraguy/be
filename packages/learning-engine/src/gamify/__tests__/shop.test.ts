import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { COSMETIC_KINDS, PEARL_COSTS, SHOP_CATALOGUE } from '../../constants.js';
import {
  canPurchase,
  cosmeticKeyFromLedger,
  cosmeticLedgerKey,
  findShopItem,
  purchase,
  shopListing,
  type ShopState,
} from '../shop.js';

const state = (balance: number, owned: readonly string[] = []): ShopState => ({
  balance,
  owned: new Set(owned),
});

describe('the catalogue — 20 MN-7, 07 §9.2', () => {
  it('sells exactly eight items with unique keys', () => {
    expect(SHOP_CATALOGUE).toHaveLength(8);
    expect(new Set(SHOP_CATALOGUE.map((i) => i.key)).size).toBe(8);
  });

  it('prices every item inside its 07 §9.2 band', () => {
    for (const item of SHOP_CATALOGUE) {
      expect(COSMETIC_KINDS).toContain(item.kind);
      if (item.kind === 'colourway') {
        expect(item.pricePearls, item.key).toBe(PEARL_COSTS.seasonalColourway);
      } else {
        expect(item.pricePearls, item.key).toBeGreaterThanOrEqual(PEARL_COSTS.cosmeticMin);
        expect(item.pricePearls, item.key).toBeLessThanOrEqual(PEARL_COSTS.cosmeticMax);
      }
    }
  });

  it('uses keys the client can turn into an i18n key', () => {
    for (const item of SHOP_CATALOGUE) expect(item.key).toMatch(/^[a-z][a-z0-9_]*$/);
  });
});

describe('purchase', () => {
  const pot = SHOP_CATALOGUE[0];

  it('debits exactly the price, keyed cosmetic:<key>', () => {
    const d = purchase(pot.key, state(500));
    expect(d).toEqual({
      ok: true,
      item: { key: pot.key, kind: pot.kind, pricePearls: pot.pricePearls },
      debit: {
        reason: 'cosmetic',
        delta: -pot.pricePearls,
        balanceAfter: 500 - pot.pricePearls,
        ledgerKey: `cosmetic:${pot.key}`,
      },
    });
  });

  it('allows spending down to exactly zero', () => {
    const d = purchase(pot.key, state(pot.pricePearls));
    expect(d.ok && d.debit.balanceAfter).toBe(0);
  });

  it('refuses one pearl short', () => {
    expect(purchase(pot.key, state(pot.pricePearls - 1))).toEqual({
      ok: false,
      refusal: 'insufficient_pearls',
    });
  });

  it('refuses an item already owned, however rich the learner', () => {
    expect(purchase(pot.key, state(10_000, [pot.key]))).toEqual({
      ok: false,
      refusal: 'already_owned',
    });
  });

  it('refuses an unknown item before anything else', () => {
    expect(purchase('pot_gold_plated', state(0, ['pot_gold_plated']))).toEqual({
      ok: false,
      refusal: 'unknown_item',
    });
    expect(canPurchase('', state(10_000))).toBe('unknown_item');
  });

  it('reports already owned before insufficient pearls', () => {
    expect(canPurchase(pot.key, state(0, [pot.key]))).toBe('already_owned');
    expect(canPurchase(pot.key, state(pot.pricePearls))).toBeNull();
  });
});

describe('ledger keys', () => {
  it('round-trips every catalogue key', () => {
    for (const item of SHOP_CATALOGUE) {
      expect(cosmeticKeyFromLedger(cosmeticLedgerKey(item.key))).toBe(item.key);
    }
  });

  it('ignores reward keys, nulls and retired items', () => {
    expect(cosmeticKeyFromLedger(null)).toBeNull();
    expect(cosmeticKeyFromLedger('achievement:0193')).toBeNull();
    expect(cosmeticKeyFromLedger('abc:pearls:lesson')).toBeNull();
    expect(cosmeticKeyFromLedger('cosmetic:no_longer_sold')).toBeNull();
  });

  it('finds items by key and nothing else', () => {
    expect(findShopItem('pot_terracotta')?.pricePearls).toBe(PEARL_COSTS.cosmeticMin);
    expect(findShopItem('constructor')).toBeNull();
  });
});

describe('shopListing', () => {
  it('lists every item in catalogue order with ownership and affordability', () => {
    const listing = shopListing(state(300, ['pot_terracotta']));
    expect(listing.map((l) => l.item.key)).toEqual(SHOP_CATALOGUE.map((i) => i.key));
    const byKey = new Map(listing.map((l) => [l.item.key, l]));
    // Owned is never "affordable": there is nothing to buy.
    expect(byKey.get('pot_terracotta')).toMatchObject({ owned: true, affordable: false });
    expect(byKey.get('pot_nakshi')).toMatchObject({ owned: false, affordable: true });
    expect(byKey.get('lantern_hurricane')).toMatchObject({ owned: false, affordable: false });
  });
});

/**
 * The wallet as ring 3 keeps it, in memory: an append-only ledger with a running
 * balance, a rollup, and the `(user_id, idempotency_key)` unique index that refuses a
 * second row with the same key.
 */
interface Ledger {
  readonly rows: { delta: number; balanceAfter: number; key: string | null }[];
  balance: number;
  readonly owned: Set<string>;
}

type Op =
  | { readonly kind: 'credit'; readonly amount: number }
  | { readonly kind: 'buy'; readonly key: string; readonly replays: number };

function apply(ledger: Ledger, op: Op): void {
  if (op.kind === 'credit') {
    ledger.balance += op.amount;
    ledger.rows.push({ delta: op.amount, balanceAfter: ledger.balance, key: null });
    return;
  }
  // A replayed request re-runs the decision against the state it left behind.
  for (let i = 0; i <= op.replays; i++) {
    const d = purchase(op.key, { balance: ledger.balance, owned: ledger.owned });
    if (!d.ok) continue;
    if (ledger.rows.some((r) => r.key === d.debit.ledgerKey)) throw new Error('unique index');
    ledger.balance = d.debit.balanceAfter;
    ledger.rows.push({
      delta: d.debit.delta,
      balanceAfter: ledger.balance,
      key: d.debit.ledgerKey,
    });
    ledger.owned.add(d.item.key);
  }
}

const keyArb = fc.oneof(
  fc.constantFrom(...SHOP_CATALOGUE.map((i) => i.key)),
  fc.constantFrom('unknown_item', 'cosmetic:pot_terracotta', ''),
);
const opArb: fc.Arbitrary<Op> = fc.oneof(
  fc.record({ kind: fc.constant('credit' as const), amount: fc.integer({ min: 0, max: 900 }) }),
  fc.record({ kind: fc.constant('buy' as const), key: keyArb, replays: fc.nat(3) }),
);

const fresh = (): Ledger => ({ rows: [], balance: 0, owned: new Set() });

describe('wallet properties — 11 §8.2, CLAUDE.md §5', () => {
  it('never lets the balance go negative, and the ledger always sums to it', () => {
    fc.assert(
      fc.property(fc.array(opArb, { maxLength: 60 }), (ops) => {
        const ledger = fresh();
        for (const op of ops) {
          apply(ledger, op);
          expect(ledger.balance).toBeGreaterThanOrEqual(0);
          expect(ledger.rows.reduce((s, r) => s + r.delta, 0)).toBe(ledger.balance);
          expect(ledger.rows.every((r) => r.balanceAfter >= 0)).toBe(true);
        }
      }),
    );
  });

  it('is idempotent under replay: N replays of a purchase leave the state one purchase leaves', () => {
    fc.assert(
      fc.property(fc.array(opArb, { maxLength: 40 }), (ops) => {
        const replayed = fresh();
        const once = fresh();
        for (const op of ops) {
          apply(replayed, op);
          apply(once, op.kind === 'buy' ? { ...op, replays: 0 } : op);
        }
        expect(replayed.rows).toEqual(once.rows);
        expect(replayed.balance).toBe(once.balance);
      }),
    );
  });

  it('charges each owned item exactly its price, exactly once', () => {
    fc.assert(
      fc.property(fc.array(opArb, { maxLength: 60 }), (ops) => {
        const ledger = fresh();
        for (const op of ops) apply(ledger, op);
        for (const key of ledger.owned) {
          const debits = ledger.rows.filter((r) => r.key === `cosmetic:${key}`);
          expect(debits).toHaveLength(1);
          expect(debits[0]?.delta).toBe(-(findShopItem(key)?.pricePearls ?? NaN));
        }
      }),
    );
  });

  it('accepts a purchase exactly when the balance covers an unowned, known item', () => {
    fc.assert(
      fc.property(keyArb, fc.nat(2000), fc.boolean(), (key, balance, ownIt) => {
        const s = state(balance, ownIt ? [key] : []);
        const item = findShopItem(key);
        const expected = item !== null && !ownIt && balance >= item.pricePearls;
        expect(purchase(key, s).ok).toBe(expected);
        expect(canPurchase(key, s) === null).toBe(expected);
      }),
    );
  });
});
