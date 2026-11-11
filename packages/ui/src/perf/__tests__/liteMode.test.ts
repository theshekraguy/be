import { describe, expect, it } from 'vitest';
import { LITE_MODE } from '@boro/tokens';
import { detectLiteMode, type DeviceInfo } from '../liteMode.js';

const CAPABLE: DeviceInfo = {
  totalMemoryMB: 6144,
  androidApiLevel: 34,
  isLowRamDevice: false,
  reduceMotion: false,
  recentAvgFps: 60,
  userOverride: 'auto',
};

describe('detectLiteMode (04 §7.3)', () => {
  it('leaves a capable device alone', () => {
    expect(detectLiteMode(CAPABLE)).toBe(false);
  });

  it('honours an explicit choice over every signal', () => {
    expect(detectLiteMode({ ...CAPABLE, userOverride: 'on' })).toBe(true);
    expect(
      detectLiteMode({
        ...CAPABLE,
        totalMemoryMB: 1024,
        isLowRamDevice: true,
        userOverride: 'off',
      }),
    ).toBe(false);
  });

  it('turns on below the memory, API and fps thresholds', () => {
    expect(detectLiteMode({ ...CAPABLE, totalMemoryMB: LITE_MODE.minMemoryMB - 1 })).toBe(true);
    expect(detectLiteMode({ ...CAPABLE, androidApiLevel: LITE_MODE.minAndroidApi - 1 })).toBe(true);
    expect(detectLiteMode({ ...CAPABLE, recentAvgFps: LITE_MODE.minAvgFps - 1 })).toBe(true);
  });

  it('leaves the floor device itself out of lite mode', () => {
    // I7's floor is Android 10 (API 29) at 2 GB. The API check must not catch 29
    // itself, or the target device is permanently degraded.
    expect(detectLiteMode({ ...CAPABLE, androidApiLevel: LITE_MODE.minAndroidApi })).toBe(false);
    expect(detectLiteMode({ ...CAPABLE, totalMemoryMB: LITE_MODE.minMemoryMB })).toBe(false);
    expect(detectLiteMode({ ...CAPABLE, recentAvgFps: LITE_MODE.minAvgFps })).toBe(false);
  });

  it('does not read an unmeasured frame rate as a slow device', () => {
    // `0` is the value before the first frame is measured. Treating it as slow put
    // every cold start into lite mode, which is the opposite of the intent.
    expect(detectLiteMode({ ...CAPABLE, recentAvgFps: 0 })).toBe(false);
  });

  it('follows reduced motion and the low-RAM flag', () => {
    expect(detectLiteMode({ ...CAPABLE, reduceMotion: true })).toBe(true);
    expect(detectLiteMode({ ...CAPABLE, isLowRamDevice: true })).toBe(true);
  });
});
