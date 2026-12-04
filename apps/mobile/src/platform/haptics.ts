/**
 * The haptics adapter. `packages/ui` takes a `play` function rather than importing
 * a device module (CLAUDE.md §3.3), and this is the implementation it gets.
 *
 * `04 §5.4` maps each moment to an Android effect. Single effects go through the
 * view's own haptic feedback (`performAndroidHapticsAsync`), which Android silences
 * when the learner has turned touch feedback off, as `04 §5.4` asks. A `pattern`
 * plays the iOS sequence through the vibrator. `CONFIRM` and `REJECT` arrive in
 * Android 11, so on Android 10 (the I7 floor) they fall back to the nearest older
 * effect (`24` P110).
 *
 * The in-app "Haptics" setting (`03 §14`, default on) switches all of it off. A
 * haptic is never load-bearing: a failure is silent.
 */
import { Platform } from 'react-native';
import * as Haptics from 'expo-haptics';
import { haptics, type HapticToken } from '@boro/tokens';
import type { PlayHaptic } from '@boro/ui';
import { androidApiLevel } from '../settings/device';

type IosHaptic = 'impactLight' | 'impactMedium' | 'impactHeavy' | 'selection' | NotificationName;
type NotificationName = 'notificationSuccess' | 'notificationWarning' | 'notificationError';

export type HapticStep =
  | { readonly kind: 'android'; readonly type: Haptics.AndroidHaptics; readonly atMs: number }
  | { readonly kind: 'impact'; readonly style: Haptics.ImpactFeedbackStyle; readonly atMs: number }
  | {
      readonly kind: 'notification';
      readonly type: Haptics.NotificationFeedbackType;
      readonly atMs: number;
    }
  | { readonly kind: 'selection'; readonly atMs: number };

/** Android 11: `CONFIRM` and `REJECT` exist from here on. */
const ANDROID_R = 30;

function iosStep(name: IosHaptic, atMs: number): HapticStep {
  switch (name) {
    case 'impactLight':
      return { kind: 'impact', style: Haptics.ImpactFeedbackStyle.Light, atMs };
    case 'impactMedium':
      return { kind: 'impact', style: Haptics.ImpactFeedbackStyle.Medium, atMs };
    case 'impactHeavy':
      return { kind: 'impact', style: Haptics.ImpactFeedbackStyle.Heavy, atMs };
    case 'selection':
      return { kind: 'selection', atMs };
    case 'notificationSuccess':
      return { kind: 'notification', type: Haptics.NotificationFeedbackType.Success, atMs };
    case 'notificationWarning':
      return { kind: 'notification', type: Haptics.NotificationFeedbackType.Warning, atMs };
    case 'notificationError':
      return { kind: 'notification', type: Haptics.NotificationFeedbackType.Error, atMs };
  }
}

/** The iOS sequence for a token: its effect, repeated or followed by `then`. */
function sequence(token: HapticToken): HapticStep[] {
  const spec = haptics[token];
  const gap = 'gapMs' in spec ? spec.gapMs : 0;
  const steps = [iosStep(spec.ios, 0)];
  // A repeat without a gap is one pulse per call (a countdown digit, `04 §5.3`).
  const repeat = 'repeat' in spec && gap > 0 ? spec.repeat : 1;
  for (let i = 1; i < repeat; i += 1) steps.push(iosStep(spec.ios, i * gap));
  if ('then' in spec) steps.push(iosStep(spec.then, gap));
  return steps;
}

/**
 * What a token plays on this platform. Pure, so the `04 §5.4` mapping is tested
 * without a device. `apiLevel` is Android's; null elsewhere.
 */
export function hapticSteps(token: HapticToken, os: string, apiLevel: number | null): HapticStep[] {
  if (os !== 'android') return sequence(token);
  const modern = apiLevel !== null && apiLevel >= ANDROID_R;
  const one = (type: Haptics.AndroidHaptics): HapticStep[] => [{ kind: 'android', type, atMs: 0 }];
  switch (haptics[token].android) {
    case 'EFFECT_TICK':
      return one(Haptics.AndroidHaptics.Clock_Tick);
    case 'EFFECT_DOUBLE_CLICK':
      // Before Android 11 the warning buzz is the nearest double pulse.
      return modern ? one(Haptics.AndroidHaptics.Reject) : sequence(token);
    case 'EFFECT_HEAVY_CLICK':
      return one(modern ? Haptics.AndroidHaptics.Confirm : Haptics.AndroidHaptics.Long_Press);
    case 'pattern':
      return sequence(token);
  }
}

/** On until the settings read says otherwise (`03 §14`: default on). */
let enabled = true;

/** Follows the learner's "Haptics" setting. */
export function setHapticsEnabled(on: boolean): void {
  enabled = on;
}

async function run(step: HapticStep): Promise<void> {
  switch (step.kind) {
    case 'android':
      return Haptics.performAndroidHapticsAsync(step.type);
    case 'impact':
      return Haptics.impactAsync(step.style);
    case 'notification':
      return Haptics.notificationAsync(step.type);
    case 'selection':
      return Haptics.selectionAsync();
  }
}

function fire(step: HapticStep): void {
  run(step).catch(() => {
    // Silence is the correct fallback: a haptic is never load-bearing for progress.
  });
}

const apiLevel = androidApiLevel(Platform.OS, Platform.Version);

export const playHaptic: PlayHaptic = (token) => {
  if (!enabled || Platform.OS === 'web') return;
  for (const step of hapticSteps(token, Platform.OS, apiLevel)) {
    if (step.atMs === 0) fire(step);
    else setTimeout(() => fire(step), step.atMs);
  }
};
