import { z } from 'zod';

/**
 * Environment validation — `05 §10`.
 *
 * Validated at boot and the process REFUSES TO START if anything is missing or
 * malformed. A server that boots with a half-configured environment fails later,
 * under load, in a way that looks like a bug in whatever happened to touch the
 * missing value first.
 *
 * Nothing here has a default that would be unsafe in production: `DATABASE_URL` and
 * `JWT_SECRET` have no defaults at all, so a misconfigured deploy cannot silently
 * run against a developer database or sign tokens with a known key.
 */
export const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  HOST: z.string().default('0.0.0.0'),

  DATABASE_URL: z.string().min(1),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),

  /** `05 §7.2`: 15-minute access tokens, rotating refresh tokens. */
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  JWT_REFRESH_TTL_SECONDS: z.coerce
    .number()
    .int()
    .positive()
    .default(60 * 60 * 24 * 60),

  /** Where the `type` URI of a problem+json response points. */
  PROBLEM_BASE_URL: z.url().default('https://boroeilish.com/problems'),

  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),

  /** `20 §5.1`: node-cron inside the API, since there is no worker in v0.1. */
  ENABLE_CRON: z
    .string()
    .default('true')
    .transform((v) => v !== 'false'),

  /**
   * **T-008's development-only identity shim** — see `common/auth/dev-learner.ts`.
   * Off unless explicitly set, and `loadEnv` refuses to start the process if it is
   * on in production. Removed in T-019 with the real JWT flow.
   */
  DEV_LEARNER_AUTH: z
    .string()
    .default('false')
    .transform((v) => v === 'true'),

  /** `05 §11`: PostHog is optional, and the API must boot without it. */
  POSTHOG_KEY: z.string().optional(),
  POSTHOG_HOST: z.url().optional(),
});

export type Env = z.infer<typeof EnvSchema>;

export function loadEnv(source: NodeJS.ProcessEnv): Env {
  const parsed = EnvSchema.safeParse(source);
  if (!parsed.success) {
    // Printed, not thrown as a Zod error: a boot failure has no logger yet, and the
    // operator needs to see which variable is wrong, not a stack trace.
    const issues = parsed.error.issues
      .map((i) => `  ${i.path.join('.') || '(root)'}: ${i.message}`)
      .join('\n');
    throw new Error(`Invalid environment:\n${issues}`);
  }
  const env = parsed.data;

  // A development identity shim in production is a security hole, not a
  // misconfiguration to warn about. Refuse to start (CLAUDE.md §10).
  if (env.DEV_LEARNER_AUTH && env.NODE_ENV === 'production') {
    throw new Error(
      'DEV_LEARNER_AUTH must not be enabled in production. It bypasses authentication ' +
        'entirely — see apps/api/src/common/auth/dev-learner.ts.',
    );
  }

  return env;
}
