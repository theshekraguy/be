/**
 * Creates monthly partitions for the three range-partitioned tables, and drops ones
 * past the retention horizon.
 *
 * `06 §13`: `partition-maintenance` runs daily at 01:00 UTC, creates the next three
 * months' partitions and drops anything older than 25 months. In v0.1 that schedule
 * is `node-cron` inside `apps/api`, not a separate worker (`20 §5.1`).
 *
 * This runs ahead of time on purpose. A partitioned table with no partition for
 * today's date rejects every INSERT — so a missing partition does not degrade the
 * product, it stops it recording anything at all. Three months of headroom means a
 * failed cron for a week is survivable.
 */
import postgres from 'postgres';

/** Mirrors `PARTITIONED_TABLES` in `src/schema/partitioned.ts`. */
const TABLES = ['exercise_attempts', 'analytics_events', 'notification_sends'] as const;

/** `06 §13`. 25 months keeps a full year-on-year comparison available. */
export const RETENTION_MONTHS = 25;
export const MONTHS_AHEAD = 3;

export interface MonthRange {
  readonly suffix: string;
  readonly from: string;
  readonly to: string;
}

/** The UTC month containing `d`, offset by `delta` months. Partition bounds are UTC. */
export function monthRange(d: Date, delta = 0): MonthRange {
  const start = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + delta, 1));
  const end = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
  const iso = (x: Date): string => x.toISOString().slice(0, 10);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return {
    suffix: `${start.getUTCFullYear()}${pad(start.getUTCMonth() + 1)}`,
    from: iso(start),
    to: iso(end),
  };
}

/** Every month that should exist right now: this month plus `MONTHS_AHEAD`. */
export function plannedMonths(now: Date, ahead = MONTHS_AHEAD): MonthRange[] {
  return Array.from({ length: ahead + 1 }, (_, i) => monthRange(now, i));
}

export function isExpired(suffix: string, now: Date, retention = RETENTION_MONTHS): boolean {
  // Match the shape first. `Number('')` is 0, not NaN, so a `Number.isFinite` guard
  // alone reads an empty or malformed suffix as year 0 month 0 — which is older than
  // any cutoff, so it would report "expired" and DROP a table it cannot identify.
  const m = /^(\d{4})(0[1-9]|1[0-2])$/.exec(suffix);
  if (m === null) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const cutoff = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - retention, 1));
  return new Date(Date.UTC(year, month - 1, 1)) < cutoff;
}

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  const prune = process.argv.includes('--prune');
  const now = new Date();

  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    for (const table of TABLES) {
      for (const m of plannedMonths(now)) {
        const name = `${table}_${m.suffix}`;
        await sql.unsafe(
          `CREATE TABLE IF NOT EXISTS ${name} PARTITION OF ${table}
             FOR VALUES FROM ('${m.from}') TO ('${m.to}')`,
        );
        console.log(`· ${name}  [${m.from}, ${m.to})`);
      }

      if (!prune) continue;
      const existing = await sql<{ relname: string }[]>`
        SELECT c.relname FROM pg_class c
        JOIN pg_inherits i ON i.inhrelid = c.oid
        JOIN pg_class p ON p.oid = i.inhparent
        WHERE p.relname = ${table}`;
      for (const { relname } of existing) {
        const suffix = relname.slice(table.length + 1);
        if (!isExpired(suffix, now)) continue;
        // DETACH before DROP so a long-running query against the parent does not
        // take an ACCESS EXCLUSIVE lock on the whole table while we drop.
        await sql.unsafe(`ALTER TABLE ${table} DETACH PARTITION ${relname}`);
        await sql.unsafe(`DROP TABLE ${relname}`);
        console.log(`✗ dropped ${relname} (past ${RETENTION_MONTHS}-month retention)`);
      }
    }
  } finally {
    await sql.end({ timeout: 5 });
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
