import { describe, expect, it } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { getTableName, isTable } from 'drizzle-orm';
import * as schema from '../schema/index.js';
import { PARTITIONED_TABLES } from '../schema/partitioned.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const DOC = readFileSync(join(ROOT, 'docs/06-DATABASE.md'), 'utf8');

/** Every table name `docs/06` declares, in document order. */
function docTables(): string[] {
  const sqlBlocks = [...DOC.matchAll(/```sql\n([\s\S]*?)\n```/g)].map((m) => m[1] ?? '');
  return [...sqlBlocks.join('\n').matchAll(/CREATE TABLE (?:IF NOT EXISTS )?([a-z0-9_]+)/g)].map(
    (m) => m[1] ?? '',
  );
}

function exportedTables(): string[] {
  return Object.values(schema)
    .filter((v) => isTable(v))
    .map((t) => getTableName(t));
}

describe('the Drizzle schema against docs/06', () => {
  it('exports a table for every CREATE TABLE in the doc', () => {
    // drizzle-kit pull silently returns 122 of the 125 tables: it does not emit
    // partitioned parents. Without this test that omission is invisible, and a
    // query against `exercise_attempts` would fail only at runtime.
    const missing = docTables().filter((t) => !exportedTables().includes(t));
    expect(missing).toEqual([]);
  });

  it('exports no table the doc does not declare', () => {
    const extra = exportedTables().filter((t) => !docTables().includes(t));
    expect(extra).toEqual([]);
  });

  it('covers all 125 tables', () => {
    expect(new Set(exportedTables()).size).toBe(125);
    expect(new Set(docTables()).size).toBe(125);
  });

  it('hand-writes exactly the three partitioned tables, since pull omits them', () => {
    expect([...PARTITIONED_TABLES].sort()).toEqual([
      'analytics_events',
      'exercise_attempts',
      'notification_sends',
    ]);
    for (const t of PARTITIONED_TABLES) expect(docTables(), t).toContain(t);
  });

  it('declares the partitioned tables as PARTITION BY RANGE in the doc', () => {
    // If one stopped being partitioned, `scripts/partitions.ts` would start failing
    // in a confusing way. Assert the doc and the script agree.
    for (const t of PARTITIONED_TABLES) {
      const decl = new RegExp(`CREATE TABLE ${t}[\\s\\S]*?PARTITION BY RANGE \\(created_at\\)`);
      expect(DOC, t).toMatch(decl);
    }
  });

  it('declares every enum the doc creates', () => {
    // `AS ENUM` is sometimes followed by a newline before the value list, so the
    // pattern must not assume they share a line. PLAN.md §10 records 15 enum types;
    // the doc has 20 (see DBQ3 in 06 §17).
    const inDoc = [...DOC.matchAll(/CREATE TYPE\s+([a-z0-9_]+)\s+AS ENUM/g)].map((m) => m[1]);
    expect(inDoc.length).toBe(20);
    expect(new Set(inDoc).size).toBe(20);
  });
});

describe('the generated migration', () => {
  const MIGRATIONS = join(dirname(fileURLToPath(import.meta.url)), '..', '..', 'migrations');

  it('is in sync with docs/06 — every SQL block, in document order', () => {
    const migration = readFileSync(join(MIGRATIONS, '0001_initial.sql'), 'utf8');
    const blocks = [...DOC.matchAll(/```sql\n([\s\S]*?)\n```/g)].map((m) => (m[1] ?? '').trim());
    expect(blocks.length).toBeGreaterThan(0);
    for (const b of blocks) expect(migration).toContain(b);
  });

  it('preserves document order, which is load-bearing (06 §0)', () => {
    // The DDL executes top to bottom in one pass. A reordered section breaks the
    // deliberate forward reference from tournaments.host_ad_event_id to ad_events.
    const migration = readFileSync(join(MIGRATIONS, '0001_initial.sql'), 'utf8');
    const positions = docTables().map((t) => migration.indexOf(`CREATE TABLE ${t}`));
    for (let i = 1; i < positions.length; i++) {
      expect(positions[i]!, docTables()[i]).toBeGreaterThan(positions[i - 1]!);
    }
  });

  it('keeps the tournaments -> ad_events forward reference as a deferred ALTER', () => {
    const migration = readFileSync(join(MIGRATIONS, '0001_initial.sql'), 'utf8');
    // The column is declared without the FK...
    expect(migration).toMatch(/host_ad_event_id\s+uuid/);
    // ...and the constraint is added later, not dropped (06 §0).
    expect(migration).toMatch(
      /ALTER TABLE tournaments[\s\S]*?host_ad_event_id[\s\S]*?REFERENCES ad_events/,
    );
  });

  it('numbers migrations so filename order is apply order', () => {
    const files = readdirSync(MIGRATIONS)
      .filter((f) => f.endsWith('.sql'))
      .sort();
    expect(files[0]).toBe('0001_initial.sql');
    for (const f of files) expect(f, f).toMatch(/^\d{4}_[a-z0-9_]+\.sql$/);
  });

  it('enforces append-only on all six ledgers named in CLAUDE.md §5', () => {
    const sql = readFileSync(join(MIGRATIONS, '0002_append_only_enforcement.sql'), 'utf8');
    for (const t of [
      'xp_events',
      'gp_events',
      'srs_reviews',
      'wallet_transactions',
      'audit_log',
      'tree_word_journal',
    ]) {
      expect(sql, t).toContain(`'${t}'`);
    }
  });

  it('applies the CASCADE / SET NULL FK indexes and only those (DBQ1)', () => {
    // Decided 2026-11-17: groups 1 + 2 ship as 0006; the NO ACTION group stays a
    // proposal. migrate.ts globs *.sql only, so the `.proposed` suffix keeps it out.
    const files = readdirSync(MIGRATIONS);
    expect(files).toContain('fk_indexes_no_action.sql.proposed');
    const applied = readFileSync(join(MIGRATIONS, '0006_fk_indexes.sql'), 'utf8');
    const lines = applied.split('\n').filter((l) => l.startsWith('CREATE INDEX'));
    expect(lines).toHaveLength(73);
    for (const l of lines) expect(l, l).toMatch(/ON DELETE (CASCADE|SET NULL) -> /);
    const proposed = readFileSync(join(MIGRATIONS, 'fk_indexes_no_action.sql.proposed'), 'utf8');
    for (const l of proposed.split('\n').filter((x) => x.startsWith('CREATE INDEX'))) {
      expect(l, l).toMatch(/ON DELETE NO ACTION -> /);
    }
  });
});
