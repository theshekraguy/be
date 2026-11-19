-- 0012_mistake_last_event_on.sql
--
-- `mistakes.last_event_on`. DBQ10 in `06 §17`.
--
-- DECIDED 2026-11-19 — delegated to Claude (recommended default).
--
-- WHY: `03 RV-2` takes an item out of the ledger after "2 consecutive corrects at
-- ≥ 1-day spacing". `06 §7.3` stores the count (`consecutive_corrects`) but not when the
-- last counted correct happened, so the spacing could not be checked. The column holds
-- the learner's LOCAL day of the last counted event (the miss, or the last counted
-- correct), computed from the tz offset recorded with that answer — never the server's
-- day (CLAUDE.md §5). Null only for rows written before this migration (none exist).
--
-- A separate migration rather than an edit to `06 §7.3`'s SQL: `0001` is extracted from
-- that SQL and checksum-locked, and `06 §15` makes migrations forward-only.
--
-- Review note (`06 §15`):
--   * ADD COLUMN with no default is metadata-only: no rewrite, a brief ACCESS EXCLUSIVE
--     lock. No production database exists yet.
--   * Rollback: ALTER TABLE mistakes DROP COLUMN last_event_on.

BEGIN;

ALTER TABLE mistakes ADD COLUMN last_event_on date;

COMMIT;
