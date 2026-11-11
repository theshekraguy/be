/**
 * Performance thresholds — `04 §7`. Numbers, so they belong in a token rather than
 * inline in a feature (R5).
 */

/** `04 §7.3`: the auto-detection thresholds for `lite` mode. */
export const LITE_MODE = {
  /** Below this, blur and parallax cost more than they are worth. */
  minMemoryMB: 3072,
  /** Android 10 = API 29, the floor device (I7). */
  minAndroidApi: 29,
  /** A device that cannot hold 48 fps will not hold 60 (`04 §7.1`). */
  minAvgFps: 48,
} as const;

/** `04 §7.1`, the floor device. Asserted by the CI performance gate (`11 §8.4`). */
export const PERF_BUDGET = {
  coldStartMs: 3500,
  warmStartMs: 1200,
  timeToFirstExerciseMs: 700,
  targetFps: 60,
  maxDroppedFrameRatio: 0.01,
  lessonBundleKb: 420,
  lessonMemoryMb: 280,
  forestDrawCalls: 350,
  raceDrawCalls: 200,
  frameBudgetMs: 16,
  apkSizeMb: 45,
  lessonAudioMb: 1.2,
} as const;
