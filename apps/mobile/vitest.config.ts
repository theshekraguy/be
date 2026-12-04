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
       * tests here, the pure lesson/exercise/home/account/path/mistakes/onboarding/placement/forest/settings/report/notebook modules (held at 70% below), `pnpm
       * --filter @boro/mobile build` (a real Metro bundle plus
       * `scripts/check-bundle.mjs`), and a physical Android phone. The global
       * floor stays 0: screens and Expo adapters still cannot run in Node, and
       * asserting those no-ops would raise the number and prove nothing (P13).
       */
      include: ['src/**/*.ts'],
      thresholds: {
        lines: 0,
        functions: 0,
        branches: 0,
        statements: 0,
        'src/exercise/answer.ts': { lines: 70, functions: 70, branches: 70, statements: 70 },
        'src/exercise/types.ts': { lines: 70, functions: 70, branches: 70, statements: 70 },
        'src/lesson/queue.ts': { lines: 70, functions: 70, branches: 70, statements: 70 },
        'src/lesson/results.ts': { lines: 70, functions: 70, branches: 70, statements: 70 },
        'src/lesson/due.ts': { lines: 70, functions: 70, branches: 70, statements: 70 },
        'src/lesson/explain.ts': { lines: 70, functions: 70, branches: 70, statements: 70 },
        'src/home/state.ts': { lines: 70, functions: 70, branches: 70, statements: 70 },
        'src/forest/view.ts': { lines: 70, functions: 70, branches: 70, statements: 70 },
        'src/forest/scene/layout.ts': { lines: 70, functions: 70, branches: 70, statements: 70 },
        'src/forest/share/card.ts': { lines: 70, functions: 70, branches: 70, statements: 70 },
        'src/forest/share/capture.ts': { lines: 70, functions: 70, branches: 70, statements: 70 },
        'src/path/rows.ts': { lines: 70, functions: 70, branches: 70, statements: 70 },
        'src/mistakes/state.ts': { lines: 70, functions: 70, branches: 70, statements: 70 },
        'src/myWords/state.ts': { lines: 70, functions: 70, branches: 70, statements: 70 },
        'src/achievements/order.ts': { lines: 70, functions: 70, branches: 70, statements: 70 },
        'src/achievements/unlocks.ts': { lines: 70, functions: 70, branches: 70, statements: 70 },
        'src/achievements/art.ts': { lines: 70, functions: 70, branches: 70, statements: 70 },
        'src/account/state.ts': { lines: 70, functions: 70, branches: 70, statements: 70 },
        'src/onboarding/gate.ts': { lines: 70, functions: 70, branches: 70, statements: 70 },
        'src/onboarding/state.ts': { lines: 70, functions: 70, branches: 70, statements: 70 },
        'src/placement/state.ts': { lines: 70, functions: 70, branches: 70, statements: 70 },
        'src/settings/state.ts': { lines: 70, functions: 70, branches: 70, statements: 70 },
        'src/settings/device.ts': { lines: 70, functions: 70, branches: 70, statements: 70 },
        'src/settings/screen.ts': { lines: 70, functions: 70, branches: 70, statements: 70 },
        'src/report/view.ts': { lines: 70, functions: 70, branches: 70, statements: 70 },
        'src/copy.ts': { lines: 70, functions: 70, branches: 70, statements: 70 },
        'src/platform/audio.ts': { lines: 70, functions: 70, branches: 70, statements: 70 },
        'src/platform/sfx.ts': { lines: 70, functions: 70, branches: 70, statements: 70 },
        'src/offline/packSync.ts': { lines: 70, functions: 70, branches: 70, statements: 70 },
        'src/api/request.ts': { lines: 70, functions: 70, branches: 70, statements: 70 },
        'src/notebook/editor.ts': { lines: 70, functions: 70, branches: 70, statements: 70 },
        'src/notebook/store.ts': { lines: 70, functions: 70, branches: 70, statements: 70 },
        'src/notebook/sync.ts': { lines: 70, functions: 70, branches: 70, statements: 70 },
        'src/notebook/view.ts': { lines: 70, functions: 70, branches: 70, statements: 70 },
      },
      exclude: [
        'src/**/__tests__/**',
        // Skia Pictures need the native runtime; Node coverage of this file is vacuous.
        'src/forest/scene/sprites.ts',
        'src/forest/scene/index.ts',
      ],
    },
  },
});
