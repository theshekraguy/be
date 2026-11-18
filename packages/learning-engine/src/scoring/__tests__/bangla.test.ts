import { describe, expect, it } from 'vitest';
import {
  ALL_VECTORS,
  CONJUNCT_VECTORS,
  HASANTA_VECTORS,
  I_KAR_VECTORS,
  ROMANISED_VECTORS,
  SIBILANT_VECTORS,
  WRONG_VECTORS,
} from './bangla.fixtures.js';
import {
  BN_FUZZY_THRESHOLD,
  EQUIV_CLASSES,
  canonicalizeBn,
  checkBnAnswer,
  normalizeBn,
} from '../bangla.js';
import { avroCandidates, avroToUnicode, looksRomanised } from '../avro.js';

describe('normalizeBn', () => {
  it('strips stray zero-width joiners (06 §0: never store stray joiners)', () => {
    expect(normalizeBn('শব্‌দ')).toBe('শব্দ');
    expect(normalizeBn('শব্‍দ')).toBe('শব্দ');
  });

  it('strips the দাড়ি and collapses whitespace', () => {
    expect(normalizeBn('আমি ভাত খাই।')).toBe('আমি ভাত খাই');
    expect(normalizeBn('  আমি   ভাত  ')).toBe('আমি ভাত');
  });

  it('is idempotent', () => {
    const once = normalizeBn('আমি  ভাত খাই।');
    expect(normalizeBn(once)).toBe(once);
  });
});

describe('canonicalizeBn', () => {
  it('collapses each equivalence class onto its first member (07 §3.4)', () => {
    for (const cls of EQUIV_CLASSES) {
      const canon = cls[0] as string;
      for (const variant of cls) {
        expect(canonicalizeBn(variant), `${variant} -> ${canon}`).toBe(canon);
      }
    }
  });

  it('leaves characters outside the classes alone', () => {
    expect(canonicalizeBn('ক')).toBe('ক');
    expect(canonicalizeBn('আমি')).toBe(canonicalizeBn('আমী'));
  });

  it('is idempotent', () => {
    const once = canonicalizeBn('বাংলাদেশী');
    expect(canonicalizeBn(once)).toBe(once);
  });
});

describe('the 07 §3.4 test vectors', () => {
  const groups = [
    ['ই-kar / ঈ-kar swaps', I_KAR_VECTORS],
    ['শ/স/ষ and related swaps', SIBILANT_VECTORS],
    ['missing hasanta', HASANTA_VECTORS],
    ['romanised input', ROMANISED_VECTORS],
    ['conjuncts', CONJUNCT_VECTORS],
    ['genuinely wrong', WRONG_VECTORS],
  ] as const;

  for (const [group, vectors] of groups) {
    describe(group, () => {
      for (const v of vectors) {
        it(`${v.label}: ${v.given || '(empty)'} -> ${v.expect}`, () => {
          const result = checkBnAnswer(v.given, v.targets);
          expect(result.kind).toBe(v.expect);
          expect(result.ok).toBe(v.expect !== 'wrong');
        });
      }
    });
  }

  it('upholds the invariant: a Bangla spelling slip is never marked wrong', () => {
    // 07 §3.4's stated invariant, and 20 §6.3's reason for it.
    const slips = [...I_KAR_VECTORS, ...SIBILANT_VECTORS, ...HASANTA_VECTORS];
    for (const v of slips) {
      expect(checkBnAnswer(v.given, v.targets).ok, v.label).toBe(true);
    }
  });

  it('still rejects what is genuinely wrong', () => {
    // Tolerance that accepts everything teaches nothing.
    for (const v of WRONG_VECTORS) {
      expect(checkBnAnswer(v.given, v.targets).ok, v.label).toBe(false);
    }
  });

  it('covers all five categories 07 §3.4 names', () => {
    expect(ALL_VECTORS.length).toBeGreaterThanOrEqual(30);
  });
});

describe('checkBnAnswer', () => {
  it('names the accepted target so the UI can show "প্রায় ঠিক — বানান দেখো"', () => {
    const r = checkBnAnswer('নদি', ['নদী']);
    expect(r.corrected).toBe('নদী');
  });

  it('tries every target, not just the first', () => {
    expect(checkBnAnswer('আগুন', ['পানি', 'মাটি', 'আগুন']).kind).toBe('exact');
  });

  it('returns wrong when there is no target at all', () => {
    expect(checkBnAnswer('আমি', []).ok).toBe(false);
  });

  it('prefers exact over spelling when both are available', () => {
    // A target list containing both forms must not downgrade a correct answer.
    expect(checkBnAnswer('নদী', ['নদি', 'নদী']).kind).toBe('exact');
  });
});

