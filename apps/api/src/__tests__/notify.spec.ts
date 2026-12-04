import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import { Module, VersioningType } from '@nestjs/common';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { randomUUID } from 'node:crypto';
import { systemClock } from '@boro/learning-engine';
import { AuthResponse, NotificationSettings } from '@boro/schemas';
import {
  createDb,
  inspectDevicePush,
  invalidatePushTokens,
  listLearnerDevices,
  seedMvp,
  type Database,
} from '@boro/db';
import { ProblemFilter } from '../common/filters/problem.filter.js';
import { AuthController } from '../modules/auth/auth.controller.js';
import { AuthGuard, OptionalAuthGuard } from '../modules/auth/auth.guard.js';
import { AuthService } from '../modules/auth/auth.service.js';
import { AUTH_SERVICE } from '../modules/auth/auth.tokens.js';
import { createTokenIssuer } from '../modules/auth/tokens.js';
import { NotifyController } from '../modules/notify/notify.controller.js';
import { NotifyService } from '../modules/notify/notify.service.js';
import { NOTIFY_SERVICE } from '../modules/notify/notify.tokens.js';
import { TEST_PRIVATE_KEY_PEM } from './keys.js';

/**
 * T-055a's endpoints against a real Postgres: `GET`/`PATCH /v1/me/notifications` (the
 * push toggles, quiet hours and reminder time) and `PUT`/`DELETE /v1/me/push-token` (the
 * session's device and its Expo token).
 */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;
if (DATABASE_URL === undefined) {
  console.warn('notify.spec: DATABASE_URL is not set — the integration suite was SKIPPED.');
}

let ipCounter = 0;
const freshIp = (): string => {
  ipCounter += 1;
  return `10.55.${(ipCounter >> 8) & 255}.${ipCounter & 255}`;
};

async function buildApp(db: Database): Promise<NestFastifyApplication> {
  @Module({
    controllers: [AuthController, NotifyController],
    providers: [
      {
        provide: AUTH_SERVICE,
        useFactory: (): AuthService =>
          new AuthService(
            db,
            systemClock(() => Date.now()),
            createTokenIssuer({ privateKeyPem: TEST_PRIVATE_KEY_PEM, accessTtlSeconds: 900 }),
            null,
            { refreshTtlSeconds: 90 * 24 * 3600 },
          ),
      },
      {
        provide: NOTIFY_SERVICE,
        useFactory: (): NotifyService =>
          new NotifyService(
            db,
            systemClock(() => Date.now()),
          ),
      },
      AuthGuard,
      OptionalAuthGuard,
    ],
  })
  class TestModule {}

  const moduleRef = await Test.createTestingModule({ imports: [TestModule] }).compile();
  const app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.useGlobalFilters(new ProblemFilter('https://boroeilish.com/problems'));
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app;
}

const expoToken = (): string => `ExponentPushToken[${randomUUID()}]`;

