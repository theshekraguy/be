import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  SERVER_GRADED_TYPES,
  expectedOf,
  gradeAnswer,
  isProductionAnswer,
  isServerGraded,
} from '../grade.js';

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

  it('refuses a type it does not grade, rather than guessing', () => {
    expect(gradeAnswer({ type: 'speak_repeat' }, { kind: 'skipped' }, { correct: 'x' })).toBeNull();
    expect(isServerGraded('dictation')).toBe(false);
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

describe('isProductionAnswer — 07 §2.2', () => {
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
});
