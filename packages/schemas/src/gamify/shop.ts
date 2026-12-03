import { z } from 'zod';

/**
 * The pearl shop (ইলিশ বাজার) — `03 MN-7`, `20 MN-7`, `07 §9.2`, T-037.
 *
 * The catalogue and every price live in the engine (`SHOP_CATALOGUE`); the server
 * decides every purchase (I8). The DTO is key-only: the client localises
 * `shop.item.<key>` (I1 — the server never returns prose). Pearls are not purchasable
 * with money in v0.1 (`20 MN-7`).
 */

/**
 * `07 §9.2`'s priced kinds. Moves together with the engine's `COSMETIC_KINDS` — a
 * parity test in `apps/api` fails if they drift (the CLAUDE.md §3.5 rule).
 */
export const COSMETIC_KIND_IDS = ['fish_skin', 'pot', 'lantern', 'colourway'] as const;
export const CosmeticKind = z.enum(COSMETIC_KIND_IDS);
export type CosmeticKind = z.infer<typeof CosmeticKind>;

/**
 * A catalogue key. A string rather than an enum, so adding an item to the shop is a
 * catalogue change, not a contract change; an unknown key is `COSMETIC_NOT_FOUND`.
 */
export const ShopItemKey = z
  .string()
  .min(1)
  .max(64)
  .regex(/^[a-z][a-z0-9_]*$/);
export type ShopItemKey = z.infer<typeof ShopItemKey>;

export const ShopItem = z.object({
  key: ShopItemKey,
  kind: CosmeticKind,
  pricePearls: z.number().int().positive(),
  /** I4: a bought item is never taken back. */
  owned: z.boolean(),
  /** Not owned, and the balance covers the price. A display hint; the server decides. */
  affordable: z.boolean(),
});
export type ShopItem = z.infer<typeof ShopItem>;

/** `GET /v1/shop`: every item on sale, in display order, and the learner's balance. */
export const ShopResponse = z.object({
  pearls: z.number().int().min(0),
  items: z.array(ShopItem),
});
export type ShopResponse = z.infer<typeof ShopResponse>;

/** `POST /v1/shop/purchases` — `Idempotency-Key` required; online only (`05 §8.1`). */
export const PurchaseCosmeticRequest = z.object({ itemKey: ShopItemKey });
export type PurchaseCosmeticRequest = z.infer<typeof PurchaseCosmeticRequest>;

export const PurchaseCosmeticResponse = z.object({
  itemKey: ShopItemKey,
  pricePearls: z.number().int().positive(),
  /** The balance after the debit. Never negative. */
  pearls: z.number().int().min(0),
});
export type PurchaseCosmeticResponse = z.infer<typeof PurchaseCosmeticResponse>;
