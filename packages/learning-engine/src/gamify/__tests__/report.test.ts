import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { REPORT, REPORT_SKILL_KEYS } from '../../constants.js';
import { MATURITY_INTERVAL_DAYS } from '../../srs/maturity.js';
import { addDays, startOfLocalDayUtc } from '../../timing/localDay.js';
import { buildReport, type ReportInput, type ReportPeriod } from '../report.js';

/** 2026-11-19 is a Wednesday. +360 makes it the local day at 06:00 UTC. */
const TODAY = '2026-11-19';
const DHAKA = 360;

function input(over: Partial<ReportInput> = {}): ReportInput {
  return {
    period: 'week',
    today: TODAY,
    tzOffsetMinutes: DHAKA,
    xp: [],
    sessions: [],
    reviews: [],
    wordSenseFirstReviews: [],
    wordSenseCards: [],
    abilities: [],
    streak: null,
    ...over,
  };
}

/** Local `minute` on `addDays(today, dayOffset)`, as a UTC instant. */
function at(today: string, dayOffset: number, minute: number, tz: number): number {
  return startOfLocalDayUtc(addDays(today, dayOffset), tz) + minute * 60_000;
}

describe('buildReport — 03 AS-6, AS-7, AQ27', () => {
  it('returns an empty week: seven zero days, no accuracy, the skill default, no focus', () => {
    const r = buildReport(input());
    expect(r.from).toBe('2026-11-13');
    expect(r.to).toBe(TODAY);
    expect(r.days).toHaveLength(REPORT.weekDays);
    expect(r.days[0]).toEqual({ date: '2026-11-13', xp: 0 });
    expect(r.days[REPORT.weekDays - 1]).toEqual({ date: TODAY, xp: 0 });
    expect(r).toMatchObject({
      period: 'week',
      xpTotal: 0,
      daysActive: 0,
      lessonsCompleted: 0,
      minutesStudied: 0,
      reviews: 0,
      accuracy: null,
      wordsLearned: 0,
      wordsMature: 0,
      streak: 0,
      focusNext: null,
    });
    expect(r.skills.map((s) => s.key)).toEqual([...REPORT_SKILL_KEYS]);
    expect(r.skills.every((s) => s.theta === REPORT.skillPriorTheta && s.observations === 0)).toBe(
      true,
    );
  });

  it('returns thirty days for a month, today included', () => {
    const r = buildReport(input({ period: 'month' }));
    expect(r.days).toHaveLength(REPORT.monthDays);
    expect(r.from).toBe('2026-10-21');
    expect(r.to).toBe(TODAY);
  });

  it('sums XP on the ledger local day, including a zero row, and ignores days outside', () => {
    const r = buildReport(
      input({
        xp: [
          { localDate: '2026-11-18', amount: 10 },
          { localDate: '2026-11-18', amount: 5 },
          { localDate: '2026-11-13', amount: 0 },
          { localDate: '2026-11-12', amount: 99 },
          { localDate: '2026-11-20', amount: 99 },
        ],
      }),
    );
    expect(r.xpTotal).toBe(15);
    expect(r.daysActive).toBe(2);
    expect(r.days.find((d) => d.date === '2026-11-18')).toEqual({ date: '2026-11-18', xp: 15 });
    expect(r.days.find((d) => d.date === '2026-11-13')).toEqual({ date: '2026-11-13', xp: 0 });
    expect(r.days.reduce((sum, d) => sum + d.xp, 0)).toBe(r.xpTotal);
  });

  it('floors session minutes and caps each session, and drops one outside the window', () => {
    const r = buildReport(
      input({
        sessions: [
          // 90 minutes → the cap. No recorded offset, so the request offset places them.
          {
            startedAtMs: Date.parse('2026-11-19T04:00:00Z'),
            completedAtMs: Date.parse('2026-11-19T05:30:00Z'),
            tzOffsetMinutes: null,
          },
          // 10.5 minutes → 10.
          {
            startedAtMs: Date.parse('2026-11-18T01:00:00Z'),
            completedAtMs: Date.parse('2026-11-18T01:10:30Z'),
            tzOffsetMinutes: null,
          },
          // Completed before it started → 0 minutes, still a lesson.
          {
            startedAtMs: Date.parse('2026-11-17T02:00:00Z'),
            completedAtMs: Date.parse('2026-11-17T01:00:00Z'),
            tzOffsetMinutes: null,
          },
          // 19:00 UTC is already the next local day in Dhaka.
          {
            startedAtMs: Date.parse('2026-11-19T18:00:00Z'),
            completedAtMs: Date.parse('2026-11-19T19:00:00Z'),
            tzOffsetMinutes: null,
          },
        ],
      }),
    );
    expect(r.lessonsCompleted).toBe(3);
    expect(r.minutesStudied).toBe(REPORT.sessionMinutesCap + 10);
    expect(r.minutesStudied).toBeLessThanOrEqual(r.lessonsCompleted * REPORT.sessionMinutesCap);
  });

  it('counts reviews by the request offset, and accuracy is the share above AGAIN', () => {
    const reviewedAtMs = Date.parse('2026-11-19T19:00:00Z');
    const dhaka = buildReport(
      input({
        reviews: [
          { reviewedAtMs: Date.parse('2026-11-18T02:00:00Z'), rating: 3 },
          { reviewedAtMs: Date.parse('2026-11-19T02:00:00Z'), rating: 1 },
          { reviewedAtMs, rating: 4 },
        ],
      }),
    );
    // The 19:00Z review is 20 Nov in Dhaka, outside a week ending 19 Nov.
    expect(dhaka.reviews).toBe(2);
    expect(dhaka.accuracy).toBe(1 / 2);

    const la = buildReport(
      input({
        tzOffsetMinutes: -420,
        today: '2026-11-19',
        reviews: [{ reviewedAtMs, rating: 4 }],
      }),
    );
    // 19:00Z is still 19 Nov at UTC-7, and that day is inside the week.
    expect(la.reviews).toBe(1);
    expect(la.accuracy).toBe(1);
  });

  it('places a 23:30 UTC+6 session on its recorded day when the request offset differs', () => {
    // 23:30 on 19 Nov in UTC+6 is 17:30 UTC. At UTC+14 that instant is already 20 Nov.
    const completedAtMs = Date.parse('2026-11-19T17:30:00.000Z');
    const startedAtMs = completedAtMs - 30 * 60_000;
    const recorded = buildReport(
      input({
        tzOffsetMinutes: 14 * 60,
        sessions: [{ startedAtMs, completedAtMs, tzOffsetMinutes: DHAKA }],
      }),
    );
    expect(recorded.lessonsCompleted).toBe(1);
    expect(recorded.minutesStudied).toBe(30);

    const requestOffset = buildReport(
      input({
        tzOffsetMinutes: 14 * 60,
        sessions: [{ startedAtMs, completedAtMs, tzOffsetMinutes: null }],
      }),
    );
    // No recorded offset: UTC+14 puts 17:30Z on 20 Nov, outside a week ending 19 Nov.
    expect(requestOffset.lessonsCompleted).toBe(0);
  });

  it('learns a word-sense card only when its first review is in the window', () => {
    const r = buildReport(
      input({
        wordSenseFirstReviews: [
          { reviewedAtMs: Date.parse('2026-11-18T02:00:00Z') },
          { reviewedAtMs: Date.parse('2026-10-01T00:00:00Z') },
        ],
      }),
    );
    expect(r.wordsLearned).toBe(1);
  });

  it('counts a sense mature once, and a young card of that sense does not add another', () => {
    const r = buildReport(
      input({
        wordSenseCards: [
          { wordSenseId: 'a', scheduledDays: null },
          { wordSenseId: 'b', scheduledDays: MATURITY_INTERVAL_DAYS - 0.1 },
          { wordSenseId: 'c', scheduledDays: MATURITY_INTERVAL_DAYS },
          { wordSenseId: 'c', scheduledDays: 30 },
          { wordSenseId: 'd', scheduledDays: MATURITY_INTERVAL_DAYS },
        ],
      }),
    );
    // c's two mature cards are one sense. b is short of the interval. a is unscheduled.
    expect(r.wordsMature).toBe(2);
  });

  it('fills missing skills from the column default and breaks focus ties by radar order', () => {
    const r = buildReport(
      input({
        abilities: [
          { skillKey: 'grammar', theta: 0.5, observations: 8 },
          { skillKey: 'vocabulary', theta: -0.5, observations: 3 },
          { skillKey: 'writing', theta: -0.5, observations: 2 },
          { skillKey: 'not-a-skill', theta: -3, observations: 9 },
          // Observed zero times, so a lower θ does not steal the focus.
          { skillKey: 'listening', theta: -3, observations: 0 },
        ],
      }),
    );
    expect(r.skills.find((s) => s.key === 'speaking')).toEqual({
      key: 'speaking',
      theta: REPORT.skillPriorTheta,
      observations: 0,
    });
    expect(r.skills.find((s) => s.key === 'listening')).toEqual({
      key: 'listening',
      theta: -3,
      observations: 0,
    });
    expect(r.focusNext).toBe('vocabulary');
  });

  it('has no focus when every skill is still unobserved', () => {
    const r = buildReport(
      input({ abilities: [{ skillKey: 'grammar', theta: 1, observations: 0 }] }),
    );
    expect(r.focusNext).toBeNull();
  });

  it('shows the live streak: kept from yesterday, 0 after a week, held by a freeze', () => {
    const kept = buildReport(
      input({ streak: { currentLength: 4, lastActiveDate: '2026-11-18', freezesHeld: 0 } }),
    );
    expect(kept.streak).toBe(4);

    const away = buildReport(
      input({ streak: { currentLength: 9, lastActiveDate: '2026-11-12', freezesHeld: 1 } }),
    );
    expect(away.streak).toBe(0);

    const frozen = buildReport(
      input({ streak: { currentLength: 6, lastActiveDate: '2026-11-17', freezesHeld: 1 } }),
    );
    expect(frozen.streak).toBe(6);

    const lapsed = buildReport(
      input({ streak: { currentLength: 6, lastActiveDate: '2026-11-17', freezesHeld: 0 } }),
    );
    expect(lapsed.streak).toBe(0);
  });
});

