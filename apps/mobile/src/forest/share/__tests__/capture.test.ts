import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { captureRef, isAvailableAsync, shareAsync } = vi.hoisted(() => ({
  captureRef: vi.fn(),
  isAvailableAsync: vi.fn(),
  shareAsync: vi.fn(),
}));

vi.mock('react-native-view-shot', () => ({
  captureRef,
}));

vi.mock('expo-sharing', () => ({
  isAvailableAsync,
  shareAsync,
}));

import {
  captureShareCardPng,
  isShareCancelled,
  shareCapturedPng,
  shareCardFileName,
} from '../capture';

beforeEach(() => {
  captureRef.mockReset();
  isAvailableAsync.mockReset();
  shareAsync.mockReset();
});

describe('captureShareCardPng', () => {
  it('captures at the feed size, under the app’s own file name', async () => {
    const view = {} as never;
    captureRef.mockResolvedValueOnce('file:///tmp/card.png');
    await expect(
      captureShareCardPng({ current: view }, new Date(2026, 11, 5, 9, 30)),
    ).resolves.toBe('file:///tmp/card.png');
    expect(captureRef).toHaveBeenCalledWith(view, {
      format: 'png',
      quality: 1,
      width: 1080,
      height: 1350,
      result: 'tmpfile',
      fileName: 'boro-eilish-forest-2026-12-05-',
    });
  });

  it('refuses a null ref', async () => {
    await expect(captureShareCardPng({ current: null })).rejects.toThrow('nothing to capture');
  });
});

describe('shareCardFileName', () => {
  it('starts with boro-eilish and the local date, never React Native', () => {
    const name = shareCardFileName(new Date(2027, 0, 9, 23, 59));
    expect(name).toBe('boro-eilish-forest-2027-01-09-');
    expect(name.toLowerCase()).not.toContain('react');
    // view-shot needs at least three characters (Android `File.createTempFile`).
    expect(name.length).toBeGreaterThanOrEqual(3);
  });
});

describe('shareCapturedPng', () => {
  it('shares a PNG when the sheet is available', async () => {
    isAvailableAsync.mockResolvedValueOnce(true);
    shareAsync.mockResolvedValueOnce(undefined);
    await expect(shareCapturedPng('file:///tmp/card.png')).resolves.toBe('shared');
    expect(shareAsync).toHaveBeenCalledWith('file:///tmp/card.png', {
      mimeType: 'image/png',
      UTI: 'public.png',
    });
  });

  it('treats a cancel as cancelled, not a throw', async () => {
    isAvailableAsync.mockResolvedValueOnce(true);
    shareAsync.mockRejectedValueOnce(new Error('User cancelled share'));
    await expect(shareCapturedPng('file:///tmp/card.png')).resolves.toBe('cancelled');
  });

  it('throws when sharing is unavailable', async () => {
    isAvailableAsync.mockResolvedValueOnce(false);
    await expect(shareCapturedPng('file:///tmp/card.png')).rejects.toThrow('unavailable');
  });
});

describe('isShareCancelled', () => {
  it('recognises cancel-shaped errors', () => {
    expect(isShareCancelled(new Error('User cancelled'))).toBe(true);
    expect(isShareCancelled({ code: 'ERR_SHARED_CANCELLED' })).toBe(true);
    expect(isShareCancelled(new Error('disk full'))).toBe(false);
    expect(isShareCancelled(null)).toBe(false);
  });
});

describe('the captured card', () => {
  // view-shot paints every Android TextureView (a Skia canvas) over the captured view,
  // so a canvas behind the card's text hid it in the shared PNG (P157). The card's
  // own view draws the gradient; only the silhouette band holds a canvas.
  it('keeps every Skia canvas out from behind its text', () => {
    const source = readFileSync(
      join(dirname(fileURLToPath(import.meta.url)), '../ShareCardView.tsx'),
      'utf8',
    );
    expect(source).not.toContain('@shopify/react-native-skia');
    expect(source).toContain('backgroundImage: SHARE_CARD_GRADIENT');
  });
});
