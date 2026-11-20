import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import { Module, VersioningType } from '@nestjs/common';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { dailyGoalXp, systemClock } from '@boro/learning-engine';
import {
  AuthResponse,
  ProgressResponse,
  SessionUser,
  TokenPair,
  UserSettings,
} from '@boro/schemas';
import { createDb, type Database } from '@boro/db';
import type { GoogleVerifier, GoogleVerifyResult } from '@boro/identity';
import { randomUUID } from 'node:crypto';
import { ProblemFilter } from '../common/filters/problem.filter.js';
import { AuthController, MeController } from '../modules/auth/auth.controller.js';
import { AuthGuard, OptionalAuthGuard } from '../modules/auth/auth.guard.js';
import { AuthService } from '../modules/auth/auth.service.js';
import { AUTH_SERVICE } from '../modules/auth/auth.tokens.js';
import { createTokenIssuer } from '../modules/auth/tokens.js';
import { AUTH_LIMITS } from '../modules/auth/rate-limit.js';
import { TEST_PRIVATE_KEY_PEM, generateRsaPem } from './keys.js';

/**
 * Integration tests for the T-019 endpoints, against a REAL Postgres — the same
 * arrangement as `learn.spec.ts`, and for the same reason: what is worth testing here
 * is what a mock cannot show. That `createAccount` is atomic and its conflict paths
 * are real constraint hits; that `users.email` is citext; that the rotation UPDATE
 * really does let only one of two concurrent refreshes through; that
 * logout-everywhere's `token_version` bump reaches a live access token.
 *
 * Google is the one thing faked: `packages/identity` has its own suite against a
 * local key set, and this one tests what the SERVICE does with each verdict.
 */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;

if (DATABASE_URL === undefined) {
  // Visible in the CI log rather than a silently green run.
  console.warn('auth.spec: DATABASE_URL is not set — the integration suite was SKIPPED.');
}

/**
 * A Google verifier keyed by token string. Each test registers the verdict it wants
 * under a fresh token, so tests cannot see each other's identities.
 */
const googleVerdicts = new Map<string, GoogleVerifyResult>();
const fakeGoogle: GoogleVerifier = async (idToken) =>
  googleVerdicts.get(idToken) ?? { kind: 'invalid', reason: 'unknown_test_token' };

