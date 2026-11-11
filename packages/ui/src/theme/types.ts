import type { SemanticToken, ThemeName } from '@boro/tokens';

/** What the learner chose. `system` follows the OS, which is the default. */
export type Appearance = 'light' | 'dark' | 'system';

export interface Theme {
  /** The resolved theme — never `system`. */
  readonly name: ThemeName;
  readonly colors: Record<SemanticToken, string>;
  /**
   * `04 §7.3`: auto-detected on a low-end device, or chosen. In `lite` mode a
   * component drops blur, parallax, particles and shadow stacks — never content.
   */
  readonly lite: boolean;
  /** OS reduced-motion. Every animation must honour it (CLAUDE.md §5). */
  readonly reduceMotion: boolean;
  /** OS font scale, clamped to `MAX_FONT_SCALE` (`04 §4.2` requires 200% to work). */
  readonly fontScale: number;
}
