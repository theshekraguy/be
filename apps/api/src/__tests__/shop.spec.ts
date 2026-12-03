import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import { Module, VersioningType } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { SHOP_CATALOGUE, systemClock } from '@boro/learning-engine';
import { AuthResponse, PurchaseCosmeticResponse, ShopResponse } from '@boro/schemas';
import {
  createDb,
  learnerRewardTotals,
  lockLearner,
  seedMvp,
  seedPearls,
  type Database,
} from '@boro/db';
import { randomUUID } from 'node:crypto';
import { ProblemFilter } from '../common/filters/problem.filter.js';
import { IdempotencyInterceptor } from '../common/interceptors/idempotency.interceptor.js';
import { MemoryIdempotencyStore } from '../common/interceptors/memory-idempotency.store.js';
import { AuthController } from '../modules/auth/auth.controller.js';
import { AuthGuard, OptionalAuthGuard } from '../modules/auth/auth.guard.js';
import { AuthService } from '../modules/auth/auth.service.js';
import { AUTH_SERVICE } from '../modules/auth/auth.tokens.js';
import { createTokenIssuer } from '../modules/auth/tokens.js';
import { ShopController } from '../modules/shop/shop.controller.js';
import { ShopService } from '../modules/shop/shop.service.js';
import { SHOP_SERVICE } from '../modules/shop/shop.tokens.js';
import { TEST_PRIVATE_KEY_PEM } from './keys.js';

/**
 * T-037a against a real Postgres: the catalogue with ownership, a purchase that debits
 * once, every refusal, a replayed key, and racing purchases that cannot overspend.
 * After every case the wallet ledger sums to the wallet (`11 §8.2`).
 */
const DATABASE_URL = process.env['DATABASE_URL'];
const describeDb = DATABASE_URL === undefined ? describe.skip : describe;
if (DATABASE_URL === undefined) {
  console.warn('shop.spec: DATABASE_URL is not set — the integration suite was SKIPPED.');
}

let LEARNER = '';
let TOKEN = '';
let ipCounter = 0;
const freshIp = (): string => {
  ipCounter += 1;
  return `10.9.${(ipCounter >> 8) & 255}.${ipCounter & 255}`;
};

