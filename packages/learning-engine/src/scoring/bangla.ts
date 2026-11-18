import { avroCandidates, looksRomanised } from './avro.js';
import { levenshtein, similarity } from './levenshtein.js';
import { codePointLength, isTypoEdit } from './shortAnswer.js';
import type { MatchResult } from './types.js';

/**
 * Bangla input tolerance — `07 §3.4`, and `02 §7.4`.
 *
 * The invariant this file exists to uphold: **when the skill being assessed is
 * English comprehension, a Bangla spelling slip is never marked wrong.** `20 §6.3`
 * lists this among the things that must ship whole, with the reason stated plainly:
 * "Marking a learner wrong for an ই/ঈ slip will lose you that learner."
 */

/**
 * Orthographic variants Bangla writers genuinely confuse — `07 §3.4`.
 *
 * These are not typos in the usual sense. ন/ণ and শ/ষ/স are historical spellings with
 * identical modern pronunciation; which one a word takes is memorised, not derived.
 * Penalising them tests Bangla orthography, which is not the skill under assessment.
 */
export const EQUIV_CLASSES: readonly (readonly string[])[] = [
  ['ি', 'ী'], // i-kar length
  ['ু', 'ূ'], // u-kar length
  ['ন', 'ণ'], // na / murdhanya-na
  ['শ', 'ষ', 'স'], // the three sibilants
  ['জ', 'য'], // ja / ya
  ['র', 'ড়', 'ঢ়'],
  ['ঙ', 'ং'],
];

const ZERO_WIDTH = /[‌‍]/g;
const BN_PUNCTUATION = /[।.,!?;:]/g;

/**
 * NFC plus the removals `02 §7.4` names. Zero-width joiners are stripped because a
 * Bangla keyboard inserts them inconsistently and they are semantically irrelevant
 * here; `06 §0` likewise says never store stray joiners.
 */
export function normalizeBn(s: string): string {
  return s
    .normalize('NFC')
    .replace(ZERO_WIDTH, '')
    .replace(BN_PUNCTUATION, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Variant -> canonical, longest variant first.
 *
 * Replacement is by SUBSTRING, not per character: ড়, ঢ় and য় are two code points
 * each (consonant + nukta U+09BC) and stay that way under NFC, because Bangla nukta
 * forms are in Unicode's composition-exclusion list. A per-character map silently
 * misses all three.
 */
const VARIANT_TO_CANONICAL: ReadonlyArray<readonly [string, string]> = EQUIV_CLASSES.flatMap(
  (cls) => cls.slice(1).map((v) => [v, cls[0] as string] as const),
).sort((a, b) => b[0].length - a[0].length);

/** U+09CD, the virama that binds a conjunct. */
const HASANTA = '\u09CD';

/**
 * Collapses each equivalence class to one member, for a LENIENT comparison only.
 *
 * It also treats the **hasanta as optional**, which goes beyond the classes
 * `07 §3.4` lists. The reason: a decomposed conjunct is the same word with the
 * binder missing — শবদ for শব্দ, কষমা for ক্ষমা — and a Bangla keyboard drops it
 * easily. No pair of distinct Bangla words differs only by a hasanta, so nothing is
 * conflated, and `07 §3.4`'s stated invariant ("a Bangla spelling slip is never
 * marked wrong when the skill is English comprehension") covers it squarely.
 *
 * Because it is an extension rather than something the doc spells out, it is raised
 * as AQ1 in `07 §15` for a founder ruling.
 */
export function canonicalizeBn(s: string): string {
  let out = normalizeBn(s);
  for (const [variant, canonical] of VARIANT_TO_CANONICAL) {
    out = out.split(variant).join(canonical);
  }
  return out.split(HASANTA).join('');
}

/** `07 §3.4`: Bangla is matched a little more generously than English. */
export const BN_FUZZY_THRESHOLD = 0.82;

/**
 * Four passes, in order of how much benefit of the doubt each gives:
 *   1. exact      — normalised, identical
 *   2. spelling   — differs only by an equivalence class; correct, gently noted
 *   3. translit   — romanised input that transliterates to the target
 *   4. typo       — one edit when the canonical target is ≤ 4 code points,
 *                   otherwise within the fuzzy threshold (`07 §15.1` AQ4)
 *
 * Everything from `spelling` down is still `ok: true`. Only `wrong` is wrong.
 */
export function checkBnAnswer(given: string, targets: readonly string[]): MatchResult {
  if (targets.length === 0) return { ok: false, kind: 'wrong' };

  const gExact = normalizeBn(given);
  if (gExact.length === 0) return { ok: false, kind: 'wrong' };

  for (const t of targets) {
    if (normalizeBn(t) === gExact) return { ok: true, kind: 'exact' };
  }

  const gCanon = canonicalizeBn(given);
  for (const t of targets) {
    if (canonicalizeBn(t) === gCanon) {
      // Correct. The UI may note the spelling; it must not take a heart or mark wrong.
      return { ok: true, kind: 'spelling', corrected: t };
    }
  }

  // Romanised input is ambiguous, so every reading gets a chance before the learner
  // is told they are wrong (`avroCandidates`).
  const romanised = looksRomanised(given);
  const candidates = romanised ? avroCandidates(given).map(canonicalizeBn) : [];
  if (romanised) {
    for (const t of targets) {
      const tc = canonicalizeBn(t);
      if (candidates.includes(tc)) return { ok: true, kind: 'transliterated', corrected: t };
    }
  }

  // The fuzzy pass compares the TRANSLITERATED forms too, not only the raw input.
  // Comparing ASCII "mach" against মাছ scores ~0 and tells us nothing; comparing
  // মাচ against মাছ is the comparison that means something.
  const forms = [gCanon, ...candidates];
  // Length is the canonical target: that is the string `levenshtein` compares.
  // A hasanta that canonicalisation drops does not keep a 4-code-point word on
  // the long-word threshold.
  let bestTypo: { target: string; similarity: number } | null = null;
  let bestSimilarity = -1;
  for (const t of targets) {
    const tc = canonicalizeBn(t);
    const targetLen = codePointLength(tc);
    for (const form of forms) {
      const distance = levenshtein(form, tc);
      const score = similarity(form, tc);
      if (score > bestSimilarity) bestSimilarity = score;
      if (!isTypoEdit(distance, score, targetLen, BN_FUZZY_THRESHOLD)) continue;
      if (bestTypo === null || score > bestTypo.similarity) {
        bestTypo = { target: t, similarity: score };
      }
    }
  }
  if (bestTypo !== null) {
    return { ok: true, kind: 'typo', similarity: bestTypo.similarity, corrected: bestTypo.target };
  }

  return { ok: false, kind: 'wrong', similarity: bestSimilarity };
}

export { levenshtein };
