/**
 * Learner-facing copy. The caller passes the translator from `useLocale()`
 * (a screen) or `createTranslator` (a pure module). Numerals follow that
 * translator's setting, not the locale (AQ26, P48). There is no module-level
 * locale: a missing translator does not fall back to one.
 */
import { formatDate, type BnKey, type InterpolationValues, type Translator } from '@boro/i18n';

export function learnerCopy(
  copy: Translator,
  key: BnKey,
  values: InterpolationValues = {},
): string {
  return copy.t(key, values);
}

/** A calendar day in the translator's locale and numeral setting. */
export function learnerDate(copy: Translator, iso: string): string {
  return formatDate(iso, { locale: copy.locale, banglaNumerals: copy.banglaNumerals });
}
