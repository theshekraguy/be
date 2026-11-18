import * as SecureStore from 'expo-secure-store';
import type { KeyValueStore } from '../auth/session';

/**
 * `05 §7.2`: tokens live in the platform keystore (EncryptedSharedPreferences on
 * Android), never in AsyncStorage, which is plain files any root or backup can read.
 */
export const secureStore: KeyValueStore = {
  get: (key) => SecureStore.getItemAsync(key),
  set: (key, value) => SecureStore.setItemAsync(key, value),
  delete: (key) => SecureStore.deleteItemAsync(key),
};
