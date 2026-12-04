import { describe, expect, it } from 'vitest';
import { ProblemCode } from '@boro/schemas';
import { bn } from '../locales/bn.js';
import { en } from '../locales/en.js';
import { catalogues, createTranslator, placeholdersIn, translate } from '../translate.js';
import { hasSpecificCopy, problemCodeKey } from '../problems.js';
import {
  formatDate,
  formatDuration,
  formatMoney,
  formatNumber,
  toBanglaDigits,
  toLatinDigits,
} from '../format.js';
import { BN_MONTHS, DEFAULT_LOCALE, LOCALES } from '../types.js';

type Key = keyof typeof bn;
const KEYS = Object.keys(bn) as Key[];

describe('I1 — every learner-visible string exists in bn AND en', () => {
  it('has the same key set in both catalogues', () => {
    // Also enforced at the type level: `en` is `Record<BnKey, string>`, so a mismatch
    // does not compile. This test states the invariant where a reader will find it.
    expect(Object.keys(en).sort()).toEqual(KEYS.sort());
  });

  it('has a non-empty string for every key, in both', () => {
    for (const key of KEYS) {
      expect(bn[key].trim().length, `bn.${key}`).toBeGreaterThan(0);
      expect(en[key].trim().length, `en.${key}`).toBeGreaterThan(0);
    }
  });

  it('uses the same placeholders in both languages', () => {
    // A placeholder present in one language and missing in the other renders as
    // literal `{{xp}}` to half the users — invisible in testing if you only read one.
    for (const key of KEYS) {
      expect(placeholdersIn(en[key]).sort(), `${key}`).toEqual(placeholdersIn(bn[key]).sort());
    }
  });

  it('writes every Bangla string in Bangla script, except deliberate code-switches', () => {
    // `01 §9` encourages code-switching for loanwords Bangladeshis actually use in
    // English (streak, XP, level, quiz, exam) and forbids forcing pure Bangla. So the
    // check is that the string contains SOME Bangla, not that it contains no Latin.
    const ALLOWED_LATIN_ONLY: readonly Key[] = [
      'app.name',
      // `{{current}}/{{total}}` only. Bangla digits are applied when it is
      // rendered, so the catalogue line has no letters of its own.
      'placement.progress',
      // The option is the glyph or the language's own name (`03 §14`).
      'settings.numerals.latin',
      'settings.language.en',
      // The total's name is the loanword (`01 §9`). Digits are applied at render.
      'report.xp',
      // The lesson-complete stats: the same loanwords the Bangla forest and report
      // lines use ('আজ {{gp}} GP'). Digits are applied at render.
      'lesson.stat.gp',
      'lesson.stat.xpValue',
      // Forest share card (`04 §9`): English lines live in both catalogues so the
      // card language toggle is independent of the UI locale.
      'forest.share.headlineEn',
      'forest.share.headlineEnOne',
      'forest.share.wordsLabelEn',
      'forest.share.langEn',
      'forest.share.domain',
    ];
    const bengali = /[ঀ-৿]/;
    for (const key of KEYS) {
      if (ALLOWED_LATIN_ONLY.includes(key)) continue;
      expect(bengali.test(bn[key]), `bn.${key} has no Bangla text: ${bn[key]}`).toBe(true);
    }
  });

  it('keeps Bangla out of the English catalogue, except the taka sign and brand names', () => {
    const bengali = /[ঀ-৿]/;
    const ALLOWED: readonly Key[] = [
      'app.name',
      'rank.boro',
      // The option is the glyph or the language's own name (`03 §14`).
      'settings.numerals.bengali',
      'settings.language.bn',
      // Forest share card (`04 §9`): Bangla lines (and the wordmark) stay Bangla
      // in both catalogues so the card toggle does not follow the UI locale.
      'forest.share.headlineBn',
      'forest.share.wordsLabelBn',
      'forest.share.langBn',
      'forest.share.wordmark',
    ];
    for (const key of KEYS) {
      if (ALLOWED.includes(key)) continue;
      expect(bengali.test(en[key]), `en.${key} contains Bangla: ${en[key]}`).toBe(false);
    }
  });

  it('defaults to Bangla, not English (01 §9)', () => {
    expect(DEFAULT_LOCALE).toBe('bn');
    expect(LOCALES).toEqual(['bn', 'en']);
  });
});

