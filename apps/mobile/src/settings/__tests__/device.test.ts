import { describe, expect, it } from 'vitest';
import { LITE_MODE } from '@boro/tokens';
import type { UserSettings } from '@boro/schemas';
import {
  androidApiLevel,
  deviceInfo,
  hapticsChoice,
  liteChoice,
  soundEffectsChoice,
  themeChoice,
} from '../device';

const stored = {
  locale: 'bn',
  audioVariety: 'en-GB',
  numerals: 'latin',
  dataSaver: 'on',
  audioQuality: 'standard',
  liteMode: 'on',
  theme: 'dark',
  soundEffects: true,
  haptics: true,
  dailyGoal: 'regular',
} satisfies UserSettings;

describe('theme and lite defaults', () => {
  it('uses system and auto until a settings object exists', () => {
    expect(themeChoice(undefined)).toBe('system');
    expect(liteChoice(undefined)).toBe('auto');
    expect(themeChoice(stored)).toBe('dark');
    expect(liteChoice(stored)).toBe('on');
  });
});

describe('sound effects default', () => {
  it('is on until a settings object exists, then follows it', () => {
    expect(soundEffectsChoice(undefined)).toBe(true);
    expect(soundEffectsChoice(stored)).toBe(true);
    expect(soundEffectsChoice({ ...stored, soundEffects: false })).toBe(false);
  });
});

describe('haptics default', () => {
  it('is on until a settings object exists, then follows it', () => {
    expect(hapticsChoice(undefined)).toBe(true);
    expect(hapticsChoice(stored)).toBe(true);
    expect(hapticsChoice({ ...stored, haptics: false })).toBe(false);
  });
});

describe('androidApiLevel', () => {
  it('reads an Android number, and treats anything else as unreadable', () => {
    expect(androidApiLevel('android', 28)).toBe(28);
    expect(androidApiLevel('android', '29')).toBe(29);
    expect(androidApiLevel('android', 'nope')).toBeNull();
    expect(androidApiLevel('android', Number.NaN)).toBeNull();
    expect(androidApiLevel('ios', 17)).toBeNull();
  });
});

describe('deviceInfo', () => {
  it('passes the override through and fills unread inputs as not low-end', () => {
    const info = deviceInfo('auto', { androidApiLevel: null, reduceMotion: null });
    expect(info.userOverride).toBe('auto');
    expect(info.totalMemoryMB).toBe(LITE_MODE.minMemoryMB);
    expect(info.androidApiLevel).toBe(LITE_MODE.minAndroidApi);
    expect(info.isLowRamDevice).toBe(false);
    expect(info.reduceMotion).toBe(false);
    expect(info.recentAvgFps).toBe(0);

    expect(deviceInfo('off', { androidApiLevel: 28, reduceMotion: false }).androidApiLevel).toBe(
      28,
    );
    expect(deviceInfo('on', { androidApiLevel: 28, reduceMotion: true }).reduceMotion).toBe(true);
    expect(deviceInfo('on', { androidApiLevel: 28, reduceMotion: true }).userOverride).toBe('on');
  });
});
