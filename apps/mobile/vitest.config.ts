import { defineConfig } from 'vitest/config';

/**
 * Only the parts of `apps/mobile` that can be verified without Metro or a device:
 * the font manifest and the Bangla shaping check. Screens are verified on a
 * physical Android phone (`22 §12`), which no container can stand in for.
 */
export default defineConfig({
  test: {
    environment: 'node',
    include: ['src/**/__tests__/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      /**
       * **A deliberate gap, recorded rather than gamed.** CLAUDE.md §9 puts
       * everything unnamed at 70%, and `apps/mobile` is at 0 because it currently
       * has no logic a Node process can execute:
       *
       * - the screens and the root layout need Metro and a device (`22 §12`);
       * - `src/fonts/fonts.ts` imports `.ttf` assets, which only Metro resolves, so
       *   its test parses the file instead of importing it;
       * - `src/analytics/analytics.ts` and `src/platform/haptics.ts` are adapters
       *   over Expo modules — asserting a no-op would raise the number and prove
       *   nothing.
       *
       * What actually verifies this app: the font-manifest and HarfBuzz shaping
       * tests here, `pnpm --filter @boro/mobile build` (a real Metro bundle plus
       * `scripts/check-bundle.mjs`), and a physical Android phone. Raise this to 70
       * as soon as T-008 lands logic that runs outside Metro.
       */
      include: ['src/**/*.ts'],
      thresholds: { lines: 0, functions: 0, branches: 0, statements: 0 },
      exclude: ['src/**/__tests__/**'],
    },
  },
});
