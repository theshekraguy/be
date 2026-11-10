import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    coverage: {
      provider: 'v8',
      // CLAUDE.md §9: everything else 70%. The schema itself is verified by applying it
      // to a real Postgres (scripts/verify.ts), not by unit-testing table definitions.
      thresholds: { lines: 70, functions: 70, branches: 70, statements: 70 },
      include: ['src/**/*.ts'],
      exclude: ['src/**/__tests__/**', 'src/**/index.ts'],
    },
  },
});
