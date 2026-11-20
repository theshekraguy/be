import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { CONTENT_QUALITY } from '../../constants.js';
import { qualityFlags, type QualityStats } from '../quality.js';

const { minAttempts, tooEasyAbove, tooHardBelow, minDiscrimination } = CONTENT_QUALITY;

describe('qualityFlags — 09 §5.2', () => {
  it('flags nothing under minAttempts, however extreme the rates', () => {
    const wild: QualityStats = { attempts: minAttempts - 1, correctRate: 0, irtDiscrimination: 0 };
    expect(qualityFlags(wild)).toEqual([]);
    expect(qualityFlags({ ...wild, correctRate: 1, irtDiscrimination: -1 })).toEqual([]);
    expect(qualityFlags({ attempts: 0, correctRate: null, irtDiscrimination: null })).toEqual([]);
  });

  it('flags a rate strictly above the easy cut, and not one sitting on it', () => {
    expect(
      qualityFlags({ attempts: minAttempts, correctRate: tooEasyAbove, irtDiscrimination: 1 }),
    ).toEqual([]);
    expect(
      qualityFlags({
        attempts: minAttempts,
        correctRate: tooEasyAbove + 0.01,
        irtDiscrimination: 1,
      }),
    ).toEqual(['too_easy']);
  });

  it('flags a rate strictly below the hard cut, and not one sitting on it', () => {
    expect(
      qualityFlags({ attempts: minAttempts, correctRate: tooHardBelow, irtDiscrimination: 1 }),
    ).toEqual([]);
    expect(
      qualityFlags({
        attempts: minAttempts,
        correctRate: tooHardBelow - 0.01,
        irtDiscrimination: 1,
      }),
    ).toEqual(['too_hard']);
  });

  it('does not treat a missing rate as too easy or too hard', () => {
    expect(
      qualityFlags({ attempts: minAttempts, correctRate: null, irtDiscrimination: 1 }),
    ).toEqual([]);
  });

  it('flags a low discrimination, and not a null or a value sitting on the cut', () => {
    expect(
      qualityFlags({
        attempts: minAttempts,
        correctRate: 0.6,
        irtDiscrimination: minDiscrimination,
      }),
    ).toEqual([]);
    expect(
      qualityFlags({ attempts: minAttempts, correctRate: 0.6, irtDiscrimination: null }),
    ).toEqual([]);
    expect(
      qualityFlags({
        attempts: minAttempts,
        correctRate: 0.6,
        irtDiscrimination: minDiscrimination - 0.01,
      }),
    ).toEqual(['non_discriminating']);
  });

  it('can flag discrimination together with either rate problem, in a stable order', () => {
    expect(
      qualityFlags({
        attempts: 80,
        correctRate: tooEasyAbove + 0.01,
        irtDiscrimination: minDiscrimination - 0.01,
      }),
    ).toEqual(['too_easy', 'non_discriminating']);
    expect(
      qualityFlags({
        attempts: 80,
        correctRate: tooHardBelow - 0.01,
        irtDiscrimination: minDiscrimination - 0.01,
      }),
    ).toEqual(['too_hard', 'non_discriminating']);
  });

  it('leaves a healthy, well-attempted item unflagged', () => {
    expect(qualityFlags({ attempts: 200, correctRate: 0.7, irtDiscrimination: 1 })).toEqual([]);
  });

  it('never flags an item under minAttempts', () => {
    const rate = fc.oneof(fc.constant(null), fc.double({ min: -1, max: 2, noNaN: true }));
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: minAttempts - 1 }),
        rate,
        rate,
        (attempts, correctRate, irtDiscrimination) => {
          expect(qualityFlags({ attempts, correctRate, irtDiscrimination })).toEqual([]);
        },
      ),
    );
  });

  it('never flags an item as both too easy and too hard', () => {
    const rate = fc.oneof(fc.constant(null), fc.double({ min: -1, max: 2, noNaN: true }));
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 10_000 }),
        rate,
        rate,
        (attempts, correctRate, irtDiscrimination) => {
          const flags = qualityFlags({ attempts, correctRate, irtDiscrimination });
          expect(flags.includes('too_easy') && flags.includes('too_hard')).toBe(false);
        },
      ),
    );
  });
});