describe('short answers — 07 §15.1 AQ4', () => {
  it('accepts one substitution, insertion, or deletion on a 3- or 4-character target', () => {
    const cases = [
      ['কলন', 'কলম'],
      ['কলমা', 'কলম'],
      ['কল', 'কলম'],
      ['আসার', 'আমার'],
      ['আমারে', 'আমার'],
      ['আমা', 'আমার'],
    ] as const;
    for (const [given, target] of cases) {
      const r = checkBnAnswer(given, [target]);
      expect(r, `${given} / ${target}`).toMatchObject({
        ok: true,
        kind: 'typo',
        corrected: target,
      });
      expect(r.similarity, `${given} / ${target}`).toBeLessThan(BN_FUZZY_THRESHOLD);
    }
  });

  it('rejects two edits on a short target', () => {
    expect(checkBnAnswer('কনত', ['কলম']).kind).toBe('wrong');
    expect(checkBnAnswer('আসান', ['আমার']).kind).toBe('wrong');
  });

  it('counts the canonical target, and a 5-character target uses the threshold', () => {
    // শব্দক is 5 code points and canonicalises to শবদক (4). One edit is a typo
    // only because the length `levenshtein` sees is 4. Similarity is 0.75.
    const conjunct = checkBnAnswer('শবদগ', ['শব্দক']);
    expect(canonicalizeBn('শব্দক')).toBe('শবদক');
    expect(conjunct.kind).toBe('typo');
    expect(conjunct.similarity).toBeCloseTo(0.75, 5);

    // One substitution in বাংলা scores 0.8, under 0.82. One insertion scores
    // 5/6, which the threshold accepts — the short-word rule does not apply.
    expect(checkBnAnswer('বাংলি', ['বাংলা']).ok).toBe(false);
    expect(checkBnAnswer('বাংলি', ['বাংলা']).similarity).toBeCloseTo(0.8, 5);
    const inserted = checkBnAnswer('বাংলার', ['বাংলা']);
    expect(inserted.kind).toBe('typo');
    expect(inserted.similarity).toBeGreaterThanOrEqual(BN_FUZZY_THRESHOLD);
  });

  it('picks the target the rule accepts, and exact still beats a one-edit neighbour', () => {
    // বাংলা is the closer long miss (0.8, under 0.82). বাংল is the one-edit match.
    expect(checkBnAnswer('বাংলি', ['বাংলা', 'বাংল'])).toMatchObject({
      ok: true,
      kind: 'typo',
      corrected: 'বাংল',
    });
    expect(checkBnAnswer('কলম', ['কলন', 'কলম']).kind).toBe('exact');
    // An ই/ঈ slip on a short word stays a spelling note, not a typo.
    expect(checkBnAnswer('নদি', ['নদী']).kind).toBe('spelling');
  });
});

describe('avroToUnicode', () => {
  it('handles the doc’s own example', () => {
    expect(avroToUnicode('ami bhat khai')).toBe('আমি ভাত খাই');
  });

  it('joins consecutive consonants with hasanta', () => {
    expect(avroToUnicode('skul')).toContain('্');
  });

  it('treats the apostrophe as a syllable separator, emitting nothing', () => {
    // Avro's separator: "b'i" is বই (independent vowel), "boi" is বৈ (the kar).
    expect(avroToUnicode("b'i")).toBe('বই');
    expect(avroToUnicode('boi')).toBe('বৈ');
  });

  it('uses the independent vowel at the start and the kar after a consonant', () => {
    expect(avroToUnicode('ami')).toBe('আমি');
    expect(avroToUnicode('i')).toBe('ই');
  });

  it('preserves spaces so a sentence stays a sentence', () => {
    expect(avroToUnicode('ami bhat').split(' ')).toHaveLength(2);
  });

  it('passes unrecognised characters through rather than dropping them', () => {
    expect(avroToUnicode('ami 123')).toContain('123');
  });

  it('is deterministic — the device and the server must agree', () => {
    const once = avroToUnicode('ami bhat khai');
    for (let i = 0; i < 5; i++) expect(avroToUnicode('ami bhat khai')).toBe(once);
  });
});

describe('avroCandidates', () => {
  it('returns the plain transliteration first', () => {
    expect(avroCandidates('mach')[0]).toBe('মাচ');
  });

  it('offers both readings of an ambiguous ch', () => {
    expect(avroCandidates('mach')).toContain('মাছ');
  });

  it('offers both readings of a trailing o', () => {
    expect(avroCandidates('bhalo')).toContain('ভালো');
  });

  it('offers both readings of oi after a consonant', () => {
    expect(avroCandidates('boi')).toContain('বই');
  });

  it('deduplicates and stays bounded', () => {
    const c = avroCandidates('chachachacho');
    expect(new Set(c).size).toBe(c.length);
    expect(c.length).toBeLessThanOrEqual(16);
  });

  it('returns a single candidate when there is no ambiguity', () => {
    expect(avroCandidates('ami')).toEqual(['আমি']);
  });
});

describe('looksRomanised', () => {
  it('accepts ASCII letters and the separator, rejects Bangla and empties', () => {
    expect(looksRomanised('ami bhat khai')).toBe(true);
    expect(looksRomanised("b'i")).toBe(true);
    expect(looksRomanised('আমি')).toBe(false);
    expect(looksRomanised('')).toBe(false);
    expect(looksRomanised('   ')).toBe(false);
    expect(looksRomanised('ami 123')).toBe(false);
  });
});
