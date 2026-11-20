import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  SERVER_GRADED_TYPES,
  expectedOf,
  expectedPairsOf,
  gradeAnswer,
  isProductionAnswer,
  isServerGraded,
  spanOverlap,
} from '../grade.js';
import { C } from '../../constants.js';

const PROD = ['fill_blank', 'type_translate_en'];

describe('gradeAnswer — 07 §3.2', () => {
  it('mcq_text and mcq_audio: exact option id against correct ∪ alternates', () => {
    for (const type of ['mcq_text', 'mcq_audio']) {
      const key = { correct: 'a', alternates: ['c'] };
      expect(gradeAnswer({ type }, { kind: 'option', optionId: 'a' }, key)?.ok).toBe(true);
      expect(gradeAnswer({ type }, { kind: 'option', optionId: 'c' }, key)?.ok).toBe(true);
      expect(gradeAnswer({ type }, { kind: 'option', optionId: 'b' }, key)?.ok).toBe(false);
      expect(gradeAnswer({ type }, { kind: 'text', text: 'a' }, key)?.ok).toBe(false);
    }
  });

  it('match_pairs: every pair and only those pairs', () => {
    const key = { correct: [], pairs: { l1: 'r1', l2: 'r2', l3: 'r3' } };
    const item = { type: 'match_pairs' };
    expect(
      gradeAnswer(item, { kind: 'pairs', pairs: { l1: 'r1', l2: 'r2', l3: 'r3' } }, key)?.ok,
    ).toBe(true);
    expect(
      gradeAnswer(item, { kind: 'pairs', pairs: { l1: 'r2', l2: 'r1', l3: 'r3' } }, key)?.ok,
    ).toBe(false);
    expect(gradeAnswer(item, { kind: 'pairs', pairs: { l1: 'r1', l2: 'r2' } }, key)?.ok).toBe(
      false,
    );
    expect(gradeAnswer(item, { kind: 'pairs', pairs: { l1: 'r1' } }, { correct: [] })?.ok).toBe(
      false,
    );
  });

  it('tap_build: exact sequence, or one of the alternate orders', () => {
    const key = { correct: ['t1', 't2', 't3'], alternates: [['t2', 't1', 't3']] };
    const item = { type: 'tap_build' };
    expect(gradeAnswer(item, { kind: 'sequence', tokenIds: ['t1', 't2', 't3'] }, key)?.ok).toBe(
      true,
    );
    expect(gradeAnswer(item, { kind: 'sequence', tokenIds: ['t2', 't1', 't3'] }, key)?.ok).toBe(
      true,
    );
    expect(gradeAnswer(item, { kind: 'sequence', tokenIds: ['t3', 't2', 't1'] }, key)?.ok).toBe(
      false,
    );
    expect(gradeAnswer(item, { kind: 'sequence', tokenIds: ['t1', 't2'] }, key)?.ok).toBe(false);
  });

  it('fill_blank: normalised exact on typed text, or the chosen chip resolved to its text', () => {
    const key = { correct: 'went', alternates: ['had gone'] };
    const item = {
      type: 'fill_blank',
      chips: [
        { id: 'c1', text: 'went' },
        { id: 'c2', text: 'go' },
      ],
    };
    expect(gradeAnswer(item, { kind: 'text', text: '  Went ' }, key)?.ok).toBe(true);
    expect(gradeAnswer(item, { kind: 'text', text: 'had gone' }, key)?.ok).toBe(true);
    expect(gradeAnswer(item, { kind: 'text', text: 'goes' }, key)?.ok).toBe(false);
    expect(gradeAnswer(item, { kind: 'option', optionId: 'c1' }, key)?.ok).toBe(true);
    expect(gradeAnswer(item, { kind: 'option', optionId: 'c2' }, key)?.ok).toBe(false);
    expect(gradeAnswer(item, { kind: 'option', optionId: 'nope' }, key)?.ok).toBe(false);
  });

  it('ignores a malformed alternate and accepts an array-valued correct', () => {
    // A string among tap_build's alternates is not an order; it is skipped, not crashed on.
    const tap = { correct: ['t1', 't2'], alternates: ['t2 t1'] };
    expect(
      gradeAnswer({ type: 'tap_build' }, { kind: 'sequence', tokenIds: ['t2', 't1'] }, tap)?.ok,
    ).toBe(false);
    // An mcq key may list several correct ids.
    const multi = { correct: ['a', 'b'] };
    expect(gradeAnswer({ type: 'mcq_text' }, { kind: 'option', optionId: 'b' }, multi)?.ok).toBe(
      true,
    );
  });

  it('word_form: normalised exact — a wrong form is wrong, not a typo', () => {
    const key = { correct: 'went', alternates: [] };
    const item = { type: 'word_form' };
    expect(gradeAnswer(item, { kind: 'text', text: ' Went.' }, key)).toMatchObject({
      ok: true,
      kind: 'exact',
    });
    expect(gradeAnswer(item, { kind: 'text', text: 'wenr' }, key)?.ok).toBe(false);
    expect(gradeAnswer(item, { kind: 'text', text: 'goed' }, key)?.ok).toBe(false);
    expect(gradeAnswer(item, { kind: 'option', optionId: 'went' }, key)?.ok).toBe(false);
  });

  it('type_translate_en, dictation, mnemonic_recall: fuzzy — a slip is a correct typo', () => {
    for (const type of ['type_translate_en', 'dictation', 'mnemonic_recall']) {
      const key = { correct: 'I am going to the market', alternates: ["I'm going to the market"] };
      expect(
        gradeAnswer({ type }, { kind: 'text', text: "I'm going to the market." }, key),
      ).toMatchObject({ ok: true, kind: 'exact' });
      expect(
        gradeAnswer({ type }, { kind: 'text', text: 'I am going to the markte' }, key),
      ).toMatchObject({ ok: true, kind: 'typo', corrected: 'I am going to the market' });
      expect(gradeAnswer({ type }, { kind: 'text', text: 'I went home' }, key)?.ok).toBe(false);
      expect(gradeAnswer({ type }, { kind: 'option', optionId: 'x' }, key)?.ok).toBe(false);
    }
  });

  it('dictation is punctuation-lenient', () => {
    const key = { correct: 'Where is the bus stop?' };
    expect(
      gradeAnswer({ type: 'dictation' }, { kind: 'text', text: 'where is the bus stop' }, key),
    ).toMatchObject({ ok: true, kind: 'exact' });
  });

  it('error_correct: the right span (≥ 60% overlap) AND a matching fix', () => {
    // "He go to school." — the mistake is "go" at [3, 5).
    const key = { correct: 'goes', alternates: [], span: { start: 3, end: 5 } };
    const item = { type: 'error_correct' };
    const answer = (start: number, end: number, text: string) => ({
      kind: 'span_and_text' as const,
      span: { start, end },
      text,
    });
    expect(gradeAnswer(item, answer(3, 5, 'goes'), key)).toMatchObject({ ok: true, kind: 'exact' });
    // A slightly wide tap still finds it: [3, 6) over [3, 5) is 2/3.
    expect(gradeAnswer(item, answer(3, 6, 'goes'), key)?.ok).toBe(true);
    // Tapping the whole sentence does not.
    expect(gradeAnswer(item, answer(0, 16, 'goes'), key)?.ok).toBe(false);
    // The right place with the wrong fix is wrong; a typo in the fix is a typo.
    expect(gradeAnswer(item, answer(3, 5, 'went'), key)?.ok).toBe(false);
    expect(gradeAnswer(item, answer(3, 5, 'goess'), key)).toMatchObject({ ok: true, kind: 'typo' });
    // The wrong place, however good the fix.
    expect(gradeAnswer(item, answer(6, 8, 'goes'), key)?.ok).toBe(false);
    // No span in the key, or a plain text answer: wrong, never a throw.
    expect(gradeAnswer(item, answer(3, 5, 'goes'), { correct: 'goes' })?.ok).toBe(false);
    expect(gradeAnswer(item, { kind: 'text', text: 'goes' }, key)?.ok).toBe(false);
  });

  it('refuses a type it does not grade, rather than guessing', () => {
    expect(gradeAnswer({ type: 'speak_repeat' }, { kind: 'skipped' }, { correct: 'x' })).toBeNull();
    expect(isServerGraded('sentence_transform')).toBe(false);
    expect(isServerGraded('dictation')).toBe(true);
    expect(SERVER_GRADED_TYPES.every(isServerGraded)).toBe(true);
  });

  it('never throws, whatever the answer shape (an old client must not 500 a lesson)', () => {
    fc.assert(
      fc.property(
        fc.constantFrom(...SERVER_GRADED_TYPES),
        fc.constantFrom('option', 'text', 'sequence', 'pairs', 'skipped', 'parts'),
        (type, kind) => {
          const r = gradeAnswer({ type }, { kind }, { correct: 'a', pairs: { l: 'r' } });
          expect(r?.ok).toBe(false);
        },
      ),
    );
  });
});

