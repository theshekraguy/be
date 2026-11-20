import type { KeyValueStore } from '../auth/session';

/**
 * Web build only — Metro picks this file over `secureStore.ts` for `expo start --web`.
 * `expo-secure-store` has no web implementation, so without this the guest sign-in
 * throws before any request leaves and every screen is an error card.
 *
 * Web is not a shipped platform (CLAUDE.md §6: Android only). This exists so the
 * supervisor can screenshot screens in a browser during design QA (`04 §6.6`–§6.12),
 * and it refuses to run outside development: localStorage is not a secret store.
 */
function guard(): Storage {
  if (!__DEV__) throw new Error('web storage is a development-only adapter');
  return globalThis.localStorage;
}

export const secureStore: KeyValueStore = {
  get: async (key) => guard().getItem(key),
  set: async (key, value) => {
    guard().setItem(key, value);
  },
  delete: async (key) => {
    guard().removeItem(key);
  },
};
