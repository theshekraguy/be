import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    coverage: {
      provider: 'v8',
      // CLAUDE.md §9: the engine floor is 95%. It is the most-tested package in the
      // repo because it runs twice — once on the server, once on the device — and a
      // divergence between the two shows up as a learner's XP going down after sync.
      thresholds: { lines: 95, functions: 95, branches: 95, statements: 95 },
      include: ['src/**/*.ts'],
      exclude: ['src/**/__tests__/**', 'src/**/index.ts', 'src/types.ts'],
    },
  },
});
