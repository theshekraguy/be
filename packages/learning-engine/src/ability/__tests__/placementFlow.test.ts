import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  PLACEMENT_ITEM_COUNT,
  levelAfterPlacement,
  placeSimple,
  placementFinished,
  type LearnerLevel,
} from '../placementSimple.js';

describe('placementFinished — AQ19', () => {
  it('ends after every item, or after three wrong in a row', () => {
    expect(placementFinished([], PLACEMENT_ITEM_COUNT)).toBe(false);
    expect(placementFinished([true, false, false], PLACEMENT_ITEM_COUNT)).toBe(false);
    expect(placementFinished([true, false, false, false], PLACEMENT_ITEM_COUNT)).toBe(true);
    expect(placementFinished(Array<boolean>(15).fill(true), PLACEMENT_ITEM_COUNT)).toBe(true);
    expect(placementFinished(Array<boolean>(14).fill(true), PLACEMENT_ITEM_COUNT)).toBe(false);
  });

  it('ends a shorter form when it runs out', () => {
    expect(placementFinished([true, true, true], 3)).toBe(true);
    expect(placementFinished([true, true], 3)).toBe(false);
  });

  it('never continues past the point placeSimple stops counting', () => {
    fc.assert(
      fc.property(fc.array(fc.boolean(), { maxLength: PLACEMENT_ITEM_COUNT }), (answers) => {
        if (!placementFinished(answers, PLACEMENT_ITEM_COUNT)) {
          // An unfinished placement has counted every answer so far.
          expect(placeSimple(answers).itemsAnswered).toBe(answers.length);
        }
      }),
    );
  });
});

describe('levelAfterPlacement — AQ19, 04 §1.2.2', () => {
  const level = fc.record({
    band: fc.constantFrom('beginner' as const, 'medium' as const, 'advanced' as const),
    subLevel: fc.integer({ min: 1, max: 5 }),
    theta: fc.double({ min: -3.5, max: 3.5, noNaN: true }),
  });
  const rankOf = (l: LearnerLevel): number =>
    ({ beginner: 0, medium: 1, advanced: 2 })[l.band] * 10 + l.subLevel;

  it('never lowers the level a learner holds', () => {
    fc.assert(
      fc.property(level, level, (current, placed) => {
        const kept = levelAfterPlacement(current, placed);
        expect(rankOf(kept)).toBeGreaterThanOrEqual(rankOf(current));
        expect(rankOf(kept)).toBeGreaterThanOrEqual(rankOf(placed));
        expect([current, placed]).toContain(kept);
      }),
    );
  });

  it('takes the placed level, and its theta, when it is at least as high', () => {
    const current = { band: 'beginner' as const, subLevel: 2, theta: -1.5 };
    const same = { band: 'beginner' as const, subLevel: 2, theta: -1.4 };
    expect(levelAfterPlacement(current, same)).toBe(same);
    const medium1 = { band: 'medium' as const, subLevel: 1, theta: 0 };
    const beginner5 = { band: 'beginner' as const, subLevel: 5, theta: -0.3 };
    expect(levelAfterPlacement(medium1, beginner5)).toBe(medium1);
  });
});
