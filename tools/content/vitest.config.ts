import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // The stage-7 property tests keep every core busy for seconds; beside them the xlsx
    // parse in `run.test.ts` (~250 ms alone) was seen past vitest's 5 s default on a
    // loaded machine. A slow test here is load, not a hang.
    testTimeout: 30_000,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      // `CLAUDE.md §9`: content tooling is held to the content-kit floor.
      thresholds: { lines: 90, functions: 90, branches: 90, statements: 90 },
    },
  },
});
