/**
 * Creates monthly partitions for the three range-partitioned tables, and drops ones
 * past the retention horizon.
 *
 * `06 §13`: `partition-maintenance` runs daily at 01:00 UTC, creates the next three
 * months' partitions and drops anything older than 25 months. In v0.1 that schedule
 * is `node-cron` inside `apps/api`, not a separate worker (`20 §5.1`).
 *
 * A thin wrapper by design: the month arithmetic and the retention rule live in
 * `src/partitions.ts`, where they are tested without a database.
 *
 * Usage: DATABASE_URL=... tsx scripts/partitions.ts [--prune]
 */
import postgres from 'postgres';
import {
  PARTITIONED_TABLES,
  RETENTION_MONTHS,
  isExpired,
  partitionName,
  plannedMonths,
  suffixOf,
} from '../src/partitions.js';

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  const prune = process.argv.includes('--prune');
  const now = new Date();

  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    for (const table of PARTITIONED_TABLES) {
      for (const month of plannedMonths(now)) {
        const name = partitionName(table, month);
        await sql.unsafe(
          `CREATE TABLE IF NOT EXISTS ${name} PARTITION OF ${table}
             FOR VALUES FROM ('${month.from}') TO ('${month.to}')`,
        );
        console.log(`· ${name}  [${month.from}, ${month.to})`);
      }

      if (!prune) continue;

      const existing = await sql<{ relname: string }[]>`
        SELECT c.relname FROM pg_class c
        JOIN pg_inherits i ON i.inhrelid = c.oid
        JOIN pg_class p ON p.oid = i.inhparent
        WHERE p.relname = ${table}`;

      for (const { relname } of existing) {
        const suffix = suffixOf(table, relname);
        if (suffix === null || !isExpired(suffix, now)) continue;
        // DETACH before DROP, so a long-running query against the parent does not
        // hold an ACCESS EXCLUSIVE lock on the whole table while we drop.
        await sql.unsafe(`ALTER TABLE ${table} DETACH PARTITION ${relname}`);
        await sql.unsafe(`DROP TABLE ${relname}`);
        console.log(`✗ dropped ${relname} (past ${RETENTION_MONTHS}-month retention)`);
      }
    }
  } finally {
    await sql.end({ timeout: 5 });
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
