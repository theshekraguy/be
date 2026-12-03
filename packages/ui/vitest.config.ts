import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

/**
 * Components are tested through `react-native-web` in jsdom.
 *
 * This verifies props, state, token resolution and accessibility wiring — the parts
 * that are platform-independent. It does NOT verify native rendering: a glyph, a
 * shadow or a 60 fps worklet on a real Android device is outside what jsdom can see,
 * and `22 §12` requires a physical phone for those.
 */
export default defineConfig({
  plugins: [react()],
  // React Native's own globals. `react-native-web` and Reanimated both read
  // `__DEV__`, which only the Metro bundler defines.
  define: { __DEV__: 'true', 'global.__DEV__': 'true' },
  resolve: {
    alias: {
      'react-native': 'react-native-web',
      // See `src/__tests__/svgWeb.tsx` for why this is stubbed rather than aliased.
      'react-native-svg': new URL('./src/__tests__/svgWeb.tsx', import.meta.url).pathname,
      // See `src/__tests__/imageWeb.tsx`.
      'expo-image': new URL('./src/__tests__/imageWeb.tsx', import.meta.url).pathname,
    },
    // `.web.*` first, the way Metro resolves for web. Without it, packages that
    // ship a native entry written in Flow (react-native-svg) are loaded raw and
    // fail to parse.
    extensions: [
      '.web.tsx',
      '.web.ts',
      '.web.jsx',
      '.web.js',
      '.tsx',
      '.ts',
      '.jsx',
      '.js',
      '.json',
    ],
  },
  test: {
    environment: 'jsdom',
    server: {
      // Reanimated ships ESM with extensionless directory imports, which Node's
      // resolver rejects when the dep is externalised. Inlining lets Vite resolve it.
      deps: { inline: ['react-native-reanimated', 'react-native-worklets'] },
    },
    globals: false,
    setupFiles: ['./src/__tests__/setup.ts'],
    coverage: {
      provider: 'v8',
      // CLAUDE.md §9: packages/ui needs a story and a behaviour test per component.
      thresholds: { lines: 70, functions: 70, branches: 70, statements: 70 },
      include: ['src/**/*.{ts,tsx}'],
      exclude: ['src/**/__tests__/**', 'src/**/*.stories.tsx', 'src/index.ts'],
    },
  },
});
