import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // Seeds once before the parallel test files race to (see the file).
    globalSetup: ['./src/__tests__/globalSetup.ts'],
    coverage: {
      provider: 'v8',
      // CLAUDE.md §9: everything else 70%.
      thresholds: { lines: 70, functions: 70, branches: 70, statements: 70 },
      include: ['src/**/*.ts', 'scripts/**/*.ts'],
      exclude: [
        'src/**/__tests__/**',
        'src/index.ts',
        'src/schema/index.ts',
        /**
         * The table definitions are GENERATED from the applied schema by
         * `drizzle-kit pull` (see `tools/split-schema.mjs`), and they are declarative
         * — a `pgTable(...)` call with no branches. A unit test over them would assert
         * that codegen produced what codegen produced.
         *
         * They ARE verified, and more strictly than a unit test could: `0001` is
         * applied to a real PostgreSQL in CI and `scripts/verify.ts` then asserts the
         * structural claims `06 §0` makes about the result — 125 tables, 20 enums, a
         * primary key on every table, a partition covering today, and append-only
         * enforcement on all six ledgers. `src/__tests__/schema.test.ts` separately
         * asserts this folder covers every `CREATE TABLE` in the doc, in both
         * directions, which is what catches `drizzle-kit` silently omitting the three
         * partitioned parents.
         */
        'src/schema/**',
        // Connection plumbing and CLI entry points. Each is a thin wrapper around a
        // live Postgres and is exercised by the migration job in CI — applied, applied
        // again for idempotency, partitioned and verified against a real PG 18 — not
        // by a unit test with a fake pool. The logic worth testing was moved out of
        // them: `src/partitions.ts` holds the month arithmetic and the retention rule,
        // and is covered here.
        'src/client.ts',
        'scripts/**',
      ],
    },
  },
});
