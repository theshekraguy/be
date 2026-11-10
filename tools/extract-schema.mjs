#!/usr/bin/env node
/**
 * Extracts every SQL block from docs/06-DATABASE.md into the initial migration,
 * in document order.
 *
 * The doc is the source of truth (06 §0) and its SQL is verified by executing it
 * against a real Postgres. Hand-transcribing 125 tables into Drizzle and hoping the
 * two agree is the failure mode this avoids: here the SQL leads, and the Drizzle
 * definitions are generated from the applied schema by `drizzle-kit pull`.
 *
 * Usage: node tools/extract-schema.mjs [--check]
 *        --check exits 1 if the migration is out of date with the doc, for CI.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const DOC = join(root, 'docs/06-DATABASE.md');
const OUT = join(root, 'packages/db/migrations/0001_initial.sql');

const HEADER = `-- 0001_initial.sql
--
-- GENERATED from docs/06-DATABASE.md by tools/extract-schema.mjs. Do not hand-edit:
-- edit the doc and re-extract, so the doc stays the single source of truth (06 §0).
--
-- The SQL blocks appear here in document order and execute top to bottom in ONE pass.
-- That ordering is load-bearing: where a table must reference one defined later
-- (tournaments.host_ad_event_id -> ad_events), the column is declared without the FK
-- and the constraint is added by ALTER TABLE at the later site. Do NOT reorder
-- sections to fix a forward reference, and do not silently drop the FK (06 §0).
--
-- Target: PostgreSQL 18 with pgvector. uuidv7() is built in only from PG 18; on
-- PG 16/17 install pg_uuidv7 or apply the shim documented in 06 §0.

BEGIN;

`;

function build() {
  const doc = readFileSync(DOC, 'utf8');
  const blocks = [...doc.matchAll(/```sql\n([\s\S]*?)\n```/g)].map((m) => m[1].trim());
  if (blocks.length === 0) throw new Error('no SQL blocks found in docs/06-DATABASE.md');

  let sql = HEADER;
  blocks.forEach((b, i) => {
    sql += `-- ─── block ${i + 1} of ${blocks.length} ${'─'.repeat(40)}\n`;
    sql += `${b}\n\n`;
  });
  sql += 'COMMIT;\n';
  return { sql, count: blocks.length };
}

const { sql, count } = build();

if (process.argv.includes('--check')) {
  let current = '';
  try {
    current = readFileSync(OUT, 'utf8');
  } catch {
    /* missing counts as out of date */
  }
  if (current !== sql) {
    console.error('packages/db/migrations/0001_initial.sql is out of date with docs/06-DATABASE.md.');
    console.error('Run: node tools/extract-schema.mjs');
    process.exit(1);
  }
  console.log(`migration is in sync with the doc (${count} SQL blocks).`);
} else {
  writeFileSync(OUT, sql);
  console.log(`wrote ${OUT} from ${count} SQL blocks.`);
}
