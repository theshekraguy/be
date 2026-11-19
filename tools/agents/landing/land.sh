#!/usr/bin/env bash
# Squash-merges one PR with a clean message: subject = PR title (#N), body = the body of
# the PR's own feature commits, minus any AI attribution line (CLAUDE.md §11).
# If that combined body fails commitlint, the newest commit's body is used instead.
# BODY_FILE overrides both. Refuses unless every check passed. Deletes the remote
# branch only after GitHub says MERGED.
set -euo pipefail

# Strip AI-attribution lines and trailing blank lines from `git log --format='%b%x1e'`.
land_clean_body() {
  tr '\036' '\n' \
    | grep -v -i -E '^[^[:alpha:]]*(co-authored-by|generated (with|by)|implemented by|assisted-by)' \
    | sed -e :a -e '/^\n*$/{$d;N;ba' -e '}'
}

# Non-merge commit bodies in <range>, newest first. Extra args go to git log (e.g. -1).
land_commit_bodies() {
  local repo="$1" range="$2"
  shift 2
  git -C "$repo" log --no-merges --format='%b%x1e' "$@" "$range" | land_clean_body
}

# The same rule CI applies, against the exact message that would land.
land_message_ok() {
  local repo="$1" title="$2" n="$3" body="$4"
  printf '%s (#%s)\n\n%s\n' "$title" "$n" "$body" | (cd "$repo" && pnpm -s commitlint)
}

# Pick the squash body. Sets LAND_BODY and LAND_BODY_KIND (combined | newest commit).
# Returns 3 when both candidates fail commitlint. Call it directly — a command
# substitution would drop the two result variables.
land_choose_body() {
  local lint_repo="$1" git_repo="$2" range="$3" title="$4" n="$5"
  local combined newest err
  combined=$(land_commit_bodies "$git_repo" "$range")
  err=$(mktemp)
  if land_message_ok "$lint_repo" "$title" "$n" "$combined" >"$err" 2>&1; then
    rm -f "$err"
    LAND_BODY=$combined
    LAND_BODY_KIND=combined
    return 0
  fi
  # A trailer (`WHAT:`) opens commitlint's footer. The next commit's long line is
  # then a footer line and trips footer-max-line-length. The newest body alone does not.
  newest=$(land_commit_bodies "$git_repo" "$range" -1)
  if land_message_ok "$lint_repo" "$title" "$n" "$newest" >"$err" 2>&1; then
    rm -f "$err"
    LAND_BODY=$newest
    LAND_BODY_KIND="newest commit"
    return 0
  fi
  cat "$err" >&2
  rm -f "$err"
  return 3
}

land_main() {
  export PATH="$PATH:/c/Program Files/GitHub CLI"
  local n="$1"
  local repo="${BORO_REPO:-$(git -C "$(dirname "$0")" rev-parse --show-toplevel)}"

  local state
  state=$(gh pr view "$n" --json state -q .state)
  if [ "$state" = "MERGED" ]; then echo "#$n already merged"; exit 0; fi

  local bad
  bad=$(gh pr checks "$n" 2>/dev/null | awk -F'\t' '$2 != "pass" && $2 != "skipping" {print $1": "$2}' || true)
  # A PR whose OLD commits carry an AI trailer fails "branch name · commit messages", but a
  # squash never lands those commits. Tolerate exactly that one check: the branch name is
  # re-checked here and the squash message is linted below with the same rules.
  if [ "$bad" = "branch name · commit messages: fail" ]; then
    local hb
    hb=$(gh pr view "$n" --json headRefName -q .headRefName)
    node "$repo/tools/git/check-branch-name.mjs" "$hb" || { echo "#$n branch name refused"; exit 2; }
    echo "#$n: tolerating the commit-message check (old trailers; the squash message is linted)"
    bad=""
  fi
  if [ -n "$bad" ]; then echo "#$n not green:"; echo "$bad"; exit 2; fi

  local title head base
  title=$(gh pr view "$n" --json title -q .title)
  head=$(gh pr view "$n" --json headRefName -q .headRefName)
  base=$(gh pr view "$n" --json baseRefName -q .baseRefName)
  git -C "$repo" fetch -q origin "$head" "$base"

  # BODY_FILE overrides the derived body, for a PR whose branch still carries commits
  # that already landed by squash (their bodies would otherwise be repeated).
  if [ -n "${BODY_FILE:-}" ]; then
    LAND_BODY=$(cat "$BODY_FILE")
    LAND_BODY_KIND=BODY_FILE
    printf '%s (#%s)\n\n%s\n' "$title" "$n" "$LAND_BODY" | (cd "$repo" && pnpm -s commitlint) \
      || { echo "commitlint refused #$n"; exit 3; }
  else
    land_choose_body "$repo" "$repo" "origin/$base..origin/$head" "$title" "$n" \
      || { echo "commitlint refused #$n"; exit 3; }
  fi

  echo "#$n body: $LAND_BODY_KIND"
  local msgfile
  msgfile=$(mktemp)
  printf '%s\n' "$LAND_BODY" > "$msgfile"
  gh pr merge "$n" --squash --subject "$title (#$n)" --body-file "$msgfile"
  rm -f "$msgfile"
  if [ "$(gh pr view "$n" --json state -q .state)" = "MERGED" ]; then
    echo "#$n MERGED"
  else
    echo "#$n NOT merged"; exit 4
  fi
}

if [ "${BASH_SOURCE[0]}" = "$0" ]; then
  land_main "$@"
fi