describeDb('T-055a · notification preferences and push tokens', () => {
  let db: Database;
  let app: NestFastifyApplication;

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 4 });
    await seedMvp(db);
    app = await buildApp(db);
  }, 60_000);

  afterAll(async () => {
    await app?.close();
  });

  /** A guest on a fresh install: an account, a session, and that session's device. */
  const guest = async (): Promise<{ id: string; token: string; deviceId: string }> => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/auth/guest',
      remoteAddress: freshIp(),
      headers: { 'content-type': 'application/json' },
      payload: { deviceInstallId: randomUUID() },
    });
    const body = AuthResponse.parse(res.json());
    const [deviceId] = await listLearnerDevices(db, body.user.id);
    return { id: body.user.id, token: body.tokens.accessToken, deviceId: deviceId as string };
  };

  const call = (
    method: 'GET' | 'PATCH' | 'PUT' | 'DELETE',
    url: string,
    token: string | undefined,
    payload?: unknown,
  ) =>
    app.inject({
      method,
      url,
      ...(payload !== undefined ? { payload: payload as Record<string, unknown> } : {}),
      headers: {
        ...(payload !== undefined ? { 'content-type': 'application/json' } : {}),
        ...(token !== undefined ? { authorization: `Bearer ${token}` } : {}),
      },
    });

  describe('GET/PATCH /v1/me/notifications', () => {
    it('serves the defaults: every category on except social, no quiet hours, smart reminder', async () => {
      const g = await guest();
      const res = await call('GET', '/v1/me/notifications', g.token);
      expect(res.statusCode, res.body).toBe(200);
      expect(NotificationSettings.parse(res.json())).toEqual({
        categories: {
          practice: true,
          streak: true,
          reviews: true,
          tree: true,
          league: true,
          social: false,
          report: true,
          product: true,
        },
        quietHours: null,
        reminderTime: null,
      });
    });

    it('changes only what is sent, and keeps the rest', async () => {
      const g = await guest();
      let res = await call('PATCH', '/v1/me/notifications', g.token, {
        categories: { practice: false, social: true },
      });
      expect(res.statusCode, res.body).toBe(200);
      expect(NotificationSettings.parse(res.json()).categories).toMatchObject({
        practice: false,
        social: true,
        streak: true,
      });

      res = await call('PATCH', '/v1/me/notifications', g.token, {
        quietHours: { startHour: 23, endHour: 7 },
        reminderTime: '08:15',
      });
      const after = NotificationSettings.parse(res.json());
      expect(after).toMatchObject({
        quietHours: { startHour: 23, endHour: 7 },
        reminderTime: '08:15',
      });
      expect(after.categories.practice).toBe(false);

      // A replay writes the same values (no Idempotency-Key needed).
      res = await call('PATCH', '/v1/me/notifications', g.token, {
        categories: { practice: false, social: true },
      });
      expect(NotificationSettings.parse(res.json())).toEqual(after);

      // The GET agrees with what the PATCH answered.
      expect(
        NotificationSettings.parse((await call('GET', '/v1/me/notifications', g.token)).json()),
      ).toEqual(after);
    });

    it('stores a window that does not wrap, and clears with null', async () => {
      const g = await guest();
      let res = await call('PATCH', '/v1/me/notifications', g.token, {
        quietHours: { startHour: 13, endHour: 15 },
        reminderTime: '21:00',
      });
      expect(NotificationSettings.parse(res.json()).quietHours).toEqual({
        startHour: 13,
        endHour: 15,
      });
      res = await call('PATCH', '/v1/me/notifications', g.token, {
        quietHours: null,
        reminderTime: null,
      });
      expect(NotificationSettings.parse(res.json())).toMatchObject({
        quietHours: null,
        reminderTime: null,
      });
    });

    it('refuses an empty patch, an unknown or billing category, and an empty window', async () => {
      const g = await guest();
      for (const payload of [
        {},
        { categories: {} },
        { categories: { billing: false } },
        { quietHours: { startHour: 7, endHour: 7 } },
        { reminderTime: '25:00' },
        { fewer: true },
      ]) {
        const res = await call('PATCH', '/v1/me/notifications', g.token, payload);
        expect(res.statusCode, JSON.stringify(payload)).toBe(422);
        expect(res.json()).toMatchObject({ code: 'VALIDATION_FAILED' });
      }
    });

    it('is 401 without a token', async () => {
      expect((await call('GET', '/v1/me/notifications', undefined)).statusCode).toBe(401);
      expect(
        (await call('PATCH', '/v1/me/notifications', undefined, { reminderTime: '08:00' }))
          .statusCode,
      ).toBe(401);
    });
  });

  describe('PUT/DELETE /v1/me/push-token', () => {
    it("stores the token and current offset on this session's device", async () => {
      const g = await guest();
      const token = expoToken();
      const res = await call('PUT', '/v1/me/push-token', g.token, {
        token,
        tzOffsetMinutes: 345,
        timezone: 'Asia/Kathmandu',
      });
      expect(res.statusCode, res.body).toBe(204);
      expect(await inspectDevicePush(db, g.deviceId)).toEqual({
        token,
        valid: true,
        tzOffsetMinutes: 345,
        timezone: 'Asia/Kathmandu',
      });
    });

    it('moves a token to its new owner, so one phone never gets two accounts’ pushes', async () => {
      const a = await guest();
      const b = await guest();
      const token = expoToken();
      await call('PUT', '/v1/me/push-token', a.token, { token, tzOffsetMinutes: 360 });
      await call('PUT', '/v1/me/push-token', b.token, { token, tzOffsetMinutes: 360 });
      expect((await inspectDevicePush(db, a.deviceId))?.token).toBeNull();
      expect((await inspectDevicePush(db, b.deviceId))?.token).toBe(token);
    });

    it('revives a pruned token when the app registers it again', async () => {
      const g = await guest();
      const token = expoToken();
      await call('PUT', '/v1/me/push-token', g.token, { token, tzOffsetMinutes: 360 });
      await invalidatePushTokens(db, [g.deviceId]);
      expect((await inspectDevicePush(db, g.deviceId))?.valid).toBe(false);
      await call('PUT', '/v1/me/push-token', g.token, { token, tzOffsetMinutes: 360 });
      expect((await inspectDevicePush(db, g.deviceId))?.valid).toBe(true);
    });

    it('clears the token on DELETE', async () => {
      const g = await guest();
      await call('PUT', '/v1/me/push-token', g.token, { token: expoToken(), tzOffsetMinutes: 360 });
      const res = await call('DELETE', '/v1/me/push-token', g.token);
      expect(res.statusCode, res.body).toBe(204);
      expect((await inspectDevicePush(db, g.deviceId))?.token).toBeNull();
    });

    it('refuses a token that is not an Expo push token, or a missing offset', async () => {
      const g = await guest();
      for (const payload of [
        { token: 'fcm-raw-token', tzOffsetMinutes: 360 },
        { token: expoToken() },
        { token: expoToken(), tzOffsetMinutes: 361 },
      ]) {
        const res = await call('PUT', '/v1/me/push-token', g.token, payload);
        expect(res.statusCode, JSON.stringify(payload)).toBe(422);
      }
      expect((await inspectDevicePush(db, g.deviceId))?.token).toBeNull();
    });

    it('is 401 without a token', async () => {
      expect(
        (
          await call('PUT', '/v1/me/push-token', undefined, {
            token: expoToken(),
            tzOffsetMinutes: 360,
          })
        ).statusCode,
      ).toBe(401);
      expect((await call('DELETE', '/v1/me/push-token', undefined)).statusCode).toBe(401);
    });
  });
});
