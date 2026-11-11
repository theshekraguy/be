import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // Each case spawns ESLint over a temp file, so these are slower than unit tests.
    testTimeout: 120_000,
    hookTimeout: 120_000,
  },
});