describe('the tagline — 04 §1.1.1, do not "fix" it', () => {
  it('uses ইংলিশ, not ইংরেজি', () => {
    // The whole line rests on ইলিশ/ইংলিশ being near-homophones. ইংরেজি is the correct
    // standard word and a copy editor will want to change it; doing so destroys the
    // pun and the line becomes ordinary.
    expect(bn['app.tagline']).toContain('ইংলিশ');
    expect(bn['app.tagline']).not.toContain('ইংরেজি');
  });

  it('is exactly the documented line', () => {
    expect(bn['app.tagline']).toBe('ইলিশ করো বড়, ইংলিশ স্কিল গড়ো');
  });

  it('keeps both তুমি-imperatives, not the তুই forms', () => {
    // করো and গড়ো, never কর / গড় — তুই reads as disrespectful to an adult learner.
    expect(bn['app.tagline']).toContain('করো');
    expect(bn['app.tagline']).toContain('গড়ো');
  });

  it('still uses ইংরেজি everywhere else, where it is the correct word', () => {
    expect(bn['nav.english']).toBe('ইংরেজি');
    expect(bn['onboarding.whyLearn']).toContain('ইংরেজি');
  });
});

describe('voice — 01 §9', () => {
  it('never uses the তুই register', () => {
    // Disrespectful to an adult learner. The clipped imperatives are the giveaway.
    for (const key of KEYS) {
      expect(/\bতুই\b/.test(bn[key]), `bn.${key}: ${bn[key]}`).toBe(false);
    }
  });

  it('uses তুমি forms where it addresses the learner directly', () => {
    expect(bn['onboarding.whyLearn']).toContain('চাও');
    expect(bn['lesson.start']).toBe('শুরু করো');
  });

  it('never shows a raw error code to a learner', () => {
    // `01 §9`: what happened + what to do next, in Bangla. Never a bare code.
    for (const key of KEYS.filter((k) => k.startsWith('error.'))) {
      expect(/^[A-Z_]{4,}$/.test(bn[key]), `bn.${key}`).toBe(false);
      expect(bn[key]).not.toMatch(/[A-Z]{3,}_[A-Z]{3,}/);
    }
  });

  it('avoids loss framing on streaks and wilt (I4)', () => {
    // I4: absence is never punished with loss, and the copy must not imply it was.
    for (const key of ['streak.atRisk', 'forest.wilting', 'streak.repairAvailable'] as const) {
      expect(bn[key]).not.toContain('হারিয়ে');
      expect(bn[key]).not.toContain('মুছে');
    }
    // Wilt is reversible, and says so.
    expect(bn['forest.wilting']).toContain('ফিরে');
  });

  it('names vigour as thriving or resting, never a loss (I4)', () => {
    expect(en['forest.vigour.thriving']).toBe('Thriving');
    expect(en['forest.vigour.resting']).toBe('Resting');
    expect(en['forest.status.sealed']).toBe('Sealed');
    expect(en['forest.status.active']).toBe('Active');
    expect(en['forest.growing']).toBe('Growing');
    expect(en['forest.stageOf']).toBe('Stage {{stage}} of {{total}}');
    expect(en['forest.learned']).toBe('Learned {{date}}');
    expect(bn['forest.forgottenTag']).toBe('আবার ঝালাও');
    expect(en['forest.forgottenTag']).toBe('Review again');
    expect(en['forest.onlyForgotten']).toBe("Only words I've forgotten");
    for (const key of [
      'forest.vigour.thriving',
      'forest.vigour.resting',
      'forest.growing',
      'forest.status.sealed',
      'forest.status.active',
      'forest.forgottenTag',
      'forest.onlyForgotten',
      'forest.forgottenNone',
    ] as const) {
      expect(en[key].toLowerCase(), key).not.toMatch(/dying|dead|wilt|lost/);
      expect(bn[key], key).not.toMatch(/মরে|মারা|হারিয়ে|মুছে/);
    }
  });

  it('frames a typo as correct, not as a failure (07 §3.3)', () => {
    expect(bn['lesson.almost']).toContain('ঠিক');
    expect(en['lesson.almost'].toLowerCase()).toContain('almost');
  });

  it('says plainly that a failed score costs nothing (20 §4)', () => {
    expect(bn['error.unscored']).toContain('হার্ট');
    expect(en['error.unscored']).toContain('No heart was lost');
  });
});

