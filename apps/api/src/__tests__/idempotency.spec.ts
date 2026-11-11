import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import { Body, Controller, Module, Post, VersioningType } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { ProblemFilter } from '../common/filters/problem.filter.js';
import { Idempotent } from '../common/decorators/idempotent.decorator.js';
import {
  IdempotencyInterceptor,
  fingerprintOf,
} from '../common/interceptors/idempotency.interceptor.js';
import { MemoryIdempotencyStore } from '../common/interceptors/memory-idempotency.store.js';
import { IDEMPOTENCY_TTL_MS } from '../common/interceptors/idempotency.types.js';

/**
 * CLAUDE.md §5: "Idempotency is not optional." Any endpoint that awards XP, GP,
 * pearls, a streak day, an achievement or money accepts `Idempotency-Key` and replays
 * the stored response for 48 h — without it, an offline outbox replay double-awards,
 * and `11 §8.2` makes "XP idempotent under replay" a required property test.
 */

let awardCount = 0;

@Controller({ path: 'award', version: '1' })
class AwardController {
  /** Stands in for `POST /v1/sessions/:id/complete`. */
  @Post('xp')
  @Idempotent()
  award(@Body() body: { amount: number }): { xp: number; calls: number } {
    awardCount += 1;
    return { xp: body.amount, calls: awardCount };
  }

  /** A read-shaped mutation that awards nothing needs no key. */
  @Post('free')
  free(): { ok: true } {
    return { ok: true };
  }
}

async function buildApp(store: MemoryIdempotencyStore): Promise<NestFastifyApplication> {
  @Module({
    controllers: [AwardController],
    providers: [{ provide: APP_INTERCEPTOR, useValue: new IdempotencyInterceptor(store) }],
  })
  class TestModule {}

  const moduleRef = await Test.createTestingModule({ imports: [TestModule] }).compile();
  const app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1', prefix: 'v' });
  app.useGlobalFilters(new ProblemFilter('https://boroeilish.com/problems'));
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app;
}

describe('the idempotency interceptor', () => {
  let app: NestFastifyApplication;
  let store: MemoryIdempotencyStore;
  const KEY = 'idem-key-0000000001';

  beforeAll(async () => {
    store = new MemoryIdempotencyStore();
    app = await buildApp(store);
  });

  beforeEach(() => {
    awardCount = 0;
  });

  afterAll(async () => {
    await app.close();
  });

  const post = (key: string | null, amount: number) =>
    app.inject({
      method: 'POST',
      url: '/v1/award/xp',
      payload: { amount },
      headers: key === null ? {} : { 'idempotency-key': key },
    });

  it('rejects a rewarding endpoint called with no key', async () => {
    const res = await post(null, 10);
    expect(res.statusCode).toBe(400);
    expect(res.json().code).toBe('IDEMPOTENCY_KEY_REQUIRED');
    expect(awardCount).toBe(0);
  });

  it('rejects a key too short to be collision-safe', async () => {
    const res = await post('short', 10);
    expect(res.json().code).toBe('IDEMPOTENCY_KEY_REQUIRED');
  });

  it('runs the handler once and replays the stored response thereafter', async () => {
    // This is the whole point: a retried offline batch must not award twice.
    const first = await post(`${KEY}-a`, 25);
    const second = await post(`${KEY}-a`, 25);
    const third = await post(`${KEY}-a`, 25);

    expect(first.json()).toEqual({ xp: 25, calls: 1 });
    expect(second.json()).toEqual({ xp: 25, calls: 1 });
    expect(third.json()).toEqual({ xp: 25, calls: 1 });
    expect(awardCount).toBe(1);
  });

  it('rejects a reused key with a different body rather than hiding the bug', async () => {
    await post(`${KEY}-b`, 10);
    const res = await post(`${KEY}-b`, 999);
    expect(res.statusCode).toBe(422);
    expect(res.json().code).toBe('IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_BODY');
    // The original award stands; the second call did nothing.
    expect(awardCount).toBe(1);
  });

  it('treats different keys as different requests', async () => {
    await post(`${KEY}-c`, 10);
    await post(`${KEY}-d`, 10);
    expect(awardCount).toBe(2);
  });

  it('leaves a non-rewarding endpoint alone', async () => {
    const res = await app.inject({ method: 'POST', url: '/v1/award/free', payload: {} });
    expect(res.statusCode).toBe(201);
    expect(res.json()).toEqual({ ok: true });
  });
});

