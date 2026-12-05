/**
 * Who may download a unit for offline play — founder decision AQ32 (2026-12-05),
 * `08 §6` `offline_packs`, I8. Offline download is a Super feature. The app only
 * READS the server's entitlements to choose what the sheet says; the server refuses
 * the pack body itself (`ENTITLEMENT_REQUIRED`), so a stale or edited answer here
 * grants nothing.
 *
 * A pack already on the phone is not gated: it keeps working offline whatever the
 * learner's plan (`24 §5` P143).
 */
import { offlineDownloadAllowed } from '@boro/learning-engine';
import type { Entitlements } from '@boro/schemas';
import { isNetworkFailure } from '../net/connectivity';
import { ApiError } from '../api/errors';

export type DownloadGate =
  /** The learner's plan includes offline download: show the size and download. */
  | 'allowed'
  /** It does not: explain that offline is part of Super (P144). */
  | 'super_only'
  /** Entitlements not known (loading, or unreachable): ask the server by trying. */
  | 'unknown';

export function downloadGate(entitlements: Entitlements | undefined): DownloadGate {
  if (entitlements === undefined) return 'unknown';
  return offlineDownloadAllowed(entitlements.features.offlinePacks) ? 'allowed' : 'super_only';
}

export type DownloadFailureKey = 'offline.failed' | 'offline.unavailable' | 'offline.superOnlyBody';

/**
 * What the sheet says when the manifest or the download failed. A dropped connection
 * is worth retrying; a server that says the plan lacks the feature (the entitlements
 * were stale) gets the Super explanation; anything else is a unit with nothing to
 * pack, and telling that learner to check their internet would be a lie (P102).
 */
export function downloadFailureKey(error: unknown): DownloadFailureKey {
  if (isNetworkFailure(error)) return 'offline.failed';
  if (error instanceof ApiError && error.code === 'ENTITLEMENT_REQUIRED') {
    return 'offline.superOnlyBody';
  }
  return 'offline.unavailable';
}
