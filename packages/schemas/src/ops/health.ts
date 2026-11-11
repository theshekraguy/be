import { z } from 'zod';

/**
 * `GET /v1/health` — `20 §8`, the first endpoint and the deploy smoke test.
 *
 * It lives in `@boro/schemas` like every other DTO (CLAUDE.md §5), not beside the
 * controller. Keeping it here also breaks a circular import: the controller needs the
 * service as a value for `@Inject`, so the service must not import a type back out
 * of the controller.
 */
export const HealthResponse = z.object({
  /** `degraded` means the process is up but a dependency is not. */
  status: z.enum(['ok', 'degraded']),
  version: z.string(),
  /** Seconds since boot. */
  uptime: z.number().nonnegative(),
  checks: z.object({
    database: z.object({
      status: z.enum(['ok', 'error']),
      /** `null` when the probe failed, so a missing value is never read as fast. */
      latencyMs: z.number().nonnegative().nullable(),
    }),
  }),
});
export type HealthResponse = z.infer<typeof HealthResponse>;
