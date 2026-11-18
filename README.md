# বড় ইলিশ · Boro Eilish

> **ইলিশ করো বড়, ইংলিশ স্কিল গড়ো**

An English-learning app for Bangla speakers. Bangla-first instruction, one
spaced-repetition memory engine behind every feature, an Underwater Forest for
long-horizon retention, and নৌকা বাইচ friend tournaments.

Android-only MVP, solo founder, AI agents as the primary implementers, running on a
~$0–5/month box.

---

## Where things are

| | |
|---|---|
| **`PLAN.md`** | The index, the ten invariants (I1–I10) and the eighteen decisions (D1–D18). Read first. |
| **`CLAUDE.md`** | The enforced contract for anyone writing code here — human or agent. |
| **`docs/01`–`13`** | The full product. |
| **`docs/20`–`23`** | The first shippable slice. **Where they disagree with 01–13, these win for MVP work.** |

## The shape of the code

Dependencies point **inward only**, and this is lint-enforced — see
`tools/architecture/rings.test.ts`, which proves the rule actually fires rather than
assuming it.

```
4 · DELIVERY    apps/api controllers · apps/mobile screens · packages/ui · apps/admin
3 · ADAPTERS    packages/db · api-client · analytics · speech · config
2 · USE CASES   Nest services · the mobile offline mirror
1 · DOMAIN      packages/learning-engine — PURE
0 · CONTRACTS   packages/tokens · packages/schemas
```

`packages/learning-engine` runs **twice** — once on the server, once on the device
while offline — and both runs must produce identical results from identical inputs,
or a learner's XP goes down after a sync. So it contains no I/O, no `Date.now()`, no
`Math.random()`, no framework imports and no database client. Time comes from an
injected `Clock`, randomness from a seed, data from arguments. ESLint enforces each of
those.

## Running it

Requires Node 22 (`.nvmrc`), pnpm 10 and Docker.

```bash
pnpm install
pnpm db:up            # PostgreSQL 18 + pgvector
pnpm db:extensions    # pgcrypto, pg_trgm, vector, btree_gin, citext
pnpm db:migrate       # applies docs/06's own SQL, verbatim
pnpm db:partitions    # this month plus three
pnpm db:verify        # asserts the structural claims docs/06 §0 makes
pnpm --filter @boro/api dev
```

**On Windows**, clone after this repo's `.gitattributes` exists and the working tree is LF
regardless of Git for Windows' `core.autocrlf=true` default. An older clone made with CRLF
breaks `extract-schema --check`, `format:check` and migration checksums — re-clone, or run
`git add --renormalize .` and re-checkout. `pnpm db:up` needs Docker Desktop; without it,
any PostgreSQL 18 reachable through `DATABASE_URL` works, with
`pnpm --filter @boro/db migrate:shimmed` covering a missing pgvector (`06 §0`).

**PostgreSQL 18 is not optional.** `uuidv7()` is built in only from 18 and every
primary key in `docs/06` defaults to it; on 16 or 17 you need `pg_uuidv7` or the shim
in `06 §0`.

## Checks

```bash
pnpm lint             # includes the ring rule and the engine purity rules
pnpm typecheck
pnpm test             # 460+ tests, incl. the property tests docs/11 §8.2 mandates
pnpm test:coverage    # engine 95%, schemas 90%, api 80%, rest 70% — CI-enforced
pnpm tokens:contrast  # docs/04 §3.4 and §3.6
node tools/extract-schema.mjs --check   # migration still matches docs/06
```

## The schema is generated from its documentation

`docs/06-DATABASE.md` is the source of truth, not a description of the code.
`tools/extract-schema.mjs` lifts its 28 SQL blocks verbatim into
`packages/db/migrations/0001_initial.sql`, and `tools/split-schema.mjs` generates the
Drizzle table definitions from the **applied** schema via `drizzle-kit pull`. The SQL
leads and the TypeScript follows, so the two cannot drift. Both tools take `--check`,
and CI runs them.

To change the schema: edit the doc, re-extract, apply, re-pull.

## Open questions

Findings that need a founder decision are tracked in each document's own
**Open questions** table and printed by the tool that found them:

| | |
|---|---|
| `docs/04 §11.1` | **DSQ1–DSQ5** — five contrast and perceptual figures in `§3.4`/`§3.6` that did not hold. All decided 2026-11-17 and applied to the tokens; `pnpm tokens:contrast` tracks 0 known issues. |
| `docs/06 §17` | **DBQ1–DBQ4** — 100 unindexed foreign keys; the append-only enforcement that `§0` claimed but did not have (now fixed); stale object counts; and a missing `learning_steps` column that would silently stop the Forest filling. |
| `docs/07 §15.1` | **AQ1–AQ8** — Bangla tolerance extensions, and four FSRS-6 behaviour differences from the FSRS-5 that D6 names. |

Fixes that are written but deliberately **not applied** sit beside their migration as
`*.sql.proposed`, with the trade-off stated in the file.

## Commits

Conventional Commits, enforced by commitlint on both the commit message and the PR
title (a squash merge takes the title, so both need checking). One concern per PR;
the description states **what**, **why** and **how verified**, and names anything that
could not be verified.
