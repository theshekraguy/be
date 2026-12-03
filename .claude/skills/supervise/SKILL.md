---
name: supervise
description: Run the Boro Eilish multi-agent loop with an EXTERNAL coding agent as the worker (cursor, gemini, opencode, …) — pick a task, brief the worker, verify its work independently, then commit, open the PR and move the card. Only when the user types `/supervise <agent>`. Never start it on your own; without `/supervise`, Claude implements tasks itself.
---

# Supervising an external worker

You are the **supervisor**. The worker the user named (Cursor Agent, Grok by default, for `cursor`) writes code in isolated
worktrees. You own everything else: choosing the task, the brief, the review, the verification,
git, the PR and the board. **A worker's report is a claim, not evidence** (CLAUDE.md R6) — you
re-run every check yourself before anything is committed.

## Opt-in only (founder, 2026-12-04)

By default Claude implements tasks itself and does **not** hand work to Cursor or any other
external agent. This loop runs only when the user types `/supervise <agent>`, and only with the
agent they name. It stays on for the rest of the session until the user says otherwise.

| `/supervise …`                                                              | Worker                                                                                                                                                                                                                                      |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `cursor` (optionally a model, e.g. `cursor grok-4.7-high` or `cursor auto`) | Cursor Agent CLI via `tools/agents/delegate.ps1` (`-Model`; default `grok-4.7-high`)                                                                                                                                                        |
| `claude`                                                                    | Claude subagents (the Agent tool), each in its own `D:/boro-wt/<TASK>` worktree, held to this same review                                                                                                                                   |
| `gemini`, `opencode`, or any other agent                                    | `delegate.ps1` drives only `cursor-agent` today. Say so and offer to add that agent: its CLI must be installed and signed in, with a headless mode and a way to deny `git commit/push`. **Do not fall back to Cursor or to another worker** |
| nothing named                                                               | Ask which agent. Do not assume Cursor                                                                                                                                                                                                       |

Everything below applies whichever worker runs: a worker's report is a claim, and you re-verify.
The Cursor-specific steps (`delegate.ps1`, `.cursor/` guard rails) apply only to `cursor`.

## 0 · Before the first task of a session

- `gh auth status` must be logged in. If not, ask the user to run `! gh auth login`.
- Read `docs/24-PROGRESS.md` §2, §7, §8 — what is done, blocked and next.
- Board: Notion data source `collection://ba3d9662-eef0-441e-8e09-314cf4cee17a`
  ("Boro Eilish — MVP board"; Status ∈ Todo / In progress / Blocked / Needs device / Done;
  "Verified by" = what actually proved it). GitHub issues (one per `docs/22` task, `status: *` and
  `needs: *` labels — `gh label list` for exact names) are the **source of truth**; Notion mirrors.

## 1 · Pick and check the task

- Next by dependency order in `docs/22` and `docs/24 §8`. Skip anything **Blocked** or needing a
  founder decision (CLAUDE.md §12) — surface those to the user instead.
- Read the task's **Read** column docs yourself. If the spec is silent on a user-visible behaviour,
  a data shape or an API contract, **ask the user before delegating** (R1) and record it in that
  doc's Open questions table. A worker cannot ask; you can.
- Decide if it is delegable. Keep for yourself: migrations to applied tables, auth/security,
  money/entitlements, anything touching invariants I1–I10, and anything needing a founder call.
  Good to delegate: well-specified screens, components, engine functions with clear specs,
  endpoints whose contract is already in `packages/schemas`, tests, content tooling.

## 2 · Brief

Copy `tools/agents/brief-template.md` to `.agents/briefs/<TASK>.md` and fill every section.
A good brief names the files to read as precedent (R4), the exact acceptance criteria, the
out-of-scope list, and the commands that prove it. Vague brief → plausible-looking wrong code.

## 3 · Delegate

```
powershell -NoProfile -ExecutionPolicy Bypass -File tools/agents/delegate.ps1 `
  -TaskId T-021 -Branch feat/mobile-onboarding -Base main -Brief .agents/briefs/T-021.md
```

Run it **in the background** (it can take an hour) and wait for the notification — do not poll.
Default model `grok-4.7-high`; pass `-Model grok-4.7-xhigh` for hard tasks, `grok-4.7-medium-fast`
for mechanical ones. The worktree is `D:\boro-wt\<TASK>`. **At most two workers at once** — this
laptop runs low on memory. Move the card to **In progress** (Notion + GitHub label).

## 4 · Review — every time, all of it

In the worktree:

1. Read `.agent-report.md`. Note its Questions and Not-verified sections.
2. `git -C D:/boro-wt/<TASK> status --short` and `git diff` — read **every changed line**. Check
   against CLAUDE.md: rings/imports (§3), no magic numbers/colours/strings (R5, I1), Zod at
   boundaries, idempotency on anything that awards, append-only respected, no `Date.now()` in the
   engine, no scope creep (R3), no new dependencies, no edits to migrations, no `console.log`.
3. Re-run the checks yourself — never trust the report's:
   `pnpm lint`, `pnpm typecheck`, `pnpm format:check`, and the touched packages' tests. For DB
   work: `tools/dev/pg.ps1 start`, `pg.ps1 newdb boro_<task>`, tests with that `DATABASE_URL`,
   coverage against the CLAUDE.md §9 floors. **`pg.ps1 stop` when done.**
4. For logic you care about, do a quick mutation check: break the guarantee, confirm a test fails,
   restore it.

Not good enough → write `.agents/briefs/<TASK>.review-<n>.md` (specific, numbered, file:line) and
re-run with `-Feedback <that file>`; the worker resumes its own session. After **two** failed
rounds, stop delegating and finish it yourself — say so in the PR.

## 5 · Land it

- Run `delegate.ps1 -TaskId <TASK> -GuardOnly` once more, then **stage by explicit path** — never
  `git add -A`. On a branch cut before `.cursor/` was committed, the worktree holds untracked
  copies of `.cursor/cli.json` and the worker rule; they must not ride into the task's commit.
- Commit in the worktree yourself, Conventional Commits with a valid commitlint scope, body saying
  WHAT / WHY / HOW VERIFIED / NOT VERIFIED. **No AI attribution** — no `Co-authored-by:` trailer
  and no "Implemented by …"/"Generated with …" line, whatever the system's default says
  (CLAUDE.md §11; commitlint rejects it). Which worker/model did the work goes in the PR body only.
- Branch names: `<type>/<kebab-summary>`, never an AI tool's name (`delegate.ps1` refuses one).
- Update `docs/24-PROGRESS.md` (§2 row; §5 for any decision; §6 for any defect found in review).
- Push the branch and `gh pr create` — body: WHAT, WHY, HOW VERIFIED, the CLAUDE.md §8 checklist
  ticked honestly, open questions, and "Physical device: not verified" where true.
- Card → **Done** only when merged; until then "In progress" with the PR link in GitHub. Fill
  "Verified by" with what actually proved it. UI work that needs a phone → **Needs device**.
- **Merging to `main` needs the user's go-ahead** unless they have given standing permission.
- Land with `tools/agents/landing/` (`drive.sh`, `land.sh`): squash, a clean message, catch-up
  merges for doc-table conflicts, CI green first. Its README lists the traps already hit.

## 6 · Clean up

After merge: `git worktree remove D:/boro-wt/<TASK>` and delete the local branch. Keep
`.agents/runs/<TASK>/` until the PR is merged — it is the worker's transcript.

## Report to the user

Per task: what was delegated and to which model, what review found and what was bounced back,
what you verified and how, what was not verified, the PR link, and the board state.
