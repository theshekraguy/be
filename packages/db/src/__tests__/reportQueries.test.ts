import { randomUUID } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import { createDb, type Database } from '../client.js';
import { loadReport } from '../queries/report.js';
import { SEED_IDS, seedLearner, seedMvp } from '../seed/mvp.js';
import { seedReviewCard, seedReviewSense, seedReviewSkill } from '../seed/review.js';
import { seedStreak } from '../seed/session.js';
import { xpEvents } from '../schema/gamification.js';
import { abilityEstimates, lessonSessions, srsReviews } from '../schema/learning.js';

/**
 * `loadReport` against a real Postgres. The window is 13–19 Nov 2026 at UTC+6
 * (a week ending 19 Nov) and 21 Oct–19 Nov (the month). Arithmetic is the engine's.
 */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;
if (DATABASE_URL === undefined) {
  console.warn('reportQueries.test: DATABASE_URL is not set — the suite was SKIPPED.');
}

/** The bounds this test passes. The query must honour them; the product margin is `REPORT.fetchMarginHours`. */
const MARGIN_MS = 14 * 3_600_000;
function windowFor(bounds: { from: string; to: string; fromIso: string; toIso: string }) {
  return {
    ...bounds,
    widenedFromIso: new Date(Date.parse(bounds.fromIso) - MARGIN_MS).toISOString(),
    widenedToIso: new Date(Date.parse(bounds.toIso) + MARGIN_MS).toISOString(),
  };
}
const WEEK = windowFor({
  from: '2026-11-13',
  to: '2026-11-19',
  fromIso: '2026-11-12T18:00:00.000Z',
  toIso: '2026-11-19T18:00:00.000Z',
});
const MONTH = windowFor({
  from: '2026-10-21',
  to: '2026-11-19',
  fromIso: '2026-10-20T18:00:00.000Z',
  toIso: '2026-11-19T18:00:00.000Z',
});