describe('spanOverlap — GQ24 (intersection over union)', () => {
  const span = fc
    .tuple(fc.nat({ max: 200 }), fc.nat({ max: 200 }))
    .map(([a, b]) => ({ start: Math.min(a, b), end: Math.max(a, b) }));

  it('is symmetric, within 0..1, and 1 only for the same non-empty span', () => {
    fc.assert(
      fc.property(span, span, (a, b) => {
        const o = spanOverlap(a, b);
        expect(o).toBe(spanOverlap(b, a));
        expect(o).toBeGreaterThanOrEqual(0);
        expect(o).toBeLessThanOrEqual(1);
        if (o === 1) expect(a).toEqual(b);
      }),
    );
  });

  it('gives an empty, inverted or disjoint span no overlap', () => {
    expect(spanOverlap({ start: 3, end: 3 }, { start: 3, end: 5 })).toBe(0);
    expect(spanOverlap({ start: 5, end: 3 }, { start: 3, end: 5 })).toBe(0);
    expect(spanOverlap({ start: 0, end: 2 }, { start: 2, end: 4 })).toBe(0);
  });

  it('a span that swallows the mistake plus more than its own length falls under the bar', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 20 }), fc.integer({ min: 0, max: 100 }), (len, at) => {
        const key = { start: at, end: at + len };
        const wide = { start: at, end: at + len * 2 };
        expect(spanOverlap(wide, key)).toBeLessThan(C.scoring.errorSpanMinOverlap);
      }),
    );
  });
});

