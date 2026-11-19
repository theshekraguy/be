/**
 * Colour tokens — `04 §3.2`/`§3.3`. DO NOT hardcode a hex value anywhere else in the repo
 * (CLAUDE.md R5). The palette is শর্ষে ইলিশ: silver-teal fish against golden mustard.
 *
 * Note which steps are text-safe: `teal.500` is 2.64:1 against white and is for
 * illustration only. Text on a teal fill uses `brand/fill` (teal.600). Gold ALWAYS
 * takes dark text — white on gold is 1.79:1 (`04 §3.4`).
 */
export const palette = {
  /** Padma Teal (পদ্মা) — river water, the hilsha's iridescence. */
  teal: {
    50: '#E8FAF7',
    100: '#C4F2EC',
    200: '#8FE6DB',
    300: '#52D5C5',
    400: '#1BBFAB',
    500: '#00B3A0',
    600: '#008174',
    700: '#006156',
    800: '#00463E',
    900: '#06302B',
  },
  /** Shorshe Gold (শর্ষে) — mustard. XP, streaks, celebration, pearls. */
  gold: {
    50: '#FFF8E6',
    100: '#FFEDBF',
    200: '#FFDC85',
    300: '#FFC94D',
    400: '#FFBB1F',
    500: '#FFB300',
    600: '#D18E00',
    700: '#9A6800',
    800: '#6B4800',
    900: '#452F00',
  },
  /** Kelp Green (শৈবাল) — trees, forest, success. */
  kelp: {
    50: '#E9FBF0',
    100: '#C6F4D8',
    200: '#8DE8B2',
    300: '#4FD98A',
    400: '#28C76F',
    500: '#15B05C',
    600: '#0E8A47',
    700: '#0A6836',
    800: '#064A26',
    900: '#04311A',
  },
  /** Shapla Pink (শাপলা) — water lily. Premium and milestones ONLY. */
  shapla: {
    50: '#FFF0F5',
    100: '#FFD9E6',
    200: '#FFB0CC',
    300: '#FF82AE',
    400: '#FF5C94',
    500: '#F0397A',
    600: '#C92260',
    700: '#981748',
    800: '#6B0F33',
    900: '#470A22',
  },
  /** Korai Red (কোরাই) — hearts and errors. At most one element per screen. */
  korai: {
    50: '#FFEDEF',
    100: '#FFD2D7',
    200: '#FFA6B0',
    300: '#FF7383',
    400: '#F74A5E',
    500: '#E62E45',
    600: '#C21E33',
    700: '#941626',
    800: '#660F1A',
    900: '#430A11',
  },
  /** Meghna Deep (মেঘনা) — the dark theme base and the Forest. */
  meghna: {
    400: '#2A6B92',
    500: '#1C5276',
    600: '#123F5C',
    700: '#0B2E44',
    800: '#061E2E',
    900: '#03131E',
  },
  /** Ilish Silver (ইলিশ রুপালি) — cool-tinted neutrals, never pure grey. */
  silver: {
    0: '#FFFFFF',
    50: '#F7FAFB',
    100: '#EDF2F4',
    200: '#DCE5E9',
    300: '#C2CFD6',
    400: '#9DAEB8',
    500: '#788B97',
    600: '#5A6B76',
    700: '#424F58',
    800: '#2B343A',
    900: '#171D21',
    1000: '#0B0E10',
  },
} as const;

