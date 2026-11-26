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

import { captureShareCardPng, isShareCancelled, shareCapturedPng } from '../capture';

beforeEach(() => {
  captureRef.mockReset();
  isAvailableAsync.mockReset();
  shareAsync.mockReset();
});

describe('captureShareCardPng', () => {
  it('captures at the feed size', async () => {
    const view = {} as never;
    captureRef.mockResolvedValueOnce('file:///tmp/card.png');
    await expect(captureShareCardPng({ current: view })).resolves.toBe('file:///tmp/card.png');
    expect(captureRef).toHaveBeenCalledWith(view, {
      format: 'png',
      quality: 1,
      width: 1080,
      height: 1350,
      result: 'tmpfile',
    });
  });

  it('refuses a null ref', async () => {
    await expect(captureShareCardPng({ current: null })).rejects.toThrow('nothing to capture');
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
