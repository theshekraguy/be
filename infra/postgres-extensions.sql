-- Extensions `06 §0` requires. Run once per database, before the first migration.
-- `pnpm db:up` then `pnpm db:migrate` does this in order.
CREATE EXTENSION IF NOT EXISTS pgcrypto;   -- gen_random_bytes for join codes and hashes
CREATE EXTENSION IF NOT EXISTS pg_trgm;    -- fuzzy word and note search
CREATE EXTENSION IF NOT EXISTS vector;     -- pgvector: mnemonic dedupe, similarity
CREATE EXTENSION IF NOT EXISTS btree_gin;
CREATE EXTENSION IF NOT EXISTS citext;     -- case-insensitive email and username
