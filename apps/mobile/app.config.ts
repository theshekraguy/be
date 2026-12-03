import type { ExpoConfig } from 'expo/config';

/**
 * `app.config.ts`, not `app.json`, so nothing here is static that should not be —
 * and nothing secret goes in either. `05 §10`: only `EXPO_PUBLIC_`-prefixed values
 * are safe in an EAS build env, and none are needed yet.
 */
const config: ExpoConfig = {
  name: 'Boro Eilish',
  slug: 'boro-eilish',
  // The wordmark is Bangla; the slug stays Latin because stores and deep links do.
  version: '0.1.0',
  scheme: 'boroeilish',
  orientation: 'portrait',
  // `04 §3`: the app has both themes, so the OS decides and the provider follows.
  userInterfaceStyle: 'automatic',
  // `04 §4.1` bundles every font, and Bangla is not subset — so the JS bundle is
  // the only thing that should ever be downloaded at runtime.
  assetBundlePatterns: ['**/*'],
  // `04 §1.1` short mark: one hilsha silhouette in a circle. Both PNGs are rendered
  // from `packages/assets/brand/` (README there says how).
  icon: './assets/icon.png',
  android: {
    package: 'com.boroeilish.app',
    // Edge-to-edge is the default from SDK 54 on; there is no flag to set.
    // The foreground keeps the circle and fish inside the 66% safe zone, so no
    // launcher mask crops them; the background is the icon's navy (`meghna.700`).
    adaptiveIcon: { foregroundImage: './assets/adaptive-icon.png', backgroundColor: '#0B2E44' },
  },
  // Android only for v0.1 (`20 §5`). iOS config is deliberately absent rather than
  // half-written.
  // Playback only. Recording and a background service are a later speaking task;
  // the plugin would otherwise request a microphone and a foreground service.
  plugins: [
    'expo-router',
    'expo-font',
    'expo-sharing',
    [
      'expo-audio',
      { microphonePermission: false, recordAudioAndroid: false, enableBackgroundPlayback: false },
    ],
  ],
  experiments: { typedRoutes: true },
};

export default config;
