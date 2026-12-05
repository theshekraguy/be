/** Space, radii, elevation, breakpoints — `04 §6`. */

/** 8 pt grid with 4 pt half-steps. Index into this; never write a raw number. */
export const space = [0, 2, 4, 8, 12, 16, 20, 24, 32, 40, 48, 64, 80, 96] as const;
export type SpaceStep = (typeof space)[number];

export const layout = {
  /** Screen gutter. */
  gutterMobile: 16,
  gutterTablet: 24,
  /** Web content column, auto-centred. */
  contentMaxWidth: 680,
  /** Vertical rhythm between sections. */
  sectionGap: 24,
  /** Inside a card. */
  cardPadding: 16,
  /** Between related items. */
  itemGap: 8,
  /** Minimum touch target. */
  minTouchTarget: 44,
  /**
   * A typed gap inside a sentence (`fill_blank`, `word_form`). Fixed, so a keystroke
   * never widens the gap and re-wraps the sentence; a longer word scrolls inside it.
   * Fits about fourteen Latin letters at `body-l`. `24 §5` P112.
   */
  typedGapWidth: 160,
  /**
   * The Notebook editor's writing area before anything is typed: about seven lines of
   * `body-l` Bangla, so the field reads as a page to write on, not a one-line box. It
   * grows with the text. `24 §5` P125.
   */
  noteEditorMinHeight: 200,
  /**
   * The admin's content column (`apps/admin`). A desktop tool with tables and a
   * long word form, so it is wider than the learner web column above; at 1280 px the
   * audit table fits without scrolling sideways. `24 §5` P164.
   */
  adminMaxWidth: 1200,
  /** An admin multi-line field before anything is typed: about three lines of `body-l`. */
  adminTextAreaMinHeight: 96,
} as const;

/** Continuous curvature. Never mix more than two radii on one card. */
export const radius = { xs: 6, sm: 10, md: 14, lg: 20, xl: 28, pill: 999 } as const;
export type RadiusToken = keyof typeof radius;

/**
 * Elevation is material, not a shadow stack. In dark theme elevation is expressed by
 * surface lightness, not by shadow — so the dark values carry no offsets.
 */
export const elevation = {
  flat: {
    light: { shadows: [], hairline: true },
    dark: { shadows: [], hairline: true },
  },
  raised: {
    light: {
      shadows: [
        { x: 0, y: 1, blur: 2, color: 'rgba(11,46,68,0.06)' },
        { x: 0, y: 4, blur: 12, color: 'rgba(11,46,68,0.06)' },
      ],
      hairline: true,
    },
    dark: { shadows: [], hairline: true, surface: 'bg/surface-raised' },
  },
  overlay: {
    light: { shadows: [{ x: 0, y: 8, blur: 28, color: 'rgba(11,46,68,0.12)' }], hairline: true },
    dark: { shadows: [{ x: 0, y: 8, blur: 28, color: 'rgba(0,0,0,0.5)' }], hairline: true },
  },
  /** expo-blur. Falls back to a 94%-opacity solid in `lite` mode. */
  material: {
    light: { blurIntensity: 40, blurTint: 'light', hairline: true, liteFallbackOpacity: 0.94 },
    dark: { blurIntensity: 50, blurTint: 'dark', hairline: true, liteFallbackOpacity: 0.94 },
  },
} as const;
export type ElevationToken = keyof typeof elevation;

export const breakpoints = { xs: 0, sm: 360, md: 600, lg: 744, xl: 1024 } as const;
export type Breakpoint = keyof typeof breakpoints;
