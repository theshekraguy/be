/**
 * Learner-facing copy for this app.
 *
 * Bangla numerals follow the locale (P48). The numerals setting is stored on the
 * settings screen and not applied yet (T-057a), so this still uses the constant
 * locale. The home screen already shows Bangla digits.
 */
import {
  DEFAULT_LOCALE,
  formatDate,
  translate,
  type BnKey,
  type InterpolationValues,
} from '@boro/i18n';

export function learnerCopy(key: BnKey, values: InterpolationValues = {}): string {
  return translate(key, values, {
    locale: DEFAULT_LOCALE,
    banglaNumerals: DEFAULT_LOCALE === 'bn',
  });
}

/** A calendar day. Bangla digits when the locale is `bn` (P48). */
export function learnerDate(iso: string): string {
  return formatDate(iso, {
    locale: DEFAULT_LOCALE,
    banglaNumerals: DEFAULT_LOCALE === 'bn',
  });
}
