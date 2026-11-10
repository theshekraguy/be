import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    coverage: {
      provider: 'v8',
      // CLAUDE.md §9: schemas floor is 90%.
      thresholds: { lines: 90, functions: 90, branches: 90, statements: 90 },
      include: ['src/**/*.ts'],
      exclude: ['src/**/__tests__/**', 'src/**/index.ts'],
    },
  },
});
