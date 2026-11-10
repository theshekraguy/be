import type { Config } from 'drizzle-kit';

/**
 * `06-DATABASE.md` is the source of truth for the schema, not this config.
 *
 * The migration in `migrations/` is the doc's own SQL, verbatim — it executes top to
 * bottom in one pass, which is what makes it machine-verifiable (`06 §0`). The Drizzle
 * table definitions in `src/schema/` are generated FROM that applied schema by
 * `drizzle-kit pull`, so they cannot disagree with it.
 *
 * This means we do NOT use `drizzle-kit generate`: the SQL leads and the TypeScript
 * follows. Reversing that would make the doc the derived artefact.
 */
export default {
  dialect: 'postgresql',
  schema: './src/schema/index.ts',
  out: './migrations',
  dbCredentials: { url: process.env.DATABASE_URL ?? 'postgres://postgres@localhost:5432/boro' },
  casing: 'snake_case',
  verbose: true,
  strict: true,
} satisfies Config;