describe('isProductionAnswer — 07 §2.2', () => {
  it('counts an error_correct fix as production', () => {
    const answer = { kind: 'span_and_text', span: { start: 0, end: 1 }, text: 'x' };
    expect(isProductionAnswer({ type: 'error_correct' }, answer, ['error_correct'])).toBe(true);
  });

  it('counts a typed fill_blank as production and a tapped chip as not', () => {
    expect(isProductionAnswer({ type: 'fill_blank' }, { kind: 'text', text: 'x' }, PROD)).toBe(
      true,
    );
    expect(
      isProductionAnswer({ type: 'fill_blank' }, { kind: 'option', optionId: 'c' }, PROD),
    ).toBe(false);
    expect(isProductionAnswer({ type: 'mcq_text' }, { kind: 'option', optionId: 'a' }, PROD)).toBe(
      false,
    );
  });

  it('reveals the key primary answer', () => {
    expect(expectedOf({ correct: ['t1', 't2'] })).toEqual(['t1', 't2']);
  });

  it('returns the pairs map for a pairs key and nothing otherwise', () => {
    const pairs = { l1: 'r1', l2: 'r2' };
    expect(expectedPairsOf({ correct: [], pairs })).toEqual(pairs);
    expect(expectedPairsOf({ correct: [], pairs: {} })).toEqual({});
    expect(expectedPairsOf({ correct: 'a' })).toBeUndefined();
    expect(expectedPairsOf({ correct: ['t1', 't2'] })).toBeUndefined();
  });
});
