import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Database } from '../client.js';
import { seedLearner, seedMvp } from '../seed/mvp.js';
import { seedPearls } from '../seed/wallet.js';
import { learnerRewardTotals, lockLearner } from '../queries/completion.js';
import { walletTransactions, wallets } from '../schema/gamification.js';
import { purchaseCosmetic, shopWallet, type PurchaseDecided } from '../queries/shop.js';

/**
 * `purchaseCosmetic` against a REAL Postgres; skips loudly without one. The decision
 * here is a stand-in for the engine's `purchase` — this file tests the lock, the
 * ledger and the rollup, not the rule.
 */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;
if (DATABASE_URL === undefined) {
  console.warn('shopQueries.test: DATABASE_URL is not set — the suite was SKIPPED.');
}

/** Buys `key` at `price` when the balance covers it and it is not owned. */
const buy =
  (key: string, price: number) =>
  (w: { balance: number; ownedLedgerKeys: readonly string[] }): PurchaseDecided<string> => {
    const ledgerKey = `cosmetic:${key}`;
    if (w.ownedLedgerKeys.includes(ledgerKey)) return { ok: false, refusal: 'already_owned' };
    if (w.balance < price) return { ok: false, refusal: 'insufficient_pearls' };
    return {
      ok: true,
      debit: { reason: 'cosmetic', delta: -price, balanceAfter: w.balance - price, ledgerKey },
    };
  };

describeDb('shop queries', () => {
  let db: Database;

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 6 });
    await seedMvp(db);
  }, 60_000);

  it('reads an empty wallet for a learner who never earned a pearl', async () => {
    const userId = await seedLearner(db, randomUUID());
    expect(await shopWallet(db, userId)).toEqual({ balance: 0, ownedLedgerKeys: [] });
  });

  it('debits once, records ownership on the ledger, and keeps ledger = rollup', async () => {
    const userId = await seedLearner(db, randomUUID());
    await seedPearls(db, userId, 500);

    const out = await purchaseCosmetic(db, { userId, decide: buy('pot_nakshi', 300) });
    expect(out).toEqual({ kind: 'purchased', balanceAfter: 200 });
    expect(await shopWallet(db, userId)).toEqual({
      balance: 200,
      ownedLedgerKeys: ['cosmetic:pot_nakshi'],
    });
    const totals = await learnerRewardTotals(db, userId);
    expect(totals.walletPearls).toBe(200);
    expect(totals.pearlTransactions).toBe(totals.walletPearls);

    const again = await purchaseCosmetic(db, { userId, decide: buy('pot_nakshi', 300) });
    expect(again).toEqual({ kind: 'refused', refusal: 'already_owned' });
    expect(await learnerRewardTotals(db, userId)).toEqual(totals);
  });

  it('writes nothing on a refusal', async () => {
    const userId = await seedLearner(db, randomUUID());
    await seedPearls(db, userId, 100);
    const out = await purchaseCosmetic(db, { userId, decide: buy('pot_terracotta', 120) });
    expect(out).toEqual({ kind: 'refused', refusal: 'insufficient_pearls' });
    expect(await shopWallet(db, userId)).toEqual({ balance: 100, ownedLedgerKeys: [] });
  });

  it('lets the unique index, not only the decision, refuse a second debit for one item', async () => {
    const userId = await seedLearner(db, randomUUID());
    await seedPearls(db, userId, 1000);
    // A decision that ignores ownership — the bug the index exists for.
    const blind = (w: { balance: number }): PurchaseDecided<string> => ({
      ok: true,
      debit: {
        reason: 'cosmetic',
        delta: -100,
        balanceAfter: w.balance - 100,
        ledgerKey: 'cosmetic:lantern_paper',
      },
    });
    await purchaseCosmetic(db, { userId, decide: blind });
    await expect(purchaseCosmetic(db, { userId, decide: blind })).rejects.toThrow();
    const totals = await learnerRewardTotals(db, userId);
    expect(totals.walletPearls).toBe(900);
    expect(totals.pearlTransactions).toBe(900);
  });

  it('waits for a reward holding the learner lock, and spends what it paid', async () => {
    const userId = await seedLearner(db, randomUUID());
    let purchase: Promise<unknown> = Promise.resolve();
    let settledEarly = false;
    // A reward the way `completeLessonSession` writes one: the learner lock, then the
    // ledger and an absolute wallet upsert — and NO lock on the wallet row.
    await db.transaction(async (tx) => {
      await lockLearner(tx, userId);
      purchase = (async () => {
        const out = await purchaseCosmetic(db, { userId, decide: buy('pot_nakshi', 300) });
        settledEarly = true;
        return out;
      })();
      await new Promise((r) => setTimeout(r, 300));
      await tx
        .insert(walletTransactions)
        .values({ userId, delta: 500, balanceAfter: 500, reason: 'fixture' });
      await tx.insert(wallets).values({ userId, pearls: 500 });
      // Still blocked: without the learner lock it would have read 0 and refused.
      expect(settledEarly).toBe(false);
    });
    expect(await purchase).toEqual({ kind: 'purchased', balanceAfter: 200 });
    const totals = await learnerRewardTotals(db, userId);
    expect(totals.walletPearls).toBe(200);
    expect(totals.pearlTransactions).toBe(200);
  });

  it('serialises racing purchases: the pearls are spent once', async () => {
    const userId = await seedLearner(db, randomUUID());
    await seedPearls(db, userId, 300);
    // Each alone is affordable; together they are not.
    const outcomes = await Promise.all([
      purchaseCosmetic(db, { userId, decide: buy('pot_nakshi', 300) }),
      purchaseCosmetic(db, { userId, decide: buy('lantern_paper', 150) }),
      purchaseCosmetic(db, { userId, decide: buy('fish_skin_moonlight', 250) }),
    ]);
    // Whichever lands first, what is left cannot cover either of the others.
    const purchased = outcomes.filter((o) => o.kind === 'purchased');
    expect(purchased).toHaveLength(1);
    const totals = await learnerRewardTotals(db, userId);
    expect(totals.walletPearls).toBeGreaterThanOrEqual(0);
    expect(totals.pearlTransactions).toBe(totals.walletPearls);
    const { ownedLedgerKeys } = await shopWallet(db, userId);
    expect(ownedLedgerKeys).toHaveLength(purchased.length);
  });
});
