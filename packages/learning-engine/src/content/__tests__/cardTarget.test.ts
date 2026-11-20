import { describe, expect, it } from 'vitest';
import { cardTargetOf } from '../cardTarget.js';

describe('cardTargetOf — EXT-1 / I3', () => {
  it('returns a word_sense target when senseId is set', () => {
    expect(cardTargetOf({ senseId: 'sense-1', skillId: null })).toEqual({
      targetType: 'word_sense',
      wordSenseId: 'sense-1',
    });
  });

  it('returns a skill target when only skillId is set', () => {
    expect(cardTargetOf({ senseId: null, skillId: 'skill-1' })).toEqual({
      targetType: 'skill',
      skillId: 'skill-1',
    });
  });

  it('prefers sense when both are set', () => {
    expect(cardTargetOf({ senseId: 'sense-1', skillId: 'skill-1' })).toEqual({
      targetType: 'word_sense',
      wordSenseId: 'sense-1',
    });
  });

  it('returns null when neither is set', () => {
    expect(cardTargetOf({ senseId: null, skillId: null })).toBeNull();
  });
});
