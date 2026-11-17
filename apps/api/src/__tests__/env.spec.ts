import { describe, expect, it } from 'vitest';
import { loadEnv } from '../config/env.js';
import { ZodValidationPipe } from '../common/pipes/zod-validation.pipe.js';
import { CreateSessionRequest, CursorQuery } from '@boro/schemas';
import { AppError, ValidationError } from '../common/errors/app-error.js';
import { TEST_PRIVATE_KEY_PEM, generateEcPem, generateRsaPem } from './keys.js';

const MINIMAL = {
  DATABASE_URL: 'postgres://postgres@localhost:5432/boro',
  JWT_PRIVATE_KEY: TEST_PRIVATE_KEY_PEM,
};

describe('environment validation — 05 §10', () => {
  it('accepts a minimal environment and applies the documented defaults', () => {
    const env = loadEnv({ ...MINIMAL } as NodeJS.ProcessEnv);
    expect(env.PORT).toBe(3000);
    expect(env.NODE_ENV).toBe('development');
    // 05 §7.2: 15-minute access tokens.
    expect(env.JWT_ACCESS_TTL_SECONDS).toBe(900);
    // 05 §7.2: 90-day refresh tokens.
    expect(env.JWT_REFRESH_TTL_SECONDS).toBe(60 * 60 * 24 * 90);
    expect(env.GOOGLE_CLIENT_IDS).toEqual([]);
    expect(env.ENABLE_CRON).toBe(true);
  });

  it('refuses to boot without a database URL', () => {
    // A server that boots half-configured fails later, under load, looking like a bug
    // in whatever happened to touch the missing value first.
    expect(() => loadEnv({ JWT_PRIVATE_KEY: TEST_PRIVATE_KEY_PEM } as NodeJS.ProcessEnv)).toThrow(
      /DATABASE_URL/,
    );
  });

  it('refuses a signing key that is not a readable PEM', () => {
    expect(() => loadEnv({ ...MINIMAL, JWT_PRIVATE_KEY: 'secret' } as NodeJS.ProcessEnv)).toThrow(
      /JWT_PRIVATE_KEY is not a readable PEM/,
    );
  });

  it('refuses an RSA key short enough to break (05 §7.2: RS256)', () => {
    const weak = generateRsaPem(1024);
    expect(() => loadEnv({ ...MINIMAL, JWT_PRIVATE_KEY: weak } as NodeJS.ProcessEnv)).toThrow(
      /1024-bit/,
    );
  });

  it('refuses a key that is not RSA', () => {
    const ec = generateEcPem();
    expect(() => loadEnv({ ...MINIMAL, JWT_PRIVATE_KEY: ec } as NodeJS.ProcessEnv)).toThrow(
      /must be an RSA key/,
    );
  });

  it('accepts a single-line PEM with literal \\n escapes, as secret stores carry it', () => {
    const oneLine = TEST_PRIVATE_KEY_PEM.replace(/\n/g, '\\n');
    expect(oneLine).not.toContain('\n');
    expect(
      loadEnv({ ...MINIMAL, JWT_PRIVATE_KEY: oneLine } as NodeJS.ProcessEnv).JWT_PRIVATE_KEY,
    ).toBe(TEST_PRIVATE_KEY_PEM);
  });

  it('splits and trims the Google client ids', () => {
    const env = loadEnv({
      ...MINIMAL,
      GOOGLE_CLIENT_IDS: ' a.apps , b.apps,, ',
    } as NodeJS.ProcessEnv);
    expect(env.GOOGLE_CLIENT_IDS).toEqual(['a.apps', 'b.apps']);
  });

  it('gives neither DATABASE_URL nor JWT_PRIVATE_KEY a default', () => {
    // A default here would let a misconfigured production deploy run against a
    // developer database, or sign tokens with a key that is in the repo.
    expect(() => loadEnv({} as NodeJS.ProcessEnv)).toThrow(/DATABASE_URL/);
    expect(() => loadEnv({ DATABASE_URL: 'x' } as NodeJS.ProcessEnv)).toThrow(/JWT_PRIVATE_KEY/);
  });

  it('coerces a numeric port from its string form', () => {
    expect(loadEnv({ ...MINIMAL, PORT: '8080' } as NodeJS.ProcessEnv).PORT).toBe(8080);
  });

  it('rejects a port outside the valid range', () => {
    expect(() => loadEnv({ ...MINIMAL, PORT: '99999' } as NodeJS.ProcessEnv)).toThrow(/PORT/);
    expect(() => loadEnv({ ...MINIMAL, PORT: 'http' } as NodeJS.ProcessEnv)).toThrow(/PORT/);
  });

  it('treats only the literal string "false" as disabling cron', () => {
    expect(loadEnv({ ...MINIMAL, ENABLE_CRON: 'false' } as NodeJS.ProcessEnv).ENABLE_CRON).toBe(
      false,
    );
    expect(loadEnv({ ...MINIMAL, ENABLE_CRON: 'yes' } as NodeJS.ProcessEnv).ENABLE_CRON).toBe(true);
  });

  it('boots without PostHog, which 05 §11 makes optional', () => {
    const env = loadEnv({ ...MINIMAL } as NodeJS.ProcessEnv);
    expect(env.POSTHOG_KEY).toBeUndefined();
  });

  it('rejects a malformed problem base URL', () => {
    expect(() =>
      loadEnv({ ...MINIMAL, PROBLEM_BASE_URL: 'not-a-url' } as NodeJS.ProcessEnv),
    ).toThrow();
  });

  it('names every offending variable in one message, not just the first', () => {
    // An operator fixing a misconfigured deploy should not have to iterate.
    expect(() => loadEnv({ PORT: 'x', LOG_LEVEL: 'shout' } as NodeJS.ProcessEnv)).toThrow(
      /DATABASE_URL[\s\S]*JWT_PRIVATE_KEY/,
    );
  });
});

