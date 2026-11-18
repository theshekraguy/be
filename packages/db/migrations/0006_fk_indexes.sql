-- 0006_fk_indexes.sql
--
-- An index on every foreign key whose parent delete CASCADEs or SETs NULL. DBQ1 in
-- `06 §17`.
--
-- DECIDED 2026-11-17 by the founder: apply groups 1 and 2 of what was
-- `0003_fk_indexes.sql.proposed` — all 73 CASCADE / SET NULL foreign keys that had
-- no index whose leading columns match them. The 27 NO ACTION ones (group 3) are
-- NOT applied: an index there is added only where a real query makes the reverse
-- lookup, with a `06 §16` note. They are kept, for reference, in
-- `fk_indexes_no_action.sql.proposed`.
--
-- WHY: without an index, Postgres sequentially scans the child table on every
-- parent delete. Fifteen of these point at `users`, so account deletion (`T-058`,
-- a Play requirement) would scan each of those tables in full.
--
-- Numbered 0006, not 0003: `0004` and `0005` are applied on every dev and CI
-- database, and `scripts/migrate.ts` applies unapplied files in name order. A new
-- 0003 would still apply, but it would read as older than it is.
--
-- Review note (`06 §15`):
--   * Plain CREATE INDEX, not CONCURRENTLY: CONCURRENTLY cannot run in a transaction
--     and `migrate.ts` wraps each file in one. It takes a SHARE lock per table,
--     blocking writes for the build. No production database exists yet (T-010 has
--     not shipped), so every table is empty or near it. Once one exists, an index
--     like this ships as CONCURRENTLY in a file of its own.
--   * Partitioned parents (none in this list today) would cascade to partitions.
--   * `IF NOT EXISTS` makes a re-run a no-op.
--   * Write cost: every INSERT on these tables maintains one more btree. Two sit on
--     the lesson path — `srs_cards` (skill_id, word_sense_id) and `exercises`
--     (sense_id); see `06 §16`.
--   * Rollback: DROP INDEX for each name below. Nothing depends on them.
--
-- Each line records the delete action and the parent.

BEGIN;

-- ─── group 1: CASCADE / SET NULL pointing at users (the account-deletion path) ───
CREATE INDEX IF NOT EXISTS blocks_blocked_id_fk_idx ON blocks (blocked_id);  -- ON DELETE CASCADE -> users
CREATE INDEX IF NOT EXISTS buddy_stickers_sender_id_fk_idx ON buddy_stickers (sender_id);  -- ON DELETE CASCADE -> users
CREATE INDEX IF NOT EXISTS experiment_assignments_user_id_fk_idx ON experiment_assignments (user_id);  -- ON DELETE CASCADE -> users
CREATE INDEX IF NOT EXISTS mnemonic_votes_user_id_fk_idx ON mnemonic_votes (user_id);  -- ON DELETE CASCADE -> users
CREATE INDEX IF NOT EXISTS note_folders_user_id_fk_idx ON note_folders (user_id);  -- ON DELETE CASCADE -> users
CREATE INDEX IF NOT EXISTS promo_redemptions_user_id_fk_idx ON promo_redemptions (user_id);  -- ON DELETE CASCADE -> users
CREATE INDEX IF NOT EXISTS referrals_referrer_id_fk_idx ON referrals (referrer_id);  -- ON DELETE CASCADE -> users
CREATE INDEX IF NOT EXISTS study_buddies_user_b_id_fk_idx ON study_buddies (user_b_id);  -- ON DELETE CASCADE -> users
CREATE INDEX IF NOT EXISTS study_buddies_user_a_id_fk_idx ON study_buddies (user_a_id);  -- ON DELETE CASCADE -> users
CREATE INDEX IF NOT EXISTS subscription_members_user_id_fk_idx ON subscription_members (user_id);  -- ON DELETE CASCADE -> users
CREATE INDEX IF NOT EXISTS tournament_head_to_head_opponent_id_fk_idx ON tournament_head_to_head (opponent_id);  -- ON DELETE CASCADE -> users
CREATE INDEX IF NOT EXISTS tournament_invites_inviter_id_fk_idx ON tournament_invites (inviter_id);  -- ON DELETE CASCADE -> users
CREATE INDEX IF NOT EXISTS user_reports_reporter_id_fk_idx ON user_reports (reporter_id);  -- ON DELETE CASCADE -> users
CREATE INDEX IF NOT EXISTS user_reports_reported_id_fk_idx ON user_reports (reported_id);  -- ON DELETE CASCADE -> users
CREATE INDEX IF NOT EXISTS word_capture_requests_user_id_fk_idx ON word_capture_requests (user_id);  -- ON DELETE CASCADE -> users

