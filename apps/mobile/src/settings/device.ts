/**
 * What this app can tell `detectLiteMode` today (`04 §7.3`).
 *
 * Readable: the Android API level (`Platform.Version`), and OS reduce-motion,
 * which the caller passes in from `AccessibilityInfo`. Memory, the low-RAM
 * flag and a frame rate need a device API this app does not have. Those count
 * as not low-end: memory sits on the threshold (not under it), the low-RAM
 * flag is false, and fps is `0`, which `detectLiteMode` treats as not measured.
 */
import type { UserSettings } from '@boro/schemas';
import { LITE_MODE } from '@boro/tokens';

export const DEFAULT_THEME = 'system' satisfies UserSettings['theme'];
export const DEFAULT_LITE = 'auto' satisfies UserSettings['liteMode'];
/** `03 §14`: sound effects default on. */
export const DEFAULT_SOUND_EFFECTS = true satisfies UserSettings['soundEffects'];
/** `03 §14`: haptics default on. */
export const DEFAULT_HAPTICS = true satisfies UserSettings['haptics'];

/** Until `GET /v1/me/settings` resolves, the app follows the phone. */
export function themeChoice(settings: UserSettings | undefined): UserSettings['theme'] {
  return settings?.theme ?? DEFAULT_THEME;
}

/** Until the read resolves, lite mode stays on auto. */
export function liteChoice(settings: UserSettings | undefined): UserSettings['liteMode'] {
  return settings?.liteMode ?? DEFAULT_LITE;
}

/** Until the read resolves, sound effects follow the default. */
export function soundEffectsChoice(settings: UserSettings | undefined): boolean {
  return settings?.soundEffects ?? DEFAULT_SOUND_EFFECTS;
}

/** Until the read resolves, haptics follow the default. */
export function hapticsChoice(settings: UserSettings | undefined): boolean {
  return settings?.haptics ?? DEFAULT_HAPTICS;
}

export interface ReadableDevice {
  /** Null when this process is not Android, or the version is not a number. */
  readonly androidApiLevel: number | null;
  /** Null when the OS has not answered yet. That counts as not reduced. */
  readonly reduceMotion: boolean | null;
}

/**
 * Android's `Platform.Version` is the API level. Other platforms, and a version
 * that does not parse, are null — `deviceInfo` then uses the threshold, which
 * is not low-end.
 */
export function androidApiLevel(os: string, version: number | string): number | null {
  if (os !== 'android') return null;
  const parsed = typeof version === 'number' ? version : Number.parseInt(version, 10);
  if (!Number.isFinite(parsed)) return null;
  return parsed;
}

/** The `DeviceInfo` shape `detectLiteMode` takes. Structurally that type. */
export interface LiteDeviceInfo {
  readonly totalMemoryMB: number;
  readonly androidApiLevel: number;
  readonly isLowRamDevice: boolean;
  readonly reduceMotion: boolean;
  readonly recentAvgFps: number;
  readonly userOverride: UserSettings['liteMode'];
}

export function deviceInfo(
  userOverride: UserSettings['liteMode'],
  device: ReadableDevice,
): LiteDeviceInfo {
  return {
    totalMemoryMB: LITE_MODE.minMemoryMB,
    androidApiLevel: device.androidApiLevel ?? LITE_MODE.minAndroidApi,
    isLowRamDevice: false,
    reduceMotion: device.reduceMotion === true,
    recentAvgFps: 0,
    userOverride,
  };
}
