/** A dimmed control, still legible. WCAG 1.4.3 does not require disabled controls to meet contrast. */
export const opacity = {
  disabled: 0.5,
  /**
   * Sheet / modal scrim. Dims the page without hiding that it is still there.
   * Used as a multiplier on `bg/immersive`, not as a free-form rgba.
   */
  scrim: 0.55,
  /**
   * The lesson progress bar's sheen band (`04 §6.9`): `bg/surface` over the fill.
   * Lower in dark theme, where the surface is dark and a strong band reads as a stripe.
   */
  sheenLight: 0.35,
  sheenDark: 0.18,
  /** The gold glow behind a celebration's number (`04 §5.3`): warmth, not a spotlight. */
  celebrationGlow: 0.22,
  /** The light falling on the tree in a celebration. */
  celebrationShaft: 0.3,
  /** A brand mark drawn behind content (the hilsa on the home hero): felt, not read. */
  decorativeMark: 0.16,
} as const;
