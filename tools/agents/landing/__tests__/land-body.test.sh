#!/usr/bin/env bash
# The combined squash body trips commitlint's footer once a trailer opens it and the
# next commit adds a long line. land_choose_body must keep the newest commit's body.
# No gh, no network: commitlint runs locally against this repo's config.
set -euo pipefail

here=$(cd "$(dirname "$0")" && pwd)
root=$(git -C "$here" rev-parse --show-toplevel)
# shellcheck source=../land.sh
source "$here/../land.sh"

fail() { echo "land-body: $*" >&2; exit 1; }

tmp=$(mktemp -d)
trap 'rm -rf "$tmp"' EXIT

long=$(printf 'OLDER_BODY_MARKER %s' "$(printf 'x%.0s' {1..110})")
[ "${#long}" -gt 100 ] || fail "fixture line is not long enough (${#long})"

git -C "$tmp" init -q -b main
git -C "$tmp" config core.autocrlf false
echo one > "$tmp/f"
git -C "$tmp" add f
git -C "$tmp" -c user.email=land-body@example.com -c user.name='Land Body' \
  commit -q -m "chore(tools): older commit" -m "$long"
echo two >> "$tmp/f"
git -C "$tmp" add f
git -C "$tmp" -c user.email=land-body@example.com -c user.name='Land Body' \
  commit -q -m "chore(tools): newer commit" -m "WHAT: NEWEST_BODY_MARKER"

title="chore(tools): fall back when the squash body trips the footer"
combined=$(land_commit_bodies "$tmp" HEAD)
if land_message_ok "$root" "$title" 8 "$combined" >/dev/null 2>&1; then
  fail "fixture combined body should fail commitlint"
fi

land_choose_body "$root" "$tmp" HEAD "$title" 8 || fail "choose returned $?"
[ "$LAND_BODY_KIND" = "newest commit" ] || fail "kind is '$LAND_BODY_KIND'"

expected=$(land_commit_bodies "$tmp" HEAD -1)
[ "$LAND_BODY" = "$expected" ] || fail "body mismatch: [$LAND_BODY] want [$expected]"
case "$LAND_BODY" in
  *NEWEST_BODY_MARKER*) ;;
  *) fail "newest marker missing" ;;
esac
case "$LAND_BODY" in
  *OLDER_BODY_MARKER*) fail "older body was kept" ;;
esac

echo "land-body: newest commit"
