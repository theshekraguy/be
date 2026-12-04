import { bn, translate, type BnKey, type Locale } from '@boro/i18n';
import type { PushCandidate, PushTemplate } from '@boro/learning-engine';

/**
 * A push's title and body, from `packages/i18n` only (I1, `05 §12` "templates live in
 * packages/i18n"). A push is the one place the server renders prose: the OS shows it, not
 * the app. Every line comes from a `notify.*` key; nothing is built from free text, and
 * nothing private (notes, journal, mistakes) is ever interpolated (I10, AQ37).
 */
const KEYS: Record<PushTemplate, { readonly title: BnKey; readonly body: BnKey }> = {
  practice: { title: 'notify.practice.title', body: 'notify.practice.body.1' },
  streak_risk: { title: 'notify.streakRisk.title', body: 'notify.streakRisk.body' },
  reviews_due: { title: 'notify.reviewsDue.title', body: 'notify.reviewsDue.body' },
  tree_stage: { title: 'notify.treeStage.title', body: 'notify.treeStage.body' },
};

function isKey(key: string): key is BnKey {
  return Object.hasOwn(bn, key);
}

/** `ui_locale` is `bn-BD` or an `en…` tag; anything else is Bangla, the default (`01 §9`). */
export function pushLocale(uiLocale: string): Locale {
  return uiLocale.startsWith('en') ? 'en' : 'bn';
}

export function renderPush(
  c: PushCandidate,
  locale: Locale,
  banglaNumerals: boolean,
): { readonly title: string; readonly body: string } {
  const opts = { locale, banglaNumerals };
  const keys = KEYS[c.template];
  // The practice reminder rotates (`03 NT-1`); a variant with no copy falls back to the first.
  const variantKey = `notify.practice.body.${c.variant ?? 1}`;
  const bodyKey = c.template === 'practice' && isKey(variantKey) ? variantKey : keys.body;
  const values: Record<string, string | number> = { ...c.values };
  const species = c.values['species'];
  if (typeof species === 'string') {
    const speciesKey = `forest.species.${species}`;
    values['species'] = isKey(speciesKey) ? translate(speciesKey, {}, opts) : species;
  }
  return {
    title: translate(keys.title, values, opts),
    body: translate(bodyKey, values, opts),
  };
}
