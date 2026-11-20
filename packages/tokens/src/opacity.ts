/** A dimmed control, still legible. WCAG 1.4.3 does not require disabled controls to meet contrast. */
export const opacity = {
  disabled: 0.5,
  /**
   * Sheet / modal scrim. Dims the page without hiding that it is still there.
   * Used as a multiplier on `bg/immersive`, not as a free-form rgba.
   */
  scrim: 0.55,
} as const;
