import { UnauthenticatedError } from '../errors/app-error.js';

/**
 * **A development-only identity shim, and a deliberate security exception.**
 *
 * T-008 sits before auth in `22`'s dependency chain (`T-001 → T-004 → T-005 → T-008`),
 * but every endpoint it adds needs a learner id. Rather than build a partial version
 * of the real JWT flow and have T-019 replace it, the slice reads the learner id from
 * a header — and the module that exposes those endpoints is only registered when
 * `DEV_LEARNER_AUTH` is on.
 *
 * Three things keep it from reaching production:
 *
 * 1. `env.ts` refuses to start the process if `DEV_LEARNER_AUTH` is true while
 *    `NODE_ENV=production`. Not a warning — the process exits.
 * 2. The flag defaults to false, so a deploy that simply does not set it is safe.
 * 3. A test asserts both.
 *
 * **Delete this file in T-019** when the real `05 §7.2` flow lands. It is listed in
 * `24-PROGRESS.md §5` so it cannot be forgotten.
 */
export const DEV_LEARNER_HEADER = 'x-dev-learner-id';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function devLearnerId(headers: Readonly<Record<string, unknown>>): string {
  const raw = headers[DEV_LEARNER_HEADER];
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== 'string' || !UUID.test(value)) {
    throw new UnauthenticatedError('UNAUTHENTICATED', {
      detail: `${DEV_LEARNER_HEADER} must be a learner uuid while DEV_LEARNER_AUTH is on`,
    });
  }
  return value;
}
