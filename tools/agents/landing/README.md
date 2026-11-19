# Landing PRs — the supervisor's merge tooling

How Claude Code lands PRs on `main` when the founder has given standing permission
(`.claude/skills/supervise/SKILL.md` §5). Bash (Git Bash on Windows) and the `gh` CLI.

| Script | Does |
|---|---|
| `land.sh <PR>` | **Squash-merges** one PR with a clean message: subject = PR title + ` (#N)`, body = the bodies of the PR's own commits with any AI attribution line removed (`CLAUDE.md §11`). If that combined body fails commitlint, the newest commit's body is used instead. Refuses unless every check passed, and lints the exact message with the repo's commitlint first. `BODY_FILE=<file>` overrides the body. |
| `catchup.sh <worktree> <branch>` | Merges `origin/main` into a PR branch (a merge, never a force-push), resolves **doc-table** conflicts with `union.py`, sorts `05 §16` AQ rows with `tidy05.py`, typechecks, format-checks and pushes. Stops on any non-doc conflict — resolve those by hand. |
| `waitland.sh <PR>` | Waits for the PR's CI to finish, then `land.sh`. |
| `drive.sh <PR>:<worktree>:<branch> …` | For each in turn: `catchup.sh`, wait for CI, `land.sh`. Stops at the first failure, so nothing lands red. |
| `union.py <file…>` | Resolves conflicts that are only table rows (or `05 §4` endpoint lines): keeps both sides; a row with the same key (first cell) on both sides is one row, this branch's wins. Refuses anything else. |
| `tidy05.py` | Removes a duplicated `/v1/me/progress` endpoint line and sorts AQ13+ rows in `docs/05-ARCHITECTURE.md`. |

## Why squash, and why the one tolerated failure

A squash puts exactly one clean commit on `main`, so a branch whose older commits carry an
AI `Co-authored-by` trailer never brings it into history, and no branch is force-pushed.
That is also why `land.sh` tolerates exactly one failing check — `branch name · commit
messages` — after re-checking the branch name itself and linting the squash message: the
commits that failed it are the ones a squash discards.

## Things that went wrong once (so the scripts handle them)

- `gh pr checks` exits non-zero when any check failed; under `pipefail` that killed the
  script before the tolerance branch ran. The pipeline ends in `|| true`.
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
