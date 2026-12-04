import { createPrivateKey } from 'node:crypto';
import { z } from 'zod';

/** RS256 wants RSA; under 2048 bits is breakable. Null when the key is acceptable. */
function rsaKeyProblem(pem: string): string | null {
  try {
    const key = createPrivateKey(pem);
    if (key.asymmetricKeyType !== 'rsa') return 'JWT_PRIVATE_KEY must be an RSA key (RS256)';
    const bits = key.asymmetricKeyDetails?.modulusLength ?? 0;
    return bits >= 2048 ? null : `JWT_PRIVATE_KEY is ${bits}-bit; RS256 needs at least 2048`;
  } catch {
    return 'JWT_PRIVATE_KEY is not a readable PEM private key';
  }
}

/**
 * Environment validation — `05 §10`.
 *
 * Validated at boot and the process REFUSES TO START if anything is missing or
 * malformed. A server that boots with a half-configured environment fails later,
 * under load, in a way that looks like a bug in whatever happened to touch the
 * missing value first.
 *
 * Nothing here has a default that would be unsafe in production: `DATABASE_URL` and
 * `JWT_PRIVATE_KEY` have no defaults at all, so a misconfigured deploy cannot
 * silently run against a developer database or sign tokens with a known key.
 */
export const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  HOST: z.string().default('0.0.0.0'),

  DATABASE_URL: z.string().min(1),
  DATABASE_POOL_MAX: z.coerce.number().int().min(1).max(100).default(10),

  /**
   * `05 §7.2`: access tokens are **RS256**, so the API signs with a private key and
   * anything that only verifies (a future admin service, a worker) needs only the
   * public half. PKCS#8 PEM; a single-line value with literal `\n` escapes is accepted
   * because that is how most secret stores and `.env` files carry a PEM.
   *
   * Generate one with `pnpm --filter @boro/api keys:dev`. Never commit it.
   */
  JWT_PRIVATE_KEY: z
    .string()
    .min(1)
    .transform((v) => v.replace(/\\n/g, '\n'))
    .superRefine((pem, ctx) => {
      const problem = rsaKeyProblem(pem);
      if (problem !== null) ctx.addIssue({ code: 'custom', message: problem });
    }),
  /** `05 §7.2`: 15 minutes. */
  JWT_ACCESS_TTL_SECONDS: z.coerce.number().int().positive().default(900),
  /** `05 §7.2`: 90 days, rotating on every use. */
  JWT_REFRESH_TTL_SECONDS: z.coerce
    .number()
    .int()
    .positive()
    .default(60 * 60 * 24 * 90),

  /**
   * Google OAuth client ids whose ID tokens are accepted, comma-separated. An Android
   * app's tokens carry its WEB client id as the audience. Optional: without it,
   * `POST /v1/auth/google` answers `SERVICE_UNAVAILABLE` and email sign-in still works.
   */
  GOOGLE_CLIENT_IDS: z
    .string()
    .optional()
    .transform((v) =>
      (v ?? '')
        .split(',')
        .map((s) => s.trim())
        .filter((s) => s.length > 0),
    ),

  /**
   * `20 §5.3`, AQ16: the admin session cookie's HMAC key. **Unset turns the admin
   * surface off** (every admin route 404s) — so a deploy that forgets it fails closed.
   * At least 32 characters; generate with `openssl rand -base64 48`.
   */
  ADMIN_SESSION_SECRET: z.string().min(32).optional(),
  /** An admin session lasts a working day, then signs in again. */
  ADMIN_SESSION_TTL_SECONDS: z.coerce.number().int().min(300).max(86_400).default(28_800),

  /** Where the `type` URI of a problem+json response points. */
  PROBLEM_BASE_URL: z.url().default('https://boroeilish.com/problems'),

  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),

  /** `20 §5.1`: node-cron inside the API, since there is no worker in v0.1. */
  ENABLE_CRON: z
    .string()
    .default('true')
    .transform((v) => v !== 'false'),

  /**
   * T-055a, P117: how pushes are delivered. `expo` sends through the Expo push service;
   * `off` does not schedule the push dispatcher at all. Unset: `expo` in production,
   * `off` everywhere else, so a developer's API never pushes to a real phone by accident.
   */
  PUSH_DELIVERY: z.enum(['expo', 'off']).optional(),
  /**
   * Only if "enhanced push security" is turned on in the Expo project. Optional: Expo
   * sends without one by default. Never commit it.
   */
  EXPO_ACCESS_TOKEN: z.string().min(1).optional(),

  /** `05 §11`: PostHog is optional, and the API must boot without it. */
  POSTHOG_KEY: z.string().optional(),
  POSTHOG_HOST: z.url().optional(),
});

export type Env = z.infer<typeof EnvSchema>;

/** `PUSH_DELIVERY`, with its environment-dependent default resolved. */
export function pushDelivery(env: Pick<Env, 'PUSH_DELIVERY' | 'NODE_ENV'>): 'expo' | 'off' {
  return env.PUSH_DELIVERY ?? (env.NODE_ENV === 'production' ? 'expo' : 'off');
}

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
  return parsed.data;
}
