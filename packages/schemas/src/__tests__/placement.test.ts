import { describe, expect, it } from 'vitest';
import {
  PlacementAnswerRequest,
  PlacementAnswerResponse,
  PlacementStartResponse,
} from '../index.js';

const ID = '01932000-0000-7000-8000-000000000001';
const EX = '01932000-0000-7000-8000-000000000002';

describe('placement contract (AQ19)', () => {
  it('starts with at least one item and the ordinals already answered', () => {
    const start = PlacementStartResponse.parse({
      attemptId: ID,
      items: [
        {
          ordinal: 1,
          itemId: EX,
          exercise: {
            id: EX,
            type: 'mcq_text',
            skillKey: 'vocabulary',
            prompt: { bn: 'প্রশ্ন', en: 'Question' },
            options: [
              { id: 'a', text: 'a' },
              { id: 'b', text: 'b' },
              { id: 'c', text: 'c' },
            ],
          },
        },
      ],
      answeredOrdinals: [],
      expiresAt: '2026-11-20T06:00:00.000Z',
    });
    expect(start.items).toHaveLength(1);
    expect(PlacementStartResponse.safeParse({ ...start, items: [] }).success).toBe(false);
  });

  it('caps the client-reported time on an item', () => {
    const answer = { itemId: EX, answer: { kind: 'option', optionId: 'a' }, elapsedMs: 1200 };
    expect(PlacementAnswerRequest.parse(answer).elapsedMs).toBe(1200);
    expect(PlacementAnswerRequest.safeParse({ ...answer, elapsedMs: 600_001 }).success).toBe(false);
  });

  it('carries a result only when the test is done', () => {
    expect(PlacementAnswerResponse.parse({ done: false, result: null })).toEqual({
      done: false,
      result: null,
    });
    const done = PlacementAnswerResponse.parse({
      done: true,
      result: {
        band: 'beginner',
        subLevel: 5,
        theta: -0.3,
        itemsAnswered: 15,
        score: 15,
        hitCeiling: true,
        stoppedEarly: false,
      },
    });
    expect(done.result?.hitCeiling).toBe(true);
  });
});
