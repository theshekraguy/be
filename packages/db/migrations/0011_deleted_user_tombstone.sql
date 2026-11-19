-- 0011_deleted_user_tombstone.sql
--
-- A deleted account keeps its `users` row as an anonymous tombstone. DBQ5 in `06 §17`.
--
-- DECIDED 2026-11-17 by the founder: account deletion ANONYMISES (DBQ5 option b). Ledger
-- rows (`xp_events`, `gp_events`, `srs_reviews`, …) keep their `user_id`, which then
-- points at a row with no personal data, so nothing append-only is updated or deleted.
-- The field list is T-058's (delegated to Claude, 2026-11-18): see `06 §17` DBQ5.
--
-- WHY this migration: `users_identity_present` (as relaxed by `0005` for guests) requires
-- an email, a phone or a guest flag. A tombstone has none of them by design — keeping a
-- fake email to satisfy the CHECK would store invented data instead of no data.
--
-- Review note (`06 §15`):
--   * DROP + ADD CONSTRAINT validates every row under an ACCESS EXCLUSIVE lock; the new
--     predicate is strictly weaker, so no existing row can fail it. No production DB yet.
--   * Rollback: restore `0005`'s predicate — only while no tombstone exists.

BEGIN;

ALTER TABLE users DROP CONSTRAINT users_identity_present;
ALTER TABLE users ADD CONSTRAINT users_identity_present
  CHECK (phone_e164 IS NOT NULL OR email IS NOT NULL OR is_guest OR deleted_at IS NOT NULL);

COMMIT;
