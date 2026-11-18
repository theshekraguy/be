-- 0010_achievements_v01.sql
--
-- The 20 achievements of v0.1 — `03 GM-10` (approved by the founder, T-039).
--
-- Reference data, not content: the set is a product definition, fixed for the release,
-- and every environment needs the same rows with the same slugs. `criteria` uses the
-- metric names of `ACHIEVEMENT_METRICS` (`packages/learning-engine`, `07 §15` GQ22).
-- Titles and descriptions are NOT stored: `title_key` names an i18n key and the client
-- localises it (I1 — the server never returns prose).
--
-- Pearls: tier 1 = 10, tier 2 = 25, tier 3 = 50, and 0 where `PEARLS` (`07 §9.2`)
-- already pays for the same event (streak milestones, tree stage, tree completed).
--
-- Review note (`06 §15`): INSERT only, idempotent on `slug` (`ON CONFLICT DO NOTHING`),
-- so re-running it changes nothing. Rollback: DELETE FROM achievements WHERE slug IN (…)
-- — only before any learner has unlocked one (`user_achievements` cascades).

BEGIN;

INSERT INTO achievements (slug, category, tier, title_key, criteria, reward_pearls, ordinal) VALUES
  ('first-catch', 'learning', 1, 'achievement.first-catch', '{"metric": "lessons_completed", "threshold": 1}'::jsonb, 10, 1),
  ('net-full', 'learning', 1, 'achievement.net-full', '{"metric": "lessons_completed", "threshold": 10}'::jsonb, 10, 2),
  ('river-runner', 'learning', 2, 'achievement.river-runner', '{"metric": "lessons_completed", "threshold": 50}'::jsonb, 25, 3),
  ('words-100', 'learning', 1, 'achievement.words-100', '{"metric": "words_introduced", "threshold": 100}'::jsonb, 10, 4),
  ('words-500', 'learning', 2, 'achievement.words-500', '{"metric": "words_introduced", "threshold": 500}'::jsonb, 25, 5),
  ('words-1000', 'learning', 3, 'achievement.words-1000', '{"metric": "words_introduced", "threshold": 1000}'::jsonb, 50, 6),
  ('flawless', 'learning', 1, 'achievement.flawless', '{"metric": "perfect_lessons", "threshold": 1}'::jsonb, 10, 7),
  ('sharp-eye', 'learning', 2, 'achievement.sharp-eye', '{"metric": "perfect_lessons", "threshold": 10}'::jsonb, 25, 8),
  ('unit-complete', 'learning', 1, 'achievement.unit-complete', '{"metric": "units_completed", "threshold": 1}'::jsonb, 10, 9),
  ('memory-keeper', 'learning', 2, 'achievement.memory-keeper', '{"metric": "srs_reviews", "threshold": 500}'::jsonb, 25, 10),
  ('streak-7', 'streak', 1, 'achievement.streak-7', '{"metric": "longest_streak", "threshold": 7}'::jsonb, 0, 11),
  ('streak-30', 'streak', 2, 'achievement.streak-30', '{"metric": "longest_streak", "threshold": 30}'::jsonb, 0, 12),
  ('streak-100', 'streak', 3, 'achievement.streak-100', '{"metric": "longest_streak", "threshold": 100}'::jsonb, 0, 13),
  ('goal-getter', 'streak', 1, 'achievement.goal-getter', '{"metric": "goal_days", "threshold": 7}'::jsonb, 10, 14),
  ('first-sprout', 'forest', 1, 'achievement.first-sprout', '{"metric": "journal_words", "threshold": 1}'::jsonb, 10, 15),
  ('growing-tall', 'forest', 2, 'achievement.growing-tall', '{"metric": "max_tree_stage", "threshold": 3}'::jsonb, 0, 16),
  ('first-tree', 'forest', 3, 'achievement.first-tree', '{"metric": "trees_completed", "threshold": 1}'::jsonb, 0, 17),
  ('second-chance', 'exploration', 1, 'achievement.second-chance', '{"metric": "mistake_ledger_exits", "threshold": 10}'::jsonb, 10, 18),
  ('bookworm', 'exploration', 1, 'achievement.bookworm', '{"metric": "reading_passages", "threshold": 5}'::jsonb, 10, 19),
  ('grammar-explorer', 'exploration', 2, 'achievement.grammar-explorer', '{"metric": "grammar_topics", "threshold": 10}'::jsonb, 25, 20)
ON CONFLICT (slug) DO NOTHING;

COMMIT;
