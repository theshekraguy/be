/**
 * Capture the off-screen share card and hand the PNG to the OS share sheet.
 *
 * The card is laid out at `SHARE_CARD.logicalWidth` × `logicalHeight`; this
 * helper asks view-shot for `width` × `height` (1080×1350) so the PNG matches
 * the feed size. `expo-sharing` is required because RN `Share` cannot attach an
 * image file on Android (P78).
 *
 * No runtime `react-native` import — this module is unit-tested in Node.
 */
import { SHARE_CARD } from '@boro/tokens';
import type { RefObject } from 'react';
import * as Sharing from 'expo-sharing';
import { captureRef } from 'react-native-view-shot';

export type ShareOutcome = 'shared' | 'cancelled';

/**
 * The PNG's name, as the receiving app shows it: `boro-eilish-forest-<local date>-`.
 * view-shot's default prefix is `ReactNative-snapshot-image` (founder's phone pass,
 * 2026-12-05, P157); Android's `File.createTempFile` appends its own digits and the
 * `.png`, which keeps two shares on one day apart.
 */
export function shareCardFileName(now: Date): string {
  const yyyy = String(now.getFullYear());
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `boro-eilish-forest-${yyyy}-${mm}-${dd}-`;
}

export async function captureShareCardPng(
  ref: RefObject<unknown>,
  now: Date = new Date(),
): Promise<string> {
  const node = ref.current;
  if (node === null || node === undefined) {
    throw new Error('share-card: nothing to capture');
  }
  return captureRef(node as never, {
    format: 'png',
    quality: 1,
    width: SHARE_CARD.width,
    height: SHARE_CARD.height,
    result: 'tmpfile',
    fileName: shareCardFileName(now),
  });
}

/**
 * Opens the system share sheet. A learner dismissal is `cancelled`, not a failure.
 */
export async function shareCapturedPng(uri: string): Promise<ShareOutcome> {
  const available = await Sharing.isAvailableAsync();
  if (!available) {
    throw new Error('share-card: sharing unavailable');
  }
  try {
    await Sharing.shareAsync(uri, {
      mimeType: 'image/png',
      UTI: 'public.png',
    });
    return 'shared';
  } catch (error) {
    if (isShareCancelled(error)) return 'cancelled';
    throw error;
  }
}

/** Cancel / dismiss shapes vary by OS; never treat a dismissal as a hard error. */
export function isShareCancelled(error: unknown): boolean {
  if (error === null || typeof error !== 'object') return false;
  const message =
    'message' in error && typeof error.message === 'string' ? error.message.toLowerCase() : '';
  if (message.includes('cancel') || message.includes('dismiss')) return true;
  if ('code' in error && error.code === 'ERR_SHARED_CANCELLED') return true;
  return false;
}
