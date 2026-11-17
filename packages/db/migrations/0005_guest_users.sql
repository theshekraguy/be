-- 0005_guest_users.sql
--
-- Lets a guest account exist. DBQ6 in `06 §17`.
--
-- DECIDED 2026-11-17 by the founder: guest mode is a SERVER-SIDE guest `users` row,
-- upgraded in place when the learner registers or signs in with Google. Nothing is
-- moved between accounts, so nothing can be duplicated (`03 ON-6`) and no append-only
-- ledger is ever updated (`0002`). A guest who signs into an account that ALREADY
-- exists keeps that account; the guest row is left untouched (I4 — nothing deleted).
--
-- WHY: `auth_provider` has had a `guest` value from the start, but
-- `users_identity_present` required an email or a phone, so the row a guest identity
-- points at could never be inserted.
--
-- Numbered 0005, not 0003 or 0004: `0003_fk_indexes.sql.proposed` (DBQ1) and
-- `0004_srs_learning_steps.sql` (DBQ4, on its own branch) hold those numbers.
-- `scripts/migrate.ts` applies any unapplied file in name order, so the three are
-- independent of the order they merge in.
--
-- A separate migration rather than an edit to `06 §2`'s SQL: `0001` is extracted from
-- that SQL and checksum-locked, and `06 §15` makes migrations forward-only. `06 §2`
-- carries a note pointing here — the route `0002` and `0004` took.
--
-- Review note (`06 §15`):
--   * ADD COLUMN with a constant default is metadata-only on PG 11+; no rewrite.
--   * Both CHECKs are validated against existing rows, which takes a scan of `users`
--     under an ACCESS EXCLUSIVE lock. No production database exists yet (T-010 has not
--     shipped). Once one does, add them `NOT VALID` and `VALIDATE CONSTRAINT` separately.
--   * Every existing row has an email or a phone and `is_guest = false`, so both
--     constraints hold for it.
--   * Rollback: drop `users_guest_has_no_identity`, restore the original
--     `users_identity_present`, drop the column — but only once no guest rows exist.

BEGIN;

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS is_guest boolean NOT NULL DEFAULT false;

COMMENT ON COLUMN users.is_guest IS
  'A device-bound guest (03 ON-6): no email, no phone, one `guest` auth identity keyed on the install id. Cleared in the same UPDATE that gives the row an email. See DBQ6 in 06 §17.';

-- A guest is the one kind of user allowed to have neither an email nor a phone.
ALTER TABLE users DROP CONSTRAINT users_identity_present;
ALTER TABLE users ADD CONSTRAINT users_identity_present
  CHECK (phone_e164 IS NOT NULL OR email IS NOT NULL OR is_guest);

-- And a guest has NEITHER. This makes "upgraded" a single fact: the UPDATE that sets
-- the email must clear `is_guest` in the same statement, or it is rejected — so a
-- half-upgraded row (an email, still flagged guest) cannot exist.
ALTER TABLE users ADD CONSTRAINT users_guest_has_no_identity
  CHECK (NOT is_guest OR (phone_e164 IS NULL AND email IS NULL));

COMMIT;
