import { describe, expect, it } from 'vitest';
import { nextRun, shownRun } from '../run';

describe('the টানা run (04 §6.9)', () => {
  it('grows on a first-try correct answer', () => {
    expect(nextRun(0, true, 1)).toBe(1);
    expect(nextRun(2, true, 1)).toBe(3);
  });
  it('ends on a miss or on a re-asked item, even when that is correct', () => {
    expect(nextRun(4, false, 1)).toBe(0);
    expect(nextRun(4, true, 2)).toBe(0);
  });
  it('treats a broken run value as zero', () => {
    expect(nextRun(Number.NaN, true, 1)).toBe(1);
    expect(nextRun(-3, true, 1)).toBe(1);
  });
  it('shows the graded answer before continue commits it', () => {
    expect(shownRun(2, undefined, 1)).toBe(2);
    expect(shownRun(2, { correct: true }, 1)).toBe(3);
    expect(shownRun(2, { correct: false }, 1)).toBe(0);
  });
});
