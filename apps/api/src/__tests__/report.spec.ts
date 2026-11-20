import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import { Module, VersioningType } from '@nestjs/common';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { fixedClock, REPORT, REPORT_SKILL_KEYS } from '@boro/learning-engine';
import { AuthResponse, ReportResponse } from '@boro/schemas';
import {
  createDb,
  schema,
  seedMvp,
  seedReviewCard,
  seedReviewSense,
  seedReviewSkill,
  seedStreak,
  SEED_IDS,
  type Database,
} from '@boro/db';
import { randomUUID } from 'node:crypto';
import { ProblemFilter } from '../common/filters/problem.filter.js';
import { AuthController, MeController } from '../modules/auth/auth.controller.js';
import { AuthGuard, OptionalAuthGuard } from '../modules/auth/auth.guard.js';
import { AuthService } from '../modules/auth/auth.service.js';
import { AUTH_SERVICE } from '../modules/auth/auth.tokens.js';
import { createTokenIssuer } from '../modules/auth/tokens.js';
import { TEST_PRIVATE_KEY_PEM } from './keys.js';

/** T-051a · `GET /v1/me/report` — real Postgres. 2026-11-19 06:00 UTC = 12:00 in Dhaka. */
const NOW = Date.UTC(2026, 10, 19, 6, 0);
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;
if (DATABASE_URL === undefined) {
  console.warn('report.spec: DATABASE_URL is not set — the integration suite was SKIPPED.');
}

