/**
 * React Native exporter — resolves a theme to the flat shape a StyleSheet wants.
 * `packages/ui` consumes this; feature code consumes `packages/ui`, not this.
 */
import { semantic, type SemanticToken, type ThemeName } from '../colors.js';
import { fontFamily, typography, type FontRole, type TypeToken } from '../typography.js';
import { radius, space, layout } from '../space.js';

export interface ResolvedTextStyle {
  fontFamily: string;
  fontSize: number;
  lineHeight: number;
  fontWeight: string;
  letterSpacing: number;
  fontVariant?: readonly ['tabular-nums'];
}

/**
 * Resolves a type role to a font family. A record rather than a switch so adding a
 * role to `FontRole` is a compile error here until it is handled — the families are
 * not interchangeable, and Bangla must never fall back to a Latin face (`04 §4.1`).
 */
const FAMILY_BY_ROLE: Record<FontRole, { latin: string; bangla: string }> = {
  display: { latin: fontFamily.displayLatin, bangla: fontFamily.displayBangla },
  ui: { latin: fontFamily.uiLatin, bangla: fontFamily.uiBangla },
  read: { latin: fontFamily.readLatin, bangla: fontFamily.readBangla },
  // No Bangla IPA or mono face: both are script-agnostic by nature.
  ipa: { latin: fontFamily.ipa, bangla: fontFamily.ipa },
  mono: { latin: fontFamily.mono, bangla: fontFamily.mono },
};

/** `script` picks the family AND the line height — Bangla needs the taller one. */
export function textStyle(
  token: TypeToken,
  script: 'latin' | 'bangla' = 'latin',
): ResolvedTextStyle {
  const t = typography[token];
  const isBangla = script === 'bangla' && t.lineHeightBn !== null;
  const family = FAMILY_BY_ROLE[t.role as FontRole][isBangla ? 'bangla' : 'latin'];

  const style: ResolvedTextStyle = {
    fontFamily: family,
    fontSize: t.fontSize,
    lineHeight: isBangla && t.lineHeightBn !== null ? t.lineHeightBn : t.lineHeight,
    fontWeight: String(t.fontWeight),
    letterSpacing: t.letterSpacing,
  };
  if ('tabularNums' in t && t.tabularNums === true) {
    return { ...style, fontVariant: ['tabular-nums'] as const };
  }
  return style;
}

export function resolveTheme(theme: ThemeName): Record<SemanticToken, string> {
  return semantic[theme] as unknown as Record<SemanticToken, string>;
}

export const nativeTokens = { space, radius, layout } as const;