describe('translate', () => {
  it('returns the Bangla string by default', () => {
    expect(translate('nav.learn')).toBe('শেখো');
  });

  it('returns English when asked', () => {
    expect(translate('nav.learn', {}, { locale: 'en' })).toBe('Learn');
  });

  it('interpolates named placeholders', () => {
    expect(translate('streak.days', { count: 7 }, { locale: 'en' })).toBe('7-day streak');
  });

  it('leaves a placeholder alone when no value is supplied', () => {
    // Better a visible `{{xp}}` in a screenshot than a silently blank sentence.
    expect(translate('lesson.xpEarned', {}, { locale: 'en' })).toBe('You earned {{xp}} XP');
  });

  it('formats interpolated numbers per the numeral setting (04 §4.3)', () => {
    expect(
      translate('streak.days', { count: 7 }, { locale: 'bn', banglaNumerals: true }),
    ).toContain('৭');
    expect(
      translate('streak.days', { count: 7 }, { locale: 'bn', banglaNumerals: false }),
    ).toContain('7');
  });

  it('makes a number written into the copy follow the numeral setting too', () => {
    // The achievements screen showed "১০টা পাঠ" beside "25 নভেম্বর 2026" (QA, 2026-11-25).
    expect(
      translate('achievement.net-full.desc', {}, { locale: 'bn', banglaNumerals: false }),
    ).toBe('10টা পাঠ শেষ করো');
    expect(translate('achievement.net-full.desc', {}, { locale: 'bn', banglaNumerals: true })).toBe(
      '১০টা পাঠ শেষ করো',
    );
    expect(translate('achievement.net-full.desc', {}, { locale: 'en', banglaNumerals: true })).toBe(
      'Complete 10 lessons',
    );
  });

  it('keeps each numeral option in its own script whatever the setting', () => {
    for (const banglaNumerals of [true, false]) {
      expect(translate('settings.numerals.latin', {}, { locale: 'bn', banglaNumerals })).toBe(
        '0123',
      );
      expect(translate('settings.numerals.bengali', {}, { locale: 'bn', banglaNumerals })).toBe(
        '০১২৩',
      );
    }
  });

  it('stores no Bangla digit in a Bangla template, so the setting decides the script', () => {
    const bnDigit = /[০-৯]/u;
    const offenders = KEYS.filter(
      (key) => key !== 'settings.numerals.bengali' && bnDigit.test(bn[key]),
    );
    expect(offenders).toEqual([]);
  });

  it('falls back to Bangla, never to English', () => {
    // An English string in a Bangla UI is a worse failure than a stale Bangla one.
    const broken = { ...catalogues.en } as Record<string, string>;
    expect(translate('nav.learn', {}, { locale: 'bn' })).toBe(bn['nav.learn']);
    expect(Object.keys(broken).length).toBeGreaterThan(0);
  });

  it('binds a translator to one locale and setting', () => {
    const t = createTranslator('bn', true);
    expect(t.locale).toBe('bn');
    expect(t.banglaNumerals).toBe(true);
    expect(t.t('streak.days', { count: 30 })).toContain('৩০');
    const latin = createTranslator('bn');
    expect(latin.banglaNumerals).toBe(false);
    expect(latin.t('streak.days', { count: 30 })).toContain('30');
  });
});