async function buildApp(db: Database): Promise<NestFastifyApplication> {
  @Module({
    controllers: [AuthController, ShopController],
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
      { provide: SHOP_SERVICE, useFactory: (): ShopService => new ShopService(db) },
      AuthGuard,
      OptionalAuthGuard,
      { provide: MemoryIdempotencyStore, useFactory: () => new MemoryIdempotencyStore() },
      {
        provide: APP_INTERCEPTOR,
        useFactory: (store: MemoryIdempotencyStore): IdempotencyInterceptor =>
          new IdempotencyInterceptor(store),
        inject: [MemoryIdempotencyStore],
      },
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

const headers = (key?: string, token: string = TOKEN): Record<string, string> => ({
  'content-type': 'application/json',
  authorization: `Bearer ${token}`,
  ...(key !== undefined ? { 'idempotency-key': key } : {}),
});

const priceOf = (key: string): number => {
  const item = SHOP_CATALOGUE.find((i) => i.key === key);
  if (item === undefined) throw new Error(`not in the catalogue: ${key}`);
  return item.pricePearls;
};

describeDb('T-037a · the pearl shop', () => {
  let db: Database;
  let app: NestFastifyApplication;

  beforeAll(async () => {
    db = createDb({ url: DATABASE_URL as string, max: 6 });
    await seedMvp(db);
    app = await buildApp(db);
  }, 60_000);

  afterAll(async () => {
    await app?.close();
  });

  beforeEach(async () => {
    const res = await app.inject({
      method: 'POST',
      url: '/v1/auth/guest',
      remoteAddress: freshIp(),
      headers: { 'content-type': 'application/json' },
      payload: { deviceInstallId: randomUUID() },
    });
    const body = AuthResponse.parse(res.json());
    LEARNER = body.user.id;
    TOKEN = body.tokens.accessToken;
  });

  const shop = async (): Promise<ShopResponse> => {
    const res = await app.inject({ method: 'GET', url: '/v1/shop', headers: headers() });
    expect(res.statusCode, res.body).toBe(200);
    return ShopResponse.parse(res.json());
  };

  const buy = (itemKey: string, key: string | undefined = randomUUID()) =>
    app.inject({
      method: 'POST',
      url: '/v1/shop/purchases',
      headers: headers(key),
      payload: { itemKey },
    });

  const expectLedgerMatchesWallet = async (pearls: number): Promise<void> => {
    const totals = await learnerRewardTotals(db, LEARNER);
    expect(totals.walletPearls).toBe(pearls);
    expect(totals.pearlTransactions).toBe(totals.walletPearls);
  };

  it('lists all eight items, none owned, with the balance', async () => {
    await seedPearls(db, LEARNER, 130);
    const res = await shop();
    expect(res.pearls).toBe(130);
    expect(res.items.map((i) => i.key)).toEqual(SHOP_CATALOGUE.map((i) => i.key));
    expect(res.items.every((i) => !i.owned)).toBe(true);
    const affordable = res.items.filter((i) => i.affordable).map((i) => i.key);
    expect(affordable).toEqual(
      SHOP_CATALOGUE.filter((i) => i.pricePearls <= 130).map((i) => i.key),
    );
  });

  it('shows a learner who never earned a pearl a zero balance, not an error', async () => {
    const res = await shop();
    expect(res.pearls).toBe(0);
    expect(res.items.some((i) => i.affordable)).toBe(false);
  });

  it('debits the price once and marks the item owned', async () => {
    await seedPearls(db, LEARNER, 500);
    const res = await buy('pot_nakshi');
    expect(res.statusCode, res.body).toBe(200);
    expect(PurchaseCosmeticResponse.parse(res.json())).toEqual({
      itemKey: 'pot_nakshi',
      pricePearls: priceOf('pot_nakshi'),
      pearls: 500 - priceOf('pot_nakshi'),
    });
    const after = await shop();
    expect(after.pearls).toBe(500 - priceOf('pot_nakshi'));
    expect(after.items.find((i) => i.key === 'pot_nakshi')).toMatchObject({
      owned: true,
      affordable: false,
    });
    await expectLedgerMatchesWallet(500 - priceOf('pot_nakshi'));
  });

  it('replays a retried key without charging twice', async () => {
    await seedPearls(db, LEARNER, 500);
    const key = randomUUID();
    const first = await buy('lantern_paper', key);
    const replay = await buy('lantern_paper', key);
    expect(first.statusCode, first.body).toBe(200);
    expect(replay.statusCode).toBe(200);
    expect(replay.json()).toEqual(first.json());
    await expectLedgerMatchesWallet(500 - priceOf('lantern_paper'));
  });

  it('refuses a second purchase of an owned item and charges nothing', async () => {
    await seedPearls(db, LEARNER, 1000);
    expect((await buy('fish_skin_golden')).statusCode).toBe(200);
    const again = await buy('fish_skin_golden');
    expect(again.statusCode).toBe(409);
    expect(again.json()).toMatchObject({ code: 'COSMETIC_ALREADY_OWNED' });
    await expectLedgerMatchesWallet(1000 - priceOf('fish_skin_golden'));
  });

  it('refuses a purchase the balance does not cover, one pearl short', async () => {
    await seedPearls(db, LEARNER, priceOf('pot_terracotta') - 1);
    const res = await buy('pot_terracotta');
    expect(res.statusCode).toBe(403);
    expect(res.json()).toMatchObject({ code: 'INSUFFICIENT_PEARLS' });
    await expectLedgerMatchesWallet(priceOf('pot_terracotta') - 1);
    expect((await shop()).items.every((i) => !i.owned)).toBe(true);
  });

  it('spends down to exactly zero', async () => {
    await seedPearls(db, LEARNER, priceOf('colourway_monsoon'));
    const res = await buy('colourway_monsoon');
    expect(res.statusCode, res.body).toBe(200);
    expect(PurchaseCosmeticResponse.parse(res.json()).pearls).toBe(0);
    await expectLedgerMatchesWallet(0);
  });

  it('404s an item the shop does not sell, and 422s a malformed key', async () => {
    await seedPearls(db, LEARNER, 1000);
    const unknown = await buy('pot_gold_plated');
    expect(unknown.statusCode).toBe(404);
    expect(unknown.json()).toMatchObject({ code: 'COSMETIC_NOT_FOUND' });
    const malformed = await buy('Pot Gold!');
    expect(malformed.statusCode).toBe(422);
    expect(malformed.json()).toMatchObject({ code: 'VALIDATION_FAILED' });
    await expectLedgerMatchesWallet(1000);
  });

  it('queues racing purchases behind the learner lock: two taps cannot spend the same pearls', async () => {
    await seedPearls(db, LEARNER, 300);
    let finished = 0;
    const track = async (itemKey: string) => {
      const res = await buy(itemKey);
      finished += 1;
      return res;
    };
    let racing: Promise<Awaited<ReturnType<typeof track>>[]> = Promise.resolve([]);
    // Hold the lock every reward takes while the taps arrive, so they line up on it
    // together rather than happening to run one after another.
    await db.transaction(async (tx) => {
      await lockLearner(tx, LEARNER);
      // Each is affordable alone; no two together are.
      racing = Promise.all(['pot_nakshi', 'fish_skin_moonlight', 'lantern_paper'].map(track));
      await new Promise((r) => setTimeout(r, 300));
      expect(finished).toBe(0);
    });
    const results = await racing;
    const ok = results.filter((r) => r.statusCode === 200);
    expect(ok).toHaveLength(1);
    expect(results.filter((r) => r.statusCode === 403)).toHaveLength(2);
    const remaining = PurchaseCosmeticResponse.parse(ok[0]?.json()).pearls;
    await expectLedgerMatchesWallet(remaining);
    expect((await shop()).items.filter((i) => i.owned)).toHaveLength(1);
  });

  it('serialises the same item bought twice at once under different keys', async () => {
    await seedPearls(db, LEARNER, 1000);
    const results = await Promise.all([buy('pot_terracotta'), buy('pot_terracotta')]);
    expect(results.map((r) => r.statusCode).sort()).toEqual([200, 409]);
    await expectLedgerMatchesWallet(1000 - priceOf('pot_terracotta'));
  });

  it('requires an Idempotency-Key to buy and a token on both routes', async () => {
    await seedPearls(db, LEARNER, 1000);
    expect((await buy('pot_terracotta', '')).statusCode).toBe(400);
    expect((await app.inject({ method: 'GET', url: '/v1/shop' })).statusCode).toBe(401);
    const anon = await app.inject({
      method: 'POST',
      url: '/v1/shop/purchases',
      headers: { 'content-type': 'application/json', 'idempotency-key': randomUUID() },
      payload: { itemKey: 'pot_terracotta' },
    });
    expect(anon.statusCode).toBe(401);
    await expectLedgerMatchesWallet(1000);
  });
});
