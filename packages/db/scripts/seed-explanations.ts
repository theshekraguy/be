/**
 * Dev-only: live tier-1 + tier-2 explanations for the T-008 demo lesson.
 *
 *   DATABASE_URL=… pnpm --filter @boro/db seed:explanations
 *
 * Requires the MVP fixture (`pnpm --filter @boro/db seed`) so the completable
 * exercise exists. Refuses production. Not used by tests or CI.
 */
import postgres from 'postgres';
import { wrapSql } from '../src/client.js';
import { seedDemoExplanations } from '../src/seed/demoExplanations.js';
import { SEED_IDS } from '../src/seed/mvp.js';

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Demo explanations must not be seeded into production.');
  }

  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    const result = await seedDemoExplanations(wrapSql(sql));
    console.log('Seeded DRAFT demo explanations (T-029b phone check):');
    console.log(`  skill      ${result.skillId}`);
    console.log(`  tier 1     ${result.tier1Id}`);
    console.log(`  tier 2     ${result.tier2Id}`);
    console.log(`  exercise   ${result.exerciseId}  (completable demo lesson)`);
    console.log(`  lesson     ${SEED_IDS.completableLesson}`);
    console.log('\nWrong answers on that lesson should auto-open the sheet once.');
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