export const semantic = {
  light: {
    'bg/page': palette.silver[50],
    'bg/surface': palette.silver[0],
    'bg/surface-sunken': palette.silver[100],
    'bg/surface-raised': palette.silver[0],
    'bg/immersive': palette.meghna[800],
    'border/hairline': palette.silver[200],
    'border/strong': palette.silver[300],
    'text/primary': palette.silver[900],
    'text/secondary': palette.silver[600],
    /** DSQ3: silver.600 clears AA on white. Same step as secondary, in light only. */
    'text/tertiary': palette.silver[600],
    'text/on-brand': palette.silver[0],
    /** Gold always takes dark text. */
    'text/on-gold': palette.silver[900],
    'brand/fill': palette.teal[600],
    'brand/fill-hover': palette.teal[700],
    'brand/tint': palette.teal[50],
    'brand/text': palette.teal[700],
    /** Illustration and accent only — never text (2.64:1). */
    'brand/vivid': palette.teal[500],
    'reward/fill': palette.gold[500],
    'reward/text': palette.gold[700],
    /**
     * Medal rings (`03 GM-10` generic frames). A stroke around the badge; the
     * label sits beside it, on `bg/surface`.
     *
     * Bronze is `gold.800` (8.23:1 on white) and silver is `silver.500` (3.54:1
     * on white, 3.37:1 on `bg/page`). Both clear the 3:1 non-text floor
     * (WCAG 1.4.11) against the surface and the page, so the tier reads with
     * no glyph on the ring. Gold reuses `reward/fill` (`gold.500`). White on
     * that step is 1.79:1, under AA (`04 §3.4`), so the ring carries no text.
     * `text/on-gold` is 9.48:1 and is the colour for anything that does sit
     * on the gold.
     */
    'badge/bronze': palette.gold[800],
    'badge/silver': palette.silver[500],
    'badge/gold': palette.gold[500],
    /**
     * Hilsha rank silhouettes (`04 §1.2.2`). A 16 px fill, so each step is the
     * lowest on its ramp that clears 3:1 (WCAG 1.4.11) against both `bg/page`
     * — the canvas; there is no `bg/canvas` token — and `bg/surface`.
     *
     * Beginner (stages 1–2) is `silver.500`: 3.37:1 on `bg/page`, 3.54:1 on
     * `bg/surface`. `silver.400` is 2.18:1 / 2.29:1 and drops out.
     * Medium (stage 3) is `teal.600`: 4.56:1 / 4.78:1. `teal.500` is 2.52:1 /
     * 2.64:1, the same miss as `brand/vivid`.
     * Advanced (stage 4) is `gold.700`: 4.60:1 / 4.82:1. `gold.500` is 1.71:1 /
     * 1.79:1 and `gold.600` is 2.64:1 / 2.77:1, so the reward golds miss the
     * floor. `gold.700` is `reward/text` and still reads as gold; `gold.800` is
     * the bronze badge. The gill rim stays `reward/fill` and carries no text
     * (`04 §3.4`).
     * Empty pips are the same `silver.500` as the beginner fill: it is the
     * lowest silver that clears the floor. They are drawn as rings, so the
     * state is the hole rather than a second grey.
     */
    'rank/beginner': palette.silver[500],
    'rank/medium': palette.teal[600],
    'rank/advanced': palette.gold[700],
    'rank/pip-empty': palette.silver[500],
    /** DSQ4: white text on success. kelp.600 is 4.43:1 and is not a white-text step. */
    'success/fill': palette.kelp[700],
    'success/text': palette.kelp[700],
    'success/tint': palette.kelp[50],
    'danger/fill': palette.korai[600],
    'danger/text': palette.korai[700],
    'danger/tint': palette.korai[50],
    'premium/fill': palette.shapla[500],
    'premium/text': palette.shapla[600],
    /** DSQ2: teal.600 clears the 3:1 focus-indicator floor on bg/page. */
    'focus/ring': palette.teal[600],
  },
  dark: {
    'bg/page': palette.meghna[900],
    'bg/surface': palette.meghna[800],
    'bg/surface-sunken': palette.meghna[900],
    'bg/surface-raised': palette.meghna[700],
    'bg/immersive': palette.meghna[900],
    'border/hairline': '#1B3141',
    'border/strong': '#2A4A5F',
    'text/primary': '#EAF2F5',
    'text/secondary': '#A6BCC8',
    'text/tertiary': '#7D95A3',
    'text/on-brand': palette.meghna[900],
    'text/on-gold': palette.silver[900],
    'brand/fill': palette.teal[400],
    'brand/fill-hover': palette.teal[300],
    'brand/tint': 'rgba(0,179,160,0.14)',
    'brand/text': palette.teal[300],
    'brand/vivid': palette.teal[300],
    'reward/fill': palette.gold[400],
    'reward/text': palette.gold[300],
    /**
     * Medal rings on Meghna. Bronze is `gold.600` (6.15:1 on `bg/surface`,
     * 6.79:1 on `bg/page`): the light-theme bronze, `gold.800`, is 2.07:1 on
     * this surface and drops out. Silver is `silver.300` (10.70:1 on
     * `bg/surface`). Gold reuses `reward/fill` (`gold.400`). White on it is
     * 1.70:1 and `text/primary` is 1.50:1, so the ring stays glyph-free.
     * `text/on-gold` is 10.03:1.
     */
    'badge/bronze': palette.gold[600],
    'badge/silver': palette.silver[300],
    'badge/gold': palette.gold[400],
    /**
     * Same steps as light. Each also clears 3:1 on Meghna, measured on
     * `bg/surface` / `bg/page`: beginner and the empty pip `silver.500`
     * 4.82:1 / 5.32:1, medium `teal.600` 3.56:1 / 3.94:1, advanced `gold.700`
     * 3.53:1 / 3.90:1. The lowest index that merely passes on this dark ground
     * is step 50, near-white, which does not read as silver, teal, or gold at
     * 16 px. These are the light-theme steps — the lowest that clear the floor
     * where that floor is binding — and they still clear it here. `gold.800`
     * is 2.07:1 / 2.29:1 and drops out. The gill rim is `reward/fill`
     * (`gold.400`). No text sits on it.
     */
    'rank/beginner': palette.silver[500],
    'rank/medium': palette.teal[600],
    'rank/advanced': palette.gold[700],
    'rank/pip-empty': palette.silver[500],
    'success/fill': palette.kelp[400],
    'success/text': palette.kelp[300],
    'success/tint': 'rgba(40,199,111,0.14)',
    'danger/fill': palette.korai[400],
    'danger/text': palette.korai[300],
    'danger/tint': 'rgba(246,74,94,0.14)',
    'premium/fill': palette.shapla[400],
    'premium/text': palette.shapla[300],
    'focus/ring': palette.teal[300],
  },
} as const;

export type ThemeName = keyof typeof semantic;
export type SemanticToken = keyof (typeof semantic)['light'];

/**
 * Data-visualisation palette (`04 §3.6`). Ordered, perceptually distinct in both
 * themes, distinguishable in deuteranopia. Charts use THIS, not semantic tokens —
 * semantic colours in a chart lie.
 */
export const dataviz = {
  categorical: [
    palette.teal[600],
    palette.gold[500],
    palette.shapla[500],
    palette.meghna[500],
    '#8C5BD1',
    palette.kelp[600],
    '#B26B00',
    // DSQ5: korai.500 stays distinct from teal.600 (and the other six) in deuteranopia.
    palette.korai[500],
  ],
  sequential: [
    palette.teal[50],
    palette.teal[200],
    palette.teal[400],
    palette.teal[600],
    palette.teal[800],
  ],
  diverging: [palette.korai[500], palette.silver[200], palette.kelp[600]],
} as const;
