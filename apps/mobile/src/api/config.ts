import Constants from 'expo-constants';
import { randomUUID } from 'expo-crypto';
import { authTransport, type ApiConfig } from './client';
import { createSessionManager } from '../auth/session';
import { secureStore } from '../platform/secureStore';

/**
 * Where the app points. `EXPO_PUBLIC_` is the only prefix that may reach an EAS
 * build env, and only for values that are genuinely public (`05 §10`). A base URL is.
 */
function baseUrl(): string {
  const extra = Constants.expoConfig?.extra ?? {};
  return (
    process.env['EXPO_PUBLIC_API_URL'] ??
    (typeof extra['apiUrl'] === 'string' ? extra['apiUrl'] : 'http://10.0.2.2:3000')
  );
}

/**
 * One session per process: every screen must share the same in-flight refresh, or
 * two of them rotate the same refresh token and the server revokes the family.
 */
const session = createSessionManager({
  store: secureStore,
  transport: authTransport(baseUrl()),
  now: () => Date.now(),
  newInstallId: () => randomUUID(),
});

export function apiConfig(): ApiConfig {
  return { baseUrl: baseUrl(), auth: session };
}

/**
 * The lesson the T-008 fixture seeds (`packages/db/src/seed/mvp.ts`). Hardcoded on
 * purpose: there is no path screen yet to choose a lesson from, and a fixture id in
 * one named constant is easier to delete at T-036 than one buried in a screen.
 */
export const SEED_LESSON_ID = '01932000-0000-7000-8000-000000000003';
