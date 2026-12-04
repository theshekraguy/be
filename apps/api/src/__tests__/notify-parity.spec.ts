import { describe, expect, it } from 'vitest';
import { C, NOTIFY_CATEGORIES, type PushCandidate, type PushTemplate } from '@boro/learning-engine';
import { bn } from '@boro/i18n';
import { NotificationCategory, PushTemplateKey } from '@boro/schemas';
import { pushLocale, renderPush } from '../modules/notify/pushCopy.js';

/**
 * T-055a: the categories and push templates live in the engine (which decides) and in
 * the contract (which the app reads). `apps/api` sees both rings, so the parity test
 * lives here (the GQ10 pattern, CLAUDE.md §3.5). Also: every template renders from
 * `packages/i18n` in both languages, and no `{{placeholder}}` is left behind (I1).
 */
const candidate = (template: PushTemplate, over: Partial<PushCandidate> = {}): PushCandidate => ({
  category: 'practice',
  template,
  dedupeKey: 'k',
  variant: null,
  values: { count: 12, species: 'sundari', stage: 3 },
  link: '/',
  ...over,
});

describe('notification parity — T-055a', () => {
  it('gives the engine and the contract the same eight categories', () => {
    expect([...NOTIFY_CATEGORIES].sort()).toEqual([...NotificationCategory.options].sort());
  });

  it('renders every template the contract names, in both languages, with nothing left unfilled', () => {
    for (const template of PushTemplateKey.options) {
      for (const locale of ['bn', 'en'] as const) {
        const { title, body } = renderPush(candidate(template), locale, false);
        expect(title.length, `${template} ${locale}`).toBeGreaterThan(0);
        expect(`${title} ${body}`, `${template} ${locale}`).not.toMatch(/\{\{/);
      }
    }
  });

  it('has copy for every practice variant the engine can pick', () => {
    for (let v = 1; v <= C.notify.practiceVariants; v++) {
      expect(Object.hasOwn(bn, `notify.practice.body.${v}`), `variant ${v}`).toBe(true);
      const a = renderPush(candidate('practice', { variant: v }), 'bn', false).body;
      expect(a).toBe(bn[`notify.practice.body.${v}` as keyof typeof bn]);
    }
    // A variant with no copy falls back to the first rather than showing a key.
    expect(renderPush(candidate('practice', { variant: 99 }), 'bn', false).body).toBe(
      bn['notify.practice.body.1'],
    );
  });

  it('names the species in the learner language and follows the numeral setting', () => {
    expect(renderPush(candidate('tree_stage'), 'bn', true).body).toBe(
      'তোমার সুন্দরী গাছ এখন ধাপ ৩-এ পৌঁছেছে!',
    );
    expect(renderPush(candidate('tree_stage'), 'en', false).body).toBe(
      'Your Sundari tree reached stage 3!',
    );
  });

  it('reads an English UI locale as English and anything else as Bangla', () => {
    expect(pushLocale('en')).toBe('en');
    expect(pushLocale('en-GB')).toBe('en');
    expect(pushLocale('bn-BD')).toBe('bn');
    expect(pushLocale('xx')).toBe('bn');
  });
});
