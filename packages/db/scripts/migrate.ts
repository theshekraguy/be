/**
 * Applies the migrations in `migrations/`, in filename order, inside a transaction,
 * recording each in `_migrations`.
 *
 * `--dry-run` applies everything in ONE transaction and rolls back at the end. One
 * transaction for the whole run, not one per migration: a later migration depends on
 * the tables an earlier one created, so rolling back between them makes `0002` fail
 * with "xp_events does not exist" on a fresh database. T-009 runs this in CI, and a
 * dry run that fails for its own reasons is worse than no dry run at all.
 *
 * Not `drizzle-kit migrate`: `migrations/0001_initial.sql` is the doc's own SQL and
 * must execute verbatim, top to bottom in one pass (`06 §0`). A generated migration
 * would reorder it and break the deliberate forward references.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';

const HERE = dirname(fileURLToPath(import.meta.url));
const MIGRATIONS = join(HERE, '..', 'migrations');

const LEDGER = `
CREATE TABLE IF NOT EXISTS _migrations (
  filename    text PRIMARY KEY,
  sha256      text NOT NULL,
  applied_at  timestamptz NOT NULL DEFAULT now()
);`;

/**
 * The two shims `06 §0` names, for a development box without PG 18 or pgvector.
 *
 * A database built this way is NOT production-equivalent: `gen_random_uuid()` is not
 * time-ordered, so index locality and anything relying on id ordering differ, and the
 * `hnsw` indexes are skipped entirely, so semantic search is untestable. The caller
 * asked for this explicitly with `--allow-shims`, and each substitution is printed.
 */
function applyShims(sql: string): string {
  let out = sql;
  const notes: string[] = [];

  if (/CREATE EXTENSION[^;]*vector/i.test(out)) {
    out = out.replace(
      /CREATE EXTENSION IF NOT EXISTS vector[^;]*;/gi,
      "DO $shim$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname='vector') THEN CREATE DOMAIN vector AS real[]; END IF; END $shim$;",
    );
    // A DOMAIN takes no type modifier, so `vector(768)` has to lose its dimension.
    out = out.replace(/\bvector\((\d+)\)/gi, 'vector');
    // And an hnsw index cannot be built over a real[].
    out = out.replace(/CREATE INDEX[^;]*USING\s+hnsw[^;]*;/gi, '');
    notes.push('pgvector → real[] domain; vector(N) dimensions dropped; hnsw indexes SKIPPED');
  }

  if (/uuidv7\(\)/.test(out)) {
    out =
      "CREATE OR REPLACE FUNCTION uuidv7() RETURNS uuid LANGUAGE sql VOLATILE AS 'SELECT gen_random_uuid()';\n" +
      out;
    notes.push('uuidv7() → gen_random_uuid() (NOT time-ordered)');
  }

  for (const note of notes) console.log(`  ⚠ shim: ${note}`);
  return out;
}

async function main(): Promise<void> {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  const dryRun = process.argv.includes('--dry-run');
  // `06 §0` targets PG 18 + pgvector. On a local box with neither, `--allow-shims`
  // applies exactly the two substitutions the doc prescribes and prints both. Never
  // on by default, and never used in CI, which runs `pgvector/pgvector:pg18`.
  const allowShims = process.argv.includes('--allow-shims');

  const files = readdirSync(MIGRATIONS)
    .filter((f) => f.endsWith('.sql'))
    .sort();
  if (files.length === 0) throw new Error(`no .sql files in ${MIGRATIONS}`);

  const sql = postgres(url, { max: 1, onnotice: () => {} });
  // A reserved connection with explicit transaction control, rather than
  // `sql.begin()`: `postgres.js` omits `unsafe` from its `TransactionSql` type, so
  // multi-statement DDL inside `begin()` does not typecheck.
  const conn = await sql.reserve();
  let open = false;

  const begin = async (): Promise<void> => {
    if (!open) {
      await conn.unsafe('BEGIN');
      open = true;
    }
  };
  const settle = async (commit: boolean): Promise<void> => {
    if (!open) return;
    await conn.unsafe(commit ? 'COMMIT' : 'ROLLBACK');
    open = false;
  };

  try {
    await conn.unsafe(LEDGER);
    const rows = await conn.unsafe<{ filename: string; sha256: string }[]>(
      'SELECT filename, sha256 FROM _migrations',
    );
    const applied = new Map(rows.map((r) => [r.filename, r.sha256]));

    let pending = 0;
    for (const file of files) {
      const body = readFileSync(join(MIGRATIONS, file), 'utf8');
      const sha = createHash('sha256').update(body).digest('hex');
      const seen = applied.get(file);

      if (seen !== undefined) {
        // A changed migration means someone edited history. Refuse rather than
        // reapply: the two databases would silently diverge.
        if (seen !== sha) {
          throw new Error(
            `${file} was already applied with a different checksum.\n` +
              `  applied: ${seen}\n  now:     ${sha}\n` +
              'Migrations are immutable. Add a new one instead (06 §15).',
          );
        }
        console.log(`· ${file} already applied`);
        continue;
      }

      console.log(`${dryRun ? '~' : '→'} ${file} (${body.length} bytes)`);
      pending++;
      await begin();
      // The migration carries its own BEGIN/COMMIT; this transaction owns the
      // boundary instead, so a dry run can span every pending migration at once.
      let inner = body.replace(/^\s*BEGIN;\s*$/m, '').replace(/^\s*COMMIT;\s*$/m, '');
      if (allowShims) inner = applyShims(inner);
      await conn.unsafe(inner);
      await conn.unsafe('INSERT INTO _migrations (filename, sha256) VALUES ($1, $2)', [file, sha]);
      // Commit each migration as it succeeds on a real run, so a failure halfway
      // through leaves the earlier ones applied rather than redoing all of them.
      if (!dryRun) await settle(true);
    }

    await settle(!dryRun);

    if (pending === 0) console.log('\nNothing to apply.');
    else if (dryRun)
      console.log(`\nDry run complete: ${pending} migration(s) apply cleanly, rolled back.`);
    else console.log(`\nApplied ${pending} migration(s).`);
  } catch (err: unknown) {
    try {
      await settle(false);
    } catch {
      // Already aborted, or the connection is gone. The original error is what matters.
    }
    throw err;
  } finally {
    conn.release();
    await sql.end({ timeout: 5 });
  }
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
