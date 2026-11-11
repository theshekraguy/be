import Constants from 'expo-constants';
import type { ApiConfig } from './client';

/**
 * Where the app points, and as whom.
 *
 * `EXPO_PUBLIC_` is the only prefix that may reach an EAS build env, and only for
 * values that are genuinely public (`05 §10`). A base URL is; the dev learner id is
 * a development fixture and is replaced by the real token in T-019.
 */
export function apiConfig(): ApiConfig {
  const extra = Constants.expoConfig?.extra ?? {};
  return {
    baseUrl:
      process.env['EXPO_PUBLIC_API_URL'] ??
      (typeof extra['apiUrl'] === 'string' ? extra['apiUrl'] : 'http://10.0.2.2:3000'),
    devLearnerId:
      process.env['EXPO_PUBLIC_DEV_LEARNER_ID'] ?? '01932000-0000-7000-8000-00000000000d',
  };
}

/**
 * The lesson the T-008 fixture seeds (`packages/db/src/seed/mvp.ts`). Hardcoded on
 * purpose: there is no path screen yet to choose a lesson from, and a fixture id in
 * one named constant is easier to delete at T-036 than one buried in a screen.
 */
export const SEED_LESSON_ID = '01932000-0000-7000-8000-000000000003';