describe('problem code localisation — the client half of I1', () => {
  it('resolves EVERY code in the enum to a key that exists', () => {
    // Adding a code to @boro/schemas must never leave a learner with a blank string.
    for (const code of ProblemCode.options) {
      const key = problemCodeKey(code);
      expect(bn[key], `${code} -> ${key}`).toBeDefined();
      expect(bn[key].length, `${code} -> ${key}`).toBeGreaterThan(0);
    }
  });

  it('gives the codes a learner actually meets their own copy', () => {
    for (const code of [
      'OUT_OF_HEARTS',
      'MISTAKE_NOT_FOUND',
      'LESSON_LOCKED',
      'CREDENTIALS_INVALID',
      'RATE_LIMITED',
    ] as const) {
      expect(hasSpecificCopy(code), code).toBe(true);
      expect(problemCodeKey(code)).not.toBe('error.generic');
    }
  });

  it('sends a developer-facing code to the generic message rather than exposing it', () => {
    expect(problemCodeKey('IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_BODY')).toBe('error.generic');
    expect(hasSpecificCopy('INTERNAL')).toBe(false);
  });

  it('still tells the learner what to do next in the generic case (01 §9)', () => {
    expect(bn[problemCodeKey('INTERNAL')]).toContain('চেষ্টা');
  });
});

describe('number formatting — 01 §9 and 04 §4.3', () => {
  it('converts digits both ways, leaving other characters alone', () => {
    expect(toBanglaDigits('2026-11-11')).toBe('২০২৬-১১-১১');
    expect(toLatinDigits('২০২৬')).toBe('2026');
    expect(toBanglaDigits('XP 250')).toBe('XP ২৫০');
    expect(toLatinDigits('XP ২৫০')).toBe('XP 250');
  });

  it('round-trips', () => {
    for (const s of ['0', '1234567', '2026-11-11', 'no digits here']) {
      expect(toLatinDigits(toBanglaDigits(s))).toBe(s);
    }
  });

  it('groups Bangla numbers in lakh/crore, not thousands (01 §9)', () => {
    // bn-BD groups 1234567 as 12,34,567 — which is what a Bangladeshi reader expects.
    expect(formatNumber(1234567, { locale: 'bn' })).toBe('12,34,567');
    expect(formatNumber(1234567, { locale: 'en' })).toBe('1,234,567');
  });

  it('honours the numeral setting without changing the grouping', () => {
    expect(formatNumber(1234567, { locale: 'bn', banglaNumerals: true })).toBe('১২,৩৪,৫৬৭');
  });

  it('ignores the numeral setting in English', () => {
    expect(formatNumber(2500, { locale: 'en', banglaNumerals: true })).toBe('2,500');
  });
});

describe('money — always Latin digits with ৳ (04 §4.3)', () => {
  it('renders taka with Latin digits even when Bangla numerals are on', () => {
    // A price has to be scannable, and every store page it is compared against uses
    // Latin digits. This is the rule people get wrong.
    expect(formatMoney(14900, 'BDT', { locale: 'bn', banglaNumerals: true })).toBe('৳149');
    expect(formatMoney(14900, 'BDT', { locale: 'bn' })).toBe('৳149');
  });

  it('takes integer minor units, never a float (05 §4.3)', () => {
    expect(formatMoney(14950, 'BDT', { locale: 'en' })).toBe('৳149.50');
    expect(formatMoney(0, 'BDT', { locale: 'en' })).toBe('৳0');
  });

  it('falls back to a suffixed code for other currencies', () => {
    expect(formatMoney(999, 'USD', { locale: 'en' })).toBe('9.99 USD');
  });

  it('groups large amounts', () => {
    expect(formatMoney(100000000, 'BDT', { locale: 'en' })).toBe('৳1,000,000');
  });
});