describe('body fingerprinting', () => {
  it('ignores JSON key order, which a client is free to change', () => {
    expect(fingerprintOf({ a: 1, b: 2 })).toBe(fingerprintOf({ b: 2, a: 1 }));
  });

  it('distinguishes a different value', () => {
    expect(fingerprintOf({ a: 1 })).not.toBe(fingerprintOf({ a: 2 }));
  });

  it('distinguishes array order, which IS meaningful', () => {
    // `tap_build` answers are ordered token sequences; [t1,t2] is not [t2,t1].
    expect(fingerprintOf({ tokens: ['t1', 't2'] })).not.toBe(
      fingerprintOf({ tokens: ['t2', 't1'] }),
    );
  });

  it('handles nested objects, null and undefined', () => {
    expect(fingerprintOf({ a: { b: [1, { c: null }] } })).toBe(
      fingerprintOf({ a: { b: [1, { c: null }] } }),
    );
    expect(fingerprintOf({ a: 1, b: undefined })).toBe(fingerprintOf({ a: 1 }));
    expect(fingerprintOf(null)).toBe(fingerprintOf(null));
  });

  it('handles a primitive and an absent body', () => {
    expect(typeof fingerprintOf(undefined)).toBe('string');
    expect(fingerprintOf('x')).not.toBe(fingerprintOf('y'));
  });
});

describe('the in-memory store', () => {
  it('replays within the 48-hour window and forgets after it', async () => {
    let now = 1_000_000;
    const store = new MemoryIdempotencyStore(() => now);
    await store.set('k', { fingerprint: 'f', response: { xp: 1 } });

    now += IDEMPOTENCY_TTL_MS - 1;
    expect(await store.get('k')).toEqual({ fingerprint: 'f', response: { xp: 1 } });

    now += 2;
    expect(await store.get('k')).toBeNull();
  });

  it('returns null for a key it has never seen', async () => {
    expect(await new MemoryIdempotencyStore().get('nope')).toBeNull();
  });

  it('stays bounded, so a key-generating client cannot exhaust the heap', async () => {
    const store = new MemoryIdempotencyStore(() => 1000, 10);
    for (let i = 0; i < 50; i++) {
      await store.set(`k${i}`, { fingerprint: 'f', response: i });
    }
    expect(store.size).toBeLessThanOrEqual(10);
  });

  it('evicts the oldest insertion when full', async () => {
    const store = new MemoryIdempotencyStore(() => 1000, 2);
    await store.set('a', { fingerprint: 'f', response: 'a' });
    await store.set('b', { fingerprint: 'f', response: 'b' });
    await store.set('c', { fingerprint: 'f', response: 'c' });
    expect(await store.get('a')).toBeNull();
    expect(await store.get('c')).not.toBeNull();
  });

  it('sweeps expired entries to make room before evicting a live one', async () => {
    let now = 0;
    const store = new MemoryIdempotencyStore(() => now, 2, 1000);
    await store.set('old', { fingerprint: 'f', response: 1 });
    now = 2000; // `old` is now expired
    await store.set('new1', { fingerprint: 'f', response: 2 });
    await store.set('new2', { fingerprint: 'f', response: 3 });
    expect(await store.get('new1')).not.toBeNull();
    expect(await store.get('new2')).not.toBeNull();
  });

  it('clears on shutdown', () => {
    const store = new MemoryIdempotencyStore();
    store.onModuleDestroy();
    expect(store.size).toBe(0);
  });
});
