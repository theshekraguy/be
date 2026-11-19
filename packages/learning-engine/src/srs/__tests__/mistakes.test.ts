import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { MISTAKE_LEDGER } from '../../constants.js';
import { addDays, type LocalDate } from '../../timing/localDay.js';
import { mistakeStep, type MistakeState } from '../mistakes.js';

const DAY = '2026-11-19' as LocalDate;
const open = (over: Partial<MistakeState> = {}): MistakeState => ({
  consecutiveCorrects: 0,
  lastEventOn: DAY,
  resolved: false,
  ...over,
});

/** Applies the rule as the DB does: record resets, credit counts, resolve closes. */
function apply(prev: MistakeState | null, correct: boolean, day: LocalDate): MistakeState | null {
  const step = mistakeStep(prev, correct, day);
  if (step.kind === 'record') return { consecutiveCorrects: 0, lastEventOn: day, resolved: false };
  if (step.kind === 'credit') {
    return {
      consecutiveCorrects: step.consecutiveCorrects,
      lastEventOn: day,
      resolved: step.resolve,
    };
  }
  return prev;
}

describe('mistakeStep — 03 RV-2, P58', () => {
  it('records every miss, open, resolved or new', () => {
    expect(mistakeStep(null, false, DAY)).toEqual({ kind: 'record' });
    expect(mistakeStep(open({ resolved: true }), false, DAY)).toEqual({ kind: 'record' });
  });

  it('ignores a correct on an item that is not in the ledger', () => {
    expect(mistakeStep(null, true, DAY)).toEqual({ kind: 'none' });
    expect(mistakeStep(open({ resolved: true }), true, addDays(DAY, 3))).toEqual({ kind: 'none' });
  });

  it('does not count a correct on the day of the miss (the in-lesson re-ask) or earlier', () => {
    expect(mistakeStep(open(), true, DAY)).toEqual({ kind: 'none' });
    expect(mistakeStep(open(), true, addDays(DAY, -1))).toEqual({ kind: 'none' });
  });

  it('counts a correct on a later day and resolves at the second', () => {
    expect(mistakeStep(open(), true, addDays(DAY, 1))).toEqual({
      kind: 'credit',
      consecutiveCorrects: 1,
      resolve: false,
    });
    expect(
      mistakeStep(
        open({ consecutiveCorrects: 1, lastEventOn: addDays(DAY, 1) }),
        true,
        addDays(DAY, 2),
      ),
    ).toEqual({ kind: 'credit', consecutiveCorrects: 2, resolve: true });
  });

  it('treats an unknown last day as eligible', () => {
    expect(mistakeStep(open({ lastEventOn: null }), true, DAY)).toMatchObject({ kind: 'credit' });
  });

  it('property: a row resolves only after the required corrects on distinct days after the last miss', () => {
    fc.assert(
      fc.property(
        fc.array(fc.record({ correct: fc.boolean(), gap: fc.integer({ min: 0, max: 3 }) }), {
          maxLength: 40,
        }),
        (events) => {
          let state: MistakeState | null = null;
          let day = DAY;
          let lastMiss: LocalDate | null = null;
          const creditedDays: LocalDate[] = [];
          for (const e of events) {
            day = addDays(day, e.gap);
            const before: MistakeState | null = state;
            state = apply(state, e.correct, day);
            if (!e.correct) {
              lastMiss = day;
              creditedDays.length = 0;
            } else if (state !== before) {
              creditedDays.push(day);
            }
            if (state?.resolved === true && before?.resolved !== true) {
              // Resolution needs N credited days, all distinct and all after the miss.
              expect(lastMiss).not.toBeNull();
              expect(creditedDays).toHaveLength(MISTAKE_LEDGER.resolveAfterCorrects);
              expect(new Set(creditedDays).size).toBe(creditedDays.length);
              expect(creditedDays.every((d) => lastMiss !== null && d > lastMiss)).toBe(true);
            }
            if (state !== null && !state.resolved) {
              expect(state.consecutiveCorrects).toBeLessThan(MISTAKE_LEDGER.resolveAfterCorrects);
            }
          }
        },
      ),
    );
  });
});
