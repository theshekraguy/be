# Landing PRs — the supervisor's merge tooling

How Claude Code lands PRs on `main` when the founder has given standing permission
(`.claude/skills/supervise/SKILL.md` §5). Bash (Git Bash on Windows) and the `gh` CLI.

| Script | Does |
|---|---|
| `land.sh <PR>` | **Squash-merges** one PR with a clean message: subject = PR title + ` (#N)`, body = the bodies of the PR's own commits with any AI attribution line removed (`CLAUDE.md §11`). If that combined body fails commitlint, the newest commit's body is used instead. Refuses unless the PR's head commit carries a `local-ci: success` (`tools/ci/local-ci.sh`) or `mirror-ci: success` (`tools/ci/mirror-ci.sh`) status, and lints the exact message with the repo's commitlint first. `BODY_FILE=<file>` overrides the body. |
| `catchup.sh <worktree> <branch>` | Merges `origin/main` into a PR branch (a merge, never a force-push), resolves **doc-table** conflicts with `union.py`, sorts `05 §16` AQ rows with `tidy05.py`, typechecks, format-checks and pushes. Stops on any non-doc conflict — resolve those by hand. |
| `waitland.sh <PR> <worktree>` | Runs CI (`local-ci.sh` on the worktree; `mirror-ci.sh` with `BORO_CI=mirror`), then `land.sh`. |
| `drive.sh <PR>:<worktree>:<branch> …` | For each in turn: `catchup.sh`, CI (`local-ci.sh`, or `mirror-ci.sh` with `BORO_CI=mirror`), `land.sh`. Stops at the first failure, so nothing lands red. |
| `union.py <file…>` | Resolves conflicts that are only table rows (or `05 §4` endpoint lines): keeps both sides; a row with the same key (first cell) on both sides is one row, this branch's wins. Refuses anything else. |
| `tidy05.py` | Removes a duplicated `/v1/me/progress` endpoint line and sorts AQ13+ rows in `docs/05-ARCHITECTURE.md`. |

## CI runs locally (P63)

GitHub Actions is off: the founder chose a free setup on 2026-11-20 (`24 §5` P63). `tools/ci/local-ci.sh <worktree> [PR]` runs every job the workflows ran (format, lint, typecheck, the ring rule, token contrast, schema sync, git hygiene, branch name and PR title, a fresh database with every migration applied twice, partitions, `db:verify`, the append-only check, all tests with their coverage floors, the Android bundle budget) and posts the verdict as a `local-ci` commit status on the commit it tested. Commit statuses are free API calls, not Actions minutes. A push moves the head, so a pass on an older commit never lets a PR land.

## CI on the public mirror (P95)

`tools/ci/mirror-ci.sh <PR>` pushes the PR's head commit (and `main`) to the public mirror `theshekraguy/be` (`BORO_CI_MIRROR` overrides), dispatches `ci.yml` and `bangla-rendering.yml` there, waits, and posts a `mirror-ci` commit status on the private PR linking the run. Standard runners on a public repo are free and unlimited, so nothing heavy runs on this machine. Branch name and PR title are checked locally first. **Everything pushed to the mirror is public.** `local-ci.sh` remains a valid gate; use it when the mirror is unavailable.

## Why squash

A squash puts exactly one clean commit on `main`, so a branch whose older commits carry an
AI `Co-authored-by` trailer never brings it into history, and no branch is force-pushed.
It is also why local CI does not lint each commit: only the squash message reaches `main`,
and `land.sh` lints exactly that.

## Things that went wrong once (so the scripts handle them)

- A squash subject is `title (#N)`; commitlint's 100-character header limit applies to it.
  Shorten the PR title (`gh pr edit N --title …`) rather than the rule.
- A branch stacked on a PR that has since been squash-merged still carries that PR's
  commits; their bodies would be repeated in the squash message. Use `BODY_FILE`.
- Joining every commit body fails commitlint's `footer-max-line-length` when a
  trailer line (`WHAT:`) has opened the footer and a later commit's line is over
  100 characters (#155, #161, where that showed up under `NOT VERIFIED:`).
  `land.sh` retries with the newest commit's body alone. `BODY_FILE` still overrides.
- After a stacked base lands, `gh pr edit N --base main`, then `catchup.sh`; when the code
  conflicts are the base's own changes (identical content), the branch's side is correct —
  check that `git diff origin/main --stat` is only the PR's own files.
- Delete a remote branch only after `gh pr view N --json state` says `MERGED`.
- GitHub can lag a few seconds behind a push. `mirror-ci.sh` reads the PR's head from
  GitHub, so right after `catchup.sh` pushed it once tested the old head, and `land.sh`
  then refused the new one (#190, 2026-12-03). `drive.sh` now waits until GitHub reports
  the worktree's HEAD before starting CI.
