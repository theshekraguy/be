/**
 * The pearl shop — ring 3. `03 MN-7`, `20 MN-7`, T-037.
 *
 * Nothing here decides a price or whether a purchase is allowed: the engine does
 * (`purchase`), from the balance and ownership this file reads.
 *
 * **Ownership is the ledger.** A cosmetic is owned when `wallet_transactions` holds its
 * debit: `reason = 'cosmetic'`, `idempotency_key = 'cosmetic:<key>'` (P104, the
 * `achievement:<id>` precedent). There is no inventory table: the append-only ledger
 * already records the purchase, its `(user_id, idempotency_key)` unique index makes
 * "bought at most once" a database fact, and a row that can never be updated or
 * deleted is an item that can never be taken back (I4).
 *
 * **One purchase at a time per learner.** The transaction takes the learner lock every
 * reward takes (`lockLearner`), then the wallet row, then reads, then appends. Two taps
 * racing cannot both spend the same pearls, and a reward landing at the same moment
 * cannot overwrite the debit's balance with a stale one.
 */
import { and, eq, sql } from 'drizzle-orm';
import type { Database } from '../client.js';
import { walletTransactions, wallets } from '../schema/gamification.js';
import { lockLearner, type Tx } from './completion.js';

/** The learner's balance and the ledger keys of every cosmetic they have bought. */
export interface ShopWallet {
  readonly balance: number;
  readonly ownedLedgerKeys: readonly string[];
}

export async function shopWallet(db: Database | Tx, userId: string): Promise<ShopWallet> {
  const [wallet] = await db
    .select({ pearls: wallets.pearls })
    .from(wallets)
    .where(eq(wallets.userId, userId))
    .limit(1);
  return { balance: wallet?.pearls ?? 0, ownedLedgerKeys: await ownedLedgerKeys(db, userId) };
}

async function ownedLedgerKeys(db: Database | Tx, userId: string): Promise<string[]> {
  const rows = await db
    .select({ key: walletTransactions.idempotencyKey })
    .from(walletTransactions)
    .where(and(eq(walletTransactions.userId, userId), eq(walletTransactions.reason, 'cosmetic')));
  return rows.map((r) => r.key).filter((k): k is string => k !== null);
}

/** The debit the engine decided. `delta` is negative; `balanceAfter` is never negative. */
export interface CosmeticDebit {
  readonly reason: 'cosmetic';
  readonly delta: number;
  readonly balanceAfter: number;
  readonly ledgerKey: string;
}

export type PurchaseDecided<R> =
  | { readonly ok: true; readonly debit: CosmeticDebit }
  | { readonly ok: false; readonly refusal: R };

export type PurchaseOutcome<R> =
  | { readonly kind: 'purchased'; readonly balanceAfter: number }
  | { readonly kind: 'refused'; readonly refusal: R };

export interface PurchaseArgs<R> {
  readonly userId: string;
  /** The engine's decision, from the wallet as read under the lock. */
  readonly decide: (wallet: ShopWallet) => PurchaseDecided<R>;
}

/** Decides and appends one purchase in one transaction, under the learner lock. */
export async function purchaseCosmetic<R>(
  db: Database,
  args: PurchaseArgs<R>,
): Promise<PurchaseOutcome<R>> {
  const { userId } = args;
  return db.transaction(async (tx) => {
    await lockLearner(tx, userId);
    const [wallet] = await tx
      .select({ pearls: wallets.pearls })
      .from(wallets)
      .where(eq(wallets.userId, userId))
      .for('update');

    const decided = args.decide({
      balance: wallet?.pearls ?? 0,
      ownedLedgerKeys: await ownedLedgerKeys(tx, userId),
    });
    if (!decided.ok) return { kind: 'refused', refusal: decided.refusal };

    const { debit } = decided;
    // A plain INSERT: a second row for the same item would mean the ownership read
    // above was wrong, and the unique index failing the transaction is the right end.
    await tx.insert(walletTransactions).values({
      userId,
      delta: debit.delta,
      balanceAfter: debit.balanceAfter,
      reason: debit.reason,
      refType: 'cosmetic',
      idempotencyKey: debit.ledgerKey,
    });
    await tx
      .insert(wallets)
      .values({ userId, pearls: debit.balanceAfter })
      .onConflictDoUpdate({
        target: wallets.userId,
        set: { pearls: debit.balanceAfter, updatedAt: sql`now()` },
      });
    return { kind: 'purchased', balanceAfter: debit.balanceAfter };
  });
}
