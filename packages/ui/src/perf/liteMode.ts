/**
 * `lite` mode detection — `04 §7.3`.
 *
 * The thresholds live in `@boro/tokens` (R5: no magic numbers in features). The doc
 * prints this function with its numbers inline; they are the same numbers, sourced
 * from the token so the admin copy, the settings screen and this check cannot drift.
 */
import { LITE_MODE } from '@boro/tokens';

export interface DeviceInfo {
  readonly totalMemoryMB: number;
  readonly androidApiLevel: number;
  readonly isLowRamDevice: boolean;
  readonly reduceMotion: boolean;
  /** Rolling average over recent frames. `0` before any frame has been measured. */
  readonly recentAvgFps: number;
  readonly userOverride: 'auto' | 'on' | 'off';
}

export function detectLiteMode(d: DeviceInfo): boolean {
  if (d.userOverride !== 'auto') return d.userOverride === 'on';
  return (
    d.totalMemoryMB < LITE_MODE.minMemoryMB ||
    d.androidApiLevel < LITE_MODE.minAndroidApi ||
    d.isLowRamDevice ||
    d.reduceMotion ||
    // `0` means "not measured yet" — a fresh launch must not read as a slow device.
    (d.recentAvgFps > 0 && d.recentAvgFps < LITE_MODE.minAvgFps)
  );
}
