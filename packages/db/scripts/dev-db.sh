#!/usr/bin/env bash
# Creates a local development database and applies the schema.
#
# `06 §0` targets PostgreSQL 18 for `uuidv7()` and pgvector for the embedding
# columns. A local box often has neither, so this script applies the two shims the
# doc already prescribes and says so loudly. CI uses `pgvector/pgvector:pg18` and
# needs none of this — see `.github/workflows/ci.yml`.
#
#   packages/db/scripts/dev-db.sh [dbname]
#
# What it does NOT do: hide the difference. `verify --strict` reports the shimmed
# objects, and the vector indexes are never exercised on a shimmed database.
set -euo pipefail

DB="${1:-boro}"
PSQL=(psql -v ON_ERROR_STOP=1 -q)

# `su postgres -c` takes ONE string, so every argument is quoted with %q first —
# the SQL here contains spaces, quotes and `$$`, all of which a bare "$*" mangles.
run_as_superuser() {
  if [ "$(id -un)" = "postgres" ]; then
    "${PSQL[@]}" "$@"
  else
    su postgres -c "$(printf '%q ' "${PSQL[@]}" "$@")"
  fi
}

echo "→ creating database ${DB}"
run_as_superuser -tAc "SELECT 1 FROM pg_database WHERE datname='${DB}'" | grep -q 1 \
  || run_as_superuser -tAc "CREATE DATABASE ${DB}"

echo "→ extensions"
for ext in pgcrypto citext pg_trgm btree_gin unaccent; do
  run_as_superuser -d "${DB}" -tAc "CREATE EXTENSION IF NOT EXISTS ${ext}" >/dev/null
done

if run_as_superuser -d "${DB}" -tAc "SELECT 1 FROM pg_available_extensions WHERE name='vector'" | grep -q 1; then
  run_as_superuser -d "${DB}" -tAc "CREATE EXTENSION IF NOT EXISTS vector" >/dev/null
  echo "  pgvector: present"
else
  echo "  ⚠ pgvector MISSING — applying the 06 §0 shim. Embedding columns become bytea-free"
  echo "    domains and the hnsw indexes are skipped. Semantic search cannot be tested here."
  run_as_superuser -d "${DB}" -tAc "DO \$\$ BEGIN IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname='vector') THEN CREATE DOMAIN vector AS real[]; END IF; END \$\$"
fi

if run_as_superuser -d "${DB}" -tAc "SELECT 1 FROM pg_proc WHERE proname='uuidv7'" | grep -q 1; then
  echo "  uuidv7(): native"
else
  echo "  ⚠ uuidv7() MISSING (built in only from PG 18) — applying the 06 §0 shim."
  echo "    gen_random_uuid() is NOT time-ordered, so index locality and any test that"
  echo "    relies on id ordering (srs_reviews replay) do not reflect production."
  run_as_superuser -d "${DB}" -tAc "CREATE OR REPLACE FUNCTION uuidv7() RETURNS uuid LANGUAGE sql VOLATILE AS 'SELECT gen_random_uuid()'"
fi

echo
echo "Now run, with DATABASE_URL pointing at ${DB}:"
echo "  pnpm --filter @boro/db migrate"
echo "  pnpm --filter @boro/db seed"
