#!/usr/bin/env bash
# For each "PR:worktree:branch": catch up with main, run CI on the result, squash-land.
# CI is local-ci.sh by default; BORO_CI=mirror runs mirror-ci.sh (GitHub Actions on the mirror).
# Stops on the first failure so nothing lands on a red or unresolved branch. Sequential on
# purpose: each PR is tested on top of the one landed before it.
set -uo pipefail
export PATH="$PATH:/c/Program Files/GitHub CLI"
SP="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(git -C "$SP" rev-parse --show-toplevel)"
cd "${BORO_REPO:-$ROOT}"
for spec in "$@"; do
  n=${spec%%:*}; rest=${spec#*:}; wt=${rest%%:*}; br=${rest#*:}
  echo "=== #$n ($br)"
  bash "$SP/catchup.sh" "$wt" "$br" || { echo "#$n catch-up FAILED"; exit 1; }
  # GitHub can lag behind the catch-up push; mirror-ci.sh reads the PR's head from GitHub,
  # so without this wait it can test (and mark green) the head from before the push.
  want=$(git -C "$wt" rev-parse HEAD)
  for i in $(seq 1 40); do
    [ "$(gh pr view "$n" --json headRefOid -q .headRefOid)" = "$want" ] && break
    [ "$i" = 40 ] && { echo "#$n: GitHub never showed head $want"; exit 1; }
    sleep 3
  done
  if [ "${BORO_CI:-local}" = mirror ]; then
    bash "$ROOT/tools/ci/mirror-ci.sh" "$n" || { echo "#$n mirror-ci FAILED"; exit 1; }
  else
    bash "$ROOT/tools/ci/local-ci.sh" "$wt" "$n" || { echo "#$n local-ci FAILED"; exit 1; }
  fi
  for i in $(seq 1 20); do m=$(gh pr view "$n" --json mergeable -q .mergeable); [ "$m" != "UNKNOWN" ] && break; sleep 3; done
  bash "$SP/land.sh" "$n" || { echo "#$n land FAILED"; exit 1; }
done
echo "ALL DONE"
