#!/usr/bin/env bash
# Squash-merges one PR with a clean message: subject = PR title (#N), body = the body of
# the PR's own feature commits, minus any AI attribution line (CLAUDE.md §11).
# Refuses unless every check passed. Deletes the remote branch only after GitHub says MERGED.
set -euo pipefail
export PATH="$PATH:/c/Program Files/GitHub CLI"
n="$1"
repo="${BORO_REPO:-$(git -C "$(dirname "$0")" rev-parse --show-toplevel)}"

state=$(gh pr view "$n" --json state -q .state)
if [ "$state" = "MERGED" ]; then echo "#$n already merged"; exit 0; fi

bad=$(gh pr checks "$n" 2>/dev/null | awk -F'\t' '$2 != "pass" && $2 != "skipping" {print $1": "$2}' || true)
# A PR whose OLD commits carry an AI trailer fails "branch name · commit messages", but a
# squash never lands those commits. Tolerate exactly that one check: the branch name is
# re-checked here and the squash message is linted below with the same rules.
if [ "$bad" = "branch name · commit messages: fail" ]; then
  hb=$(gh pr view "$n" --json headRefName -q .headRefName)
  node "$repo/tools/git/check-branch-name.mjs" "$hb" || { echo "#$n branch name refused"; exit 2; }
  echo "#$n: tolerating the commit-message check (old trailers; the squash message is linted)"
  bad=""
fi
if [ -n "$bad" ]; then echo "#$n not green:"; echo "$bad"; exit 2; fi

title=$(gh pr view "$n" --json title -q .title)
head=$(gh pr view "$n" --json headRefName -q .headRefName)
base=$(gh pr view "$n" --json baseRefName -q .baseRefName)
git -C "$repo" fetch -q origin "$head" "$base"

# Feature commits only: skip merges, newest first, then strip subjects and attribution.
body=$(git -C "$repo" log --no-merges --format='%b%x1e' "origin/$base..origin/$head" \
  | tr '\036' '\n' \
  | grep -v -i -E '^[^[:alpha:]]*(co-authored-by|generated (with|by)|implemented by|assisted-by)' \
  | sed -e :a -e '/^\n*$/{$d;N;ba' -e '}')

# BODY_FILE overrides the derived body, for a PR whose branch still carries commits
# that already landed by squash (their bodies would otherwise be repeated).
if [ -n "${BODY_FILE:-}" ]; then body=$(cat "$BODY_FILE"); fi
msgfile=$(mktemp)
printf '%s\n' "$body" > "$msgfile"
# The same rule the CI applies, against the exact message going onto main.
printf '%s (#%s)\n\n%s\n' "$title" "$n" "$body" | (cd "$repo" && pnpm -s commitlint) || { echo "commitlint refused #$n"; exit 3; }

gh pr merge "$n" --squash --subject "$title (#$n)" --body-file "$msgfile"
rm -f "$msgfile"
if [ "$(gh pr view "$n" --json state -q .state)" = "MERGED" ]; then
  echo "#$n MERGED"
else
  echo "#$n NOT merged"; exit 4
fi
