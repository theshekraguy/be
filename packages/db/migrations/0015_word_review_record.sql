-- 0015_word_review_record.sql
--
-- `words.reviewed_by`, `words.reviewed_at`, `words.reviewer_note`. DBQ12 (a) in `06 §17`.
--
-- DECIDED 2026-12-05 by the founder (Claude's recommendation): the word record gets a
-- reviewer, a review time and a reviewer note, added by a later migration.
--
-- WHY: `22` T-071 says approve "writes `reviewedAt` + reviewer", `21 §7` tracks a
-- `reviewerNote`, `02 §6.3`'s word JSON has `reviewedBy` / `reviewedAt`, and `21 §9`'s
-- `08-validate` checks "reviewedAt is set". `words` had none of the three, so the
-- review record lived only in the `word.approve` / `word.reject` audit row (P101).
-- The audit row stays — it is the history, and it alone says approve or reject; these
-- columns are the word's LATEST review, written by the editor's approve and reject in
-- the same transaction as that audit row (`24 §5` P135).
--
-- `reviewed_by` references `users(id)` like `mnemonics.reviewed_by` (`06 §4.3`): an
-- admin is a `users` row with an `admin_roles` row (`06 §12`). NO ACTION, like that
-- column, so no FK index (DBQ1: an index on a NO ACTION key only where a real query
-- makes the reverse lookup — none does).
--
-- A separate migration rather than an edit to `06 §4.3`'s SQL: `0001` is extracted from
-- that SQL and checksum-locked, and `06 §15` makes migrations forward-only.
--
-- Review note (`06 §15`):
--   * ADD COLUMN with no default is metadata-only: no rewrite, a brief ACCESS EXCLUSIVE
--     lock. The FK is validated against existing rows, all of which are NULL here.
--   * No backfill: a word reviewed before this column existed keeps its audit row as
--     the record (`lastReview` reads it), and its columns stay NULL until its next
--     review.
--   * Rollback: ALTER TABLE words DROP COLUMN reviewer_note, DROP COLUMN reviewed_at,
--     DROP COLUMN reviewed_by.

BEGIN;

ALTER TABLE words
  ADD COLUMN reviewed_by   uuid REFERENCES users(id),
  ADD COLUMN reviewed_at   timestamptz,
  ADD COLUMN reviewer_note text;

COMMIT;
