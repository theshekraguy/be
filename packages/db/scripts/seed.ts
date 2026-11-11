/**
 * Applies the T-008 development fixture. `pnpm --filter @boro/db db:seed`.
 *
 * Refuses to run against a production database: this inserts a learner that an
 * unauthenticated header can act as while `DEV_LEARNER_AUTH` is on.
 */
import postgres from 'postgres';
import { wrapSql } from '../src/client.js';
import { SEED_IDS, seedMvp } from '../src/seed/mvp.js';

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  if (process.env.NODE_ENV === 'production') {
    throw new Error('The development fixture must not be seeded into production.');
  }

  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    const result = await seedMvp(wrapSql(sql));
    console.log('Seeded the T-008 fixture:');
    console.log(`  lesson     ${result.lessonId}`);
    console.log(`  exercise   ${result.exerciseId}  (mcq_text, correct option "a")`);
    console.log(`  dev learner ${result.devUserId}`);
    console.log(`\nSend it as the ${'x-dev-learner-id'} header with DEV_LEARNER_AUTH=true.`);
    console.log(`Course root ${SEED_IDS.course} — delete it to remove everything.`);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
