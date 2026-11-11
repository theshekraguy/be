import { describe, expect, it } from 'vitest';
import {
  Band,
  CursorQuery,
  IdempotencyKey,
  IsoDateTime,
  LocalDate,
  LocalisedText,
  Money,
  SubLevel,
  Theta,
  TzOffsetMinutes,
  Uuid,
  paginated,
} from '../common/primitives.js';
import { PROBLEM_STATUS, Problem, ProblemCode } from '../common/problem.js';
import { z } from 'zod';

describe('identifiers and time', () => {
  it('accepts a v7 uuid and a v4 one (the PG 16 shim, 06 §0)', () => {
    expect(Uuid.safeParse('018f3a2b-7c1e-7a9d-8f4b-2c3d4e5f6a7b').success).toBe(true);
    expect(Uuid.safeParse('b1f0c2d3-4e5f-4a6b-8c9d-0e1f2a3b4c5d').success).toBe(true);
    expect(Uuid.safeParse('not-a-uuid').success).toBe(false);
  });

  it('requires UTC on the wire and rejects an offset (05 §4.3)', () => {
    expect(IsoDateTime.safeParse('2026-11-10T09:00:00Z').success).toBe(true);
    expect(IsoDateTime.safeParse('2026-11-10T09:00:00+06:00').success).toBe(false);
    expect(IsoDateTime.safeParse('2026-11-10').success).toBe(false);
  });

  it('accepts only YYYY-MM-DD for a local day', () => {
    expect(LocalDate.safeParse('2026-11-10').success).toBe(true);
    expect(LocalDate.safeParse('10-11-2026').success).toBe(false);
  });
});

describe('timezone offsets', () => {
  it('accepts Dhaka and both real extremes', () => {
    for (const o of [360, -720, 840, 0, 345]) {
      expect(TzOffsetMinutes.safeParse(o).success, String(o)).toBe(true);
    }
  });

  it('rejects an offset outside the real range or off the quarter-hour', () => {
    // A streak day is computed from this value (CLAUDE.md §5), so a nonsense offset
    // must not reach the engine at all.
    for (const o of [-900, 1000, 7, 123.5]) {
      expect(TzOffsetMinutes.safeParse(o).success, String(o)).toBe(false);
    }
  });
});

describe('money', () => {
  it('takes integer minor units and normalises the currency', () => {
    const m = Money.parse({ amount: 14900, currency: 'bdt' });
    expect(m).toEqual({ amount: 14900, currency: 'BDT' });
  });

  it('rejects a float amount (CLAUDE.md §5: never floats)', () => {
    expect(Money.safeParse({ amount: 149.5, currency: 'BDT' }).success).toBe(false);
  });
});

describe('localised text', () => {
  it('requires BOTH languages — I1 makes neither optional', () => {
    expect(LocalisedText.safeParse({ bn: 'বাজারে', en: 'At the bazaar' }).success).toBe(true);
    expect(LocalisedText.safeParse({ en: 'At the bazaar' }).success).toBe(false);
    expect(LocalisedText.safeParse({ bn: 'বাজারে' }).success).toBe(false);
    expect(LocalisedText.safeParse({ bn: '', en: 'x' }).success).toBe(false);
  });
});

describe('pagination', () => {
  it('defaults the limit and coerces a query string', () => {
    expect(CursorQuery.parse({})).toEqual({ limit: 20 });
    expect(CursorQuery.parse({ limit: '35' }).limit).toBe(35);
  });

  it('caps the limit so a client cannot ask for everything', () => {
    expect(CursorQuery.safeParse({ limit: 1000 }).success).toBe(false);
  });

  it('wraps an item schema with a nullable cursor', () => {
    const page = paginated(z.object({ id: Uuid }));
    expect(page.safeParse({ data: [], nextCursor: null }).success).toBe(true);
    expect(page.safeParse({ data: [] }).success).toBe(false);
  });
});

describe('bounded scalars', () => {
  it('clamps theta to the engine range (07 §14)', () => {
    expect(Theta.safeParse(3.5).success).toBe(true);
    expect(Theta.safeParse(3.6).success).toBe(false);
    expect(Theta.safeParse(-3.6).success).toBe(false);
  });

  it('keeps sub-level in 1..5, matching the five rank pips', () => {
    expect(SubLevel.safeParse(5).success).toBe(true);
    expect(SubLevel.safeParse(0).success).toBe(false);
    expect(SubLevel.safeParse(6).success).toBe(false);
  });

  it('exposes three bands, not CEFR levels (D10)', () => {
    expect(Band.options).toEqual(['beginner', 'medium', 'advanced']);
  });

  it('requires an idempotency key long enough not to collide', () => {
    expect(IdempotencyKey.safeParse('short').success).toBe(false);
    expect(IdempotencyKey.safeParse('018f3a2b-7c1e-7a9d-8f4b-2c3d4e5f6a7b').success).toBe(true);
  });
});

describe('the problem envelope', () => {
  it('gives every code exactly one HTTP status', () => {
    // A controller must not be able to pick its own status for a known code.
    for (const code of ProblemCode.options) expect(PROBLEM_STATUS[code], code).toBeDefined();
    expect(Object.keys(PROBLEM_STATUS).sort()).toEqual([...ProblemCode.options].sort());
  });

  it('maps every code to a 4xx or 5xx', () => {
    for (const [code, status] of Object.entries(PROBLEM_STATUS)) {
      expect(status, code).toBeGreaterThanOrEqual(400);
      expect(status, code).toBeLessThan(600);
    }
  });

  it('parses a well-formed problem and requires the trace id', () => {
    const ok = Problem.safeParse({
      type: 'https://boroeilish.com/problems/srs-card-not-due',
      title: 'Card is not due',
      status: 409,
      code: 'SRS_CARD_NOT_DUE',
      traceId: 'abc123',
    });
    expect(ok.success).toBe(true);
    expect(
      Problem.safeParse({ type: 'x', title: 'y', status: 409, code: 'SRS_CARD_NOT_DUE' }).success,
    ).toBe(false);
  });

  it('rejects an unknown code so error copy cannot be invented ad hoc', () => {
    expect(
      Problem.safeParse({ type: 'x', title: 'y', status: 400, code: 'SOMETHING_NEW', traceId: 't' })
        .success,
    ).toBe(false);
  });

  it('carries no learner-facing prose field (I1)', () => {
    // The server returns a code; the client localises it. `detail` is for logs.
    expect(Object.keys(Problem.shape)).not.toContain('messageBn');
    expect(Object.keys(Problem.shape)).not.toContain('userMessage');
  });
});
