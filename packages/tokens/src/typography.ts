/**
 * Type scale — `04 §4.2`. A 1.2-ish modular scale snapped to even numbers.
 *
 * Bangla needs more line height than Latin because conjuncts and reph/matra stack
 * vertically: `lineHeightBn` is the 1.12x figure from the doc, written out rather than
 * computed so the table matches the spec exactly and a rounding change can't drift it.
 * Every learner-visible Bangla text run MUST use `lineHeightBn` (CLAUDE.md §8 DoD).
 */
export const fontFamily = {
  /** Headings, hero numbers, wordmark, celebrations. 600/700 only. */
  displayLatin: 'Baloo2',
  displayBangla: 'BalooDa2',
  /** UI and body. */
  uiLatin: 'Inter',
  uiBangla: 'HindSiliguri',
  /** Long passages, stories, certificates. */
  readLatin: 'SourceSerif4',
  readBangla: 'NotoSerifBengali',
  /** IPA — Inter's phonetic coverage is incomplete. */
  ipa: 'CharisSIL',
  /** Admin only. */
  mono: 'JetBrainsMono',
} as const;

export type FontRole = 'display' | 'ui' | 'read' | 'ipa' | 'mono';

export interface TypeStyle {
  readonly fontSize: number;
  readonly lineHeight: number;
  /** Line height for Bangla text runs. `null` where the style is Latin-only (IPA, numbers). */
  readonly lineHeightBn: number | null;
  readonly fontWeight: 400 | 500 | 600 | 700;
  readonly letterSpacing: number;
  readonly role: FontRole;
  readonly tabularNums?: boolean;
}

export const typography = {
  'display-xl': {
    fontSize: 40,
    lineHeight: 44,
    lineHeightBn: 49,
    fontWeight: 700,
    letterSpacing: -0.8,
    role: 'display',
  },
  'display-l': {
    fontSize: 32,
    lineHeight: 38,
    lineHeightBn: 43,
    fontWeight: 700,
    letterSpacing: -0.64,
    role: 'display',
  },
  'display-m': {
    fontSize: 26,
    lineHeight: 32,
    lineHeightBn: 36,
    fontWeight: 600,
    letterSpacing: -0.26,
    role: 'display',
  },

  'title-l': {
    fontSize: 22,
    lineHeight: 28,
    lineHeightBn: 31,
    fontWeight: 700,
    letterSpacing: -0.22,
    role: 'ui',
  },
  'title-m': {
    fontSize: 19,
    lineHeight: 25,
    lineHeightBn: 28,
    fontWeight: 600,
    letterSpacing: 0,
    role: 'ui',
  },
  'title-s': {
    fontSize: 17,
    lineHeight: 23,
    lineHeightBn: 26,
    fontWeight: 600,
    letterSpacing: 0,
    role: 'ui',
  },

  /** The exercise prompt — the most-read style in the app. Never shrink it to fit. */
  'body-l': {
    fontSize: 17,
    lineHeight: 26,
    lineHeightBn: 29,
    fontWeight: 400,
    letterSpacing: 0,
    role: 'ui',
  },
  'body-m': {
    fontSize: 15,
    lineHeight: 23,
    lineHeightBn: 26,
    fontWeight: 400,
    letterSpacing: 0,
    role: 'ui',
  },
  'body-s': {
    fontSize: 13,
    lineHeight: 19,
    lineHeightBn: 21,
    fontWeight: 400,
    letterSpacing: 0.13,
    role: 'ui',
  },

  'label-l': {
    fontSize: 16,
    lineHeight: 20,
    lineHeightBn: 22,
    fontWeight: 600,
    letterSpacing: 0.16,
    role: 'ui',
  },
  'label-m': {
    fontSize: 14,
    lineHeight: 18,
    lineHeightBn: 20,
    fontWeight: 600,
    letterSpacing: 0.28,
    role: 'ui',
  },
  'label-s': {
    fontSize: 11,
    lineHeight: 14,
    lineHeightBn: 16,
    fontWeight: 700,
    letterSpacing: 0.66,
    role: 'ui',
  },

  'read-l': {
    fontSize: 18,
    lineHeight: 30,
    lineHeightBn: 34,
    fontWeight: 400,
    letterSpacing: 0,
    role: 'read',
  },
  'read-m': {
    fontSize: 16,
    lineHeight: 28,
    lineHeightBn: 31,
    fontWeight: 400,
    letterSpacing: 0,
    role: 'read',
  },

  ipa: {
    fontSize: 15,
    lineHeight: 22,
    lineHeightBn: null,
    fontWeight: 400,
    letterSpacing: 0,
    role: 'ipa',
  },

  'num-hero': {
    fontSize: 56,
    lineHeight: 56,
    lineHeightBn: null,
    fontWeight: 700,
    letterSpacing: -1.68,
    role: 'display',
    tabularNums: true,
  },
  'num-stat': {
    fontSize: 24,
    lineHeight: 28,
    lineHeightBn: null,
    fontWeight: 700,
    letterSpacing: -0.24,
    role: 'ui',
    tabularNums: true,
  },
} as const satisfies Record<string, TypeStyle>;

export type TypeToken = keyof typeof typography;

/** Maximum type styles on one screen (`04 §4.2`). More than this reads as a template. */
export const MAX_TYPE_STYLES_PER_SCREEN = 3;

/** Dynamic type is honoured up to this multiple of the OS setting. */
export const MAX_FONT_SCALE = 2;

/** Line length guidance (`04 §4.2`). Bangla wraps earlier than Latin. */
export const measure = { latinChars: 75, banglaChars: 55 } as const;
