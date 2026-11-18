-- 0008_streak_repair_length.sql
--
-- `streaks.previous_length_for_repair`. DBQ8 in `06 §17`.
--
-- DECIDED 2026-11-18 by the founder: add the column.
--
-- WHY: a broken streak opens a 48-hour repair window, and a repair restores the length
-- the learner had (`07 §9.3`, `03 GM-4`, in the MVP per `20 §3.3`). The engine already
-- returns that length as `StreakState.previousLengthForRepair` the moment the streak
-- breaks, but `06 §8` gave it nowhere to live, so the first break would lose it and no
-- repair could ever restore it. Null when there is no open repair window.
--
-- A separate migration rather than an edit to `06 §8`'s SQL: `0001` is extracted from
-- that SQL and checksum-locked, and `06 §15` makes migrations forward-only. `06 §8`
-- carries a note pointing here.
--
-- Review note (`06 §15`):
--   * ADD COLUMN with no default is metadata-only in PostgreSQL: no rewrite, a brief
--     ACCESS EXCLUSIVE lock. No production database exists yet.
--   * Rollback: ALTER TABLE streaks DROP COLUMN previous_length_for_repair.

BEGIN;

ALTER TABLE streaks ADD COLUMN previous_length_for_repair integer
  CHECK (previous_length_for_repair >= 0);

COMMIT;
