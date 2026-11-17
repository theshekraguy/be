# Brief — <TASK ID> · <short title>

> Written by the supervisor (Claude Code). You are the implementation worker. Follow
> `CLAUDE.md` and `.cursor/rules/delegated-worker.mdc`. Do not commit. Finish with `.agent-report.md`.

## Goal

<One paragraph: what exists when you are done, and who/what uses it.>

## Read first, in this order

1. `CLAUDE.md`
2. <the task's Read column from docs/22, with section numbers>
3. Precedent — copy the shape of these files (R4):
   - `<path>` — <what to copy from it>
   - `<path>` — <what to copy from it>

## Acceptance criteria

- [ ] <observable, testable statement>
- [ ] <…>

## Decisions already made (do not revisit)

- <e.g. "the endpoint returns AuthResponse from packages/schemas; do not change the schema">

## Out of scope — do NOT do these

- <e.g. "no mobile screen — API only">
- No new dependencies. No refactors of code you were not asked to touch.

## Where things go

| Thing | File |
| ----- | ---- |
| <…>   | <…>  |

## How to verify (run all of these and report each result)

```
pnpm lint
pnpm typecheck
pnpm format:check
pnpm --filter <package> test
# DB work only:
powershell -NoProfile -ExecutionPolicy Bypass -File tools/dev/pg.ps1 start
powershell -NoProfile -ExecutionPolicy Bypass -File tools/dev/pg.ps1 newdb boro_<taskid>
# then set DATABASE_URL to the printed value and re-run the tests
```

## Known traps

- <anything from CLAUDE.md §7 or docs/24 §5–§6 that bites this task>
