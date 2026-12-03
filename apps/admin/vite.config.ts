/// <reference types="vitest/config" />
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * `packages/ui` is React Native. It renders here only with the same things
 * Storybook uses: the `react-native` → `react-native-web` alias, `__DEV__`, and
 * DOM stand-ins for `react-native-svg` (its package entry pulls Flow sources) and
 * `expo-image` (its entry pulls in Expo's Metro HMR client, which Vite cannot load).
 *
 * `fileURLToPath` rather than `URL.pathname`: on Windows `pathname` keeps a
 * leading slash in front of the drive letter and the alias fails to resolve.
 */
const svgStandIn = fileURLToPath(
  new URL('../../packages/ui/src/__tests__/svgWeb.tsx', import.meta.url),
);
const imageStandIn = fileURLToPath(
  new URL('../../packages/ui/src/__tests__/imageWeb.tsx', import.meta.url),
);

export default defineConfig(({ mode }) => {
  const dev = mode === 'production' ? 'false' : 'true';
  return {
    plugins: [react()],
    define: {
      __DEV__: dev,
      'global.__DEV__': dev,
    },
    resolve: {
      alias: {
        'react-native': 'react-native-web',
        'react-native-svg': svgStandIn,
        'expo-image': imageStandIn,
      },
      // `.web.*` first, the way Metro resolves for web. Without it a package that
      // ships a native entry is loaded raw and fails to parse.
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
      dedupe: ['react', 'react-dom'],
    },
    // `__Host-` cookies are same-origin. The dev server proxies the API so the
    // browser talks only to Vite and will store the session cookie.
    server: {
      proxy: {
        '/v1': 'http://localhost:3000',
      },
    },
    test: {
      environment: 'jsdom',
      globals: false,
      setupFiles: ['./src/__tests__/setup.ts'],
      // Local CI runs the whole monorepo on one laptop, often beside a worker; a jsdom
      // screen's first render can then take seconds. A wrong result still fails at once.
      testTimeout: 20_000,
      server: {
        // Reanimated ships ESM with extensionless directory imports, which Node's
        // resolver rejects when the dep is externalised. Inlining lets Vite resolve it.
        deps: { inline: ['react-native-reanimated', 'react-native-worklets'] },
      },
      coverage: {
        provider: 'v8',
        thresholds: { lines: 70, functions: 70, branches: 70, statements: 70 },
        include: ['src/**/*.{ts,tsx}'],
        exclude: ['src/**/__tests__/**', 'src/vite-env.d.ts'],
      },
    },
  };
});
