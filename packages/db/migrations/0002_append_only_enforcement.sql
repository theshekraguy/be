-- 0002_append_only_enforcement.sql
--
-- Enforces the append-only rule on the ledger tables.
--
-- WHY THIS EXISTS: `06 §0` states that `xp_events`, `gp_events`, `srs_reviews`,
-- `wallet_transactions` and `audit_log` are "INSERT only, no UPDATE/DELETE. Enforced
-- by a trigger + a revoked UPDATE grant." Applying the DDL and checking showed that
-- neither the trigger nor the REVOKE exists anywhere in `06` — an `UPDATE gp_events
-- SET amount = amount - 100` was accepted without error. So the rule CLAUDE.md §5
-- and §7 both rely on, and which invariant I4 rests on, was documentation only.
--
-- This migration implements the behaviour `06 §0` already specifies. It is tracked as
-- DBQ2 in `06 §17`; the open question there is only whether the table list is right,
-- not whether enforcement should exist.
--
-- Scope note: `06 §0` names five tables; CLAUDE.md §5 names six, adding
-- `tree_word_journal`. CLAUDE.md takes precedence (its own §2), and a word's journal
-- entry is exactly the kind of earned thing I4 protects, so all six are covered.
--
-- Design: a trigger, not only a REVOKE. A revoked UPDATE grant does not bind the
-- table owner, and in v0.1 the API connects as the owner of its own database
-- (`20 §5` is one box, one role). The trigger binds everyone except a superuser
-- running with `session_replication_role = replica`, which is what a restore needs.

BEGIN;

CREATE OR REPLACE FUNCTION boro_reject_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  -- A logical restore sets session_replication_role = replica; refusing there would
  -- make the ledgers unrestorable, which defeats the point of keeping them.
  IF current_setting('session_replication_role') = 'replica' THEN
    RETURN COALESCE(NEW, OLD);
  END IF;

  RAISE EXCEPTION
    '% on % is not allowed: this is an append-only ledger (06 §0)', TG_OP, TG_TABLE_NAME
    USING
      ERRCODE = 'restrict_violation',
      HINT    = 'Insert a correcting row and recompute the rollup. Never UPDATE or DELETE a ledger row.';
END;
$$;

COMMENT ON FUNCTION boro_reject_mutation() IS
  'Raises on UPDATE/DELETE. Attached to the append-only ledgers named in 06 §0 and CLAUDE.md §5.';

-- One statement-level trigger per operation per table. Statement-level rather than
-- row-level so a 10,000-row UPDATE fails once, immediately, instead of after the
-- first row is examined.
DO $$
DECLARE
  t text;
  ledgers text[] := ARRAY[
    'xp_events',
    'gp_events',
    'srs_reviews',
    'wallet_transactions',
    'audit_log',
    'tree_word_journal'
  ];
BEGIN
  FOREACH t IN ARRAY ledgers LOOP
    IF to_regclass(t) IS NULL THEN
      RAISE EXCEPTION 'append-only ledger % does not exist; 0001 must apply first', t;
    END IF;

    EXECUTE format('DROP TRIGGER IF EXISTS %I ON %I', t || '_no_update', t);
    EXECUTE format(
      'CREATE TRIGGER %I BEFORE UPDATE ON %I FOR EACH STATEMENT EXECUTE FUNCTION boro_reject_mutation()',
      t || '_no_update', t);

    EXECUTE format('DROP TRIGGER IF EXISTS %I ON %I', t || '_no_delete', t);
    EXECUTE format(
      'CREATE TRIGGER %I BEFORE DELETE ON %I FOR EACH STATEMENT EXECUTE FUNCTION boro_reject_mutation()',
      t || '_no_delete', t);
  END LOOP;
END;
$$;

-- The revoked grant from `06 §0`, for the day the API stops connecting as the owner.
-- Conditional because the role does not exist on a developer machine or in CI.
DO $$
DECLARE
  t text;
  ledgers text[] := ARRAY[
    'xp_events', 'gp_events', 'srs_reviews',
    'wallet_transactions', 'audit_log', 'tree_word_journal'
  ];
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'boro_app') THEN
    FOREACH t IN ARRAY ledgers LOOP
      EXECUTE format('REVOKE UPDATE, DELETE, TRUNCATE ON %I FROM boro_app', t);
    END LOOP;
  END IF;
END;
$$;

COMMIT;
