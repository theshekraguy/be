/**
 * Monthly partition planning — `06 §0` and `06 §13`.
 *
 * Pure: month arithmetic and the retention rule, with no database access. The CLI
 * that applies the plan is `scripts/partitions.ts`, which is a thin wrapper — the
 * logic worth testing is here, and it is tested without a Postgres.
 */

/** `06 §13`. 25 months keeps a full year-on-year comparison available. */
export const RETENTION_MONTHS = 25;

/**
 * How far ahead partitions are created.
 *
 * Three months of headroom is deliberate: a partitioned table with no partition
 * covering today REJECTS every insert, so a missing partition does not degrade the
 * product, it stops it recording anything at all. Three months means a failed cron
 * for a week is survivable.
 */
export const MONTHS_AHEAD = 3;

/** The tables `06 §0` range-partitions by month. */
export const PARTITIONED_TABLES = [
  'exercise_attempts',
  'analytics_events',
  'notification_sends',
] as const;
export type PartitionedTable = (typeof PARTITIONED_TABLES)[number];

export interface MonthRange {
  /** `YYYYMM`, the partition-name suffix. */
  readonly suffix: string;
  /** Inclusive lower bound, `YYYY-MM-DD`. */
  readonly from: string;
  /** Exclusive upper bound. */
  readonly to: string;
}

/**
 * The UTC month containing `d`, offset by `delta` months.
 *
 * UTC, not local: partition bounds are UTC, and computing them in a local zone would
 * put an insert made just after local midnight into a month that has no partition.
 */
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

/**
 * Whether a partition suffix is past the retention horizon.
 *
 * It shape-matches with a regex FIRST. `Number('')` is 0, not NaN, so a
 * `Number.isFinite` guard alone reads an empty or malformed suffix as year 0 month 0
 * — older than any cutoff — and the prune step would DROP a table it could not
 * identify. A test found exactly that.
 */
export function isExpired(suffix: string, now: Date, retention = RETENTION_MONTHS): boolean {
  const m = /^(\d{4})(0[1-9]|1[0-2])$/.exec(suffix);
  if (m === null) return false;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const cutoff = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - retention, 1));
  return new Date(Date.UTC(year, month - 1, 1)) < cutoff;
}

/** The partition name for a table and a month. */
export function partitionName(table: PartitionedTable, month: MonthRange): string {
  return `${table}_${month.suffix}`;
}

/** The suffix part of a partition name, or `null` if it does not belong to `table`. */
export function suffixOf(table: string, partition: string): string | null {
  const prefix = `${table}_`;
  return partition.startsWith(prefix) ? partition.slice(prefix.length) : null;
}
