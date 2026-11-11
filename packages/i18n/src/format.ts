import { BN_DIGITS, BN_MONTHS, type Locale } from './types.js';

/**
 * Number and date formatting — `01 §9` and `04 §4.3`.
 *
 * The rule that catches people out: **money is always Latin digits with ৳**, even
 * when the Bangla-numeral setting is on. `04 §4.3` makes Bangla numerals a setting
 * for counts and dates; prices stay legible as ৳১৪৯ would not be to someone scanning
 * for a figure, and every price list, receipt and store page they will compare
 * against uses Latin digits.
 */

/** Converts ASCII digits to Bangla. Leaves everything else alone. */
export function toBanglaDigits(s: string): string {
  let out = '';
  for (const ch of s) {
    const d = ch.charCodeAt(0) - 48;
    out += d >= 0 && d <= 9 ? (BN_DIGITS[d] as string) : ch;
  }
  return out;
}

export function toLatinDigits(s: string): string {
  let out = '';
  for (const ch of s) {
    const i = BN_DIGITS.indexOf(ch as (typeof BN_DIGITS)[number]);
    out += i >= 0 ? String(i) : ch;
  }
  return out;
}

export interface FormatOptions {
  readonly locale: Locale;
  /** `04 §4.3`: a learner setting, off by default. Ignored for money. */
  readonly banglaNumerals?: boolean;
}

/**
 * A count, a score, an XP figure. Grouped with the locale's own separators.
 *
 * `01 §9`: lakh/crore in Bangla prose, millions in English prose — which `bn-BD`'s
 * own `Intl` grouping already does (১২,৩৪,৫৬৭ rather than 1,234,567).
 */
export function formatNumber(value: number, opts: FormatOptions): string {
  const grouped = new Intl.NumberFormat(opts.locale === 'bn' ? 'bn-BD' : 'en-US', {
    // `Intl` with `bn-BD` emits Bangla digits by default, which would ignore the
    // setting entirely — so grouping is taken from the locale and the digits are
    // applied separately.
    numberingSystem: 'latn',
  }).format(value);

  return opts.locale === 'bn' && opts.banglaNumerals === true ? toBanglaDigits(grouped) : grouped;
}

/**
 * Money. `05 §4.3` passes it as integer minor units plus a currency, never a float.
 *
 * ALWAYS Latin digits, whatever the numeral setting (`04 §4.3`).
 */
export function formatMoney(amount: number, currency: string, _opts: FormatOptions): string {
  // `_opts` is accepted and deliberately IGNORED. It keeps the signature uniform with
  // the other formatters, and the unused parameter is the point: money must not vary
  // with the numeral setting, so there is no code path here that could read it.
  const major = amount / 100;
  const digits = new Intl.NumberFormat('en-US', {
    minimumFractionDigits: major % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2,
  }).format(major);
  return currency === 'BDT' ? `৳${digits}` : `${digits} ${currency}`;
}

/** `01 §9`: Bangla month names in Bangla UI; ISO in exports and APIs. */
export function formatDate(iso: string, opts: FormatOptions): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;

  const day = d.getUTCDate();
  const month = d.getUTCMonth();
  const year = d.getUTCFullYear();

  if (opts.locale === 'bn') {
    const text = `${day} ${BN_MONTHS[month] as string} ${year}`;
    return opts.banglaNumerals === true ? toBanglaDigits(text) : text;
  }
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(d);
}

/** A duration for "next heart at …". Minutes and hours only; seconds are noise here. */
export function formatDuration(ms: number, opts: FormatOptions): string {
  const totalMinutes = Math.max(0, Math.ceil(ms / 60_000));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;

  const render = (n: number): string =>
    opts.locale === 'bn' && opts.banglaNumerals === true ? toBanglaDigits(String(n)) : String(n);

  if (opts.locale === 'bn') {
    if (hours === 0) return `${render(minutes)} মিনিট`;
    if (minutes === 0) return `${render(hours)} ঘণ্টা`;
    return `${render(hours)} ঘণ্টা ${render(minutes)} মিনিট`;
  }
  if (hours === 0) return `${minutes} min`;
  if (minutes === 0) return `${hours} h`;
  return `${hours} h ${minutes} min`;
}
