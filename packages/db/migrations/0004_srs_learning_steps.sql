-- 0004_srs_learning_steps.sql
--
-- Persists FSRS-6's `learning_steps` on `srs_cards`. DBQ4 in `06 §17`.
--
-- DECIDED 2026-11-12 by the founder: apply. This also settles the narrow half of AQ7
-- (`07 §15.1`): the engine stays on `ts-fsrs@6` (FSRS-6) rather than pinning FSRS-5.
-- AQ7's other half — whether to move off the deprecated `fsrs().next()` onto the
-- async `DefaultScheduler` — is still open and is not touched here.
--
-- WHY: `ts-fsrs@6` added a `learning_steps` field to its card — the learner's
-- position in the learning-steps sequence. `06 §7.1` had no column for it, so ring 2
-- could not persist it. Verified by replaying two GOOD ratings with and without the
-- value persisted:
--
--   persisted : learning_steps 1 -> graduates to `review`,   interval 2 days
--   lost      : learning_steps 0 -> stays in `learning`,     interval 20 minutes
--
-- A card that never leaves `learning` never reaches the 21-day maturity threshold
-- (`07 §2.4`), so it never fires a `word_matured` GP event and never gets a
-- `tree_word_journal` row. The Forest would stop filling, and nothing would look
-- broken — the cards would just keep coming back every twenty minutes.
--
-- A separate migration rather than an edit to `06 §7.1`'s SQL: `0001` is extracted
-- from that SQL and is checksum-locked by `scripts/migrate.ts`, and `06 §15` makes
-- migrations forward-only. `06 §7.1` carries a note pointing here instead — the same
-- route `0002` took.
--
-- Review note (`06 §15`):
--   * ADD COLUMN with a constant default is metadata-only on PG 11+; no rewrite.
--   * The UPDATE below is a backfill, which `§15` says belongs in a batched job, not a
--     migration. It is kept because no production database exists yet (T-010 has not
--     shipped), so the rows it touches are development and CI fixtures only. Once a
--     production database exists, a backfill of this shape must not go in a migration.
--   * Rollback: `ALTER TABLE srs_cards DROP COLUMN learning_steps;` — but do not, for
--     the reason above.

BEGIN;

ALTER TABLE srs_cards
  ADD COLUMN IF NOT EXISTS learning_steps smallint NOT NULL DEFAULT 0;

COMMENT ON COLUMN srs_cards.learning_steps IS
  'FSRS-6 position in the learning-steps sequence. Must be persisted: dropping it keeps a card in `learning` on a sub-day interval forever, so it never matures (07 §2.4). See DBQ4 in 06 §17.';

-- Existing rows: a card already in `review` has graduated, so its step index is past
-- the end of the sequence. Leaving it at 0 would re-enter the learning steps on the
-- card's next review and undo its interval.
UPDATE srs_cards
   SET learning_steps = 2
 WHERE state IN ('review', 'suspended');

COMMIT;
