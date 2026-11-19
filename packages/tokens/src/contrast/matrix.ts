import { palette, semantic } from '../colors.js';
import { WCAG } from './ratio.js';

/**
 * The contrast matrix — `04 §3.4`. `pnpm tokens:contrast` fails the build if any pair
 * here drops below `min`. Pairs the doc marks as failing are recorded with
 * `expectFail: true`, so a change that accidentally *makes them usable for text*
 * also shows up rather than passing silently.
 */
export interface ContrastPair {
  readonly name: string;
  readonly fg: string;
  readonly bg: string;
  readonly min: number;
  /** The doc records this pair as not text-safe; it is asserted to stay below `min`. */
  readonly expectFail?: boolean;
  /**
   * A measured shortfall against a figure `04 §3.4` asserts but that was computed by
   * hand and never machine-verified. It is reported on every run and tracked as an
   * open question in `04 §11`, but it does not fail the build, because fixing it means
   * changing a token — a founder decision (CLAUDE.md §12), not an agent's.
   *
   * A NEW violation still fails the build; only these named rows are exempt.
   * DSQ1–DSQ5 are resolved, so no current row sets this. The field stays for the next one.
   */
  readonly knownIssue?: string;
  readonly note?: string;
}

export const CONTRAST_MATRIX: readonly ContrastPair[] = [
  // Light theme body text
  {
    name: 'body text, light',
    fg: semantic.light['text/primary'],
    bg: semantic.light['bg/surface'],
    min: WCAG.AA_NORMAL,
  },
  {
    name: 'secondary text, light',
    fg: semantic.light['text/secondary'],
    bg: semantic.light['bg/surface'],
    min: WCAG.AA_NORMAL,
  },
  {
    name: 'tertiary text, light',
    fg: semantic.light['text/tertiary'],
    bg: semantic.light['bg/surface'],
    min: WCAG.AA_NORMAL,
  },
  {
    name: 'body text on page, light',
    fg: semantic.light['text/primary'],
    bg: semantic.light['bg/page'],
    min: WCAG.AA_NORMAL,
  },
  {
    name: 'body text on sunken, light',
    fg: semantic.light['text/primary'],
    bg: semantic.light['bg/surface-sunken'],
    min: WCAG.AA_NORMAL,
  },

  // Brand
  {
    name: 'label on primary button (brand/fill)',
    fg: semantic.light['text/on-brand'],
    bg: semantic.light['brand/fill'],
    min: WCAG.AA_NORMAL,
  },
  {
    name: 'brand text on light',
    fg: semantic.light['brand/text'],
    bg: semantic.light['bg/surface'],
    min: WCAG.AA_NORMAL,
  },
  {
    name: 'white on teal.500',
    fg: palette.silver[0],
    bg: palette.teal[500],
    min: WCAG.AA_NORMAL,
    expectFail: true,
    note: 'illustration only — this is why brand/vivid is not a text token',
  },

  // Reward — gold always takes dark text
  {
    name: 'dark text on reward chip',
    fg: semantic.light['text/on-gold'],
    bg: semantic.light['reward/fill'],
    min: WCAG.AA_NORMAL,
  },
  {
    name: 'white on gold.500',
    fg: palette.silver[0],
    bg: palette.gold[500],
    min: WCAG.AA_NORMAL,
    expectFail: true,
    note: 'never do this',
  },
  {
    name: 'reward text on light',
    fg: semantic.light['reward/text'],
    bg: semantic.light['bg/surface'],
    min: WCAG.AA_NORMAL,
  },
  // Badge rings. Bronze and silver are non-text UI (the tier), so 3:1 against
  // the surface they are drawn on and the page beside the stroke. Gold is the
  // reward gold: light text on it stays below AA, dark text clears it.
  {
    name: 'badge bronze vs surface, light',
    fg: semantic.light['badge/bronze'],
    bg: semantic.light['bg/surface'],
    min: WCAG.AA_NON_TEXT,
  },
  {
    name: 'badge bronze vs page, light',
    fg: semantic.light['badge/bronze'],
    bg: semantic.light['bg/page'],
    min: WCAG.AA_NON_TEXT,
  },
  {
    name: 'badge silver vs surface, light',
    fg: semantic.light['badge/silver'],
    bg: semantic.light['bg/surface'],
    min: WCAG.AA_NON_TEXT,
  },
  {
    name: 'badge silver vs page, light',
    fg: semantic.light['badge/silver'],
    bg: semantic.light['bg/page'],
    min: WCAG.AA_NON_TEXT,
  },
  {
    name: 'dark text on badge gold, light',
    fg: semantic.light['text/on-gold'],
    bg: semantic.light['badge/gold'],
    min: WCAG.AA_NORMAL,
  },
  {
    name: 'white on badge gold, light',
    fg: palette.silver[0],
    bg: semantic.light['badge/gold'],
    min: WCAG.AA_NORMAL,
    expectFail: true,
    note: 'gold ring is a stroke; text sits beside it (04 §3.4)',
  },
  // Rank silhouettes (`04 §1.2.2`). Non-text UI at 16 px, so 3:1 against the
  // surface they are drawn on and the page beside them. Ratios are in the
  // `rank/*` comments in colors.ts.
  {
    name: 'rank beginner vs surface, light',
    fg: semantic.light['rank/beginner'],
    bg: semantic.light['bg/surface'],
    min: WCAG.AA_NON_TEXT,
  },
  {
    name: 'rank beginner vs page, light',
    fg: semantic.light['rank/beginner'],
    bg: semantic.light['bg/page'],
    min: WCAG.AA_NON_TEXT,
  },
  {
    name: 'rank medium vs surface, light',
    fg: semantic.light['rank/medium'],
    bg: semantic.light['bg/surface'],
    min: WCAG.AA_NON_TEXT,
  },
  {
    name: 'rank medium vs page, light',
    fg: semantic.light['rank/medium'],
    bg: semantic.light['bg/page'],
    min: WCAG.AA_NON_TEXT,
  },
  {
    name: 'rank advanced vs surface, light',
    fg: semantic.light['rank/advanced'],
    bg: semantic.light['bg/surface'],
    min: WCAG.AA_NON_TEXT,
  },
  {
    name: 'rank advanced vs page, light',
    fg: semantic.light['rank/advanced'],
    bg: semantic.light['bg/page'],
    min: WCAG.AA_NON_TEXT,
  },
  {
    name: 'rank empty pip vs surface, light',
    fg: semantic.light['rank/pip-empty'],
    bg: semantic.light['bg/surface'],
    min: WCAG.AA_NON_TEXT,
  },
  {
    name: 'rank empty pip vs page, light',
    fg: semantic.light['rank/pip-empty'],
    bg: semantic.light['bg/page'],
    min: WCAG.AA_NON_TEXT,
  },

  // Success / danger
  {
    name: 'white on kelp.500',
    fg: palette.silver[0],
    bg: palette.kelp[500],
    min: WCAG.AA_NORMAL,
    expectFail: true,
    note: 'illustration only — below the 3:1 large-text floor',
  },
  {
    name: 'white on kelp.600',
    fg: palette.silver[0],
    bg: palette.kelp[600],
    min: WCAG.AA_NORMAL,
    expectFail: true,
    note: 'not a white-text step',
  },
  {
    name: 'white on success/fill, light',
    fg: palette.silver[0],
    bg: semantic.light['success/fill'],
    min: WCAG.AA_NORMAL,
  },
  {
    name: 'white on danger/fill',
    fg: palette.silver[0],
    bg: semantic.light['danger/fill'],
    min: WCAG.AA_NORMAL,
  },
  {
    name: 'success text on light',
    fg: semantic.light['success/text'],
    bg: semantic.light['bg/surface'],
    min: WCAG.AA_NORMAL,
  },
  {
    name: 'danger text on light',
    fg: semantic.light['danger/text'],
    bg: semantic.light['bg/surface'],
    min: WCAG.AA_NORMAL,
  },
  {
    name: 'success text on tint',
    fg: semantic.light['success/text'],
    bg: semantic.light['success/tint'],
    min: WCAG.AA_NORMAL,
  },
  {
    name: 'danger text on tint',
    fg: semantic.light['danger/text'],
    bg: semantic.light['danger/tint'],
    min: WCAG.AA_NORMAL,
  },
  {
    name: 'brand text on tint',
    fg: semantic.light['brand/text'],
    bg: semantic.light['brand/tint'],
    min: WCAG.AA_NORMAL,
  },
  {
    name: 'premium text on light',
    fg: semantic.light['premium/text'],
    bg: semantic.light['bg/surface'],
    min: WCAG.AA_NORMAL,
  },

  // Dark theme
  {
    name: 'body text, dark',
    fg: semantic.dark['text/primary'],
    bg: semantic.dark['bg/page'],
    min: WCAG.AA_NORMAL,
  },
  {
    name: 'secondary text, dark',
    fg: semantic.dark['text/secondary'],
    bg: semantic.dark['bg/page'],
    min: WCAG.AA_NORMAL,
  },
  {
    name: 'tertiary text, dark',
    fg: semantic.dark['text/tertiary'],
    bg: semantic.dark['bg/page'],
    min: WCAG.AA_NORMAL,
  },
  {
    name: 'body text on surface, dark',
    fg: semantic.dark['text/primary'],
    bg: semantic.dark['bg/surface'],
    min: WCAG.AA_NORMAL,
  },
  {
    name: 'body text on raised, dark',
    fg: semantic.dark['text/primary'],
    bg: semantic.dark['bg/surface-raised'],
    min: WCAG.AA_NORMAL,
  },
  {
    name: 'brand text on surface, dark',
    fg: semantic.dark['brand/text'],
    bg: semantic.dark['bg/surface'],
    min: WCAG.AA_NORMAL,
  },
  {
    name: 'label on primary button, dark',
    fg: semantic.dark['text/on-brand'],
    bg: semantic.dark['brand/fill'],
    min: WCAG.AA_NORMAL,
  },
  {
    name: 'dark text on reward chip, dark',
    fg: semantic.dark['text/on-gold'],
    bg: semantic.dark['reward/fill'],
    min: WCAG.AA_NORMAL,
  },
  {
    name: 'success text on surface, dark',
    fg: semantic.dark['success/text'],
    bg: semantic.dark['bg/surface'],
    min: WCAG.AA_NORMAL,
  },
  {
    name: 'danger text on surface, dark',
    fg: semantic.dark['danger/text'],
    bg: semantic.dark['bg/surface'],
    min: WCAG.AA_NORMAL,
  },
  {
    name: 'reward text on surface, dark',
    fg: semantic.dark['reward/text'],
    bg: semantic.dark['bg/surface'],
    min: WCAG.AA_NORMAL,
  },
  {
    name: 'badge bronze vs surface, dark',
    fg: semantic.dark['badge/bronze'],
    bg: semantic.dark['bg/surface'],
    min: WCAG.AA_NON_TEXT,
  },
  {
    name: 'badge bronze vs page, dark',
    fg: semantic.dark['badge/bronze'],
    bg: semantic.dark['bg/page'],
    min: WCAG.AA_NON_TEXT,
  },
  {
    name: 'badge silver vs surface, dark',
    fg: semantic.dark['badge/silver'],
    bg: semantic.dark['bg/surface'],
    min: WCAG.AA_NON_TEXT,
  },
  {
    name: 'badge silver vs page, dark',
    fg: semantic.dark['badge/silver'],
    bg: semantic.dark['bg/page'],
    min: WCAG.AA_NON_TEXT,
  },
  {
    name: 'dark text on badge gold, dark',
    fg: semantic.dark['text/on-gold'],
    bg: semantic.dark['badge/gold'],
    min: WCAG.AA_NORMAL,
  },
  {
    name: 'white on badge gold, dark',
    fg: palette.silver[0],
    bg: semantic.dark['badge/gold'],
    min: WCAG.AA_NORMAL,
    expectFail: true,
    note: 'gold ring is a stroke; text sits beside it (04 §3.4)',
  },
  {
    name: 'body text on badge gold, dark',
    fg: semantic.dark['text/primary'],
    bg: semantic.dark['badge/gold'],
    min: WCAG.AA_NORMAL,
    expectFail: true,
    note: 'the dark theme body colour is also too light to sit on the gold ring',
  },
  {
    name: 'rank beginner vs surface, dark',
    fg: semantic.dark['rank/beginner'],
    bg: semantic.dark['bg/surface'],
    min: WCAG.AA_NON_TEXT,
  },
  {
    name: 'rank beginner vs page, dark',
    fg: semantic.dark['rank/beginner'],
    bg: semantic.dark['bg/page'],
    min: WCAG.AA_NON_TEXT,
  },
  {
    name: 'rank medium vs surface, dark',
    fg: semantic.dark['rank/medium'],
    bg: semantic.dark['bg/surface'],
    min: WCAG.AA_NON_TEXT,
  },
  {
    name: 'rank medium vs page, dark',
    fg: semantic.dark['rank/medium'],
    bg: semantic.dark['bg/page'],
    min: WCAG.AA_NON_TEXT,
  },
  {
    name: 'rank advanced vs surface, dark',
    fg: semantic.dark['rank/advanced'],
    bg: semantic.dark['bg/surface'],
    min: WCAG.AA_NON_TEXT,
  },
  {
    name: 'rank advanced vs page, dark',
    fg: semantic.dark['rank/advanced'],
    bg: semantic.dark['bg/page'],
    min: WCAG.AA_NON_TEXT,
  },
  {
    name: 'rank empty pip vs surface, dark',
    fg: semantic.dark['rank/pip-empty'],
    bg: semantic.dark['bg/surface'],
    min: WCAG.AA_NON_TEXT,
  },
  {
    name: 'rank empty pip vs page, dark',
    fg: semantic.dark['rank/pip-empty'],
    bg: semantic.dark['bg/page'],
    min: WCAG.AA_NON_TEXT,
  },
  {
    name: 'premium text on surface, dark',
    fg: semantic.dark['premium/text'],
    bg: semantic.dark['bg/surface'],
    min: WCAG.AA_NORMAL,
  },

  // Non-text. The 1.4:1 floor is for borders that carry meaning (DSQ1). The hairline
  // stays quieter than those on purpose and is asserted in the test, not here.
  // Focus rings must be perceivable (WCAG 2.1 SC 1.4.11).
  {
    name: 'strong border vs surface, light',
    fg: semantic.light['border/strong'],
    bg: semantic.light['bg/surface'],
    min: WCAG.HAIRLINE_MIN,
  },
  {
    name: 'strong border vs surface, dark',
    fg: semantic.dark['border/strong'],
    bg: semantic.dark['bg/surface'],
    min: WCAG.HAIRLINE_MIN,
  },
  {
    name: 'focus ring vs page, light',
    fg: semantic.light['focus/ring'],
    bg: semantic.light['bg/page'],
    min: WCAG.AA_NON_TEXT,
  },
  {
    name: 'focus ring vs page, dark',
    fg: semantic.dark['focus/ring'],
    bg: semantic.dark['bg/page'],
    min: WCAG.AA_NON_TEXT,
  },

  // Immersive zone (the Forest) — text sits on a saturated dark background there
  {
    name: 'light text on immersive, light theme',
    fg: semantic.dark['text/primary'],
    bg: semantic.light['bg/immersive'],
    min: WCAG.AA_NORMAL,
  },
  {
    name: 'light text on immersive, dark theme',
    fg: semantic.dark['text/primary'],
    bg: semantic.dark['bg/immersive'],
    min: WCAG.AA_NORMAL,
  },
];
