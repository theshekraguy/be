import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

/**
 * `expo-haptics` is a device module, so it is stood in for here: what is checked is
 * the `04 §5.4` mapping, the Android 10 fallbacks, the gaps, and the setting.
 */
const fake = vi.hoisted(() => ({
  performAndroidHapticsAsync: vi.fn(() => Promise.resolve()),
  impactAsync: vi.fn(() => Promise.resolve()),
  notificationAsync: vi.fn(() => Promise.resolve()),
  selectionAsync: vi.fn(() => Promise.resolve()),
}));
vi.mock('expo-haptics', () => ({
  ...fake,
  AndroidHaptics: {
    Clock_Tick: 'clock-tick',
    Confirm: 'confirm',
    Reject: 'reject',
    Long_Press: 'long-press',
  },
  ImpactFeedbackStyle: { Light: 'light', Medium: 'medium', Heavy: 'heavy' },
  NotificationFeedbackType: { Success: 'success', Warning: 'warning', Error: 'error' },
}));
vi.mock('react-native', () => ({ Platform: { OS: 'android', Version: 29 } }));

import { hapticSteps, playHaptic, setHapticsEnabled } from '../haptics';

const kinds = (steps: ReturnType<typeof hapticSteps>) =>
  steps.map((s) =>
    s.kind === 'android'
      ? `android:${s.type}@${s.atMs}`
      : s.kind === 'impact'
        ? `impact:${s.style}@${s.atMs}`
        : s.kind === 'notification'
          ? `notification:${s.type}@${s.atMs}`
          : `selection@${s.atMs}`,
  );

describe('hapticSteps on Android (04 §5.4)', () => {
  it('ticks for a correct answer, a button press and an overtake', () => {
    for (const token of ['correct', 'buttonPress', 'overtake', 'countdownDigit'] as const) {
      expect(kinds(hapticSteps(token, 'android', 34))).toEqual(['android:clock-tick@0']);
    }
  });

  it('rejects a wrong answer from Android 11, and buzzes a warning on Android 10', () => {
    expect(kinds(hapticSteps('wrong', 'android', 30))).toEqual(['android:reject@0']);
    expect(kinds(hapticSteps('wrong', 'android', 29))).toEqual(['notification:warning@0']);
    expect(kinds(hapticSteps('error', 'android', 29))).toEqual(['notification:error@0']);
  });

  it('confirms a finished lesson from Android 11, and long-presses on Android 10', () => {
    expect(kinds(hapticSteps('lessonComplete', 'android', 33))).toEqual(['android:confirm@0']);
    expect(kinds(hapticSteps('lessonComplete', 'android', 29))).toEqual(['android:long-press@0']);
  });

  it('plays a pattern as its sequence, with the token gap between pulses', () => {
    expect(kinds(hapticSteps('treeStageUp', 'android', 34))).toEqual([
      'impact:medium@0',
      'impact:heavy@120',
    ]);
    expect(kinds(hapticSteps('streakMilestone', 'android', 34))).toEqual([
      'notification:success@0',
      'notification:success@120',
    ]);
  });
});

describe('hapticSteps elsewhere', () => {
  it('plays the iOS effect', () => {
    expect(kinds(hapticSteps('buttonPress', 'ios', null))).toEqual(['selection@0']);
    expect(kinds(hapticSteps('correct', 'ios', null))).toEqual(['impact:light@0']);
  });
});

describe('playHaptic', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.clearAllMocks();
    setHapticsEnabled(true);
  });
  afterEach(() => vi.useRealTimers());

  it('plays now, and plays a later pulse after its gap', () => {
    playHaptic('treeStageUp');
    expect(fake.impactAsync).toHaveBeenCalledTimes(1);
    vi.advanceTimersByTime(120);
    expect(fake.impactAsync).toHaveBeenLastCalledWith('heavy');
  });

  it('uses the Android 10 fallback on this Android 10 device', () => {
    playHaptic('wrong');
    expect(fake.notificationAsync).toHaveBeenCalledWith('warning');
    expect(fake.performAndroidHapticsAsync).not.toHaveBeenCalled();
  });

  it('does nothing when the learner turned haptics off', () => {
    setHapticsEnabled(false);
    playHaptic('correct');
    vi.advanceTimersByTime(1_000);
    expect(fake.performAndroidHapticsAsync).not.toHaveBeenCalled();
  });

  it('stays silent when the device refuses', async () => {
    fake.performAndroidHapticsAsync.mockReturnValueOnce(Promise.reject(new Error('no vibrator')));
    expect(() => playHaptic('correct')).not.toThrow();
    await Promise.resolve();
  });
});
