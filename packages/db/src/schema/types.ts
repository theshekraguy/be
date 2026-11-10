/**
 * Custom column types for the Postgres types Drizzle has no builder for.
 *
 * `drizzle-kit pull` leaves each of these as `unknown('col')` with a `// TODO: failed
 * to parse database type` comment, which does not compile. Rather than widening them
 * to `text` — which would quietly turn a hashed token into a string and a
 * case-insensitive email into a case-sensitive one — each is declared here with the
 * semantics `06` actually specifies.
 */
import { customType } from 'drizzle-orm/pg-core';

/**
 * `citext` — case-insensitive text. `06 §0` uses it for email and username so that
 * `Learner@example.com` and `learner@example.com` cannot become two accounts.
 *
 * The case-insensitivity lives in the column type, not in application code: a
 * `lower()` in one query and not another is how duplicate accounts get created.
 */
export const citext = customType<{ data: string; driverData: string }>({
  dataType: () => 'citext',
});

/**
 * `bytea` — raw bytes. Used for `refresh_tokens.token_hash`,
 * `otp_challenges.code_hash`, `tournaments.reveal_key` and media checksums.
 *
 * Typed as `Uint8Array`, deliberately NOT `string`: a hash that can be concatenated
 * or compared with `===` against a string is a hash that will be compared wrongly.
 * Constant-time comparison is the caller's job, and a byte array makes that the
 * obvious thing to reach for.
 */
export const bytea = customType<{ data: Uint8Array; driverData: Buffer }>({
  dataType: () => 'bytea',
  fromDriver: (value: Buffer) => new Uint8Array(value),
  toDriver: (value: Uint8Array) => Buffer.from(value),
});

/**
 * `int4range` — `user_settings.quiet_hours`, the hours in which no notification is
 * sent (`07 §14` notify.quietStart/quietEnd). Kept as the Postgres literal (e.g.
 * `[0,6)`) so range operators still work in SQL; parse it at the edge if needed.
 */
export const int4range = customType<{ data: string; driverData: string }>({
  dataType: () => 'int4range',
});

/**
 * `tsvector` — a GENERATED column on `notes`, maintained by Postgres. Read only by
 * full-text search, which is one of the documented raw-SQL exceptions (`06 §7.6`).
 * Application code should not select it.
 */
export const tsvector = customType<{ data: string; driverData: string }>({
  dataType: () => 'tsvector',
});
