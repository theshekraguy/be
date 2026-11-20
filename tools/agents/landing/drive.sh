#!/usr/bin/env bash
# For each "PR:worktree:branch": catch up with main, run local CI on the result, squash-land.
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
  bash "$ROOT/tools/ci/local-ci.sh" "$wt" "$n" || { echo "#$n local-ci FAILED"; exit 1; }
  for i in $(seq 1 20); do m=$(gh pr view "$n" --json mergeable -q .mergeable); [ "$m" != "UNKNOWN" ] && break; sleep 3; done
  bash "$SP/land.sh" "$n" || { echo "#$n land FAILED"; exit 1; }
done
echo "ALL DONE"
