#!/usr/bin/env bash
# Brings a PR worktree up to date with origin/main, resolving doc-table add/add
# conflicts by union (union.py refuses anything that is not a table row). Then
# typechecks, format-checks and pushes. Usage: catchup.sh <worktree> <branch>
set -euo pipefail
SP="$(cd "$(dirname "$0")" && pwd)"
wt="$1"; br="$2"
cd "$wt"
git fetch -q origin
if git merge --no-edit origin/main >/dev/null 2>&1; then echo "$br: clean merge"; else
  files=$(git diff --name-only --diff-filter=U)
  echo "$br: conflicts in $files"
  for f in $files; do case "$f" in docs/*) ;; *) echo "non-doc conflict: $f — stop"; exit 2;; esac; done
  python "$SP/union.py" $files
  [ -f docs/05-ARCHITECTURE.md ] && python "$SP/tidy05.py"
  git add $files docs/05-ARCHITECTURE.md
  git commit -q --no-edit
fi
pnpm install --frozen-lockfile --prefer-offline >/dev/null 2>&1
pnpm -s typecheck 2>&1 | grep -E "error TS|Tasks:" | head -3
pnpm -s format:check 2>&1 | tail -1
git push -q origin "$br"
echo "$br pushed: $(git log -1 --format=%h)"
