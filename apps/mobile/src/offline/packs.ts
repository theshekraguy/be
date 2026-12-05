/**
 * The app's real pack dependencies — the Expo and network adapters `packSync.ts`
 * takes as arguments. Screens call these; tests call `packSync.ts` with fakes.
 */
import { CryptoDigestAlgorithm, digestStringAsync } from 'expo-crypto';
import type { Entitlements, LessonPackContent, LessonPackManifest } from '@boro/schemas';
import { analytics } from '../analytics/analytics';
import { getEntitlements, getPackBody, getUnitPackManifest } from '../api/client';
import { apiConfig } from '../api/config';
import { offlineDb } from './db/client';
import { sqlitePackStore, type StoredPackMeta } from './packStore';
import {
  openUnitPack,
  prunePacks,
  removePack,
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

/** The learner's "remove download" (P109). */
export function removeUnitPack(unitId: string): Promise<void> {
  return removePack(unitId, deps());
}

/** The manifest alone: what the size-before-download step shows (`03 PA-6`). */
export function fetchPackManifest(unitId: string): Promise<LessonPackManifest> {
  return deps().fetchManifest(unitId);
}

/**
 * What the learner's plan includes (`08 §6`): whether the download sheet offers the
 * download or explains Super (AQ32). Read fresh each time the sheet opens — `08 §6`
 * rule 1, "always re-check before a metered action".
 */
export function fetchEntitlements(): Promise<Entitlements> {
  return getEntitlements(apiConfig());
}

/** Every pack on the device, without bodies: the unit banners' "available offline". */
export function listStoredPacks(): Promise<StoredPackMeta[]> {
  return deps().store.list();
}

/**
 * The downloaded pack that holds this lesson, or null (I2). Opening a pack counts as
 * using it, so a unit being played offline is not pruned as idle (P97).
 */
export async function findPackForLesson(lessonId: string): Promise<LessonPackContent | null> {
  const d = deps();
  for (const meta of await d.store.list()) {
    const pack = await openUnitPack(meta.unitId, d);
    if (pack?.lessons.some((l) => l.lessonId === lessonId) === true) return pack;
  }
  return null;
}
