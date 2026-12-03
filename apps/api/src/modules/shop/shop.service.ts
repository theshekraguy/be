import {
  cosmeticKeyFromLedger,
  purchase,
  shopListing,
  type PurchaseRefusal,
  type ShopState,
} from '@boro/learning-engine';
import {
  PurchaseCosmeticResponse,
  ShopResponse,
  type PurchaseCosmeticRequest,
} from '@boro/schemas';
import { purchaseCosmetic, shopWallet, type Database, type ShopWallet } from '@boro/db';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  type AppError,
} from '../../common/errors/app-error.js';
import { parseOwnResponse } from '../learn/learn.service.js';

/**
 * The pearl shop — ring 2. `03 MN-7`, `20 MN-7`, `07 §9.2`, T-037.
 *
 * The engine owns the catalogue, the prices and the purchase decision; `packages/db`
 * owns the lock and the ledger. This file joins them and maps a refusal to its code.
 *
 * Online only: a purchase is not an outbox operation (`05 §8.1`, P104). The balance a
 * device holds offline is provisional, and I8 forbids a client granting itself an item
 * on the strength of it.
 */
export class ShopService {
  constructor(private readonly db: Database) {}

  async list(userId: string): Promise<ShopResponse> {
    const state = toShopState(await shopWallet(this.db, userId));
    return parseOwnResponse(ShopResponse, {
      pearls: state.balance,
      items: shopListing(state).map((l) => ({
        key: l.item.key,
        kind: l.item.kind,
        pricePearls: l.item.pricePearls,
        owned: l.owned,
        affordable: l.affordable,
      })),
    });
  }

  async purchase(userId: string, req: PurchaseCosmeticRequest): Promise<PurchaseCosmeticResponse> {
    let price = 0;
    const outcome = await purchaseCosmetic<PurchaseRefusal>(this.db, {
      userId,
      decide: (wallet) => {
        const d = purchase(req.itemKey, toShopState(wallet));
        if (d.ok) price = d.item.pricePearls;
        return d;
      },
    });
    if (outcome.kind === 'refused') throw refusalError(outcome.refusal);
    return parseOwnResponse(PurchaseCosmeticResponse, {
      itemKey: req.itemKey,
      pricePearls: price,
      pearls: outcome.balanceAfter,
    });
  }
}

function toShopState(wallet: ShopWallet): ShopState {
  const owned = new Set<string>();
  for (const k of wallet.ownedLedgerKeys) {
    const key = cosmeticKeyFromLedger(k);
    if (key !== null) owned.add(key);
  }
  return { balance: wallet.balance, owned };
}

function refusalError(refusal: PurchaseRefusal): AppError {
  switch (refusal) {
    case 'unknown_item':
      return new NotFoundError('COSMETIC_NOT_FOUND');
    case 'already_owned':
      return new ConflictError('COSMETIC_ALREADY_OWNED');
    case 'insufficient_pearls':
      return new ForbiddenError('INSUFFICIENT_PEARLS');
  }
}
