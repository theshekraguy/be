import { describe, expect, it } from 'vitest';
import type { SubmitAnswerResponse } from '@boro/schemas';
import { autoOpenKey } from '../explain';

const EXPLAIN_ID = '01932000-0000-7000-8000-0000000000b2';
const ATTEMPT = 'item-1:1';

function graded(
  partial: Partial<Pick<SubmitAnswerResponse, 'correct' | 'explanationId' | 'autoOpenExplanation'>>,
): SubmitAnswerResponse {
  return {
    correct: partial.correct ?? false,
    matchKind: partial.correct === true ? 'exact' : 'wrong',
    explanationId: partial.explanationId === undefined ? EXPLAIN_ID : partial.explanationId,
    autoOpenExplanation: partial.autoOpenExplanation ?? false,
    hearts: { hearts: 5, max: 5, nextRefillAt: null, enabled: true },
    comboMultiplier: 1,
    srsUpdate: null,
    tierShift: 0,
  };
}

describe('autoOpenKey', () => {
  it('is null for a right answer with an id (button only — no auto-open)', () => {
    expect(
      autoOpenKey(
        graded({ correct: true, explanationId: EXPLAIN_ID, autoOpenExplanation: false }),
        ATTEMPT,
      ),
    ).toBeNull();
  });

  it('returns a key when wrong and autoOpenExplanation is true', () => {
    expect(
      autoOpenKey(
        graded({ correct: false, explanationId: EXPLAIN_ID, autoOpenExplanation: true }),
        ATTEMPT,
      ),
    ).toBe(`${EXPLAIN_ID}:${ATTEMPT}`);
  });

  it('returns the same key for the same response twice (hook must not reopen)', () => {
    const once = graded({ autoOpenExplanation: true });
    const first = autoOpenKey(once, ATTEMPT);
    const second = autoOpenKey(once, ATTEMPT);
    expect(first).toBe(`${EXPLAIN_ID}:${ATTEMPT}`);
    expect(second).toBe(first);
  });

  it('returns a new key when the attempt identity changes', () => {
    const response = graded({ autoOpenExplanation: true });
    expect(autoOpenKey(response, 'item-1:1')).toBe(`${EXPLAIN_ID}:item-1:1`);
    expect(autoOpenKey(response, 'item-1:2')).toBe(`${EXPLAIN_ID}:item-1:2`);
  });

  it('is null when there is no response, no id, auto-open is off, or no attempt', () => {
    expect(autoOpenKey(undefined, ATTEMPT)).toBeNull();
    expect(
      autoOpenKey(graded({ explanationId: null, autoOpenExplanation: true }), ATTEMPT),
    ).toBeNull();
    expect(
      autoOpenKey(graded({ explanationId: EXPLAIN_ID, autoOpenExplanation: false }), ATTEMPT),
    ).toBeNull();
    expect(autoOpenKey(graded({ autoOpenExplanation: true }), null)).toBeNull();
  });
});
