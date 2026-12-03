#!/usr/bin/env bash
# Mirror CI — runs the real GitHub Actions workflows on a public mirror repository, where
# standard runners are free and unlimited, and records the verdict on the private PR as a
# `mirror-ci` commit status. `land.sh` accepts `mirror-ci: success` or `local-ci: success`
# on the PR's current head (`24 §5` P95). `local-ci.sh` stays the fallback.
#
# Usage: mirror-ci.sh <pr-number>
#   Runs from any checkout of this repo; nothing heavy runs on this machine.
#
# How: pushes the PR's head commit to the mirror under the same branch name, dispatches
# `ci.yml` and `bangla-rendering.yml` there (both have `workflow_dispatch`), waits for both,
# then posts the status on the private repo. The two checks `pr-title.yml` would make on a
# mirror PR — branch name and PR title — run here instead: they are cheap, and the mirror
# has no PR to read a title from. Per-commit commitlint is skipped for the same reason as in
# `local-ci.sh`: only the squash message reaches main, and `land.sh` lints that.
#
# BORO_CI_MIRROR overrides the mirror (owner/name). Everything pushed there is public.
set -uo pipefail
export PATH="$PATH:/c/Program Files/GitHub CLI"

pr="${1:?usage: mirror-ci.sh <pr-number>}"
mirror="${BORO_CI_MIRROR:-theshekraguy/be}"
root=$(git -C "$(dirname "$0")" rev-parse --show-toplevel)
cd "$root" || exit 2

sha=$(gh pr view "$pr" --json headRefOid -q .headRefOid) || exit 2
branch=$(gh pr view "$pr" --json headRefName -q .headRefName) || exit 2
title=$(gh pr view "$pr" --json title -q .title) || exit 2

post_status() {
  local state="$1" desc="$2" url="${3:-}"
  gh api -X POST "repos/{owner}/{repo}/statuses/$sha" \
    -f state="$state" -f context=mirror-ci -f description="$desc" \
    ${url:+-f target_url="$url"} >/dev/null \
    || echo "mirror-ci: could not post the status"
}

fail() {
  post_status failure "$1" "${2:-}"
  echo "mirror-ci: FAILED — $1 (${sha:0:7}, #$pr)"
  exit 1
}

echo "mirror-ci: #$pr ${sha:0:7} ($branch) on $mirror"
post_status pending "running on $mirror"

node tools/git/check-branch-name.mjs "$branch" || fail "branch name"
printf '%s' "$title" | pnpm -s commitlint || fail "PR title (commitlint)"

git fetch -q origin "$sha" || fail "fetch $sha"
# The mirror branch is CI scratch space, so a force-push there rewrites nothing shared.
# main goes too: dispatch reads the workflow files from the mirror's default branch.
git fetch -q origin main
git push -q --force "https://github.com/$mirror.git" \
  "$sha:refs/heads/$branch" "origin/main:refs/heads/main" || fail "push to $mirror"

# Dispatch, then find the run for this commit. A dispatch returns no run id, so poll.
run_id_for() {
  local wf="$1" id=""
  for _ in $(seq 1 30); do
    id=$(gh run list --repo "$mirror" --workflow "$wf" --branch "$branch" \
      --event workflow_dispatch --limit 10 --json databaseId,headSha \
      -q "[.[] | select(.headSha == \"$sha\")][0].databaseId // empty")
    [ -n "$id" ] && break
    sleep 5
  done
  printf '%s' "$id"
}

ids=()
for wf in ci.yml bangla-rendering.yml; do
  gh workflow run "$wf" --repo "$mirror" --ref "$branch" >/dev/null || fail "dispatch $wf"
  id=$(run_id_for "$wf")
  [ -n "$id" ] || fail "no $wf run appeared"
  echo "  $wf → https://github.com/$mirror/actions/runs/$id"
  ids+=("$id")
done

ci_url="https://github.com/$mirror/actions/runs/${ids[0]}"
for id in "${ids[@]}"; do
  url="https://github.com/$mirror/actions/runs/$id"
  if ! gh run watch "$id" --repo "$mirror" --exit-status --interval 30 >/dev/null 2>&1; then
    gh run view "$id" --repo "$mirror" --log-failed 2>/dev/null | tail -60
    fail "a job failed — see the run" "$url"
  fi
done

post_status success "all jobs passed on $mirror" "$ci_url"
echo "mirror-ci: PASSED ${sha:0:7} ($branch)"
