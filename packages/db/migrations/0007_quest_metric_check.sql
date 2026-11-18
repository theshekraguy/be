-- 0007_quest_metric_check.sql
--
-- A CHECK on `quests.metric`. GQ10 in `07 §15`.
--
-- DECIDED 2026-11-17 by the founder: `quests.metric` gets a CHECK with the eleven
-- metrics the daily quest draw knows (`07 §9.6`), moved together with the Zod enum
-- `QuestMetric` (`packages/schemas`) and `QUEST_METRICS` (`packages/learning-engine`)
-- — the same three-way rule as exercise types (CLAUDE.md §3.5). Adding a metric
-- means changing all three in one PR; a test in each of `packages/db` and `apps/api`
-- fails if they drift.
--
-- WHY: `06 §6` listed the values only in a comment, and that comment lacked five the
-- draw uses. A quest row with a metric the engine does not know is silently never
-- drawn — a content bug with no error anywhere.
--
-- A separate migration rather than an edit to `06 §6`'s SQL: `0001` is extracted from
-- that SQL and checksum-locked, and `06 §15` makes migrations forward-only. `06 §6`
-- carries a note pointing here.
--
-- Review note (`06 §15`):
--   * ADD CONSTRAINT validates existing rows under an ACCESS EXCLUSIVE lock. `quests`
--     is authored content, tens of rows, and no production database exists yet.
--   * No seed or migration inserts a quest today, so no existing row can fail it.
--   * Rollback: DROP CONSTRAINT quests_metric_check.

BEGIN;

ALTER TABLE quests ADD CONSTRAINT quests_metric_check CHECK (metric IN (
  'lessons', 'xp', 'minutes',
  'speaking_attempts', 'listening_attempts', 'writing_attempts', 'reviews',
  'accuracy', 'perfect_lesson', 'mistake_ledger_clear',
  'friend_beat'
));

COMMIT;
