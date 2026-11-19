import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import { Module, VersioningType } from '@nestjs/common';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { ENTITLEMENTS, systemClock } from '@boro/learning-engine';
import { AuthResponse, Entitlements } from '@boro/schemas';
import { createDb, seedMvp, type Database } from '@boro/db';
import { randomUUID } from 'node:crypto';
import { ProblemFilter } from '../common/filters/problem.filter.js';
import { AuthController } from '../modules/auth/auth.controller.js';
import { AuthGuard, OptionalAuthGuard } from '../modules/auth/auth.guard.js';
import { AuthService } from '../modules/auth/auth.service.js';
import { AUTH_SERVICE } from '../modules/auth/auth.tokens.js';
import { createTokenIssuer } from '../modules/auth/tokens.js';
import { BillingController } from '../modules/billing/billing.controller.js';
import { BillingService } from '../modules/billing/billing.service.js';
import { BILLING_SERVICE } from '../modules/billing/billing.tokens.js';
import { TEST_PRIVATE_KEY_PEM } from './keys.js';

/** T-056: `GET /v1/billing/entitlements` returns the free tier (`20 §4`, `08 §6`). */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;
if (DATABASE_URL === undefined) {
  console.warn('billing.spec: DATABASE_URL is not set — the integration suite was SKIPPED.');
}

describeDb('T-056 · GET /v1/billing/entitlements', () => {
  let db: Database;
  let app: NestFastifyApplication;

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 2 });
    await seedMvp(db);
    @Module({
      controllers: [AuthController, BillingController],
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
          provide: BILLING_SERVICE,
          useFactory: (): BillingService => new BillingService(systemClock(() => Date.now())),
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

  it('returns the free tier, decided by the engine, never cached by a proxy', async () => {
    const g = await app.inject({
      method: 'POST',
      url: '/v1/auth/guest',
      remoteAddress: '10.6.0.1',
      headers: { 'content-type': 'application/json' },
      payload: { deviceInstallId: randomUUID() },
    });
    const token = AuthResponse.parse(g.json()).tokens.accessToken;
    const res = await app.inject({
      method: 'GET',
      url: '/v1/billing/entitlements',
      headers: { authorization: `Bearer ${token}` },
    });
    expect(res.statusCode, res.body).toBe(200);
    expect(res.headers['cache-control']).toBe('no-store');
    const body = Entitlements.parse(res.json());
    expect(body).toMatchObject({ tier: 'free', source: 'none', expiresAt: null, graceUntil: null });
    expect(body.features).toEqual(ENTITLEMENTS.free);
  });

  it('is 401 with no token', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/billing/entitlements' });
    expect(res.statusCode).toBe(401);
  });
});
