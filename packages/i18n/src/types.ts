/**
 * `packages/i18n` — the enforcement mechanism for **I1, Bangla first**.
 *
 * I1: every learner-visible string exists in `bn` AND `en`. The server never returns
 * user-facing prose — it returns a stable `code` and the client localises it.
 *
 * That invariant is enforced here at the TYPE level, not by a convention: `bn` is the
 * source of truth and `en` is typed as `Record<BnKey, string>`, so a key present in
 * one and absent from the other is a compile error. `01 §9` makes `bn-BD` the default
 * and English a toggle, which is why the English catalogue is derived FROM the Bangla
 * one rather than the two being independent files.
 */

export const LOCALES = ['bn', 'en'] as const;
export type Locale = (typeof LOCALES)[number];

/** `01 §9`: Bangla is the default. English is a toggle, not a fallback language. */
export const DEFAULT_LOCALE: Locale = 'bn';

/**
 * Interpolation values. Numbers are passed as numbers, not pre-formatted strings, so
 * `formatNumber` can apply the Bangla-numeral setting (`04 §4.3`) at render time —
 * a string that already says "25" cannot be re-rendered as "২৫".
 */
export type InterpolationValues = Readonly<Record<string, string | number>>;

/** `01 §9`: Bangla month names in Bangla UI; ISO in exports and APIs. */
export const BN_MONTHS = [
  'জানুয়ারি',
  'ফেব্রুয়ারি',
  'মার্চ',
  'এপ্রিল',
  'মে',
  'জুন',
  'জুলাই',
  'আগস্ট',
  'সেপ্টেম্বর',
  'অক্টোবর',
  'নভেম্বর',
  'ডিসেম্বর',
] as const;

export const BN_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'] as const;