describeDb('T-051a · GET /v1/me/report', () => {
  let db: Database;
  let app: NestFastifyApplication;

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 2 });
    await seedMvp(db);
    @Module({
      controllers: [AuthController, MeController],
      providers: [
        {
          provide: AUTH_SERVICE,
          useFactory: (): AuthService =>
            new AuthService(
              db,
              fixedClock(NOW),
              createTokenIssuer({ privateKeyPem: TEST_PRIVATE_KEY_PEM, accessTtlSeconds: 900 }),
              null,
              { refreshTtlSeconds: 90 * 24 * 3600 },
            ),
        },
        AuthGuard,
        OptionalAuthGuard,
      ],
    })
    class TestModule {}
    const moduleRef = await Test.createTestingModule({ imports: [TestModule] }).compile();
    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
    app.useGlobalFilters(new ProblemFilter('https://boroeilish.com/problems'));
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  }, 60_000);

  afterAll(async () => {
    await app?.close();
  });

  let ip = 0;
  async function guest(): Promise<{ token: string; userId: string }> {
    ip += 1;
    const g = await app.inject({
      method: 'POST',
      url: '/v1/auth/guest',
      remoteAddress: `10.51.0.${ip}`,
      headers: { 'content-type': 'application/json' },
      payload: { deviceInstallId: randomUUID() },
    });
    const body = AuthResponse.parse(g.json());
    return { token: body.tokens.accessToken, userId: body.user.id };
  }
  const get = (url: string, token?: string) =>
    app.inject({
      method: 'GET',
      url,
      headers: token === undefined ? {} : { authorization: `Bearer ${token}` },
    });

  /** XP on two days, a review history, one ability row's neighbours, a streak. */
  async function seedStudy(userId: string): Promise<void> {
    const senseA = await seedReviewSense(db);
    const senseB = await seedReviewSense(db);
    const senseC = await seedReviewSense(db);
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
    const review = (cardId: string, rating: number, at: string) =>
      db.insert(schema.srsReviews).values({
        cardId,
        userId,
        rating,
        stateBefore: 'review',
        reviewedAt: at,
      });
    await review(cardA, 3, '2026-11-18T02:00:00.000Z');
    await review(cardA, 1, '2026-11-19T02:00:00.000Z');
    await review(cardAProd, 3, '2026-11-19T04:00:00.000Z');
    await review(cardB, 4, '2026-10-21T03:00:00.000Z');
    await review(cardC, 3, '2026-10-01T00:00:00.000Z');
    await review(cardSkill, 2, '2026-11-19T03:00:00.000Z');
    await db.insert(schema.xpEvents).values([
      { userId, amount: 10, source: 'lesson', localDate: '2026-11-18', tzOffsetMinutes: -420 },
      { userId, amount: 15, source: 'lesson', localDate: '2026-11-19', tzOffsetMinutes: 360 },
      { userId, amount: 7, source: 'review', localDate: '2026-10-21', tzOffsetMinutes: 360 },
      { userId, amount: 99, source: 'lesson', localDate: '2026-10-20', tzOffsetMinutes: 360 },
    ]);
    await db.insert(schema.lessonSessions).values([
      { userId, startedAt: '2026-11-19T04:00:00.000Z', completedAt: '2026-11-19T05:30:00.000Z' },
      { userId, startedAt: '2026-11-18T01:00:00.000Z', completedAt: '2026-11-18T01:10:30.000Z' },
      { userId, startedAt: '2026-10-21T00:00:00.000Z', completedAt: '2026-10-21T00:30:00.000Z' },
      { userId, startedAt: '2026-11-19T01:00:00.000Z' },
      { userId, startedAt: '2026-10-20T11:00:00.000Z', completedAt: '2026-10-20T12:00:00.000Z' },
    ]);
    await db.insert(schema.abilityEstimates).values([
      { userId, skillKey: 'grammar', theta: 0.5, observations: 8 },
      { userId, skillKey: 'vocabulary', theta: -0.5, observations: 3 },
      { userId, skillKey: 'writing', theta: -0.5, observations: 2 },
    ]);
    await seedStreak(db, userId, {
      currentLength: 4,
      longestLength: 4,
      lastActiveDate: '2026-11-18',
    });
  }

  it('returns a new learner an empty week and an empty month', async () => {
    const { token } = await guest();
    const week = ReportResponse.parse(
      (await get('/v1/me/report?period=week&tzOffsetMinutes=360', token)).json(),
    );
    expect(week).toMatchObject({
      period: 'week',
      from: '2026-11-13',
      to: '2026-11-19',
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
    expect(week.days).toHaveLength(REPORT.weekDays);
    expect(week.days.every((d) => d.xp === 0)).toBe(true);
    expect(week.skills.map((s) => s.key)).toEqual([...REPORT_SKILL_KEYS]);
    expect(
      week.skills.every((s) => s.theta === REPORT.skillPriorTheta && s.observations === 0),
    ).toBe(true);

    const month = ReportResponse.parse(
      (await get('/v1/me/report?period=month&tzOffsetMinutes=360', token)).json(),
    );
    expect(month.period).toBe('month');
    expect(month.from).toBe('2026-10-21');
    expect(month.days).toHaveLength(REPORT.monthDays);
  });

  it('reports a learner with XP on two days, reviews and an ability row', async () => {
    const { token, userId } = await guest();
    await seedStudy(userId);
    const res = await get('/v1/me/report?period=week&tzOffsetMinutes=360', token);
    expect(res.statusCode, res.body).toBe(200);
    const week = ReportResponse.parse(res.json());
    expect(week).toMatchObject({
      from: '2026-11-13',
      to: '2026-11-19',
      xpTotal: 25,
      daysActive: 2,
      lessonsCompleted: 2,
      minutesStudied: 70,
      reviews: 4,
      accuracy: 0.75,
      // Recognition and production of one sense, and the mature skill card does not count.
      wordsLearned: 1,
      wordsMature: 2,
      streak: 4,
      focusNext: 'vocabulary',
    });
    expect(week.days[0]).toEqual({ date: '2026-11-13', xp: 0 });
    expect(week.days.find((d) => d.date === '2026-11-18')).toEqual({ date: '2026-11-18', xp: 10 });
    expect(week.days.find((d) => d.date === '2026-11-19')).toEqual({ date: '2026-11-19', xp: 15 });
    expect(week.skills.find((s) => s.key === 'grammar')).toEqual({
      key: 'grammar',
      theta: 0.5,
      observations: 8,
    });
    expect(week.skills.find((s) => s.key === 'listening')).toEqual({
      key: 'listening',
      theta: REPORT.skillPriorTheta,
      observations: 0,
    });

    const month = ReportResponse.parse(
      (await get('/v1/me/report?period=month&tzOffsetMinutes=360', token)).json(),
    );
    expect(month).toMatchObject({
      from: '2026-10-21',
      to: '2026-11-19',
      xpTotal: 32,
      daysActive: 3,
      lessonsCompleted: 3,
      minutesStudied: 100,
      reviews: 5,
      accuracy: 0.8,
      wordsLearned: 2,
      wordsMature: 2,
      streak: 4,
      focusNext: 'vocabulary',
    });
    expect(month.days).toHaveLength(REPORT.monthDays);
    expect(month.days[0]).toEqual({ date: '2026-10-21', xp: 7 });
  });

  it('moves the window with the offset and keeps the ledger day for XP', async () => {
    const { token, userId } = await guest();
    await seedStudy(userId);
    // 06:00 UTC is still 18 Nov at UTC-7, so the 19 Nov XP row is outside the week.
    const shifted = ReportResponse.parse(
      (await get('/v1/me/report?period=week&tzOffsetMinutes=-420', token)).json(),
    );
    expect(shifted.to).toBe('2026-11-18');
    expect(shifted.from).toBe('2026-11-12');
    expect(shifted.xpTotal).toBe(10);
    expect(shifted.days.find((d) => d.date === '2026-11-18')).toEqual({
      date: '2026-11-18',
      xp: 10,
    });
  });

  it('places a session completed at 23:30 local in UTC+6 on its recorded day', async () => {
    const { token, userId } = await guest();
    // 17:30Z is 23:30 on 19 Nov at UTC+6, and already 20 Nov at UTC+14.
    await db.insert(schema.lessonSessions).values({
      userId,
      startedAt: '2026-11-19T17:00:00.000Z',
      completedAt: '2026-11-19T17:30:00.000Z',
      clientTzOffsetMinutes: 360,
    });
    const week = ReportResponse.parse(
      (await get('/v1/me/report?period=week&tzOffsetMinutes=840', token)).json(),
    );
    expect(week.to).toBe('2026-11-19');
    expect(week.lessonsCompleted).toBe(1);
    expect(week.minutesStudied).toBe(30);
  });

  it('fetches a session the exact window misses when its recorded offset puts it in the period', async () => {
    const { token, userId } = await guest();
    // A week at UTC+6 ends at 18:00Z on 19 Nov. 11:00Z on 20 Nov is 17 h later, past
    // a 14 h margin and inside the 26 h span, and it is 23:00 on 19 Nov at UTC−12.
    await db.insert(schema.lessonSessions).values({
      userId,
      startedAt: '2026-11-20T10:00:00.000Z',
      completedAt: '2026-11-20T11:00:00.000Z',
      clientTzOffsetMinutes: -720,
    });
    const week = ReportResponse.parse(
      (await get('/v1/me/report?period=week&tzOffsetMinutes=360', token)).json(),
    );
    expect(week.lessonsCompleted).toBe(1);
    expect(week.minutesStudied).toBe(60);
  });

  it('is 422 on a bad period and 401 without a token', async () => {
    const { token } = await guest();
    expect((await get('/v1/me/report?period=year&tzOffsetMinutes=360', token)).statusCode).toBe(
      422,
    );
    expect((await get('/v1/me/report?tzOffsetMinutes=360', token)).statusCode).toBe(422);
    expect((await get('/v1/me/report?period=week', token)).statusCode).toBe(422);
    expect((await get('/v1/me/report?period=week&tzOffsetMinutes=360')).statusCode).toBe(401);
  });
});
