/**
 * The app's real pack dependencies — the Expo and network adapters `packSync.ts`
 * takes as arguments. Screens call these; tests call `packSync.ts` with fakes.
 */
import { CryptoDigestAlgorithm, digestStringAsync } from 'expo-crypto';
import type { LessonPackContent, LessonPackManifest } from '@boro/schemas';
import { analytics } from '../analytics/analytics';
import { getPackBody, getUnitPackManifest } from '../api/client';
import { apiConfig } from '../api/config';
import { offlineDb } from './db/client';
import { sqlitePackStore, type StoredPackMeta } from './packStore';
import {
  openUnitPack,
  prunePacks,
  syncUnitPack,
  type PackDeps,
  type PackSyncResult,
} from './packSync';

/**
 * A pack is one request for a whole unit, so it gets longer than a screen read's
 * timeout: 60 s covers a few hundred kilobytes on a poor 2G link.
 */
const PACK_TIMEOUT_MS = 60_000;

function deps(): PackDeps {
  const cfg = { ...apiConfig(), timeoutMs: PACK_TIMEOUT_MS };
  return {
    store: sqlitePackStore(offlineDb),
    fetchManifest: (unitId) => getUnitPackManifest(cfg, unitId),
    fetchBody: (url) => getPackBody(cfg, url),
    sha256: async (text) =>
      (await digestStringAsync(CryptoDigestAlgorithm.SHA256, text)).toLowerCase(),
    now: () => Date.now(),
    emit: (name, props) => analytics.emit(name, props),
  };
}

export function downloadUnitPack(unitId: string): Promise<PackSyncResult> {
  return syncUnitPack(unitId, deps());
}

export function readUnitPack(unitId: string): Promise<LessonPackContent | null> {
  return openUnitPack(unitId, deps());
}

export function pruneIdlePacks(): Promise<string[]> {
  return prunePacks(deps());
}

/** The manifest alone: what the size-before-download step shows (`03 PA-6`). */
export function fetchPackManifest(unitId: string): Promise<LessonPackManifest> {
  return deps().fetchManifest(unitId);
}

/** Every pack on the device, without bodies: the unit banners' "available offline". */
export function listStoredPacks(): Promise<StoredPackMeta[]> {
  return deps().store.list();
}

/** `03 PA-6`: a pinned pack is never auto-pruned. */
export function setPackPinned(unitId: string, pinned: boolean): Promise<void> {
  return deps().store.setPinned(unitId, pinned);
}