async function buildApp(
  db: Database,
  google: GoogleVerifier | null,
): Promise<NestFastifyApplication> {
  @Module({
    controllers: [AuthController, MeController],
    providers: [
      {
        provide: AUTH_SERVICE,
        useFactory: (): AuthService =>
          new AuthService(
            db,
            systemClock(() => Date.now()),
            createTokenIssuer({ privateKeyPem: TEST_PRIVATE_KEY_PEM, accessTtlSeconds: 900 }),
            google,
            { refreshTtlSeconds: 90 * 24 * 3600 },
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

/**
 * Every test signs in from its own address. The limiter is per IP and lives as long
 * as the app does, so a shared 127.0.0.1 would make the suite's outcome depend on
 * how many tests ran before this one.
 */
let ipCounter = 0;
const freshIp = (): string => {
  ipCounter += 1;
  return `10.${(ipCounter >> 16) & 255}.${(ipCounter >> 8) & 255}.${ipCounter & 255}`;
};

const freshEmail = (): string => `learner-${randomUUID()}@example.com`;
const PASSWORD = 'correct horse battery';

describeDb('T-019 · auth against a real Postgres', () => {
  let db: Database;
  let app: NestFastifyApplication;
  let appWithoutGoogle: NestFastifyApplication;

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 4 });
    app = await buildApp(db, fakeGoogle);
    appWithoutGoogle = await buildApp(db, null);
  }, 60_000);

  afterAll(async () => {
    await app?.close();
    await appWithoutGoogle?.close();
  });

  async function post(
    url: string,
    payload: Record<string, unknown>,
    opts: { ip?: string; target?: NestFastifyApplication; bearer?: string } = {},
  ): Promise<{ statusCode: number; body: string; json: () => Record<string, unknown> }> {
    const res = await (opts.target ?? app).inject({
      method: 'POST',
      url,
      payload,
      remoteAddress: opts.ip ?? freshIp(),
      headers: {
        'content-type': 'application/json',
        ...(opts.bearer !== undefined ? { authorization: `Bearer ${opts.bearer}` } : {}),
      },
    });
    return { statusCode: res.statusCode, body: res.body, json: () => res.json() };
  }

  async function me(accessToken: string | undefined): Promise<{
    statusCode: number;
    body: string;
    json: () => Record<string, unknown>;
  }> {
    const res = await app.inject({
      method: 'GET',
      url: '/v1/me',
      headers: accessToken !== undefined ? { authorization: `Bearer ${accessToken}` } : {},
    });
    return { statusCode: res.statusCode, body: res.body, json: () => res.json() };
  }

  async function register(
    email = freshEmail(),
    deviceInstallId: string = randomUUID(),
  ): Promise<AuthResponse & { email: string; deviceInstallId: string }> {
    const res = await post('/v1/auth/register', {
      email,
      password: PASSWORD,
      displayName: 'ইলিশ',
      deviceInstallId,
    });
    expect(res.statusCode, res.body).toBe(201);
    return { ...AuthResponse.parse(res.json()), email, deviceInstallId };
  }

  async function refresh(
    refreshToken: string,
    deviceInstallId: string,
  ): Promise<{ statusCode: number; body: string; json: () => Record<string, unknown> }> {
    return post('/v1/auth/refresh', { refreshToken, deviceInstallId });
  }

  /** Registers a Google verdict under a fresh token, so tests cannot see each other's. */
  const googleToken = (identity: {
    sub?: string;
    email?: string;
    emailVerified?: boolean;
    name?: string | null;
  }): { token: string; sub: string; email: string } => {
    const token = `test-google-${randomUUID()}`;
    const sub = identity.sub ?? `g-${randomUUID()}`;
    const email = identity.email ?? freshEmail();
    googleVerdicts.set(token, {
      kind: 'ok',
      identity: {
        sub,
        email,
        emailVerified: identity.emailVerified ?? true,
        name: identity.name === undefined ? 'গুগল ইলিশ' : identity.name,
      },
    });
    return { token, sub, email };
  };

  async function startGuest(
    deviceInstallId: string = randomUUID(),
  ): Promise<AuthResponse & { deviceInstallId: string }> {
    const res = await post('/v1/auth/guest', { deviceInstallId });
    expect(res.statusCode, res.body).toBe(200);
    return { ...AuthResponse.parse(res.json()), deviceInstallId };
  }

  // ─── register ────────────────────────────────────────────────────────────────

  describe('POST /v1/auth/register', () => {
    it('creates an account and a session that /me accepts', async () => {
      const a = await register();
      expect(a.user).toMatchObject({
        email: a.email,
        displayName: 'ইলিশ',
        isGuest: false,
        locale: 'bn',
        onboardingComplete: false,
        placementComplete: false,
      });

      const res = await me(a.tokens.accessToken);
      expect(res.statusCode, res.body).toBe(200);
      expect(SessionUser.parse(res.json())).toEqual(a.user);
    });

    it('refuses a second account on the same email, in any case (citext)', async () => {
      const email = freshEmail();
      await register(email);
      const res = await post('/v1/auth/register', {
        email: email.toUpperCase(),
        password: PASSWORD,
        displayName: 'অন্য কেউ',
        deviceInstallId: randomUUID(),
      });
      expect(res.statusCode, res.body).toBe(409);
      expect(res.json()).toMatchObject({ code: 'EMAIL_ALREADY_REGISTERED' });
    });

    it('rejects a password under 8 characters with field paths, not prose', async () => {
      const res = await post('/v1/auth/register', {
        email: freshEmail(),
        password: 'short',
        displayName: 'ইলিশ',
        deviceInstallId: randomUUID(),
      });
      expect(res.statusCode, res.body).toBe(422);
      expect(res.json()).toMatchObject({ fields: [{ path: 'password' }] });
    });

    it('throttles account creation per IP', async () => {
      const ip = freshIp();
      const statuses: number[] = [];
      const limit = AUTH_LIMITS.registerPerIp.limit;
      for (let i = 0; i <= limit; i++) {
        const res = await post(
          '/v1/auth/register',
          {
            email: freshEmail(),
            password: PASSWORD,
            displayName: 'x',
            deviceInstallId: randomUUID(),
          },
          { ip },
        );
        statuses.push(res.statusCode);
        if (i === limit) {
          expect(res.json()).toMatchObject({ code: 'RATE_LIMITED' });
          expect(res.json()['retryAfterSeconds']).toBeGreaterThan(0);
        }
      }
      expect(statuses).toEqual([...Array<number>(limit).fill(201), 429]);
    }, 120_000);
  });

  // ─── login ───────────────────────────────────────────────────────────────────

  describe('POST /v1/auth/login', () => {
    it('signs in with the right password, case-insensitively on the email', async () => {
      const a = await register();
      const res = await post('/v1/auth/login', {
        email: a.email.toUpperCase(),
        password: PASSWORD,
        deviceInstallId: randomUUID(),
      });
      expect(res.statusCode, res.body).toBe(200);
      expect(AuthResponse.parse(res.json()).user.id).toBe(a.user.id);
    });

    it('answers a wrong password and an unknown email identically', async () => {
      const a = await register();
      const wrong = await post('/v1/auth/login', {
        email: a.email,
        password: 'not the password',
        deviceInstallId: randomUUID(),
      });
      const unknown = await post('/v1/auth/login', {
        email: freshEmail(),
        password: PASSWORD,
        deviceInstallId: randomUUID(),
      });
      expect(wrong.statusCode).toBe(401);
      expect(unknown.statusCode).toBe(401);
      expect(wrong.json()['code']).toBe('CREDENTIALS_INVALID');
      expect(unknown.json()['code']).toBe('CREDENTIALS_INVALID');
    });

    it('locks an account after 5 failures — even against the right password', async () => {
      const a = await register();
      for (let i = 0; i < 5; i++) {
        const res = await post('/v1/auth/login', {
          email: a.email,
          password: 'not the password',
          deviceInstallId: randomUUID(),
        });
        expect(res.statusCode).toBe(401);
      }
      // A different IP: the lock is per ACCOUNT, so rotating addresses does not help.
      const res = await post('/v1/auth/login', {
        email: a.email,
        password: PASSWORD,
        deviceInstallId: randomUUID(),
      });
      expect(res.statusCode, res.body).toBe(429);
      expect(res.json()).toMatchObject({ code: 'RATE_LIMITED' });
    });
  });

  // ─── access tokens ───────────────────────────────────────────────────────────

  describe('POST /v1/me/delete (T-058)', () => {
    it('anonymises the account: the token dies, the email signs nothing in and is free again', async () => {
      const a = await register();
      const res = await post(
        '/v1/me/delete',
        { confirmText: 'DELETE' },
        { bearer: a.tokens.accessToken },
      );
      expect(res.statusCode, res.body).toBe(204);

      // The deleting token is dead at once.
      const after = await me(a.tokens.accessToken);
      expect([401, 410]).toContain(after.statusCode);

      // The old credentials sign nothing in…
      const login = await post('/v1/auth/login', {
        email: a.email,
        password: PASSWORD,
        deviceInstallId: randomUUID(),
      });
      expect(login.statusCode).toBe(401);

      // …and the address can open a brand-new account.
      const again = await post('/v1/auth/register', {
        email: a.email,
        password: PASSWORD,
        displayName: 'নতুন',
        deviceInstallId: randomUUID(),
      });
      expect(again.statusCode, again.body).toBe(201);
      expect(AuthResponse.parse(again.json()).user.id).not.toBe(a.user.id);
    });

    it('refuses without the typed confirmation', async () => {
      const a = await register();
      const res = await post(
        '/v1/me/delete',
        { confirmText: 'delete' },
        { bearer: a.tokens.accessToken },
      );
      expect(res.statusCode).toBe(422);
      expect((await me(a.tokens.accessToken)).statusCode).toBe(200);
    });

    it('is 401 with no token', async () => {
      expect((await post('/v1/me/delete', { confirmText: 'DELETE' })).statusCode).toBe(401);
    });
  });

  describe('GET/PATCH /v1/me/settings (T-057, AQ26)', () => {
    const settings = async (token?: string) =>
      app.inject({
        method: 'GET',
        url: '/v1/me/settings',
        headers: token === undefined ? {} : { authorization: `Bearer ${token}` },
      });
    const patch = async (token: string | undefined, payload: Record<string, unknown>) =>
      app.inject({
        method: 'PATCH',
        url: '/v1/me/settings',
        payload,
        headers: {
          'content-type': 'application/json',
          ...(token === undefined ? {} : { authorization: `Bearer ${token}` }),
        },
      });
    const goalXp = async (token: string): Promise<number> => {
      const res = await app.inject({
        method: 'GET',
        url: '/v1/me/progress?tzOffsetMinutes=360',
        headers: { authorization: `Bearer ${token}` },
      });
      return ProgressResponse.parse(res.json()).today.goalXp;
    };

    it('serves the documented defaults for a new account (03 §14)', async () => {
      const a = await register();
      const res = await settings(a.tokens.accessToken);
      expect(res.statusCode, res.body).toBe(200);
      expect(UserSettings.parse(res.json())).toEqual({
        locale: a.user.locale,
        audioVariety: 'en-GB',
        numerals: 'latin',
        dataSaver: 'on',
        audioQuality: 'standard',
        liteMode: 'auto',
        theme: 'system',
        soundEffects: true,
        haptics: true,
        dailyGoal: 'regular',
      });
    });

    it('changes only the fields sent, and the rest keep their values', async () => {
      const a = await register();
      const res = await patch(a.tokens.accessToken, { numerals: 'bengali', haptics: false });
      expect(res.statusCode, res.body).toBe(200);
      expect(UserSettings.parse(res.json())).toMatchObject({
        numerals: 'bengali',
        haptics: false,
        dataSaver: 'on',
        soundEffects: true,
      });
      expect(UserSettings.parse((await settings(a.tokens.accessToken)).json())).toEqual(res.json());
    });

    it('moves the locale on the account and the XP target on the profile', async () => {
      const a = await register();
      const locale = a.user.locale === 'bn' ? 'en' : 'bn';
      const res = await patch(a.tokens.accessToken, { locale, dailyGoal: 'intense' });
      expect(res.statusCode, res.body).toBe(200);
      expect(UserSettings.parse(res.json())).toMatchObject({ locale, dailyGoal: 'intense' });
      expect(SessionUser.parse((await me(a.tokens.accessToken)).json()).locale).toBe(locale);
      // The engine's number, never the client's (I8).
      expect(await goalXp(a.tokens.accessToken)).toBe(dailyGoalXp('intense'));
    });

    it('is a replay-safe write: the same patch twice gives the same settings', async () => {
      const a = await register();
      const body = { dataSaver: 'wifi_only', theme: 'dark' };
      const first = await patch(a.tokens.accessToken, body);
      const second = await patch(a.tokens.accessToken, body);
      expect(second.statusCode).toBe(200);
      expect(second.json()).toEqual(first.json());
    });

    it('works for a guest', async () => {
      const g = await startGuest();
      const res = await patch(g.tokens.accessToken, { liteMode: 'on' });
      expect(res.statusCode, res.body).toBe(200);
      expect(UserSettings.parse(res.json()).liteMode).toBe('on');
    });

    it('rejects an empty patch, an unknown value and a client-chosen XP number', async () => {
      const a = await register();
      for (const body of [{}, { audioQuality: 'ultra' }, { dailyGoal: 999 }, { dailyGoal: null }]) {
        expect((await patch(a.tokens.accessToken, body)).statusCode).toBe(422);
      }
    });

    it('needs a signed-in learner', async () => {
      expect((await settings()).statusCode).toBe(401);
      expect((await patch(undefined, { haptics: false })).statusCode).toBe(401);
    });
  });

  describe('POST /v1/me/onboarding (T-021, AQ18)', () => {
    const progressGoal = async (token: string): Promise<number> => {
      const res = await app.inject({
        method: 'GET',
        url: '/v1/me/progress?tzOffsetMinutes=360',
        headers: { authorization: `Bearer ${token}` },
      });
      expect(res.statusCode, res.body).toBe(200);
      return ProgressResponse.parse(res.json()).today.goalXp;
    };

    it('records the reason and the daily goal, and completes onboarding', async () => {
      const a = await register();
      expect(a.user.onboardingComplete).toBe(false);

      const res = await post(
        '/v1/me/onboarding',
        { reason: 'ielts', dailyGoal: 'serious' },
        { bearer: a.tokens.accessToken },
      );
      expect(res.statusCode, res.body).toBe(200);
      const user = SessionUser.parse(res.json());
      expect(user).toMatchObject({ id: a.user.id, onboardingComplete: true });
      expect(SessionUser.parse((await me(a.tokens.accessToken)).json()).onboardingComplete).toBe(
        true,
      );
      // The XP target is the engine's, not the client's (I8).
      expect(await progressGoal(a.tokens.accessToken)).toBe(dailyGoalXp('serious'));
    });

    it('replaces both on a second call', async () => {
      const a = await register();
      for (const dailyGoal of ['intense', 'casual'] as const) {
        const res = await post(
          '/v1/me/onboarding',
          { reason: 'general', dailyGoal },
          { bearer: a.tokens.accessToken },
        );
        expect(res.statusCode, res.body).toBe(200);
      }
      expect(await progressGoal(a.tokens.accessToken)).toBe(dailyGoalXp('casual'));
    });

    it('works for a guest, who onboards before signing up', async () => {
      const g = await startGuest();
      const res = await post(
        '/v1/me/onboarding',
        { reason: 'job', dailyGoal: 'regular' },
        { bearer: g.tokens.accessToken },
      );
      expect(res.statusCode, res.body).toBe(200);
      expect(SessionUser.parse(res.json())).toMatchObject({
        isGuest: true,
        onboardingComplete: true,
      });
    });

    it('rejects a reason outside the five, and a client-chosen XP number', async () => {
      const a = await register();
      for (const body of [
        { reason: 'study_abroad', dailyGoal: 'regular' },
        { reason: 'exam', dailyGoal: 999 },
        { reason: 'exam' },
      ]) {
        const res = await post('/v1/me/onboarding', body, { bearer: a.tokens.accessToken });
        expect(res.statusCode, res.body).toBe(422);
      }
      expect(SessionUser.parse((await me(a.tokens.accessToken)).json()).onboardingComplete).toBe(
        false,
      );
    });

    it('is 401 with no token', async () => {
      const res = await post('/v1/me/onboarding', { reason: 'exam', dailyGoal: 'regular' });
      expect(res.statusCode).toBe(401);
    });
  });

  describe('GET /v1/me', () => {
    it('is 401 UNAUTHENTICATED with no token, or with a garbage one', async () => {
      const none = await me(undefined);
      expect(none.statusCode).toBe(401);
      expect(none.json()['code']).toBe('UNAUTHENTICATED');

      const garbage = await me('not.a.jwt');
      expect(garbage.statusCode).toBe(401);
      expect(garbage.json()['code']).toBe('UNAUTHENTICATED');
    });

    it('rejects a token signed by a key the server does not hold', async () => {
      const a = await register();
      const forged = await createTokenIssuer({
        privateKeyPem: generateRsaPem(2048),
        accessTtlSeconds: 900,
      }).signAccess(
        {
          sub: a.user.id,
          tier: 'free',
          band: 'beginner',
          roles: ['learner'],
          sid: randomUUID(),
          ver: 0,
        },
        Date.now(),
      );
      const res = await me(forged.token);
      expect(res.statusCode).toBe(401);
      expect(res.json()['code']).toBe('UNAUTHENTICATED');
    });
  });

  // ─── refresh rotation and reuse detection ───────────────────────────────────

  describe('POST /v1/auth/refresh', () => {
    it('rotates: a new pair, and the new access token works', async () => {
      const a = await register();
      const res = await refresh(a.tokens.refreshToken, a.deviceInstallId);
      expect(res.statusCode, res.body).toBe(200);
      const next = TokenPair.parse(res.json());
      expect(next.refreshToken).not.toBe(a.tokens.refreshToken);
      expect((await me(next.accessToken)).statusCode).toBe(200);
    });

    it('treats a rotated token presented again as REUSE and revokes the whole family', async () => {
      const a = await register();
      const first = await refresh(a.tokens.refreshToken, a.deviceInstallId);
      const successor = TokenPair.parse(first.json()).refreshToken;

      const replay = await refresh(a.tokens.refreshToken, a.deviceInstallId);
      expect(replay.statusCode).toBe(401);
      expect(replay.json()['code']).toBe('TOKEN_REUSED');

      // The legitimate holder's successor dies with the family: whoever had the copy
      // cannot keep a session alive by racing the real device.
      const after = await refresh(successor, a.deviceInstallId);
      expect(after.statusCode).toBe(401);
      expect(after.json()['code']).toBe('UNAUTHENTICATED');
    });

    it('lets exactly one of two concurrent refreshes of the same token through', async () => {
      const a = await register();
      const results = await Promise.all([
        refresh(a.tokens.refreshToken, a.deviceInstallId),
        refresh(a.tokens.refreshToken, a.deviceInstallId),
      ]);
      const codes = results.map((r) => r.statusCode).sort();
      expect(codes).toEqual([200, 401]);
      const loser = results.find((r) => r.statusCode === 401);
      expect(loser?.json()['code']).toBe('TOKEN_REUSED');
    });

    it('revokes the family when the token is presented from another device', async () => {
      const a = await register();
      const stolen = await refresh(a.tokens.refreshToken, randomUUID());
      expect(stolen.statusCode).toBe(401);
      expect(stolen.json()['code']).toBe('UNAUTHENTICATED');

      const owner = await refresh(a.tokens.refreshToken, a.deviceInstallId);
      expect(owner.statusCode).toBe(401);
    });

    it('is 401 for a token it has never issued', async () => {
      const res = await refresh('never-issued', randomUUID());
      expect(res.statusCode).toBe(401);
      expect(res.json()['code']).toBe('UNAUTHENTICATED');
    });
  });

  // ─── sign-out ────────────────────────────────────────────────────────────────

  describe('POST /v1/auth/logout', () => {
    it('kills this device’s refresh token, and is idempotent', async () => {
      const a = await register();
      const out = await post('/v1/auth/logout', { refreshToken: a.tokens.refreshToken });
      expect(out.statusCode, out.body).toBe(204);

      expect((await refresh(a.tokens.refreshToken, a.deviceInstallId)).statusCode).toBe(401);

      const again = await post('/v1/auth/logout', { refreshToken: a.tokens.refreshToken });
      expect(again.statusCode).toBe(204);
    });

    it('leaves the learner’s other devices signed in', async () => {
      const a = await register();
      const phone2 = randomUUID();
      const second = await post('/v1/auth/login', {
        email: a.email,
        password: PASSWORD,
        deviceInstallId: phone2,
      });
      const secondTokens = AuthResponse.parse(second.json()).tokens;

      await post('/v1/auth/logout', { refreshToken: a.tokens.refreshToken });
      expect((await refresh(secondTokens.refreshToken, phone2)).statusCode).toBe(200);
    });
  });

  describe('POST /v1/auth/logout-all', () => {
    it('requires a token', async () => {
      const res = await post('/v1/auth/logout-all', {});
      expect(res.statusCode).toBe(401);
    });

    it('revokes every refresh token AND stops live access tokens immediately', async () => {
      const a = await register();
      const phone2 = randomUUID();
      const second = AuthResponse.parse(
        (
          await post('/v1/auth/login', {
            email: a.email,
            password: PASSWORD,
            deviceInstallId: phone2,
          })
        ).json(),
      ).tokens;

      const out = await post('/v1/auth/logout-all', {}, { bearer: a.tokens.accessToken });
      expect(out.statusCode, out.body).toBe(204);

      // Not fifteen minutes from now — now. `TOKEN_EXPIRED` tells the client to
      // refresh, and the refresh is what then fails.
      const live = await me(second.accessToken);
      expect(live.statusCode).toBe(401);
      expect(live.json()['code']).toBe('TOKEN_EXPIRED');

      expect((await refresh(a.tokens.refreshToken, a.deviceInstallId)).statusCode).toBe(401);
      expect((await refresh(second.refreshToken, phone2)).statusCode).toBe(401);

      // And signing in again afterwards works, under the new token version.
      const back = await post('/v1/auth/login', {
        email: a.email,
        password: PASSWORD,
        deviceInstallId: a.deviceInstallId,
      });
      expect(back.statusCode).toBe(200);
      expect((await me(AuthResponse.parse(back.json()).tokens.accessToken)).statusCode).toBe(200);
    });
  });

  // ─── Google ──────────────────────────────────────────────────────────────────

  describe('POST /v1/auth/google', () => {
    it('creates an account on first sign-in and returns the same one after', async () => {
      const g = googleToken({});
      const first = await post('/v1/auth/google', {
        idToken: g.token,
        deviceInstallId: randomUUID(),
      });
      expect(first.statusCode, first.body).toBe(200);
      const user = AuthResponse.parse(first.json()).user;
      expect(user).toMatchObject({ email: g.email, displayName: 'গুগল ইলিশ', isGuest: false });

      // Same Google account, a new token, a CHANGED email: `sub` is the key, not email.
      const again = googleToken({ sub: g.sub, email: freshEmail() });
      const second = await post('/v1/auth/google', {
        idToken: again.token,
        deviceInstallId: randomUUID(),
      });
      expect(second.statusCode, second.body).toBe(200);
      expect(AuthResponse.parse(second.json()).user.id).toBe(user.id);
    });

    it('creates one account when two first sign-ins race', async () => {
      const g = googleToken({});
      const results = await Promise.all([
        post('/v1/auth/google', { idToken: g.token, deviceInstallId: randomUUID() }),
        post('/v1/auth/google', { idToken: g.token, deviceInstallId: randomUUID() }),
      ]);
      expect(results.map((r) => r.statusCode)).toEqual([200, 200]);
      const ids = results.map((r) => AuthResponse.parse(r.json()).user.id);
      expect(ids[0]).toBe(ids[1]);
    });

    it('accepts a Google account with no display name', async () => {
      const g = googleToken({ name: null });
      const res = await post('/v1/auth/google', {
        idToken: g.token,
        deviceInstallId: randomUUID(),
      });
      expect(res.statusCode, res.body).toBe(200);
      expect(AuthResponse.parse(res.json()).user.displayName).toBe('');
    });

    it('refuses to create an account on an email Google has not verified', async () => {
      const g = googleToken({ emailVerified: false });
      const res = await post('/v1/auth/google', {
        idToken: g.token,
        deviceInstallId: randomUUID(),
      });
      expect(res.statusCode).toBe(401);
      expect(res.json()).toMatchObject({ code: 'GOOGLE_TOKEN_INVALID' });
    });

    it('links Google to the account the learner is signed into with its password (AQ8)', async () => {
      const a = await register();
      const g = googleToken({ email: a.email });
      const linked = await post(
        '/v1/auth/google',
        { idToken: g.token, deviceInstallId: randomUUID() },
        { bearer: a.tokens.accessToken },
      );
      expect(linked.statusCode, linked.body).toBe(200);
      expect(AuthResponse.parse(linked.json()).user.id).toBe(a.user.id);

      // From now on Google alone signs into that same account.
      const again = await post('/v1/auth/google', {
        idToken: g.token,
        deviceInstallId: randomUUID(),
      });
      expect(again.statusCode).toBe(200);
      expect(AuthResponse.parse(again.json()).user.id).toBe(a.user.id);
    });

    it("refuses to link a Google account whose email is not the signed-in account's (AQ8)", async () => {
      const a = await register();
      const g = googleToken({});
      const res = await post(
        '/v1/auth/google',
        { idToken: g.token, deviceInstallId: randomUUID() },
        { bearer: a.tokens.accessToken },
      );
      expect(res.statusCode).toBe(409);
      expect(res.json()).toMatchObject({ code: 'CONFLICT' });
    });

    it('does NOT link onto an existing password account without its password (AQ8)', async () => {
      const a = await register();
      const g = googleToken({ email: a.email });
      const res = await post('/v1/auth/google', {
        idToken: g.token,
        deviceInstallId: randomUUID(),
      });
      expect(res.statusCode).toBe(409);
      expect(res.json()).toMatchObject({ code: 'EMAIL_ALREADY_REGISTERED' });
    });

    it('is 401 for a token the verifier rejects', async () => {
      const res = await post('/v1/auth/google', {
        idToken: 'nobody-registered-this',
        deviceInstallId: randomUUID(),
      });
      expect(res.statusCode).toBe(401);
      expect(res.json()).toMatchObject({ code: 'GOOGLE_TOKEN_INVALID' });
    });

    it('is 503 when Google’s keys are unreachable — email sign-in is the fallback', async () => {
      const token = `test-google-${randomUUID()}`;
      googleVerdicts.set(token, { kind: 'unavailable' });
      const res = await post('/v1/auth/google', { idToken: token, deviceInstallId: randomUUID() });
      expect(res.statusCode).toBe(503);
      expect(res.json()).toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
    });

    it('is 503 when no Google client id is configured', async () => {
      const g = googleToken({});
      const res = await post(
        '/v1/auth/google',
        { idToken: g.token, deviceInstallId: randomUUID() },
        { target: appWithoutGoogle },
      );
      expect(res.statusCode).toBe(503);
      expect(res.json()).toMatchObject({ code: 'SERVICE_UNAVAILABLE' });
    });
  });

  // ─── T-020 · guests (03 ON-6, DBQ6) ─────────────────────────────────────────

  describe('T-020 · POST /v1/auth/guest', () => {
    it('creates a guest with no email that /me accepts', async () => {
      const g = await startGuest();
      expect(g.user).toMatchObject({ isGuest: true, email: null, displayName: '', locale: 'bn' });

      const res = await me(g.tokens.accessToken);
      expect(res.statusCode, res.body).toBe(200);
      expect(SessionUser.parse(res.json())).toEqual(g.user);
    });

    it('is idempotent on deviceInstallId — a retry resumes the same guest', async () => {
      const install = randomUUID();
      const first = await startGuest(install);
      const second = await startGuest(install);
      expect(second.user.id).toBe(first.user.id);
      // A new session, not a replayed one: each call issues its own refresh family.
      expect(second.tokens.refreshToken).not.toBe(first.tokens.refreshToken);

      const other = await startGuest();
      expect(other.user.id).not.toBe(first.user.id);
    });

    it('makes one guest when two first launches race on one install', async () => {
      const install = randomUUID();
      const results = await Promise.all([
        post('/v1/auth/guest', { deviceInstallId: install }),
        post('/v1/auth/guest', { deviceInstallId: install }),
      ]);
      expect(results.map((r) => r.statusCode)).toEqual([200, 200]);
      const ids = results.map((r) => AuthResponse.parse(r.json()).user.id);
      expect(ids[0]).toBe(ids[1]);
    });

    it('rejects an install id that is not a UUID', async () => {
      const res = await post('/v1/auth/guest', { deviceInstallId: 'not-a-uuid' });
      expect(res.statusCode).toBe(422);
      expect(res.json()).toMatchObject({ fields: [{ path: 'deviceInstallId' }] });
    });

    it('throttles guest starts per IP', async () => {
      const ip = freshIp();
      const statuses: number[] = [];
      const limit = AUTH_LIMITS.guestPerIp.limit;
      for (let i = 0; i <= limit; i++) {
        statuses.push(
          (await post('/v1/auth/guest', { deviceInstallId: randomUUID() }, { ip })).statusCode,
        );
      }
      expect(statuses.slice(0, limit).every((s) => s === 200)).toBe(true);
      expect(statuses[limit]).toBe(429);
    }, 60_000);
  });

  describe('T-020 · upgrading a guest in place', () => {
    const registerAs = async (
      guest: { tokens: { accessToken: string }; deviceInstallId: string },
      email: string,
      password = PASSWORD,
    ): ReturnType<typeof post> =>
      post(
        '/v1/auth/register',
        { email, password, displayName: 'নতুন নাম', deviceInstallId: guest.deviceInstallId },
        { bearer: guest.tokens.accessToken },
      );

    it('register keeps the guest’s id — so everything it earned comes with it', async () => {
      const g = await startGuest();
      const email = freshEmail();
      const res = await registerAs(g, email);
      expect(res.statusCode, res.body).toBe(201);
      const after = AuthResponse.parse(res.json());
      expect(after.user).toMatchObject({
        id: g.user.id,
        isGuest: false,
        email,
        displayName: 'নতুন নাম',
      });

      // And the account is a real one: the password signs into the SAME id.
      const login = await post('/v1/auth/login', {
        email,
        password: PASSWORD,
        deviceInstallId: randomUUID(),
      });
      expect(AuthResponse.parse(login.json()).user.id).toBe(g.user.id);
    });

    it('the install id stops being a credential once the guest is upgraded', async () => {
      const g = await startGuest();
      await registerAs(g, freshEmail());
      // Same install, guest start again: a NEW guest — never the upgraded account.
      const again = await startGuest(g.deviceInstallId);
      expect(again.user.id).not.toBe(g.user.id);
      expect(again.user.isGuest).toBe(true);
    });

    it('a retried upgrade answers with the same account, not a 409', async () => {
      const g = await startGuest();
      const email = freshEmail();
      const first = await registerAs(g, email);
      const retry = await registerAs(g, email);
      expect(retry.statusCode, retry.body).toBe(201);
      expect(AuthResponse.parse(retry.json()).user.id).toBe(
        AuthResponse.parse(first.json()).user.id,
      );
    });

    it('...but a retry with the wrong password is a 409, not a sign-in', async () => {
      const g = await startGuest();
      const email = freshEmail();
      await registerAs(g, email);
      const retry = await registerAs(g, email, 'a different password');
      expect(retry.statusCode).toBe(409);
      expect(retry.json()).toMatchObject({ code: 'EMAIL_ALREADY_REGISTERED' });
    });

    it('an email that belongs to someone else is a 409, and the guest stays a guest', async () => {
      const someone = await register();
      const g = await startGuest();
      const res = await registerAs(g, someone.email);
      expect(res.statusCode).toBe(409);
      expect(res.json()).toMatchObject({ code: 'EMAIL_ALREADY_REGISTERED' });

      const still = SessionUser.parse((await me(g.tokens.accessToken)).json());
      expect(still).toMatchObject({ id: g.user.id, isGuest: true, email: null });
    });

    it('a bad guest token is a 401 — never a silent sign-up into a new account', async () => {
      const res = await post(
        '/v1/auth/register',
        {
          email: freshEmail(),
          password: PASSWORD,
          displayName: 'x',
          deviceInstallId: randomUUID(),
        },
        { bearer: 'expired-or-garbage' },
      );
      expect(res.statusCode).toBe(401);
      expect(res.json()['code']).toBe('UNAUTHENTICATED');
    });

    it('a new Google account upgrades the guest, with a verified email and Google’s name', async () => {
      const g = await startGuest();
      const google = googleToken({});
      const res = await post(
        '/v1/auth/google',
        { idToken: google.token, deviceInstallId: g.deviceInstallId },
        { bearer: g.tokens.accessToken },
      );
      expect(res.statusCode, res.body).toBe(200);
      expect(AuthResponse.parse(res.json()).user).toMatchObject({
        id: g.user.id,
        isGuest: false,
        email: google.email,
        displayName: 'গুগল ইলিশ',
      });
    });

    it('an EXISTING Google account wins, and the guest is left untouched', async () => {
      const google = googleToken({});
      const owner = AuthResponse.parse(
        (
          await post('/v1/auth/google', { idToken: google.token, deviceInstallId: randomUUID() })
        ).json(),
      ).user;

      const g = await startGuest();
      const again = googleToken({ sub: google.sub, email: google.email });
      const res = await post(
        '/v1/auth/google',
        { idToken: again.token, deviceInstallId: g.deviceInstallId },
        { bearer: g.tokens.accessToken },
      );
      expect(res.statusCode, res.body).toBe(200);
      expect(AuthResponse.parse(res.json()).user.id).toBe(owner.id);

      const guestNow = SessionUser.parse((await me(g.tokens.accessToken)).json());
      expect(guestNow).toMatchObject({ id: g.user.id, isGuest: true });
    });

    it('signing in with a password as a guest also leaves the guest untouched', async () => {
      const account = await register();
      const g = await startGuest();
      const res = await post(
        '/v1/auth/login',
        { email: account.email, password: PASSWORD, deviceInstallId: g.deviceInstallId },
        { bearer: g.tokens.accessToken },
      );
      expect(AuthResponse.parse(res.json()).user.id).toBe(account.user.id);
      expect(SessionUser.parse((await me(g.tokens.accessToken)).json()).isGuest).toBe(true);
    });
  });
});
