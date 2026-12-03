import { SHOP_CATALOGUE, type CosmeticKind } from '../constants.js';

/**
 * The pearl shop — `20 MN-7`, `07 §9.2`, T-037.
 *
 * A purchase is the learner spending pearls they hold on a cosmetic, by their own tap.
 * It is the one wallet DEBIT in v0.1, and it is not what I4 forbids: I4 forbids the
 * system taking away what was earned (absence, inactivity, a formula change). `07 §9.2`
 * lists cosmetics as a pearl *sink*, `03 GM-7` says pearls are "Spent: … cosmetics",
 * and the `Wallet` contract says "Spending debits it; absence does not". What the
 * learner bought is never taken back either: ownership is the ledger row itself.
 *
 * Pure (CLAUDE.md §3.2): ring 2 loads the balance and what is owned under the learner
 * lock, asks here, and appends the debit this returns.
 */

export type ShopItemKey = (typeof SHOP_CATALOGUE)[number]['key'];

export interface ShopItem {
  readonly key: ShopItemKey;
  readonly kind: CosmeticKind;
  readonly pricePearls: number;
}

/** What a purchase reads: the wallet balance and the item keys already owned. */
export interface ShopState {
  readonly balance: number;
  readonly owned: ReadonlySet<string>;
}

export type PurchaseRefusal = 'unknown_item' | 'already_owned' | 'insufficient_pearls';

/** The one row a purchase appends to `wallet_transactions`. */
export interface WalletDebit {
  readonly reason: 'cosmetic';
  /** Negative: the price. */
  readonly delta: number;
  readonly balanceAfter: number;
  /**
   * `cosmetic:<key>`. The ledger's `(user_id, idempotency_key)` unique index makes
   * "owned at most once" a database fact, not only a check here (P104).
   */
  readonly ledgerKey: string;
}

export type PurchaseDecision =
  | { readonly ok: true; readonly item: ShopItem; readonly debit: WalletDebit }
  | { readonly ok: false; readonly refusal: PurchaseRefusal };

export interface ShopListing {
  readonly item: ShopItem;
  readonly owned: boolean;
  readonly affordable: boolean;
}

const COSMETIC_LEDGER_PREFIX = 'cosmetic:';

const CATALOGUE: readonly ShopItem[] = SHOP_CATALOGUE.map((i) => ({
  key: i.key,
  kind: i.kind,
  pricePearls: i.pricePearls,
}));
const BY_KEY: ReadonlyMap<string, ShopItem> = new Map(CATALOGUE.map((i) => [i.key, i]));

/** The catalogue item for `key`, or null for a key the shop does not sell. */
export function findShopItem(key: string): ShopItem | null {
  return BY_KEY.get(key) ?? null;
}

/** The wallet-ledger key that records owning `key`. */
export function cosmeticLedgerKey(key: ShopItemKey): string {
  return `${COSMETIC_LEDGER_PREFIX}${key}`;
}

/**
 * The item a ledger key records, or null if it is not a cosmetic purchase or names an
 * item no longer in the catalogue (still owned in the ledger — just not sold or shown).
 */
export function cosmeticKeyFromLedger(ledgerKey: string | null): ShopItemKey | null {
  if (ledgerKey === null || !ledgerKey.startsWith(COSMETIC_LEDGER_PREFIX)) return null;
  return findShopItem(ledgerKey.slice(COSMETIC_LEDGER_PREFIX.length))?.key ?? null;
}

/** Why `key` cannot be bought now, or null if it can. Checked in this order. */
export function canPurchase(key: string, state: ShopState): PurchaseRefusal | null {
  const item = findShopItem(key);
  return item === null ? 'unknown_item' : refusalFor(item, state);
}

/**
 * Decide a purchase. A refusal changes nothing; an accepted purchase is exactly one
 * debit of the item's price, and the balance after it is never negative.
 */
export function purchase(key: string, state: ShopState): PurchaseDecision {
  const item = findShopItem(key);
  if (item === null) return { ok: false, refusal: 'unknown_item' };
  const refusal = refusalFor(item, state);
  if (refusal !== null) return { ok: false, refusal };
  return {
    ok: true,
    item,
    debit: {
      reason: 'cosmetic',
      delta: -item.pricePearls,
      balanceAfter: state.balance - item.pricePearls,
      ledgerKey: cosmeticLedgerKey(item.key),
    },
  };
}

/** Every item on sale, in catalogue order, with this learner's ownership and means. */
export function shopListing(state: ShopState): readonly ShopListing[] {
  return CATALOGUE.map((item) => {
    const owned = state.owned.has(item.key);
    return { item, owned, affordable: !owned && state.balance >= item.pricePearls };
  });
}

function refusalFor(item: ShopItem, state: ShopState): PurchaseRefusal | null {
  if (state.owned.has(item.key)) return 'already_owned';
  // `>=`, not `>`: spending down to exactly zero is allowed; below zero never is.
  if (state.balance < item.pricePearls) return 'insufficient_pearls';
  return null;
}
