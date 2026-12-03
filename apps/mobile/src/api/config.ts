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

/** This install's stable id — the `deviceInstallId` on every outbox entry (`05 §8.2`). */
export function installId(): Promise<string> {
  return session.installId();
}

/**
 * After `POST /v1/me/delete`. Drops the stored session and the signed-out flag
 * so the next call starts a fresh guest on this install.
 */
export function forgetAccount(): Promise<void> {
  return session.forgetAccount();
}