describe('buildReport properties', () => {
  const sample = fc.record({
    period: fc.constantFrom<ReportPeriod>('week', 'month'),
    today: fc.integer({ min: 0, max: 400 }).map((n) => addDays('2026-01-01', n)),
    tzOffsetMinutes: fc.integer({ min: -48, max: 56 }).map((q) => q * 15),
    xp: fc.array(
      fc.record({
        dayOffset: fc.integer({ min: -40, max: 3 }),
        amount: fc.integer({ min: 0, max: 200 }),
      }),
      { maxLength: 8 },
    ),
    sessions: fc.array(
      fc.record({
        dayOffset: fc.integer({ min: -40, max: 2 }),
        minute: fc.integer({ min: 0, max: 24 * 60 - 1 }),
        durationMin: fc.integer({ min: -10, max: 120 }),
      }),
      { maxLength: 6 },
    ),
    reviews: fc.array(
      fc.record({
        dayOffset: fc.integer({ min: -40, max: 2 }),
        minute: fc.integer({ min: 0, max: 24 * 60 - 1 }),
        rating: fc.integer({ min: 1, max: 4 }),
      }),
      { maxLength: 8 },
    ),
    scheduled: fc.array(fc.oneof(fc.constant(null), fc.integer({ min: 0, max: 40 })), {
      maxLength: 6,
    }),
    abilities: fc.array(
      fc.record({
        skillKey: fc.constantFrom(...REPORT_SKILL_KEYS),
        theta: fc.double({ min: -3.5, max: 3.5, noNaN: true }),
        observations: fc.integer({ min: 0, max: 20 }),
      }),
      { maxLength: 6 },
    ),
    streak: fc.option(
      fc.record({
        currentLength: fc.integer({ min: 0, max: 30 }),
        dayOffset: fc.integer({ min: -8, max: 0 }),
        freezesHeld: fc.integer({ min: 0, max: 2 }),
      }),
      { nil: null },
    ),
  });

  it('keeps the window, the XP sum, accuracy, and the minute cap', () => {
    fc.assert(
      fc.property(sample, (s) => {
        const report = buildReport({
          period: s.period,
          today: s.today,
          tzOffsetMinutes: s.tzOffsetMinutes,
          xp: s.xp.map((row) => ({
            localDate: addDays(s.today, row.dayOffset),
            amount: row.amount,
          })),
          sessions: s.sessions.map((row) => {
            const completedAtMs = at(s.today, row.dayOffset, row.minute, s.tzOffsetMinutes);
            return {
              completedAtMs,
              startedAtMs: completedAtMs - row.durationMin * 60_000,
              tzOffsetMinutes: null,
            };
          }),
          reviews: s.reviews.map((row) => ({
            reviewedAtMs: at(s.today, row.dayOffset, row.minute, s.tzOffsetMinutes),
            rating: row.rating,
          })),
          wordSenseFirstReviews: [],
          wordSenseCards: s.scheduled.map((scheduledDays, i) => ({
            wordSenseId: String(i),
            scheduledDays,
          })),
          abilities: s.abilities,
          streak:
            s.streak === null
              ? null
              : {
                  currentLength: s.streak.currentLength,
                  lastActiveDate: addDays(s.today, s.streak.dayOffset),
                  freezesHeld: s.streak.freezesHeld,
                },
        });
        const n = s.period === 'week' ? REPORT.weekDays : REPORT.monthDays;
        expect(report.days).toHaveLength(n);
        expect(report.to).toBe(s.today);
        expect(report.from).toBe(addDays(s.today, 1 - n));
        expect(report.days.map((d) => d.date)).toEqual(
          Array.from({ length: n }, (_, i) => addDays(report.from, i)),
        );
        expect(report.days.reduce((sum, d) => sum + d.xp, 0)).toBe(report.xpTotal);
        expect(report.minutesStudied).toBeGreaterThanOrEqual(0);
        expect(report.minutesStudied).toBeLessThanOrEqual(
          report.lessonsCompleted * REPORT.sessionMinutesCap,
        );
        if (report.accuracy === null) {
          expect(report.reviews).toBe(0);
        } else {
          expect(report.reviews).toBeGreaterThan(0);
          expect(report.accuracy).toBeGreaterThanOrEqual(0);
          expect(report.accuracy).toBeLessThanOrEqual(1);
        }
      }),
    );
  });
});