-- ─── group 2: the remaining CASCADE / SET NULL ───
CREATE INDEX IF NOT EXISTS buddy_stickers_buddy_id_fk_idx ON buddy_stickers (buddy_id);  -- ON DELETE CASCADE -> study_buddies
CREATE INDEX IF NOT EXISTS enrollments_course_id_fk_idx ON enrollments (course_id);  -- ON DELETE CASCADE -> courses
CREATE INDEX IF NOT EXISTS exam_attempt_flags_attempt_id_fk_idx ON exam_attempt_flags (attempt_id);  -- ON DELETE CASCADE -> exam_attempts
CREATE INDEX IF NOT EXISTS exam_section_pool_exercise_id_fk_idx ON exam_section_pool (exercise_id);  -- ON DELETE CASCADE -> exercises
CREATE INDEX IF NOT EXISTS journey_day_progress_journey_day_id_fk_idx ON journey_day_progress (journey_day_id);  -- ON DELETE CASCADE -> journey_days
CREATE INDEX IF NOT EXISTS journey_enrollments_journey_id_fk_idx ON journey_enrollments (journey_id);  -- ON DELETE CASCADE -> journeys
CREATE INDEX IF NOT EXISTS journey_items_passage_id_fk_idx ON journey_items (passage_id);  -- ON DELETE CASCADE -> reading_passages
CREATE INDEX IF NOT EXISTS journey_items_lesson_id_fk_idx ON journey_items (lesson_id);  -- ON DELETE CASCADE -> lessons
CREATE INDEX IF NOT EXISTS journey_items_prompt_id_fk_idx ON journey_items (prompt_id);  -- ON DELETE CASCADE -> prompts
CREATE INDEX IF NOT EXISTS journey_items_track_id_fk_idx ON journey_items (track_id);  -- ON DELETE CASCADE -> listening_tracks
CREATE INDEX IF NOT EXISTS lesson_objectives_lesson_id_fk_idx ON lesson_objectives (lesson_id);  -- ON DELETE CASCADE -> lessons
CREATE INDEX IF NOT EXISTS lesson_progress_lesson_id_fk_idx ON lesson_progress (lesson_id);  -- ON DELETE CASCADE -> lessons
CREATE INDEX IF NOT EXISTS lesson_skills_skill_id_fk_idx ON lesson_skills (skill_id);  -- ON DELETE CASCADE -> skills
CREATE INDEX IF NOT EXISTS lesson_words_word_id_fk_idx ON lesson_words (word_id);  -- ON DELETE CASCADE -> words
CREATE INDEX IF NOT EXISTS media_assets_variant_of_fk_idx ON media_assets (variant_of);  -- ON DELETE CASCADE -> media_assets
CREATE INDEX IF NOT EXISTS mistakes_exercise_id_fk_idx ON mistakes (exercise_id);  -- ON DELETE CASCADE -> exercises
CREATE INDEX IF NOT EXISTS model_answers_prompt_id_fk_idx ON model_answers (prompt_id);  -- ON DELETE CASCADE -> prompts
CREATE INDEX IF NOT EXISTS note_revisions_note_id_fk_idx ON note_revisions (note_id);  -- ON DELETE CASCADE -> notes
CREATE INDEX IF NOT EXISTS refunds_payment_id_fk_idx ON refunds (payment_id);  -- ON DELETE CASCADE -> payments
CREATE INDEX IF NOT EXISTS skill_mastery_skill_id_fk_idx ON skill_mastery (skill_id);  -- ON DELETE CASCADE -> skills
CREATE INDEX IF NOT EXISTS srs_cards_skill_id_fk_idx ON srs_cards (skill_id);  -- ON DELETE CASCADE -> skills
CREATE INDEX IF NOT EXISTS srs_cards_word_sense_id_fk_idx ON srs_cards (word_sense_id);  -- ON DELETE CASCADE -> word_senses
CREATE INDEX IF NOT EXISTS stories_unit_id_fk_idx ON stories (unit_id);  -- ON DELETE CASCADE -> units
CREATE INDEX IF NOT EXISTS tree_stage_events_tree_id_fk_idx ON tree_stage_events (tree_id);  -- ON DELETE CASCADE -> trees
CREATE INDEX IF NOT EXISTS unit_progress_unit_id_fk_idx ON unit_progress (unit_id);  -- ON DELETE CASCADE -> units
CREATE INDEX IF NOT EXISTS user_achievements_achievement_id_fk_idx ON user_achievements (achievement_id);  -- ON DELETE CASCADE -> achievements
CREATE INDEX IF NOT EXISTS user_quests_quest_id_fk_idx ON user_quests (quest_id);  -- ON DELETE CASCADE -> quests
CREATE INDEX IF NOT EXISTS user_words_word_id_fk_idx ON user_words (word_id);  -- ON DELETE CASCADE -> words
CREATE INDEX IF NOT EXISTS certificates_journey_enrollment_id_fk_idx ON certificates (journey_enrollment_id);  -- ON DELETE SET NULL -> journey_enrollments
CREATE INDEX IF NOT EXISTS certificates_exam_attempt_id_fk_idx ON certificates (exam_attempt_id);  -- ON DELETE SET NULL -> exam_attempts
CREATE INDEX IF NOT EXISTS entitlements_subscription_id_fk_idx ON entitlements (subscription_id);  -- ON DELETE SET NULL -> subscriptions
CREATE INDEX IF NOT EXISTS exam_attempts_device_id_fk_idx ON exam_attempts (device_id);  -- ON DELETE SET NULL -> devices
CREATE INDEX IF NOT EXISTS exercises_sense_id_fk_idx ON exercises (sense_id);  -- ON DELETE SET NULL -> word_senses
CREATE INDEX IF NOT EXISTS l1_error_patterns_skill_id_fk_idx ON l1_error_patterns (skill_id);  -- ON DELETE SET NULL -> skills
CREATE INDEX IF NOT EXISTS lesson_sessions_lesson_id_fk_idx ON lesson_sessions (lesson_id);  -- ON DELETE SET NULL -> lessons
CREATE INDEX IF NOT EXISTS lesson_sessions_device_id_fk_idx ON lesson_sessions (device_id);  -- ON DELETE SET NULL -> devices
CREATE INDEX IF NOT EXISTS lesson_words_sense_id_fk_idx ON lesson_words (sense_id);  -- ON DELETE SET NULL -> word_senses
CREATE INDEX IF NOT EXISTS mistakes_error_pattern_id_fk_idx ON mistakes (error_pattern_id);  -- ON DELETE SET NULL -> l1_error_patterns
CREATE INDEX IF NOT EXISTS mistakes_word_id_fk_idx ON mistakes (word_id);  -- ON DELETE SET NULL -> words
CREATE INDEX IF NOT EXISTS mistakes_skill_id_fk_idx ON mistakes (skill_id);  -- ON DELETE SET NULL -> skills
CREATE INDEX IF NOT EXISTS notes_folder_id_fk_idx ON notes (folder_id);  -- ON DELETE SET NULL -> note_folders
CREATE INDEX IF NOT EXISTS payments_subscription_id_fk_idx ON payments (subscription_id);  -- ON DELETE SET NULL -> subscriptions
CREATE INDEX IF NOT EXISTS promo_redemptions_payment_id_fk_idx ON promo_redemptions (payment_id);  -- ON DELETE SET NULL -> payments
CREATE INDEX IF NOT EXISTS refresh_tokens_device_id_fk_idx ON refresh_tokens (device_id);  -- ON DELETE SET NULL -> devices
CREATE INDEX IF NOT EXISTS speech_attempts_audio_id_fk_idx ON speech_attempts (audio_id);  -- ON DELETE SET NULL -> media_assets
CREATE INDEX IF NOT EXISTS speech_attempts_prompt_id_fk_idx ON speech_attempts (prompt_id);  -- ON DELETE SET NULL -> prompts
CREATE INDEX IF NOT EXISTS speech_attempts_exercise_id_fk_idx ON speech_attempts (exercise_id);  -- ON DELETE SET NULL -> exercises
CREATE INDEX IF NOT EXISTS story_lines_exercise_id_fk_idx ON story_lines (exercise_id);  -- ON DELETE SET NULL -> exercises
CREATE INDEX IF NOT EXISTS tournaments_topic_pack_id_fk_idx ON tournaments (topic_pack_id);  -- ON DELETE SET NULL -> word_packs
CREATE INDEX IF NOT EXISTS tournaments_topic_unit_id_fk_idx ON tournaments (topic_unit_id);  -- ON DELETE SET NULL -> units
CREATE INDEX IF NOT EXISTS tournaments_parent_tournament_id_fk_idx ON tournaments (parent_tournament_id);  -- ON DELETE SET NULL -> tournaments
CREATE INDEX IF NOT EXISTS tournaments_host_ad_event_id_fk_idx ON tournaments (host_ad_event_id);  -- ON DELETE SET NULL -> ad_events
CREATE INDEX IF NOT EXISTS tree_word_journal_sense_id_fk_idx ON tree_word_journal (sense_id);  -- ON DELETE SET NULL -> word_senses
CREATE INDEX IF NOT EXISTS tree_word_journal_srs_card_id_fk_idx ON tree_word_journal (srs_card_id);  -- ON DELETE SET NULL -> srs_cards
CREATE INDEX IF NOT EXISTS word_capture_requests_word_id_fk_idx ON word_capture_requests (word_id);  -- ON DELETE SET NULL -> words
CREATE INDEX IF NOT EXISTS writing_submissions_prompt_id_fk_idx ON writing_submissions (prompt_id);  -- ON DELETE SET NULL -> prompts
CREATE INDEX IF NOT EXISTS writing_submissions_exam_attempt_id_fk_idx ON writing_submissions (exam_attempt_id);  -- ON DELETE SET NULL -> exam_attempts
CREATE INDEX IF NOT EXISTS writing_submissions_exercise_id_fk_idx ON writing_submissions (exercise_id);  -- ON DELETE SET NULL -> exercises

COMMIT;
