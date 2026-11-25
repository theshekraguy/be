import { bn, type BnKey } from './locales/bn.js';
import { en } from './locales/en.js';
import { formatNumber, toBanglaDigits } from './format.js';
import { DEFAULT_LOCALE, type InterpolationValues, type Locale } from './types.js';

/**
 * The translator.
 *
 * `01 §9`: all strings live here as a flat catalogue keyed by dotted path, and there
 * are no hardcoded strings in components. The key type is `BnKey`, so a typo in a key
 * is a compile error rather than a string that renders as itself in production.
 */
export const catalogues: Record<Locale, Record<BnKey, string>> = {
  bn: bn as unknown as Record<BnKey, string>,
  en,
};

export interface TranslateOptions {
  readonly locale?: Locale;
  /** `04 §4.3`: interpolated numbers follow the learner's numeral setting. */
  readonly banglaNumerals?: boolean;
}

/** `{{name}}`, the whole template syntax. Anything more belongs in a component. */
const PLACEHOLDER = /\{\{(\w+)\}\}/g;

/**
 * The numeral picker's own options show each script as itself (`03 §14`), whatever
 * the current setting — every other template's digits follow the setting.
 */
const DIGIT_LITERAL_KEYS: ReadonlySet<BnKey> = new Set<BnKey>([
  'settings.numerals.latin',
  'settings.numerals.bengali',
]);

export function translate(
  key: BnKey,
  values: InterpolationValues = {},
  opts: TranslateOptions = {},
): string {
  const locale = opts.locale ?? DEFAULT_LOCALE;
  // Bangla is the source of truth, so it is the fallback — never English. An English
  // string appearing in a Bangla UI is a worse failure than a slightly stale one
  // (I1), and `01 §9` makes bn-BD the default rather than a translation.
  const stored = catalogues[locale][key] ?? bn[key];
  // `04 §4.3`: a number written into the copy itself ("10টা পাঠ") follows the
  // learner's numeral setting like an interpolated one, so the catalogue stores
  // Latin digits and they become Bangla here — never two scripts on one screen.
  const template =
    locale === 'bn' && opts.banglaNumerals === true && !DIGIT_LITERAL_KEYS.has(key)
      ? toBanglaDigits(stored)
      : stored;

  return template.replace(PLACEHOLDER, (whole, name: string) => {
    const value = values[name];
    if (value === undefined) return whole;
    return typeof value === 'number'
      ? formatNumber(value, {
          locale,
          ...(opts.banglaNumerals !== undefined ? { banglaNumerals: opts.banglaNumerals } : {}),
        })
      : value;
  });
}

/** A translator bound to one locale and one numeral setting, for a render tree. */
export interface Translator {
  readonly locale: Locale;
  /** `04 §4.3`. Off unless the app passes the learner's setting. */
  readonly banglaNumerals: boolean;
  readonly t: (key: BnKey, values?: InterpolationValues) => string;
}

export function createTranslator(locale: Locale, banglaNumerals = false): Translator {
  return {
    locale,
    banglaNumerals,
    t: (key, values) => translate(key, values, { locale, banglaNumerals }),
  };
}

/** Every placeholder a template expects, for the parity check and for tests. */
export function placeholdersIn(template: string): string[] {
  return [...template.matchAll(PLACEHOLDER)].map((m) => m[1] as string);
}
