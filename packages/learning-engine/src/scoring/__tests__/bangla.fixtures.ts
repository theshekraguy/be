/**
 * Bangla input test vectors — required by `07 §3.4`, which names the five categories
 * that must be covered: ই-kar/ঈ-kar swaps, শ/স/ষ swaps, missing hasanta, romanised
 * input ("ami bhat khai"), and conjunct decomposition.
 *
 * These are not arbitrary examples. Each is a way a real Bangla speaker mistypes a
 * real word, and each one marked `accept` is a learner we would otherwise lose
 * (`20 §6.3`).
 */

export interface BanglaVector {
  readonly label: string;
  readonly given: string;
  readonly targets: readonly string[];
  /** The kind we expect, or `wrong`. */
  readonly expect: 'exact' | 'spelling' | 'transliterated' | 'typo' | 'wrong';
}

/** 1. ই-kar / ঈ-kar length — identical in modern pronunciation. */
export const I_KAR_VECTORS: readonly BanglaVector[] = [
  { label: 'i-kar for ii-kar', given: 'নদি', targets: ['নদী'], expect: 'spelling' },
  { label: 'ii-kar for i-kar', given: 'আমী', targets: ['আমি'], expect: 'spelling' },
  { label: 'both kars correct', given: 'নদী', targets: ['নদী'], expect: 'exact' },
  {
    label: 'i-kar in a longer word',
    given: 'বাংলাদেশি',
    targets: ['বাংলাদেশী'],
    expect: 'spelling',
  },
];

/** 2. The three sibilants, and ু/ূ while we are here. */
export const SIBILANT_VECTORS: readonly BanglaVector[] = [
  { label: 'স for শ', given: 'সব্দ', targets: ['শব্দ'], expect: 'spelling' },
  { label: 'ষ for শ', given: 'ষহর', targets: ['শহর'], expect: 'spelling' },
  { label: 'স for ষ', given: 'ভাসা', targets: ['ভাষা'], expect: 'spelling' },
  { label: 'ন for ণ', given: 'কারন', targets: ['কারণ'], expect: 'spelling' },
  { label: 'u-kar for uu-kar', given: 'দুর', targets: ['দূর'], expect: 'spelling' },
  { label: 'জ for য', given: 'জদি', targets: ['যদি'], expect: 'spelling' },
];

/**
 * 3. Missing hasanta — a decomposed conjunct.
 *
 * শব্দ without the hasanta is শবদ: the same three consonants, unjoined. A Bangla
 * keyboard drops the hasanta easily, and the learner has still spelled the word.
 */
export const HASANTA_VECTORS: readonly BanglaVector[] = [
  { label: 'missing hasanta in শব্দ', given: 'শবদ', targets: ['শব্দ'], expect: 'spelling' },
  { label: 'missing hasanta in বিদ্যা', given: 'বিদযা', targets: ['বিদ্যা'], expect: 'spelling' },
  { label: 'stray ZWNJ', given: 'শব্‌দ', targets: ['শব্দ'], expect: 'exact' },
  { label: 'stray ZWJ', given: 'শব্‍দ', targets: ['শব্দ'], expect: 'exact' },
];

/** 4. Romanised (Avro-style phonetic) input. */
export const ROMANISED_VECTORS: readonly BanglaVector[] = [
  {
    label: 'the doc’s own example',
    given: 'ami bhat khai',
    targets: ['আমি ভাত খাই'],
    expect: 'transliterated',
  },
  { label: 'single word', given: 'ami', targets: ['আমি'], expect: 'transliterated' },
  { label: 'aspirated consonant', given: 'bhat', targets: ['ভাত'], expect: 'transliterated' },
  { label: 'u-kar', given: 'tumi', targets: ['তুমি'], expect: 'transliterated' },
  { label: 'inherent vowel', given: 'kolom', targets: ['কলম'], expect: 'transliterated' },
  {
    label: 'trailing o as o-kar (ambiguous)',
    given: 'bhalo',
    targets: ['ভালো'],
    expect: 'transliterated',
  },
  {
    label: 'ch read as chh (ambiguous)',
    given: 'mach',
    targets: ['মাছ'],
    expect: 'transliterated',
  },
  {
    label: 'oi as independent vowel (ambiguous)',
    given: 'boi',
    targets: ['বই'],
    expect: 'transliterated',
  },
  { label: 'the brand itself', given: 'ilish', targets: ['ইলিশ'], expect: 'transliterated' },
  { label: 'ja', given: 'bazar', targets: ['বাজার'], expect: 'transliterated' },
  { label: 'syllable separator', given: "b'i", targets: ['বই'], expect: 'transliterated' },
];

/** 5. Conjunct decomposition — the যুক্তাক্ষর list from `04 §4.3`. */
export const CONJUNCT_VECTORS: readonly BanglaVector[] = [
  { label: 'ক্ষ intact', given: 'ক্ষমা', targets: ['ক্ষমা'], expect: 'exact' },
  { label: 'ক্ষ decomposed', given: 'কষমা', targets: ['ক্ষমা'], expect: 'spelling' },
  { label: 'ঙ্গ intact', given: 'বঙ্গ', targets: ['বঙ্গ'], expect: 'exact' },
  { label: 'ষ্ট intact', given: 'কষ্ট', targets: ['কষ্ট'], expect: 'exact' },
  { label: 'ন্ত্র intact', given: 'যন্ত্র', targets: ['যন্ত্র'], expect: 'exact' },
  { label: 'স্ত্র intact', given: 'অস্ত্র', targets: ['অস্ত্র'], expect: 'exact' },
];

/** Things that genuinely ARE wrong. Tolerance that accepts everything teaches nothing. */
export const WRONG_VECTORS: readonly BanglaVector[] = [
  { label: 'a different word', given: 'পানি', targets: ['আগুন'], expect: 'wrong' },
  { label: 'empty', given: '', targets: ['আমি'], expect: 'wrong' },
  { label: 'whitespace only', given: '   ', targets: ['আমি'], expect: 'wrong' },
  { label: 'punctuation only', given: '।।।', targets: ['আমি'], expect: 'wrong' },
  { label: 'unrelated romanised', given: 'hello world', targets: ['আমি ভাত খাই'], expect: 'wrong' },
];

export const ALL_VECTORS: readonly BanglaVector[] = [
  ...I_KAR_VECTORS,
  ...SIBILANT_VECTORS,
  ...HASANTA_VECTORS,
  ...ROMANISED_VECTORS,
  ...CONJUNCT_VECTORS,
  ...WRONG_VECTORS,
];

/**
 * The conjunct string `11 §8.3` makes a release blocker, for the golden-image test.
 * Broken conjuncts make the product look amateurish to every single user.
 */
export const CONJUNCT_RENDER_STRING = 'ক্ষ ঙ্গ ষ্ট হ্ম ন্ত্র স্ত্র ক্ত দ্ধ র্ক ক্‌ ব্‌';