describe('the Zod validation pipe — CLAUDE.md §5', () => {
  it('returns the PARSED value, so defaults and coercions survive', () => {
    // Returning the input would mean a controller sees `limit: undefined` where the
    // schema says the default is 20.
    const pipe = new ZodValidationPipe(CursorQuery);
    expect(pipe.transform({}, { type: 'query' })).toEqual({ limit: 20 });
    expect(pipe.transform({ limit: '35' }, { type: 'query' }).limit).toBe(35);
  });

  it('throws a ValidationError carrying the field paths the client highlights', () => {
    const pipe = new ZodValidationPipe(CreateSessionRequest);
    try {
      pipe.transform({ lessonId: 'not-a-uuid' }, { type: 'body' });
      expect.unreachable('should have thrown');
    } catch (err: unknown) {
      expect(err).toBeInstanceOf(ValidationError);
      const e = err as ValidationError;
      expect(e.code).toBe('VALIDATION_FAILED');
      expect(e.status).toBe(422);
      expect(e.fields?.map((f) => f.path).sort()).toEqual([
        'clientStartedAt',
        'lessonId',
        'tzOffsetMinutes',
      ]);
    }
  });

  it('rethrows a non-Zod error untouched', () => {
    const boom = new Error('kaboom');
    const pipe = new ZodValidationPipe({
      parse: () => {
        throw boom;
      },
    } as never);
    expect(() => pipe.transform({}, { type: 'body' })).toThrow(boom);
  });
});

describe('AppError', () => {
  it('takes its HTTP status from the shared table, not from the caller', () => {
    // A controller must not be able to invent a different status for a known code.
    const err = new ValidationError([{ path: 'a', code: 'invalid_type' }]);
    expect(err.status).toBe(422);
  });

  it('keeps structured meta out of the message', () => {
    const err = new AppError('OUT_OF_HEARTS', { detail: 'no hearts', meta: { userId: 'u1' } });
    expect(err.message).toBe('no hearts');
    expect(err.meta).toEqual({ userId: 'u1' });
  });
});

describe('AppError defaults', () => {
  it('uses the code as the message when no detail is given', () => {
    expect(new AppError('OUT_OF_HEARTS').message).toBe('OUT_OF_HEARTS');
  });

  it('names its own subclass, so a log line says which error it was', () => {
    expect(new ValidationError([]).name).toBe('ValidationError');
    expect(new AppError('INTERNAL').name).toBe('AppError');
  });

  it('carries retryAfterSeconds for a rate limit', async () => {
    const { RateLimitedError } = await import('../common/errors/app-error.js');
    const err = new RateLimitedError(30);
    expect(err.retryAfterSeconds).toBe(30);
    expect(err.status).toBe(429);
  });

  it('preserves the cause for a log without exposing it', () => {
    const cause = new Error('underlying');
    expect(new AppError('INTERNAL', { cause }).cause).toBe(cause);
  });
});
