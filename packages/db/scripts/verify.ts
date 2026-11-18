/**
 * Verifies the applied schema against the claims `06-DATABASE.md` makes about it.
 *
 * `PLAN.md §10` verified the schema once, by hand, against PostgreSQL 16.15. This
 * turns that into something CI runs on every change: counts, and the structural
 * invariants `06 §0` asserts. The hand-verified numbers were already stale by the
 * time this was written (see `06 §17`), which is the argument for automating it.
 *
 * Usage: DATABASE_URL=... tsx scripts/verify.ts [--strict]
 *   --strict also fails on the tracked known issues in `06 §17`.
 */
import { pathToFileURL } from 'node:url';
import postgres from 'postgres';

export interface Finding {
  readonly check: string;
  readonly ok: boolean;
  readonly detail: string;
  /** An open question in `06 §17`: reported always, blocking only with --strict. */
  readonly knownIssue?: string;
}

const PUBLIC = `n.nspname = 'public'`;

export async function verify(sql: postgres.Sql): Promise<Finding[]> {
  const findings: Finding[] = [];
  const one = async (q: postgres.PendingQuery<postgres.Row[]>): Promise<number> =>
    Number((await q)[0]?.count ?? 0);

  // ── counts ────────────────────────────────────────────────────────────────
  const tables = await one(sql`
    SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind IN ('r','p') AND ${sql.unsafe(PUBLIC)}
      AND c.relname <> '_migrations'
      AND NOT EXISTS (SELECT 1 FROM pg_inherits i WHERE i.inhrelid = c.oid)`);
  findings.push({
    check: 'table count',
    ok: tables === 125,
    detail: `${tables} tables (excluding partitions and the migration ledger); docs/06 defines 125`,
  });

  const enums = await one(sql`
    SELECT count(*) FROM pg_type t JOIN pg_namespace n ON n.oid = t.typnamespace
    WHERE t.typtype = 'e' AND ${sql.unsafe(PUBLIC)}`);
  findings.push({
    check: 'enum types',
    ok: enums === 20,
    detail: `${enums} enum types; docs/06 defines 20`,
  });

  // ── 06 §0: every table has a primary key ──────────────────────────────────
  const noPk = await sql<{ relname: string }[]>`
    SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind IN ('r','p') AND ${sql.unsafe(PUBLIC)}
      AND NOT EXISTS (SELECT 1 FROM pg_constraint k WHERE k.conrelid = c.oid AND k.contype = 'p')
    ORDER BY 1`;
  findings.push({
    check: 'every table has a primary key',
    ok: noPk.length === 0,
    detail:
      noPk.length === 0
        ? 'all tables have a PK'
        : `missing on: ${noPk.map((r) => r.relname).join(', ')}`,
  });

  // ── 06 §0: the three partitioned tables, with partitions ahead of today ───
  const parted = await sql<{ relname: string }[]>`
    SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE c.relkind = 'p' AND ${sql.unsafe(PUBLIC)} ORDER BY 1`;
  const expected = ['analytics_events', 'exercise_attempts', 'notification_sends'];
  findings.push({
    check: 'partitioned tables',
    ok: parted.map((r) => r.relname).join(',') === expected.join(','),
    detail: `partitioned: ${parted.map((r) => r.relname).join(', ') || 'none'}`,
  });

  for (const parent of expected) {
    // A partitioned table with no partition covering today REJECTS every insert.
    // That is not slow, it is broken, so it is checked rather than assumed.
    const covering = await one(sql`
      SELECT count(*) FROM pg_inherits i
      JOIN pg_class child ON child.oid = i.inhrelid
      JOIN pg_class p ON p.oid = i.inhparent
      WHERE p.relname = ${parent}
        AND pg_get_expr(child.relpartbound, child.oid) LIKE '%' || to_char(now(), 'YYYY-MM') || '%'`);
    findings.push({
      check: `${parent} has a partition for this month`,
      ok: covering > 0,
      detail: covering > 0 ? 'present' : 'MISSING — every INSERT will fail',
    });
  }

  // ── 06 §0: "Every FK gets an index" ───────────────────────────────────────
  const unindexed = await sql<{ tbl: string; cols: string; action: string }[]>`
    WITH fk AS (
      SELECT c.conrelid AS reloid,
             c.conrelid::regclass::text AS tbl,
             c.confrelid::regclass::text AS parent,
             c.confdeltype AS action,
             c.conkey,
             (SELECT string_agg(a.attname, ',' ORDER BY k.ord)
                FROM unnest(c.conkey) WITH ORDINALITY AS k(attnum, ord)
                JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k.attnum) AS cols
      FROM pg_constraint c JOIN pg_namespace n ON n.oid = c.connamespace
      WHERE c.contype = 'f' AND n.nspname = 'public'
    )
    SELECT tbl, cols,
           CASE action WHEN 'c' THEN 'CASCADE' WHEN 'n' THEN 'SET NULL'
                       WHEN 'r' THEN 'RESTRICT' WHEN 'd' THEN 'SET DEFAULT'
                       ELSE 'NO ACTION' END AS action
    FROM fk
    WHERE NOT EXISTS (
      SELECT 1 FROM pg_index i
      WHERE i.indrelid = fk.reloid
        AND (i.indkey::int2[])[0:array_length(fk.conkey, 1) - 1] = fk.conkey)
    ORDER BY tbl, cols`;

  // DBQ1, decided 2026-11-17: every CASCADE / SET NULL FK is indexed (`0006`). A NO
  // ACTION FK is indexed only where a real query makes the reverse lookup, so an
  // unindexed one is reported, not failed.
  const cascading = unindexed.filter((u) => u.action === 'CASCADE' || u.action === 'SET NULL');
  findings.push({
    check: 'every CASCADE / SET NULL FK has an index (06 §0)',
    ok: cascading.length === 0,
    detail:
      cascading.length === 0
        ? `none unindexed; ${unindexed.length} NO ACTION FK(s) left unindexed by design (DBQ1)`
        : `${cascading.length} are scanned in full on every parent delete: ` +
          cascading.map((u) => `${u.tbl}(${u.cols})`).join(', '),
  });

  // ── 06 §0: append-only ledgers must not be UPDATE-able ────────────────────
  const LEDGERS = [
    'xp_events',
    'gp_events',
    'srs_reviews',
    'wallet_transactions',
    'audit_log',
    'tree_word_journal',
  ];
  for (const t of LEDGERS) {
    const guarded = await one(sql`
      SELECT count(*) FROM pg_trigger tg
      JOIN pg_class c ON c.oid = tg.tgrelid
      WHERE c.relname = ${t} AND NOT tg.tgisinternal`);
    findings.push({
      check: `${t} is enforced append-only`,
      ok: guarded > 0,
      knownIssue: 'DBQ2',
      detail:
        guarded > 0
          ? `${guarded} trigger(s) present`
          : 'no trigger — 06 §0 says append-only is "enforced by a trigger + a revoked UPDATE grant", but neither exists in the DDL',
    });
  }

  return findings;
}

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  const strict = process.argv.includes('--strict');

  const sql = postgres(url, { max: 1, onnotice: () => {} });
  try {
    const findings = await verify(sql);
    const pad = Math.max(...findings.map((f) => f.check.length));
    for (const f of findings) {
      const mark = f.ok ? '✓' : f.knownIssue !== undefined ? '!' : '✗';
      const tag = !f.ok && f.knownIssue !== undefined ? ` [${f.knownIssue}]` : '';
      console.log(`${mark} ${f.check.padEnd(pad)}  ${f.detail}${tag}`);
    }

    const blocking = findings.filter((f) => !f.ok && (strict || f.knownIssue === undefined));
    const known = findings.filter((f) => !f.ok && f.knownIssue !== undefined);

    console.log(
      `\n${findings.filter((f) => f.ok).length}/${findings.length} schema assertions pass.`,
    );
    if (known.length > 0 && !strict) {
      console.log(
        `${known.length} tracked known issue(s): ${[...new Set(known.map((k) => k.knownIssue))].join(', ')} ` +
          `— open questions in docs/06-DATABASE.md §17.`,
      );
    }
    if (blocking.length > 0) process.exit(1);
  } finally {
    await sql.end({ timeout: 5 });
  }
}

// `pathToFileURL`, not `file://${argv[1]}`: on Windows the hand-built form is
// `file://D:\…` against `file:///D:/…`, the guard never matched, and verify printed
// nothing and exited 0 — a silent pass.
if (process.argv[1] !== undefined && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((err: unknown) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
