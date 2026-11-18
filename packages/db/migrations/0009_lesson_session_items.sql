-- 0009_lesson_session_items.sql
--
-- `lesson_sessions.item_ids`. DBQ9 in `06 §17`.
--
-- DECIDED 2026-11-18 — delegated by the founder to Claude (recommended default).
--
-- WHY: once a lesson session mixes due SRS cards into its queue (`07 §5.2`, T-026),
-- the queue is no longer "the lesson's exercises", and nothing recorded it. `answers`
-- could not tell whether an item belongs to the session, and `complete` could not
-- check "every queued item was answered" (P37) — a client could answer any exercise
-- it has a card for and complete on those. The queue is fixed at `create`, so it is
-- stored there: the exercise ids, in queue order.
--
-- A separate migration rather than an edit to `06 §5`'s SQL: `0001` is extracted from
-- that SQL and checksum-locked, and `06 §15` makes migrations forward-only. `06 §5`
-- carries a note pointing here.
--
-- Review note (`06 §15`):
--   * ADD COLUMN with no default is metadata-only: no rewrite, a brief lock. No
--     production database exists yet.
--   * Null for sessions created before this migration; those are judged by their
--     lesson's exercises, as before.
--   * Rollback: ALTER TABLE lesson_sessions DROP COLUMN item_ids.

BEGIN;

ALTER TABLE lesson_sessions ADD COLUMN item_ids uuid[];

COMMIT;
