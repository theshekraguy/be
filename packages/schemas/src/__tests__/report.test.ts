import { describe, expect, it } from 'vitest';
import { ReportQuery, ReportResponse } from '../gamify/report.js';

/** The contract's radar order (AQ27). The engine's `REPORT_SKILL_KEYS` matches this. */
const SKILL_KEYS = [
  'grammar',
  'vocabulary',
  'listening',
  'speaking',
  'reading',
  'writing',
] as const;

function report(over: Record<string, unknown> = {}) {
  return {
    period: 'week',
    from: '2026-11-13',
    to: '2026-11-19',
    xpTotal: 15,
    daysActive: 2,
    lessonsCompleted: 1,
    minutesStudied: 10,
    reviews: 2,
    accuracy: 0.5,
    wordsLearned: 1,
    wordsMature: 0,
    streak: 4,
    days: [
      { date: '2026-11-13', xp: 0 },
      { date: '2026-11-19', xp: 15 },
    ],
    skills: SKILL_KEYS.map((key) =>
      key === 'vocabulary'
        ? { key, theta: -0.5, observations: 3 }
        : { key, theta: -1.5, observations: 0 },
    ),
    focusNext: 'vocabulary',
    ...over,
  };
}

describe('ReportResponse', () => {
  it('accepts a week report and a month report', () => {
    expect(ReportResponse.safeParse(report()).success).toBe(true);
    expect(
      ReportResponse.safeParse(
        report({ period: 'month', reviews: 0, accuracy: null, focusNext: null }),
      ).success,
    ).toBe(true);
  });

  it('requires accuracy to be null exactly when there are no reviews', () => {
    expect(ReportResponse.safeParse(report({ reviews: 0, accuracy: 0 })).success).toBe(false);
    expect(ReportResponse.safeParse(report({ reviews: 2, accuracy: null })).success).toBe(false);
  });

  it('requires the six skills in radar order', () => {
    const skills = report().skills;
    const grammar = skills[0];
    const vocabulary = skills[1];
    if (grammar === undefined || vocabulary === undefined) throw new Error('fixture');
    const swapped = [vocabulary, grammar, ...skills.slice(2)];
    expect(ReportResponse.safeParse(report({ skills: swapped })).success).toBe(false);
    expect(ReportResponse.safeParse(report({ skills: skills.slice(0, 5) })).success).toBe(false);
    expect(ReportResponse.safeParse(report({ period: 'year' })).success).toBe(false);
  });
});

describe('ReportQuery', () => {
  it('coerces the offset and rejects a bad period or a non-quarter-hour', () => {
    expect(ReportQuery.parse({ period: 'week', tzOffsetMinutes: '360' })).toEqual({
      period: 'week',
      tzOffsetMinutes: 360,
    });
    expect(ReportQuery.safeParse({ period: 'month', tzOffsetMinutes: 360 }).success).toBe(true);
    expect(ReportQuery.safeParse({ period: 'year', tzOffsetMinutes: 360 }).success).toBe(false);
    expect(ReportQuery.safeParse({ tzOffsetMinutes: 360 }).success).toBe(false);
    expect(ReportQuery.safeParse({ period: 'week', tzOffsetMinutes: 7 }).success).toBe(false);
    expect(ReportQuery.safeParse({ period: 'week' }).success).toBe(false);
  });
});
