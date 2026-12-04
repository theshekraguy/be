/**
 * Dev-only: makes one learner's reviewed cards due now, to test review (T-030) without
 * waiting days.
 *
 *   DATABASE_URL=… pnpm --filter @boro/db cards:due            # list recent learners
 *   DATABASE_URL=… pnpm --filter @boro/db cards:due <userId>   # make that learner's cards due
 *
 * Moves `srs_cards.due_at` without a review row, which the product never does — see
 * `makeCardsDue`. Refuses production.
 */
import postgres from 'postgres';
import { wrapSql } from '../src/client.js';
import { makeCardsDue, recentLearners } from '../src/seed/showcase.js';

/** A minute in the past, so a phone whose clock runs a little slow still sees them due. */
const DUE_LEAD_MS = 60_000;
const LIST_LIMIT = 10;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Cards must not be made due by hand in production.');
  }
  const userId = process.argv.slice(2).find((a) => a !== '--');

  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    const db = wrapSql(sql);
    if (userId === undefined) {
      console.log('Most recently active learners (pass an id to make its cards due):');
      for (const l of await recentLearners(db, LIST_LIMIT)) {
        const seen = l.lastActiveAt ?? l.createdAt;
        console.log(
          `  ${l.id}  ${l.isGuest ? 'guest' : 'account'}  ${l.cards} cards  last ${seen}`,
        );
      }
      return;
    }
    if (!UUID.test(userId)) throw new Error(`Not a user id: ${userId}`);
    const at = new Date(Date.now() - DUE_LEAD_MS).toISOString();
    const n = await makeCardsDue(db, userId, at);
    console.log(`${n} card(s) of ${userId} are now due (due_at = ${at}).`);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
