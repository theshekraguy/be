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

export async function captureShareCardPng(ref: RefObject<unknown>): Promise<string> {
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
