-- 0013_note_field_clocks.sql
--
-- `notes.field_clocks`. DBQ13 in `06 §17`.
--
-- DECIDED 2026-12-04 — delegated to Claude (recommended default), `24 §5` P115.
--
-- WHY: `05 §8.3` resolves a note edited on two devices by "last-write-wins per note at
-- the **field** level". `06 §7.6` gives a note one `client_updated_at`, which can say
-- which device wrote LAST but not which device wrote each FIELD last, so an older edit
-- to the title could not survive a newer edit to the body. This column holds, per
-- field, the client time of the edit that set it:
--   { "title" | "body" | "folderId" | "pinned" | "links" | "deleted": ISO 8601 UTC }
-- `client_updated_at` stays, as the newest of them (the note's version). The rule
-- itself is the engine's `mergeNoteEdit`; nothing filters or joins on this column
-- (`06 §0` JSON rule).
--
-- A separate migration rather than an edit to `06 §7.6`'s SQL: `0001` is extracted from
-- that SQL and checksum-locked, and `06 §15` makes migrations forward-only.
--
-- Review note (`06 §15`):
--   * ADD COLUMN with a constant default is metadata-only on PG 11+: no rewrite, a brief
--     ACCESS EXCLUSIVE lock. No notes exist yet (T-047a adds the first writer), so no
--     backfill: a row with `{}` would simply have every field lose to its next edit.
--   * Rollback: ALTER TABLE notes DROP COLUMN field_clocks.

BEGIN;

ALTER TABLE notes
  ADD COLUMN field_clocks jsonb NOT NULL DEFAULT '{}'
  CONSTRAINT notes_field_clocks_object CHECK (jsonb_typeof(field_clocks) = 'object');

COMMIT;
