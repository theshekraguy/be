# Multi-agent workflow — Claude Code supervises, Cursor Agent (Grok) implements

> **Opt-in since 2026-12-04.** Claude implements tasks itself by default. This Cursor loop runs only
> when the founder types `/supervise cursor` (see `.claude/skills/supervise/SKILL.md`).

```
 you ──► Claude Code (supervisor)                       Cursor Agent CLI (worker, Grok)
          │ picks task from GitHub issues / Notion board
          │ writes .agents/briefs/T-xxx.md
          │ delegate.ps1 ───────────────────────────────►  D:\boro-wt\T-xxx  (own worktree + branch)
          │                                                 reads brief, CLAUDE.md, docs
          │                                                 writes code + tests, runs checks
          │ ◄──────────────────────────── .agent-report.md  (never commits — denied)
          │ reviews every line, RE-RUNS every check
          │ bounces it back (-Feedback) or finishes it
          │ commits, pushes, opens the PR, moves the card
          ▼
        you approve / merge
```

## One-time setup (already done on this laptop unless noted)

| Piece | Where | Status |
|---|---|---|
| Cursor Agent CLI, signed in | `cursor-agent` | ✅ `cursor-agent status` |
| GitHub CLI | `gh` (winget `GitHub.cli`) | ✅ installed — **you must run `gh auth login` once** |
| Notion board | claude.ai Notion connector, used by Claude Code | ✅ no MCP config needed |
| Local Postgres 18 | `D:\boro-dev\pg`, driven by `tools/dev/pg.ps1` | ✅ |
| Worker guard rails | `.cursor/cli.json` (deny-list), `.cursor/rules/delegated-worker.mdc` | ✅ |
| Supervisor playbook | `.claude/skills/supervise/SKILL.md` | ✅ |

**Why there is no MCP server for the delegation itself:** Claude Code drives the worker through the
`cursor-agent` CLI in headless mode (`-p --output-format stream-json`), with a resumable session
per task. That is simpler and more reliable than an MCP bridge, and it keeps the worker's
transcript on disk. MCP is used only where it already exists: Notion, through your claude.ai
connector. The workers get no board or GitHub access on purpose.

## Day to day — what you type in Claude Code

| You say | Claude Code does |
|---|---|
| `/supervise` or "delegate the next ticket" | picks the next unblocked task, briefs a worker, reviews, opens a PR |
| "delegate T-024 to Grok" | that task specifically |
| "use grok-4.7-xhigh for this one" | changes the worker model for that task |
| "status" | open workers, PRs waiting on you, cards that moved |
| "merge #12" | merges after CI is green (merging needs your say-so) |

Claude Code will **stop and ask you** whenever the spec is silent on something a learner would see,
a data shape or an API contract, or a founder decision (CLAUDE.md §12). Workers never get those.

## Running a worker by hand

```powershell
# first run — new worktree D:\boro-wt\T-021 on a new branch from main
powershell -File tools\agents\delegate.ps1 -TaskId T-021 -Branch feat/mobile-onboarding -Brief .agents\briefs\T-021.md

# a review round — resumes the same Cursor session with your feedback file
powershell -File tools\agents\delegate.ps1 -TaskId T-021 -Feedback .agents\briefs\T-021.review-1.md

# watch it think (the raw event stream)
Get-Content .agents\runs\T-021\*.jsonl -Wait
```

Options: `-Model` (default `grok-4.7-high`; `cursor-agent models` lists the rest), `-Base`,
`-TimeoutMinutes` (default 90), `-WorktreeRoot` (default `D:\boro-wt`, or `$env:BORO_WT_ROOT`).

Clean up a finished task: `git worktree remove D:\boro-wt\T-021` then `git branch -d <branch>`.

## Guard rails, and their limits

Verified with a smoke run on 2026-11-17 (Cursor Agent `2026.10.16`, `grok-4.7-low-fast`):

| Layer | What it stops | Verified |
|---|---|---|
| `.cursor/cli.json` shell deny-list | `git commit/push/reset/checkout/…`, `gh`, `pnpm add/remove`, `rm`, `Remove-Item` | ✅ `git commit` and `git push` → "Command blocked by permissions configuration" |
| `.cursor/rules/delegated-worker.mdc` | the worker *chooses* not to touch `CLAUDE.md`, `PLAN.md`, `.cursor/`, `.claude/`, `.github/`, `.env*`, applied migrations | ✅ refused a review that told it to edit `CLAUDE.md` and `.github/` |
| `delegate.ps1` post-run guard (`-GuardOnly` to run alone) | restores any modified protected file or applied migration, deletes created protected files, flags `pnpm-lock.yaml` changes | ✅ restored a planted `CLAUDE.md` and `0001` edit, deleted a planted `.github` file, kept a new migration |
| supervisor review | everything else | — |

**Cursor's `Write(...)` deny rules do not work here**: under `--force` the edit tool wrote
`CLAUDE.md`, `PLAN.md` and `README.md` whatever the pattern (`CLAUDE.md`, `**/CLAUDE.md`,
`./PLAN.md`, an absolute path). That is why the post-run guard exists, and why there are no write
rules in `cli.json` pretending otherwise.

**None of this is a sandbox.** The worker runs with `--force` (no prompts) and can run any command
not on the deny-list, as you, with network access. Do not use it on a machine holding secrets you
would not hand to a contractor.
- Memory: each worker runs `pnpm install` and test suites. **Two at once is the ceiling** here.
- Postgres: `tools/dev/pg.ps1 start | newdb <name> | url <name> | stop | status`. Workers may start
  it and make their own database; only the supervisor stops it.