describeDb('loadReport', () => {
  let db: Database;

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 2 });
    await seedMvp(db);
  }, 60_000);

  it('reads nothing for a learner who has done nothing', async () => {
    const userId = await seedLearner(db, randomUUID());
    const rows = await loadReport(db, { userId, ...WEEK });
    expect(rows.xp).toEqual([]);
    expect(rows.sessions).toEqual([]);
    expect(rows.reviews).toEqual([]);
    expect(rows.wordSenseFirstReviews).toEqual([]);
    expect(rows.wordSenseCards).toEqual([]);
    expect(rows.abilities).toEqual([]);
    expect(rows.streak).toBeNull();
  });

  it('returns two XP days, the review history and an ability row, cut to the window', async () => {
    const userId = await seedLearner(db, randomUUID());
    const senseA = await seedReviewSense(db);
    const senseB = await seedReviewSense(db);
    const senseC = await seedReviewSense(db);
    const senseNear = await seedReviewSense(db);
    const senseFar = await seedReviewSense(db);
    const skillId = await seedReviewSkill(db, SEED_IDS.course);
    const cardA = await seedReviewCard(db, {
      userId,
      wordSenseId: senseA.senseId,
      scheduledDays: 21,
    });
    const cardAProd = await seedReviewCard(db, {
      userId,
      wordSenseId: senseA.senseId,
      direction: 'production',
      scheduledDays: 21,
    });
    const cardB = await seedReviewCard(db, {
      userId,
      wordSenseId: senseB.senseId,
      scheduledDays: 5,
    });
    const cardC = await seedReviewCard(db, {
      userId,
      wordSenseId: senseC.senseId,
      scheduledDays: 30,
    });
    const cardSkill = await seedReviewCard(db, { userId, skillId, scheduledDays: 21 });
    const cardNear = await seedReviewCard(db, {
      userId,
      wordSenseId: senseNear.senseId,
      scheduledDays: 1,
    });
    const cardFar = await seedReviewCard(db, {
      userId,
      wordSenseId: senseFar.senseId,
      scheduledDays: 1,
    });

    const review = (cardId: string, rating: number, at: string) =>
      db.insert(srsReviews).values({
        cardId,
        userId,
        rating,
        stateBefore: 'review',
        reviewedAt: at,
      });
    await review(cardA, 3, '2026-11-18T02:00:00.000Z');
    await review(cardA, 1, '2026-11-19T02:00:00.000Z');
    // Later than the recognition review, so the sense's first review stays 18 Nov.
    await review(cardAProd, 3, '2026-11-19T04:00:00.000Z');
    await review(cardB, 4, '2026-10-21T03:00:00.000Z');
    await review(cardC, 3, '2026-10-01T00:00:00.000Z');
    await review(cardSkill, 2, '2026-11-19T03:00:00.000Z');
    // 13 h before the week edge (inside the 14 h margin) and 15 h before (outside it).
    await review(cardNear, 3, '2026-11-12T05:00:00.000Z');
    await review(cardFar, 3, '2026-11-12T03:00:00.000Z');

    await db.insert(xpEvents).values([
      { userId, amount: 10, source: 'lesson', localDate: '2026-11-18', tzOffsetMinutes: -420 },
      { userId, amount: 15, source: 'lesson', localDate: '2026-11-19', tzOffsetMinutes: 360 },
      { userId, amount: 7, source: 'review', localDate: '2026-10-21', tzOffsetMinutes: 360 },
      { userId, amount: 99, source: 'lesson', localDate: '2026-10-20', tzOffsetMinutes: 360 },
    ]);
    await db.insert(lessonSessions).values([
      {
        userId,
        startedAt: '2026-11-19T04:00:00.000Z',
        completedAt: '2026-11-19T05:30:00.000Z',
        clientTzOffsetMinutes: 360,
      },
      {
        userId,
        startedAt: '2026-11-18T01:00:00.000Z',
        completedAt: '2026-11-18T01:10:30.000Z',
      },
      {
        userId,
        startedAt: '2026-10-21T00:00:00.000Z',
        completedAt: '2026-10-21T00:30:00.000Z',
      },
      { userId, startedAt: '2026-11-19T01:00:00.000Z' },
      {
        userId,
        startedAt: '2026-10-20T11:00:00.000Z',
        completedAt: '2026-10-20T12:00:00.000Z',
      },
    ]);
    await db.insert(abilityEstimates).values([
      { userId, skillKey: 'grammar', theta: 0.5, observations: 8 },
      { userId, skillKey: 'vocabulary', theta: -0.5, observations: 3 },
      { userId, skillKey: 'writing', theta: -0.5, observations: 2 },
    ]);
    await seedStreak(db, userId, {
      currentLength: 4,
      longestLength: 4,
      lastActiveDate: '2026-11-18',
    });

    const week = await loadReport(db, { userId, ...WEEK });
    expect(week.xp.slice().sort((a, b) => a.localDate.localeCompare(b.localDate))).toEqual([
      { localDate: '2026-11-18', amount: 10 },
      { localDate: '2026-11-19', amount: 15 },
    ]);
    expect(week.sessions).toHaveLength(2);
    expect(week.sessions.some((s) => s.tzOffsetMinutes === 360)).toBe(true);
    expect(week.sessions.some((s) => s.tzOffsetMinutes === null)).toBe(true);
    expect(week.reviews.map((r) => r.rating).sort((a, b) => a - b)).toEqual([1, 2, 3, 3]);
    // One row per sense. Recognition + production of sense A collapse to the earlier review.
    // The skill card is absent. A first review 15 h before the edge is absent; 13 h is kept.
    expect(ms(week.wordSenseFirstReviews)).toEqual(
      ms([{ reviewedAt: '2026-11-12T05:00:00.000Z' }, { reviewedAt: '2026-11-18T02:00:00.000Z' }]),
    );
    expect(week.wordSenseCards.filter((c) => c.wordSenseId === senseA.senseId)).toHaveLength(2);
    expect(
      week.wordSenseCards.map((c) => c.scheduledDays).sort((a, b) => (a ?? 0) - (b ?? 0)),
    ).toEqual([1, 1, 5, 21, 21, 30]);
    expect(week.abilities).toHaveLength(3);
    expect(week.abilities.find((a) => a.skillKey === 'grammar')).toMatchObject({
      theta: 0.5,
      observations: 8,
    });
    expect(week.streak).toMatchObject({
      currentLength: 4,
      lastActiveDate: '2026-11-18',
      freezesHeld: 0,
    });

    const month = await loadReport(db, { userId, ...MONTH });
    expect(month.xp).toHaveLength(3);
    expect(month.xp.some((row) => row.amount === 99)).toBe(false);
    // The 20 Oct session is inside the widened fetch. The engine drops it; this query does not.
    expect(month.sessions).toHaveLength(4);
    expect(month.reviews).toHaveLength(7);
    expect(ms(month.wordSenseFirstReviews)).toEqual(
      ms([
        { reviewedAt: '2026-10-21T03:00:00.000Z' },
        { reviewedAt: '2026-11-12T03:00:00.000Z' },
        { reviewedAt: '2026-11-12T05:00:00.000Z' },
        { reviewedAt: '2026-11-18T02:00:00.000Z' },
      ]),
    );
  });
});

function ms(rows: readonly { reviewedAt: string }[]): number[] {
  return rows.map((r) => new Date(r.reviewedAt).getTime()).sort((a, b) => a - b);
}
