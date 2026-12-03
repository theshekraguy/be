#!/usr/bin/env bash
# Runs CI on a PR (local by default; BORO_CI=mirror uses mirror-ci.sh), then squash-lands it.
# Usage: waitland.sh <pr> <worktree>
set -uo pipefail
SP="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(git -C "$SP" rev-parse --show-toplevel)"
n="${1:?pr}"; wt="${2:?worktree}"
if [ "${BORO_CI:-local}" = mirror ]; then
  bash "$ROOT/tools/ci/mirror-ci.sh" "$n" || exit 1
else
  bash "$ROOT/tools/ci/local-ci.sh" "$wt" "$n" || exit 1
fi
bash "$SP/land.sh" "$n"
