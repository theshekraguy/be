/**
 * Dev-only: applies the showcase fixture — three units of four lessons and a checkpoint,
 * every authored exercise type, each lesson published for offline packs — and the
 * showcase placement form, so the placement test runs on a development database.
 *
 *   DATABASE_URL=… pnpm --filter @boro/db seed:showcase
 *
 * Applies the T-008 seed first (the course it hangs off). Safe to re-run: a re-run
 * publishes nothing unless the fixture changed. Refuses production: the fixture is test
 * content, not reviewed content (I6).
 */
import postgres from 'postgres';
import { wrapSql } from '../src/client.js';
import {
  SHOWCASE_IDS,
  SHOWCASE_SKIPPED_TYPES,
  SHOWCASE_TYPES,
  seedShowcase,
} from '../src/seed/showcase.js';
import { seedShowcasePlacement } from '../src/seed/showcasePlacement.js';

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  if (process.env.NODE_ENV === 'production') {
    throw new Error('The showcase fixture must not be seeded into production.');
  }

  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    const db = wrapSql(sql);
    const result = await seedShowcase(db);
    // Kept out of `seedShowcase`: see `seed/showcasePlacement.ts`.
    const placement = await seedShowcasePlacement(db);
    console.log('Seeded the showcase fixture:');
    console.log(`  units      ${result.units}  (after the T-008 unit)`);
    console.log(`  lessons    ${result.lessons}  (one checkpoint per unit)`);
    console.log(`  exercises  ${result.exercises}`);
    console.log(`  published  ${result.published} new lesson snapshot(s)`);
    console.log(`  types      ${SHOWCASE_TYPES.join(', ')}`);
    console.log(`  skipped    ${SHOWCASE_SKIPPED_TYPES.join(', ')} (no audio assets yet)`);
    console.log(`  placement  ${placement.items} items, live (T-022)`);
    console.log(`\nEvery type in one lesson: ${SHOWCASE_IDS.samplerLesson}`);
    console.log("Make a learner's cards due: pnpm --filter @boro/db cards:due <userId>");
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
