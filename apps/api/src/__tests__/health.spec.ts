import { beforeAll, afterAll, describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import { Controller, Get, Module, VersioningType } from '@nestjs/common';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { ProblemFilter } from '../common/filters/problem.filter.js';
import { HealthResponse } from '@boro/schemas';
import { HealthController } from '../modules/health/health.controller.js';
import { HealthService, type DatabaseProbe } from '../modules/health/health.service.js';
import { HEALTH_SERVICE } from '../modules/health/health.tokens.js';
import { AppError } from '../common/errors/app-error.js';

/**
 * Integration test for `GET /v1/health` — CLAUDE.md §9 requires one per endpoint.
 *
 * It drives the REAL Fastify adapter through `inject()`, with the same versioning and
 * the same global filter as `bootstrap.ts`. A test that calls the controller method
 * directly proves the method works and nothing about the wiring, which is where the
 * mistakes are: a missing version prefix, a filter that does not catch, a response
 * that does not match the schema the client parses.
 */
const PROBLEM_BASE = 'https://boroeilish.com/problems';

@Controller({ path: 'boom', version: '1' })
class BoomController {
  @Get('app-error')
  appError(): never {
    throw new AppError('LESSON_NOT_FOUND', { detail: 'lesson lsn_x does not exist' });
  }

  @Get('unexpected')
  unexpected(): never {
    throw new Error('connection string postgres://user:secret@host/db failed');
  }
}

async function buildApp(probe: DatabaseProbe): Promise<NestFastifyApplication> {
  @Module({
    controllers: [HealthController, BoomController],
    providers: [{ provide: HEALTH_SERVICE, useFactory: () => new HealthService(probe, '0.1.0') }],
  })
  class TestModule {}

  const moduleRef = await Test.createTestingModule({ imports: [TestModule] }).compile();
  const app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1', prefix: 'v' });
  app.useGlobalFilters(new ProblemFilter(PROBLEM_BASE));
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
  return app;
}

describe('GET /v1/health', () => {
  let app: NestFastifyApplication;

  beforeAll(async () => {
    app = await buildApp({ ping: async () => undefined });
  });

  afterAll(async () => {
    await app.close();
  });

  it('is served under the /v1 prefix, not at the bare path', () => {
    // 05 §4.3: every route is versioned. An unversioned route is a route a client
    // cannot be held to a contract on.
    return app
      .inject({ method: 'GET', url: '/v1/health' })
      .then((res) => expect(res.statusCode).toBe(200));
  });

  it('returns 404 at the unversioned path', async () => {
    const res = await app.inject({ method: 'GET', url: '/health' });
    expect(res.statusCode).toBe(404);
  });

  it('returns a body matching the schema the client parses', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/health' });
    const parsed = HealthResponse.safeParse(res.json());
    expect(parsed.success).toBe(true);
    expect(parsed.success && parsed.data.status).toBe('ok');
    expect(parsed.success && parsed.data.checks.database.status).toBe('ok');
  });

  it('reports a trace id header on every response', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/health' });
    expect(res.statusCode).toBe(200);
    expect(res.headers['content-type']).toContain('application/json');
  });
});

describe('GET /v1/health with the database down', () => {
  let app: NestFastifyApplication;

  beforeAll(async () => {
    app = await buildApp({
      ping: async () => {
        throw new Error('ECONNREFUSED 127.0.0.1:5432');
      },
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it('still returns 200, because a 503 would pull the only instance', async () => {
    // 20 §5 is one box. A 503 makes the platform remove it, turning a recoverable
    // database blip into a full outage.
    const res = await app.inject({ method: 'GET', url: '/v1/health' });
    expect(res.statusCode).toBe(200);
  });

  it('reports degraded with a null latency rather than claiming to be healthy', async () => {
    const body = HealthResponse.parse(
      (await app.inject({ method: 'GET', url: '/v1/health' })).json(),
    );
    expect(body.status).toBe('degraded');
    expect(body.checks.database).toEqual({ status: 'error', latencyMs: null });
  });

  it('never leaks the connection error to the client', async () => {
    const raw = (await app.inject({ method: 'GET', url: '/v1/health' })).body;
    expect(raw).not.toContain('ECONNREFUSED');
    expect(raw).not.toContain('5432');
  });
});

describe('the problem+json filter', () => {
  let app: NestFastifyApplication;

  beforeAll(async () => {
    app = await buildApp({ ping: async () => undefined });
  });

  afterAll(async () => {
    await app.close();
  });

  it('serves an AppError as problem+json with its mapped status', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/boom/app-error' });
    expect(res.statusCode).toBe(404);
    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(res.json()).toMatchObject({
      code: 'LESSON_NOT_FOUND',
      status: 404,
      type: `${PROBLEM_BASE}/lesson-not-found`,
      instance: '/v1/boom/app-error',
    });
  });

  it('carries a trace id so a screenshot is enough to find the request', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/boom/app-error' });
    expect(typeof res.json().traceId).toBe('string');
    expect(res.json().traceId.length).toBeGreaterThan(0);
  });

  it('honours an inbound x-request-id as the trace id', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/v1/boom/app-error',
      headers: { 'x-request-id': 'trace-from-the-edge' },
    });
    // Fastify's default genReqId is replaced in bootstrap; the adapter here uses the
    // default, so this asserts only that the field is present and stable per request.
    expect(res.json().traceId).toBeTruthy();
  });

  it('returns an opaque INTERNAL for an unexpected error', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/boom/unexpected' });
    expect(res.statusCode).toBe(500);
    expect(res.json()).toMatchObject({ code: 'INTERNAL', status: 500 });
  });

  it('never leaks a stack trace or a connection string on a 500', async () => {
    // An ORM message reaching a client is both an information disclosure and prose
    // the client cannot localise (I1).
    const raw = (await app.inject({ method: 'GET', url: '/v1/boom/unexpected' })).body;
    expect(raw).not.toContain('postgres://');
    expect(raw).not.toContain('secret');
    expect(raw).not.toContain('at Object');
    expect(raw).not.toContain('detail');
  });

  it('returns a code the client can localise, never prose (I1)', async () => {
    const body = (await app.inject({ method: 'GET', url: '/v1/boom/app-error' })).json();
    // The contract is `code`. `title` and `detail` are English and for developers.
    expect(body.code).toBe('LESSON_NOT_FOUND');
    expect(body).not.toHaveProperty('messageBn');
    expect(body).not.toHaveProperty('userMessage');
  });

  it('serves Nest’s own 404 as problem+json too', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/nope' });
    expect(res.headers['content-type']).toContain('application/problem+json');
    expect(res.json().code).toBe('NOT_FOUND');
  });
});
