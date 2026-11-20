#!/usr/bin/env bash
# Local CI — the gate that replaces GitHub Actions (founder decision 2026-11-20: Actions
# is out of budget; `24 §5` P63). Runs every job `.github/workflows/*.yml` ran, in a PR's
# worktree, against a fresh database on the local embedded Postgres, then records the
# verdict as a `local-ci` commit status on the exact commit it tested. `land.sh` merges
# only a PR whose head commit carries `local-ci: success`.
#
# Commit statuses are part of the GitHub API, not Actions: they cost nothing.
#
# Usage: local-ci.sh <worktree> [pr-number]
#   With a PR number, the PR title is linted and the status is posted. Without one, the
#   checks run and nothing is posted (a dry run before opening a PR).
#
# Differences from the old Actions jobs, on purpose:
#   - `vector` is shimmed (the local Postgres has no pgvector): `migrate:shimmed`.
#   - Per-commit commitlint is not run: only the squash message reaches main, and
#     `land.sh` lints that exact message before merging.
#   - Tests run with turbo concurrency 2: at full width this laptop times tests out.
set -uo pipefail
export PATH="$PATH:/c/Program Files/GitHub CLI"

wt="${1:?usage: local-ci.sh <worktree> [pr-number]}"
pr="${2:-}"
cd "$wt" || exit 2
root=$(pwd)
log_dir=$(mktemp -d)

if [ -n "$(git status --porcelain --untracked-files=no)" ]; then
  echo "local-ci: $wt has uncommitted changes — commit first, so the verdict names a commit"
  exit 2
fi
sha=$(git rev-parse HEAD)
branch=$(git rev-parse --abbrev-ref HEAD)

post_status() {
  local state="$1" desc="$2"
  [ -z "$pr" ] && return 0
  gh api -X POST "repos/{owner}/{repo}/statuses/$sha" \
    -f state="$state" -f context=local-ci -f description="$desc" >/dev/null \
    || echo "local-ci: could not post the status (the checks themselves ran)"
}

if [ -n "$pr" ]; then
  head=$(gh pr view "$pr" --json headRefOid -q .headRefOid)
  if [ "$head" != "$sha" ]; then
    echo "local-ci: #$pr head is ${head:0:7} but $wt is at ${sha:0:7} — push or pull first"
    exit 2
  fi
  post_status pending "running on $(hostname)"
fi

step() {
  local name="$1"
  shift
  local t0=$SECONDS
  if "$@" >"$log_dir/step.log" 2>&1; then
    printf '  ✓ %-44s %4ss\n' "$name" $((SECONDS - t0))
  else
    printf '  ✗ %-44s %4ss\n' "$name" $((SECONDS - t0))
    tail -40 "$log_dir/step.log"
    post_status failure "$name failed"
    echo "local-ci: FAILED at '$name' on ${sha:0:7} ($branch)"
    exit 1
  fi
}

# A fresh database per branch, so parallel runs and stale rows never mix.
db="boro_ci_$(printf '%s' "$branch" | tr -c 'a-zA-Z0-9' '_' | cut -c1-40)"
export DATABASE_URL="postgres://postgres:postgres@localhost:5433/$db"

pg() { powershell -NoProfile -ExecutionPolicy Bypass -File "$root/tools/dev/pg.ps1" "$@"; }
pg_up() { pg status | grep -qi "server is running" || pg start; }

# Fails if Postgres ACCEPTS an UPDATE on an append-only ledger (I4, `06 §0`).
append_only() {
  (cd packages/db && node --input-type=module -e "
    import postgres from 'postgres';
    const sql = postgres(process.env.DATABASE_URL, { onnotice: () => {} });
    try { await sql.unsafe('UPDATE gp_events SET amount = amount - 100'); console.error('UPDATE on gp_events was accepted'); process.exitCode = 1; }
    catch { console.log('gp_events rejected an UPDATE'); }
    finally { await sql.end(); }")
}

pr_title() { gh pr view "$pr" --json title -q .title | pnpm -s commitlint; }

echo "local-ci: ${sha:0:7} ($branch)${pr:+ for #$pr}"
step "install (frozen lockfile)"           pnpm install --frozen-lockfile --prefer-offline
step "format"                              pnpm -s format:check
step "lint"                                pnpm -s lint
step "typecheck"                           pnpm -s typecheck
step "architecture — ring dependency rule" pnpm --filter @boro/architecture-tests test
step "tokens — contrast gate"              pnpm -s tokens:contrast
step "schema in sync with docs/06"         node tools/extract-schema.mjs --check
step "git hygiene rules' own tests"        node --test tools/git/__tests__/gitHygiene.test.mjs
step "branch name"                         node tools/git/check-branch-name.mjs "$branch"
[ -n "$pr" ] && step "PR title (commitlint)" pr_title
step "postgres up"                         pg_up
step "fresh database + every migration"    pg newdb "$db"
step "migrations are idempotent"           pnpm --filter @boro/db -s migrate:shimmed
step "partitions"                          pnpm -s db:partitions
step "schema matches its documentation"    pnpm -s db:verify
step "append-only ledgers reject UPDATE"   append_only
step "tests + coverage floors"             pnpm -s test:coverage --concurrency=2
step "android bundle · font budget"        pnpm --filter @boro/mobile build

post_status success "all jobs passed on $(hostname)"
echo "local-ci: PASSED ${sha:0:7} ($branch)"
rm -rf "$log_dir"
