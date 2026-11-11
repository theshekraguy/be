import { describe, expect, it } from 'vitest';
import { RATINGS } from '../types.js';
import { defaultMedian, deriveRating, ratingFor, thresholds } from '../rating.js';
import type { Outcome } from '../types.js';

const base: Outcome = {
  correct: true,
  attemptNo: 1,
  usedHint: false,
  usedExplain: false,
  elapsedMs: 5_000,
  productionType: false,
};

const T = { fastThresholdMs: 2_000, slowThresholdMs: 20_000 };

describe('deriveRating — 07 §2.2, the most important product decision in the SRS layer', () => {
  it('maps a wrong answer to AGAIN, whatever else happened', () => {
    for (const extra of [{}, { attemptNo: 3 }, { usedHint: true }, { elapsedMs: 1 }]) {
      expect(deriveRating({ ...base, correct: false, ...extra }, T)).toBe(RATINGS.AGAIN);
    }
  });

  it('maps a retry to HARD — the first retrieval failed', () => {
    expect(deriveRating({ ...base, attemptNo: 2 }, T)).toBe(RATINGS.HARD);
  });

  it('maps scaffolding to HARD — unaided recall is unproven', () => {
    expect(deriveRating({ ...base, usedHint: true }, T)).toBe(RATINGS.HARD);
    expect(deriveRating({ ...base, usedExplain: true }, T)).toBe(RATINGS.HARD);
  });

  it('maps a typo match to HARD, never EASY (07 §3.3)', () => {
    expect(
      deriveRating({ ...base, productionType: true, elapsedMs: 500, typoMatch: true }, T),
    ).toBe(RATINGS.HARD);
  });

  it('maps slow recall to HARD', () => {
    expect(deriveRating({ ...base, elapsedMs: 25_000 }, T)).toBe(RATINGS.HARD);
  });

  it('awards EASY only on a production type', () => {
    // A fast tap on a 3-option multiple choice is not evidence of strong memory, and
    // treating it as such inflates intervals and wrecks retention.
    expect(deriveRating({ ...base, elapsedMs: 500, productionType: true }, T)).toBe(RATINGS.EASY);
    expect(deriveRating({ ...base, elapsedMs: 500, productionType: false }, T)).toBe(RATINGS.GOOD);
  });

  it('maps an ordinary correct answer to GOOD', () => {
    expect(deriveRating(base, T)).toBe(RATINGS.GOOD);
  });

  it('treats the thresholds as strict bounds', () => {
    expect(deriveRating({ ...base, elapsedMs: T.slowThresholdMs }, T)).toBe(RATINGS.GOOD);
    expect(deriveRating({ ...base, elapsedMs: T.fastThresholdMs, productionType: true }, T)).toBe(
      RATINGS.GOOD,
    );
  });
});

describe('thresholds — derived per exercise, never global (07 §2.2)', () => {
  it('scales both thresholds from the item’s own median', () => {
    expect(thresholds({ type: 'mcq_text', medianElapsedMs: 10_000 })).toEqual({
      fastThresholdMs: 5_500,
      slowThresholdMs: 22_000,
    });
  });

  it('falls back to a per-type median before an item has data', () => {
    const tap = thresholds({ type: 'mcq_text', medianElapsedMs: null });
    const typed = thresholds({ type: 'type_translate_en', medianElapsedMs: null });
    // A typing exercise is legitimately slower than a tap, which is the whole reason
    // a global threshold would be wrong.
    expect(typed.slowThresholdMs).toBeGreaterThan(tap.slowThresholdMs);
  });

  it('gives an unknown type a middling median rather than zero', () => {
    expect(defaultMedian('something_new')).toBeGreaterThan(0);
  });

  it('covers every type the catalogue defines', () => {
    for (const t of [
      'mcq_text',
      'speak_monologue',
      'write_essay',
      'mnemonic_recall',
      'error_correct',
    ]) {
      expect(defaultMedian(t)).toBeGreaterThan(0);
    }
  });
});

describe('ratingFor', () => {
  it('derives from an outcome plus the item stats in one call', () => {
    expect(
      ratingFor(
        { ...base, elapsedMs: 1_000, productionType: true },
        { type: 'type_translate_en', medianElapsedMs: 10_000 },
      ),
    ).toBe(RATINGS.EASY);
  });
});
