/**
 * A wallet fixture for shop tests: credits pearls the way a reward does — a ledger row
 * with its running balance, then the rollup, under the learner lock — so
 * `sum(wallet_transactions) === wallets.pearls` holds from the start.
 *
 * Not learner content, and never called by the API: `reason = 'fixture'` marks every
 * row it writes, so a test database can tell them apart from earned pearls.
 */
import { eq, sql } from 'drizzle-orm';
import type { Database } from '../client.js';
import { walletTransactions, wallets } from '../schema/gamification.js';
import { lockLearner } from '../queries/completion.js';

export async function seedPearls(db: Database, userId: string, amount: number): Promise<number> {
  return db.transaction(async (tx) => {
    await lockLearner(tx, userId);
    const [wallet] = await tx
      .select({ pearls: wallets.pearls })
      .from(wallets)
      .where(eq(wallets.userId, userId))
      .for('update');
    const balance = (wallet?.pearls ?? 0) + amount;
    await tx
      .insert(walletTransactions)
      .values({ userId, delta: amount, balanceAfter: balance, reason: 'fixture' });
    await tx
      .insert(wallets)
      .values({ userId, pearls: balance })
      .onConflictDoUpdate({
        target: wallets.userId,
        set: { pearls: balance, updatedAt: sql`now()` },
      });
    return balance;
  });
}
