#!/usr/bin/env bash
# Waits for a PR's CI to finish, then squash-lands it.
export PATH="$PATH:/c/Program Files/GitHub CLI"
SP="$(cd "$(dirname "$0")" && pwd)"
cd "${BORO_REPO:-$(git -C "$SP" rev-parse --show-toplevel)}"; n="$1"; sleep 30
for i in $(seq 1 80); do
  out=$(gh pr checks "$n" 2>/dev/null | awk -F'\t' '{print $2}')
  if [ -n "$out" ] && ! echo "$out" | grep -q pending; then break; fi
  sleep 15
done
gh pr checks "$n" | awk -F'\t' '{print "  "$1": "$2}'
for i in $(seq 1 20); do m=$(gh pr view "$n" --json mergeable -q .mergeable); [ "$m" != "UNKNOWN" ] && break; sleep 3; done
bash "$SP/land.sh" "$n"
