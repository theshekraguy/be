/**
 * Learner-facing copy for this app.
 *
 * Bangla numerals follow the locale, the same way the review screen does (P48):
 * the numeral setting in `04 §4.3` has no screen yet, and the home screen already
 * shows Bangla digits.
 */
import { DEFAULT_LOCALE, translate, type BnKey, type InterpolationValues } from '@boro/i18n';

export function learnerCopy(key: BnKey, values: InterpolationValues = {}): string {
  return translate(key, values, {
    locale: DEFAULT_LOCALE,
    banglaNumerals: DEFAULT_LOCALE === 'bn',
  });
}
