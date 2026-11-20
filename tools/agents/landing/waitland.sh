#!/usr/bin/env bash
# Runs local CI on a PR's worktree, then squash-lands it. Usage: waitland.sh <pr> <worktree>
set -uo pipefail
SP="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(git -C "$SP" rev-parse --show-toplevel)"
n="${1:?pr}"; wt="${2:?worktree}"
bash "$ROOT/tools/ci/local-ci.sh" "$wt" "$n" || exit 1
bash "$SP/land.sh" "$n"
