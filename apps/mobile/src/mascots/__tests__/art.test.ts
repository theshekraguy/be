import { describe, expect, it } from 'vitest';
import { MASCOTS } from '../art';

describe('MASCOTS', () => {
  it("has Ilu's six expressions, the ones `04 §1.3` names", () => {
    expect(Object.keys(MASCOTS.ilu).sort()).toEqual(
      ['happy', 'neutral', 'proud', 'surprised', 'thinking', 'worried'].sort(),
    );
    expect(new Set(Object.values(MASCOTS.ilu)).size).toBe(6);
  });

  it('has the four other v0.1 characters, each its own file', () => {
    const { chingri, boroBhai, shapla, kakra } = MASCOTS;
    expect(new Set([chingri, boroBhai, shapla, kakra]).size).toBe(4);
  });
});
