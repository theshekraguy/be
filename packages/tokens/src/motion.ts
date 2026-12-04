/**
 * Motion — `04 §5`. Springs for anything the finger touched; durations for anything
 * the system initiated. Every animation must be interruptible and must honour
 * reduced-motion and `lite` mode.
 *
 * These objects are passed straight to Reanimated's `withSpring`.
 */
export const spring = {
  /** Default for taps, toggles, chips, card press. Snappy, no visible overshoot. */
  snap: { damping: 26, stiffness: 420, mass: 1, overshootClamping: false },
  /** Sheets, modals, drawers. Settles with a hint of weight. */
  sheet: { damping: 30, stiffness: 260, mass: 1.1 },
  /** Celebration pops (XP burst, badge reveal). Deliberate overshoot. */
  pop: { damping: 12, stiffness: 320, mass: 0.9 },
  /** Large layout moves, tree growth, forest pan. Slow and smooth. */
  flow: { damping: 34, stiffness: 150, mass: 1.3 },
  /** Gesture-driven follow (drag, scroll-linked). Critically damped. */
  track: { damping: 50, stiffness: 600, mass: 1, overshootClamping: true },
} as const;
export type SpringToken = keyof typeof spring;

export const duration = {
  instant: 90,
  fast: 160,
  base: 240,
  slow: 400,
  /** Forest sway loop period. */
  ambient: 2400,
  /**
   * How long a toast stays before it dismisses itself (`04 §6` Toast).
   * The steps above are animation lengths — `slow` is 400 ms, too short to
   * read a title — and `ambient` is a loop period. Four seconds is long
   * enough for "Achievement unlocked" plus a Bangla title, then it gets out
   * of the way. A tap dismisses it sooner.
   */
  toastDismiss: 4000,
  /** The longest a celebration may hold the screen (`04 §2` rule 6: ≤ 1.2 s). */
  celebrate: 1200,
} as const;
export type DurationToken = keyof typeof duration;

export const easing = {
  standard: 'cubic-bezier(0.32, 0.72, 0, 1)',
  decelerate: 'cubic-bezier(0.16, 1, 0.3, 1)',
  accelerate: 'cubic-bezier(0.7, 0, 0.84, 0)',
} as const;

/** Signature moment timings that more than one component has to agree on (`04 §5.3`). */
export const moment = {
  xpCountUpMs: 420,
  /** The daily payoff for a 45-day commitment. Budget real craft here. */
  treeGrowthMs: 1100,
  treeLeafStaggerMs: 80,
  streakGlowInMs: 240,
  streakGlowOutMs: 600,
  checkIconDrawMs: 160,
  /**
   * Answer correct: a small gold burst off the chip (`04 §5.3`) — this many
   * particles, travelling this far (px) over this long, each this size.
   * Skipped in lite and reduced motion.
   */
  burstParticles: 3,
  burstDistancePx: 18,
  burstMs: 420,
  burstDotPx: 6,
  /** Wrong answer: a single horizontal settle, NOT a shake. A shake reads as scolding. */
  wrongSettlePx: 6,
  rankTransformMs: 700,
  /** Above this, show Chingri doing something useless and funny — never a spinner. */
  loadingMascotAfterMs: 800,
  /**
   * A sheet that opens by itself after a wrong answer waits this long, so the wrong
   * sound and the settle land first and the page turn follows instead of stacking.
   */
  explainAutoOpenDelayMs: 600,
  maxCelebrationMs: 1200,
} as const;

/**
 * Entrances — how a card, tile or number arrives (`04 §2` zones: gentle on the
 * Dashboard, a deliberate pop in a celebration). Off with reduced motion and lite.
 */
export const entrance = {
  /** A celebration element pops from this scale to 1 with `spring.pop`. */
  popFromScale: 0.6,
  /** A dashboard card rises this far (px) as it fades in. */
  riseDistance: 12,
  /** Gap between siblings in a staggered entrance. */
  staggerMs: 80,
  /** A celebration's beats: title, then the XP count, then the tiles, then the tree. */
  celebrationBeatMs: 140,
} as const;

/**
 * `04 §5.4`. On Android, `pattern` means the iOS sequence played through the
 * vibrator; a repeat or a `then` waits `gapMs` between pulses (`24` P110).
 */
export const haptics = {
  correct: { ios: 'impactLight', android: 'EFFECT_TICK' },
  wrong: { ios: 'notificationWarning', android: 'EFFECT_DOUBLE_CLICK' },
  lessonComplete: { ios: 'notificationSuccess', android: 'EFFECT_HEAVY_CLICK' },
  streakMilestone: { ios: 'notificationSuccess', android: 'pattern', repeat: 2, gapMs: 120 },
  treeStageUp: { ios: 'impactMedium', android: 'pattern', then: 'impactHeavy', gapMs: 120 },
  countdownDigit: { ios: 'impactLight', android: 'EFFECT_TICK', repeat: 3 },
  overtake: { ios: 'selection', android: 'EFFECT_TICK' },
  raceWon: { ios: 'notificationSuccess', android: 'pattern', repeat: 2, gapMs: 120 },
  buttonPress: { ios: 'selection', android: 'EFFECT_TICK' },
  error: { ios: 'notificationError', android: 'EFFECT_DOUBLE_CLICK' },
} as const;
export type HapticToken = keyof typeof haptics;
