import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Test } from '@nestjs/testing';
import {
  BadRequestException,
  ConflictException,
  Controller,
  ForbiddenException,
  Get,
  HttpException,
  HttpStatus,
  Module,
  NotFoundException,
  ServiceUnavailableException,
  UnauthorizedException,
  UnprocessableEntityException,
  VersioningType,
} from '@nestjs/common';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { z } from 'zod';
import { Problem, ProblemCode } from '@boro/schemas';
import { ProblemFilter } from '../common/filters/problem.filter.js';
import { AppError, RateLimitedError, ValidationError } from '../common/errors/app-error.js';

/**
 * The filter is the single place that decides what a client sees, so it is tested
 * against every shape of error that can reach it — including the plain
 * `HttpException`s Nest throws from its own guards and pipes, which never appear in a
 * controller and are therefore easy to leave unmapped.
 */
const PROBLEM_BASE = 'https://boroeilish.com/problems';

@Controller({ path: 'err', version: '1' })
class ErrorController {
  @Get('bad-request')
  badRequest(): never {
    throw new BadRequestException('malformed');
  }
  @Get('unauthorized')
  unauthorized(): never {
    throw new UnauthorizedException();
  }
  @Get('forbidden')
  forbidden(): never {
    throw new ForbiddenException();
  }
  @Get('not-found')
  notFound(): never {
    throw new NotFoundException();
  }
  @Get('conflict')
  conflict(): never {
    throw new ConflictException();
  }
  @Get('unprocessable')
  unprocessable(): never {
    throw new UnprocessableEntityException();
  }
  @Get('too-many')
  tooMany(): never {
    throw new HttpException('slow down', HttpStatus.TOO_MANY_REQUESTS);
  }
  @Get('unavailable')
  unavailable(): never {
    throw new ServiceUnavailableException();
  }
  @Get('teapot')
  teapot(): never {
    // An unmapped 4xx must still come back as a problem, not as a Nest default.
    throw new HttpException('teapot', 418);
  }
  @Get('bad-gateway')
  badGateway(): never {
    throw new HttpException('upstream', 502);
  }
  @Get('zod')
  zod(): never {
    // A Zod error that escaped the validation pipe still has to become a problem.
    z.object({ amount: z.number() }).parse({ amount: 'lots' });
    throw new Error('unreachable');
  }
  @Get('rate-limited')
  rateLimited(): never {
    throw new RateLimitedError(42);
  }
  @Get('with-fields')
  withFields(): never {
    throw new ValidationError([
      { path: 'answer.text', code: 'too_big' },
      { path: 'elapsedMs', code: 'too_small' },
    ]);
  }
  @Get('entitlement')
  entitlement(): never {
    throw new AppError('ENTITLEMENT_REQUIRED');
  }
}

describe('the problem filter maps every error shape', () => {
  let app: NestFastifyApplication;

  beforeAll(async () => {
    @Module({ controllers: [ErrorController] })
    class TestModule {}
    const moduleRef = await Test.createTestingModule({ imports: [TestModule] }).compile();
    app = moduleRef.createNestApplication<NestFastifyApplication>(new FastifyAdapter());
    app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1', prefix: 'v' });
    app.useGlobalFilters(new ProblemFilter(PROBLEM_BASE));
    await app.init();
    await app.getHttpAdapter().getInstance().ready();
  });

  afterAll(async () => {
    await app.close();
  });

  const cases: ReadonlyArray<readonly [string, number, string]> = [
    ['bad-request', 422, 'VALIDATION_FAILED'],
    ['unauthorized', 401, 'UNAUTHENTICATED'],
    ['forbidden', 403, 'FORBIDDEN'],
    ['not-found', 404, 'NOT_FOUND'],
    ['conflict', 409, 'CONFLICT'],
    ['unprocessable', 422, 'VALIDATION_FAILED'],
    ['too-many', 429, 'RATE_LIMITED'],
    ['unavailable', 503, 'SERVICE_UNAVAILABLE'],
    ['teapot', 422, 'VALIDATION_FAILED'],
    ['bad-gateway', 500, 'INTERNAL'],
    ['zod', 422, 'VALIDATION_FAILED'],
    ['rate-limited', 429, 'RATE_LIMITED'],
    ['with-fields', 422, 'VALIDATION_FAILED'],
    ['entitlement', 402, 'ENTITLEMENT_REQUIRED'],
  ];

  for (const [path, status, code] of cases) {
    it(`maps /${path} to ${status} ${code}`, async () => {
      const res = await app.inject({ method: 'GET', url: `/v1/err/${path}` });
      expect(res.statusCode).toBe(status);
      expect(res.headers['content-type']).toContain('application/problem+json');
      expect(res.json().code).toBe(code);
    });
  }

  it('returns a body that validates against the shared Problem schema, every time', async () => {
    // A client parses this with the same schema; a response it cannot parse is an
    // outage it cannot report.
    for (const [path] of cases) {
      const res = await app.inject({ method: 'GET', url: `/v1/err/${path}` });
      const parsed = Problem.safeParse(res.json());
      expect(parsed.success, `${path}: ${JSON.stringify(res.json())}`).toBe(true);
    }
  });

  it('only ever emits a code from the closed enum', async () => {
    for (const [path] of cases) {
      const res = await app.inject({ method: 'GET', url: `/v1/err/${path}` });
      expect(ProblemCode.safeParse(res.json().code).success, path).toBe(true);
    }
  });

  it('derives the type URI from the code', async () => {
    const res = await app.inject({ method: 'GET', url: '/v1/err/entitlement' });
    expect(res.json().type).toBe(`${PROBLEM_BASE}/entitlement-required`);
  });

  it('carries the field paths a client needs to highlight', async () => {
    const body = (await app.inject({ method: 'GET', url: '/v1/err/with-fields' })).json();
    expect(body.fields).toEqual([
      { path: 'answer.text', code: 'too_big' },
      { path: 'elapsedMs', code: 'too_small' },
    ]);
  });

  it('carries retryAfterSeconds on a rate limit', async () => {
    expect(
      (await app.inject({ method: 'GET', url: '/v1/err/rate-limited' })).json().retryAfterSeconds,
    ).toBe(42);
  });

  it('reports Zod issue paths rather than a generic failure', async () => {
    const body = (await app.inject({ method: 'GET', url: '/v1/err/zod' })).json();
    expect(body.fields).toEqual([{ path: 'amount', code: 'invalid_type' }]);
  });

  it('gives a human-readable English title for developers, derived from the code', async () => {
    const body = (await app.inject({ method: 'GET', url: '/v1/err/entitlement' })).json();
    expect(body.title).toBe('Entitlement required');
  });

  it('withholds detail on a 5xx, so nothing internal leaks', async () => {
    const body = (await app.inject({ method: 'GET', url: '/v1/err/bad-gateway' })).json();
    expect(body.detail).toBeUndefined();
    expect(JSON.stringify(body)).not.toContain('upstream');
  });

  it('includes the request path as `instance`', async () => {
    const body = (await app.inject({ method: 'GET', url: '/v1/err/not-found' })).json();
    expect(body.instance).toBe('/v1/err/not-found');
  });
});