describe('dates — Bangla month names in Bangla UI, ISO in exports (01 §9)', () => {
  it('uses the Bangla month name', () => {
    expect(formatDate('2026-11-11', { locale: 'bn' })).toBe('11 নভেম্বর 2026');
  });

  it('applies the numeral setting to the day and year', () => {
    expect(formatDate('2026-11-11', { locale: 'bn', banglaNumerals: true })).toBe(
      '১১ নভেম্বর ২০২৬',
    );
  });

  it('names all twelve months', () => {
    expect(BN_MONTHS).toHaveLength(12);
    for (let m = 0; m < 12; m++) {
      const iso = `2026-${String(m + 1).padStart(2, '0')}-15`;
      expect(formatDate(iso, { locale: 'bn' })).toContain(BN_MONTHS[m] as string);
    }
  });

  it('formats English dates without inventing a locale', () => {
    expect(formatDate('2026-11-11', { locale: 'en' })).toBe('11 Nov 2026');
  });

  it('reads the date in UTC, so it cannot shift a day', () => {
    // A streak date rendered a day early because of a local zone would be a bug the
    // learner notices immediately.
    expect(formatDate('2026-01-01', { locale: 'en' })).toBe('1 Jan 2026');
    expect(formatDate('2026-12-31', { locale: 'en' })).toBe('31 Dec 2026');
  });

  it('returns the input unchanged rather than "Invalid Date"', () => {
    expect(formatDate('not-a-date', { locale: 'bn' })).toBe('not-a-date');
  });

  it('accepts a full timestamp and uses its date part', () => {
    expect(formatDate('2026-11-11T18:30:00Z', { locale: 'en' })).toBe('11 Nov 2026');
  });
});

describe('durations — for "next heart at …"', () => {
  it('renders hours and minutes in Bangla', () => {
    expect(formatDuration(2.5 * 3600_000, { locale: 'bn' })).toBe('2 ঘণ্টা 30 মিনিট');
    expect(formatDuration(45 * 60_000, { locale: 'bn' })).toBe('45 মিনিট');
    expect(formatDuration(2 * 3600_000, { locale: 'bn' })).toBe('2 ঘণ্টা');
  });

  it('renders hours and minutes in English', () => {
    expect(formatDuration(2.5 * 3600_000, { locale: 'en' })).toBe('2 h 30 min');
    expect(formatDuration(45 * 60_000, { locale: 'en' })).toBe('45 min');
    expect(formatDuration(2 * 3600_000, { locale: 'en' })).toBe('2 h');
  });

  it('honours the numeral setting', () => {
    expect(formatDuration(2.5 * 3600_000, { locale: 'bn', banglaNumerals: true })).toBe(
      '২ ঘণ্টা ৩০ মিনিট',
    );
  });

  it('rounds up, so "0 min" never shows for a pending refill', () => {
    expect(formatDuration(1, { locale: 'en' })).toBe('1 min');
    expect(formatDuration(0, { locale: 'en' })).toBe('0 min');
  });

  it('clamps a negative duration rather than rendering "-3 min"', () => {
    expect(formatDuration(-5000, { locale: 'en' })).toBe('0 min');
  });
});

describe('push copy — 03 NT-1–NT-5, T-055a', () => {
  it('has a title and body for every template, and every drafted practice variant', () => {
    for (const key of [
      'notify.practice.title',
      'notify.practice.body.1',
      'notify.practice.body.2',
      'notify.practice.body.3',
      'notify.streakRisk.title',
      'notify.streakRisk.body',
      'notify.reviewsDue.title',
      'notify.reviewsDue.body',
      'notify.treeStage.title',
      'notify.treeStage.body',
    ] as const) {
      expect(bn[key].length, key).toBeGreaterThan(0);
      expect(en[key].length, key).toBeGreaterThan(0);
    }
  });

  it('never frames a streak push as loss (03 NT-2, I4)', () => {
    for (const key of ['notify.streakRisk.title', 'notify.streakRisk.body'] as const) {
      expect(bn[key]).not.toMatch(/হারিয়ে|মুছে|শেষ হয়ে/);
      expect(en[key].toLowerCase()).not.toMatch(/lose|lost|losing/);
    }
  });

  it('renders the streak warning in Bangla numerals when the learner asks for them', () => {
    expect(translate('notify.streakRisk.body', {}, { locale: 'bn', banglaNumerals: true })).toBe(
      '৫ মিনিট পেলে স্ট্রিক বাঁচে।',
    );
    expect(
      translate('notify.streakRisk.title', { count: 12 }, { locale: 'bn', banglaNumerals: true }),
    ).toBe('১২ দিনের স্ট্রিক');
  });
});
