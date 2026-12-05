-- 0014_unit_pack_first_served.sql
--
-- `unit_progress.pack_first_served_at`. `24 §5` P131 (2), `05 §16` AQ30.
--
-- DECIDED 2026-12-05 — founder decision AQ30 ("if the user changes their phone clock
-- they shouldn't be able to bypass our system"); details delegated to Claude.
--
-- WHY: a lesson played offline from a downloaded unit pack is replayed through
-- `POST /v1/sync/batch` with the device's clock. Bounding that clock to the last 7 days
-- still let a clock set back place a lesson on a missed day inside the window. The
-- pack had to be downloaded first, so the moment the server first served this
-- learner the unit's pack is a lower bound the device cannot move: the offline
-- session's start is clamped to no earlier than it (the engine's `offlinePlayFloor`).
-- Nothing else records a pack download per learner (`path/pack.service.ts` keeps no
-- table), and `06 §0` makes a new table a change to the doc's own SQL, so this is one
-- nullable column on the existing per-(learner, unit) row.
--
-- Written once, by the pack body route (`GET /v1/learn/units/{unitId}/packs/{packId}`):
-- INSERT … ON CONFLICT (user_id, unit_id) DO UPDATE SET pack_first_served_at =
-- COALESCE(existing, new). Read by primary key only — no new index.
--
-- A separate migration rather than an edit to `06`'s SQL: `0001` is extracted from
-- that SQL and checksum-locked, and `06 §15` makes migrations forward-only.
--
-- Review note (`06 §15`):
--   * ADD COLUMN with no default is metadata-only: no rewrite, a brief ACCESS EXCLUSIVE
--     lock. `unit_progress` has no writer in v0.1 before this, so no backfill. A pack
--     downloaded before this column existed has no record, and a lesson played from it
--     offline counts on the day it syncs (P131), not the day it was played.
--   * Rollback: ALTER TABLE unit_progress DROP COLUMN pack_first_served_at.

BEGIN;

ALTER TABLE unit_progress ADD COLUMN pack_first_served_at timestamptz;

COMMIT;
