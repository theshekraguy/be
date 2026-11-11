/**
 * `packages/i18n` — every learner-visible string, in `bn` and `en`.
 *
 * I1 is the product's first invariant, and this package is how it is enforced:
 * `bn` is the source of truth and `en` is typed `Record<BnKey, string>`, so a string
 * that exists in one language and not the other does not compile.
 *
 * `01 §9`: `bn-BD` is the default and English is a toggle. The server never sends
 * prose — it sends a stable `code` from `@boro/schemas` and the client looks it up
 * here.
 */
export { bn } from './locales/bn.js';
export type { BnKey } from './locales/bn.js';
export { en } from './locales/en.js';

export { catalogues, createTranslator, placeholdersIn, translate } from './translate.js';
export type { Translator, TranslateOptions } from './translate.js';

export {
  formatDate,
  formatDuration,
  formatMoney,
  formatNumber,
  toBanglaDigits,
  toLatinDigits,
} from './format.js';
export type { FormatOptions } from './format.js';

export { BN_DIGITS, BN_MONTHS, DEFAULT_LOCALE, LOCALES } from './types.js';
export type { InterpolationValues, Locale } from './types.js';

export { hasSpecificCopy, problemCodeKey } from './problems.js';
