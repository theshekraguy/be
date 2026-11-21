import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { C } from '../../constants.js';
import {
  packProgressCounts,
  packWordStatus,
  type PackWordCardInput,
  type PackWordStatus,
} from '../packWordStatus.js';

const MATURE = C.srs.maturityDays;

describe('packWordStatus', () => {
  it('is new when the learner has no cards for the word', () => {
    expect(packWordStatus([])).toBe('new');
  });

  it('is mature when any card has reached the maturity interval', () => {
    expect(packWordStatus([{ scheduledDays: MATURE }])).toBe('mature');
    expect(packWordStatus([{ scheduledDays: MATURE - 0.001 }, { scheduledDays: MATURE }])).toBe(
      'mature',
    );
    expect(packWordStatus([{ scheduledDays: MATURE + 10 }, { scheduledDays: null }])).toBe(
      'mature',
    );
  });

  it('is learning when cards exist but none are mature', () => {
    expect(packWordStatus([{ scheduledDays: null }])).toBe('learning');
    expect(packWordStatus([{ scheduledDays: 0 }])).toBe('learning');
    expect(packWordStatus([{ scheduledDays: MATURE - 0.001 }])).toBe('learning');
    expect(packWordStatus([{ scheduledDays: null }, { scheduledDays: 1 }])).toBe('learning');
  });
});

describe('packProgressCounts', () => {
  it('counts started and mature from statuses', () => {
    expect(packProgressCounts(['new', 'learning', 'mature', 'new'])).toEqual({
      wordCount: 4,
      startedCount: 2,
      matureCount: 1,
    });
    expect(packProgressCounts([])).toEqual({ wordCount: 0, startedCount: 0, matureCount: 0 });
  });
});

describe('packWordStatus properties', () => {
  const cardArb: fc.Arbitrary<PackWordCardInput> = fc.record({
    scheduledDays: fc.option(fc.double({ min: 0, max: 400, noNaN: true }), { nil: null }),
  });

  it('matureCount ≤ startedCount ≤ wordCount', () => {
    fc.assert(
      fc.property(fc.array(fc.array(cardArb, { maxLength: 4 }), { maxLength: 20 }), (words) => {
        const statuses = words.map((cards) => packWordStatus(cards));
        const c = packProgressCounts(statuses);
        expect(c.matureCount).toBeLessThanOrEqual(c.startedCount);
        expect(c.startedCount).toBeLessThanOrEqual(c.wordCount);
      }),
    );
  });

  it('adding a card never moves learning or mature back to new', () => {
    fc.assert(
      fc.property(fc.array(cardArb, { minLength: 1, maxLength: 5 }), cardArb, (before, extra) => {
        const was: PackWordStatus = packWordStatus(before);
        expect(was).not.toBe('new');
        const after = packWordStatus([...before, extra]);
        expect(after).not.toBe('new');
        if (was === 'mature') expect(after).toBe('mature');
      }),
    );
  });
});
