import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { explainDecision, type ExplainInput } from '../explain.js';

const input = (over: Partial<ExplainInput> = {}): ExplainInput => ({
  correct: false,
  wrongOnThisItemInSession: 1,
  wrongOnThisSkillInSession: 1,
  hasTier1: true,
  hasTier2: true,
  ...over,
});

describe('explainDecision — 02 §5.3', () => {
  it('opens tier 1 on the first wrong answer of the skill', () => {
    expect(explainDecision(input())).toEqual({ tier: 1, autoOpen: true });
  });

  it('opens tier 2 on a second wrong of the same item', () => {
    expect(
      explainDecision(input({ wrongOnThisItemInSession: 2, wrongOnThisSkillInSession: 2 })),
    ).toEqual({ tier: 2, autoOpen: true });
  });

  it('opens tier 1 again when the simpler sheet does not exist', () => {
    expect(
      explainDecision(
        input({ wrongOnThisItemInSession: 3, wrongOnThisSkillInSession: 3, hasTier2: false }),
      ),
    ).toEqual({ tier: 1, autoOpen: true });
  });

  it('does not auto-open a later wrong on a different item of a skill already explained', () => {
    expect(
      explainDecision(input({ wrongOnThisItemInSession: 1, wrongOnThisSkillInSession: 2 })),
    ).toEqual({ tier: null, autoOpen: false });
  });

  it('opens nothing when the skill has no explanation', () => {
    expect(
      explainDecision(
        input({
          wrongOnThisItemInSession: 2,
          wrongOnThisSkillInSession: 2,
          hasTier1: false,
          hasTier2: false,
        }),
      ),
    ).toEqual({ tier: null, autoOpen: false });
  });

  it('does not treat a first wrong as tier 2 just because tier 2 exists', () => {
    expect(explainDecision(input({ hasTier1: false }))).toEqual({
      tier: null,
      autoOpen: false,
    });
  });

  it('never auto-opens a correct answer', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 0, max: 30 }),
        fc.integer({ min: 0, max: 30 }),
        fc.boolean(),
        fc.boolean(),
        (wrongOnThisItemInSession, wrongOnThisSkillInSession, hasTier1, hasTier2) => {
          const decision = explainDecision(
            input({
              correct: true,
              wrongOnThisItemInSession,
              wrongOnThisSkillInSession,
              hasTier1,
              hasTier2,
            }),
          );
          expect(decision.autoOpen).toBe(false);
          expect(decision.tier).toBeNull();
        },
      ),
    );
  });

  it('chooses tier 2 only after at least two wrongs on the item, and only when tier 2 exists', () => {
    fc.assert(
      fc.property(
        fc.boolean(),
        fc.integer({ min: 0, max: 30 }),
        fc.integer({ min: 0, max: 30 }),
        fc.boolean(),
        fc.boolean(),
        (correct, wrongOnThisItemInSession, wrongOnThisSkillInSession, hasTier1, hasTier2) => {
          const decision = explainDecision({
            correct,
            wrongOnThisItemInSession,
            wrongOnThisSkillInSession,
            hasTier1,
            hasTier2,
          });
          if (decision.tier === 2) {
            expect(correct).toBe(false);
            expect(wrongOnThisItemInSession).toBeGreaterThanOrEqual(2);
            expect(hasTier2).toBe(true);
            expect(decision.autoOpen).toBe(true);
          }
          if (decision.autoOpen) {
            expect(correct).toBe(false);
            expect(decision.tier).not.toBeNull();
          }
        },
      ),
    );
  });
});
