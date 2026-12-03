# CLAUDE.md — the contract for anyone, human or agent, writing code in this repo

> **Boro Eilish (বড় ইলিশ)** — an English-learning app for Bangla speakers. Bangla-first instruction,
> one spaced-repetition memory engine behind every feature, an Underwater Forest for long-horizon
> retention, and নৌকা বাইচ friend tournaments. Solo founder, AI agents as the primary implementers,
> Android-only MVP on a ~$0–5/month box.
>
> **Tagline: ইলিশ করো বড়, ইংলিশ স্কিল গড়ো** — this is deliberate wordplay on ইলিশ/ইংলিশ.
> Never "correct" ইংলিশ to ইংরেজি. See `04 §1.1.1`.

This file is loaded into every session. It is the **enforced subset** of the plan: the things you must do,
the things you must never do, and where to look for the rest. Rationale, prompt templates and long-form
detail live in `docs/11-AGENT-WORKFLOW.md`. **If you change a rule here, change it in its doc in the same
PR** — two sources of truth that drift are worse than one that is wrong.

---

## 1. Non-negotiables

`PLAN.md §2` holds ten invariants (I1–I10). `PLAN.md §3` holds eighteen decisions (D1–D18). **You may not
change either.** If you think one is wrong, write the argument into `PLAN.md §9`, say so in your
response, and implement the documented behaviour anyway.

The five invariants that most often get violated by accident:

| | |
|---|---|
| **I1 Bangla first** | Every learner-visible string exists in `bn` **and** `en`. The server never returns user-facing prose — it returns a stable `code`; the client localises it. |
| **I2 Offline-capable** | A downloaded lesson and due SRS cards must work with the radio off and sync later. Before you write a mutation, answer: *does this need an outbox entry?* |
| **I3 One memory engine** | Every exercise outcome anywhere — Path, Skill Lab, tournament, exam — writes to the same SRS card store. No feature keeps a private progress silo. |
| **I4 Never punish absence with loss** | Streaks pause, trees wilt (a *visual* property), vigour drops. GP, XP, stages, journal words, certificates and achievements are **never** deleted, reset or decremented. If you are writing `gp = gp - x`, stop. |
| **I8 Money is server-truth** | A client never grants itself an entitlement, a reward, a quota increase or a level. |

---

## 2. Which doc to read

`PLAN.md` first — it is the index, the invariants and the decision log. Then **only** the docs your task
touches; the set is split so you don't have to load all of it.

| Task | Read |
|---|---|
| **Any MVP task** | `20-MVP-SCOPE.md` → `22-MVP-TASKS.md` (your task's row) → `24-PROGRESS.md` → this file |
| A screen or component | `04-DESIGN-SYSTEM.md` → `03-FEATURES.md` (the feature) |
| An API endpoint | `05-ARCHITECTURE.md §4` → `06-DATABASE.md` |
| A migration | `06-DATABASE.md` (incl. `§0` conventions) |
| Learning logic | `07-ALGORITHMS.md` (`§14` = every constant) → `02-CURRICULUM.md` |
| Content work | `21-CONTENT-SOURCING.md` → `13-VOCABULARY-SEED.md` → `09-CONTENT-PIPELINE.md` |
| Tournaments | `03 §8` · `07 §12` · `06 §8.3` · `05 §15` |
| Money / entitlements | `08-MONETIZATION.md §6` |

**Precedence, highest first:**

1. This file and `PLAN.md §2–§3` (invariants and decisions)
2. `docs/20`–`23` — the MVP execution set
3. `docs/01`–`13` — the full product
4. Your own judgement

Docs 01–13 describe the finished product; 20–23 describe the first shippable slice. **Where they disagree,
20–23 win for MVP work.** Anything in 01–13 that 20 defers is not "missing" — it is scheduled.

---

## 3. Clean architecture, as it actually applies here

### 3.1 The dependency rule

Dependencies point **inward only**. A ring may import a lower-numbered ring and never a higher one.

```
  ┌─ 4 · DELIVERY ─────────────────────────────────────────────────┐
  │  Nest controllers · Expo Router screens · packages/ui          │
  │  admin SPA. Knows about HTTP, pixels, navigation. No rules.    │
  │ ┌─ 3 · ADAPTERS ─────────────────────────────────────────────┐ │
  │ │  packages/db (Drizzle) · packages/api-client · outbox      │ │
  │ │  packages/payments · packages/speech · packages/analytics  │ │
  │ │  Talks to the outside world. Replaceable.                  │ │
  │ │ ┌─ 2 · USE CASES ────────────────────────────────────────┐ │ │
  │ │ │  Nest services · the mobile offline mirror.            │ │ │
  │ │ │  Orchestrate: load state → call engine → persist       │ │ │
  │ │ │  events → return a DTO. Transactions and idempotency   │ │ │
  │ │ │  live here. **No product arithmetic.**                 │ │ │
  │ │ │ ┌─ 1 · DOMAIN ───────────────────────────────────────┐ │ │ │
  │ │ │ │  packages/learning-engine — PURE.                  │ │ │ │
  │ │ │ │  FSRS · θ/IRT · XP · streak · GP · forest · rank · │ │ │ │
  │ │ │ │  selection · tournament scoring · entitlements.    │ │ │ │
  │ │ │ │ ┌─ 0 · CONTRACTS ────────────────────────────────┐ │ │ │ │
  │ │ │ │ │  packages/tokens (imports nothing)             │ │ │ │ │
  │ │ │ │ │  packages/schemas (imports only zod)           │ │ │ │ │
  │ │ │ │ └────────────────────────────────────────────────┘ │ │ │ │
  │ │ │ └────────────────────────────────────────────────────┘ │ │ │
  │ │ └────────────────────────────────────────────────────────┘ │ │
  │ └────────────────────────────────────────────────────────────┘ │
  └────────────────────────────────────────────────────────────────┘

  apps/*      may import packages/*
  packages/*  may NEVER import apps/*          ← lint-enforced
```

### 3.2 Why the engine is pure — this is not a style preference

`packages/learning-engine` runs **twice**: once on the server, once on the device while offline. Both must
produce the identical result from the identical inputs, or a learner's XP goes down after a sync. That is
the worst bug this product can ship, and it is an architecture bug, not a code bug.

So, inside the engine: **no I/O, no `Date.now()`, no `Math.random()`, no framework imports, no database
client, no `fetch`.** Need the time? Take a `Clock`. Need randomness? Take a seed. Need data? Take it as an
argument. Return the decision *and* the events to persist; let ring 2 write them.

**The test:** can this function run in Vitest with no database, no network and a fake clock? If it encodes
a product rule and the answer is no, it is in the wrong ring.

### 3.3 Where code goes

| You are writing… | It goes in | Not in |
|---|---|---|
| "How much XP is this worth?" | `learning-engine` | the controller, the component |
| "Is this card due?" | `learning-engine` | a SQL `WHERE` clause you invented |
| "Does this user have Super?" | `learning-engine` (from billing state) | a client-side check |
| "Load the card, score it, save it" | a Nest service (ring 2) | the engine |
| "SELECT … FROM srs_cards" | `packages/db` | a service, a controller |
| "Call SSLCOMMERZ / Azure / Play" | an adapter in `packages/*` | anywhere else — ever |
| A number, threshold or duration | `learning-engine/src/constants.ts` | inline |
| A colour, spacing, radius, spring | `packages/tokens` | inline |
| A request/response shape | `packages/schemas` (Zod → `z.infer`) | a hand-written `interface` |
| A learner-visible string | `packages/i18n`, `bn` + `en` | JSX |

### 3.4 Anti-ceremony rule

Clean architecture here means **the dependency rule and a pure domain**. It does **not** mean a repository
interface for every table, a mapper for every DTO, or a use-case class per endpoint. Drizzle *is* the
repository. A Nest service calling Drizzle directly is correct. Abstract something only when there are two
real implementations (vendors, platforms) or when purity demands it.

If a task's diff is mostly interfaces, you have over-engineered it. R3: one task, one concern.

### 3.5 Contracts you may not break casually

- `packages/schemas` is **the** contract. A change there is a breaking change and bumps the API version.
- Three sources of truth must move together or not at all: an exercise type exists in the **DB CHECK
  constraint**, the **Zod enum**, and `02 §5.2`. Adding one without all three is a defect.
- `06-DATABASE.md` SQL executes **top to bottom in one pass** — that is what makes it machine-verifiable.
  Where a table must reference one defined later, declare the column without the FK and add the constraint
  by `ALTER TABLE` at the later site. **Do not reorder sections to fix a forward reference**, and do not
  silently drop the FK. See `06 §0`.

---

## 4. The six rules

| | |
|---|---|
| **R1** | **Do not invent product behaviour.** Not in `docs/`? Add it to that doc's "Open questions" table and **ask**. Do not implement a plausible-looking alternative. |
| **R2** | **Do not change an invariant or a decision.** Argue in `PLAN.md §9`; implement the documented behaviour. |
| **R3** | **One task, one PR, one concern.** No drive-by refactors. No dependency the task does not require. |
| **R4** | **Match the existing shape.** Read two existing files of the same kind first. Consistency beats your preferred style. |
| **R5** | **Every number comes from `learning-engine/src/constants.ts` or `packages/tokens`.** No magic numbers, hex colours, spacings or durations in features. |
| **R6** | **If you cannot verify it, say so.** Never claim a test passes, a flow works or a figure is current unless you ran it or read the source. Write "unverified" next to anything you could not confirm. |

R6 matters more here than on most projects: there is one developer and no second reviewer. A confident
false claim costs more than an honest gap.

---

## 5. Hard implementation rules

**Correctness**

- **Idempotency is not optional.** Any endpoint that awards XP, GP, pearls, a streak day, an achievement or
  money accepts `Idempotency-Key` and replays stored responses for 48 h. Without it, offline replay
  double-awards. (`05 §4.3`)
- **The server is authoritative.** The client may compute optimistically for the animation; the server
  recomputes and the client reconciles.
- **Append-only tables are append-only.** `xp_events`, `gp_events`, `srs_reviews`, `wallet_transactions`,
  `audit_log`, `tree_word_journal` — **INSERT only.** Wrong value? Insert a correcting row and recompute the
  rollup. These ledgers are how disputes get debugged and how a formula change gets replayed.
- **Always append the review, then derive the card.** Writing `srs_cards` without an `srs_reviews` row makes
  the card unreproducible and breaks offline reconciliation.
- **Never use the device's current timezone to compute a past day.** Use the `tz_offset_minutes` recorded on
  that event. Travel and clock changes corrupt streaks otherwise.

**Interfaces**

- Zod validation at every boundary; DTOs in `packages/schemas`.
- Errors: RFC 9457 `problem+json` with a stable machine `code`. Throw typed `AppError` subclasses, never
  bare strings. No user-facing prose from the server.
- Cursor pagination (`?cursor=&limit=` → `{ data, nextCursor }`). Never offset for a user-facing list.
- Dates ISO 8601 UTC; money integer minor units + currency (`{ amount: 14900, currency: 'BDT' }`) —
  **never floats**. `camelCase` in JSON, `snake_case` in the database; the mapping lives only in Drizzle.
- Register an analytics event in `packages/analytics/src/events.ts` with a Zod schema before emitting it.
  `emit()` will not compile for an unregistered event. Naming: `domain.object_action`.

**Client**

- Reanimated worklets only; spring presets from `packages/tokens/motion.ts`. Animate `transform` and
  `opacity` — **never `width`/`height`**. Every animation interruptible, and respects reduced-motion and
  `lite` mode.
- `FlashList` with `estimatedItemSize` and stable keys for anything that can exceed ~20 items; no closures
  created in render. `expo-image` with a blurhash placeholder and a `recyclingKey`.
- Skeletons matching the final layout, never a spinner on a learning screen.
- Budget the frame: **60 fps on a 2 GB Android 10 device** (I7). Verify on a **physical phone**.

**Code style**

TypeScript strict with `noUncheckedIndexedAccess`; `any` needs a justifying comment. Named exports only
(except Expo Router route files). `async/await`, never `.then()` chains. Functions over classes except Nest
providers and error types. Immutable by default. No `console.log` — use the structured logger. Comments
explain **why**. Delete commented-out code.

File naming: `PascalCase.tsx` components · `useThing.ts` hooks · `camelCase.ts` pure modules ·
`thing.{module,controller,service}.ts` · `packages/db/src/schema/<domain>.ts` · tests in co-located
`__tests__/` · stories co-located.

---

## 6. MVP overrides — what does not exist yet

`20 §5` removes infrastructure that docs 01–13 assume. Do not import, configure or write code against:

| Gone in v0.1 | Use instead |
|---|---|
| Redis / BullMQ / ioredis | in-memory `Map` cache; Postgres queue via `FOR UPDATE SKIP LOCKED`; in-process rate limiting |
| `services/worker` | `node-cron` inside `apps/api` |
| `apps/web` (learner web) | nothing — Android only |
| Server-rendered share cards (satori) | `react-native-view-shot` on device |
| Azure Speech / TTS at runtime, AI gateway, SMS | nothing; Piper TTS at authoring time only |
| Payment providers | Google Play **ads only** at launch; no IAP, no bKash yet |

Consequences to remember: `11 §6.2` says integration tests use Testcontainers with "Postgres + Redis" —
for MVP that is **Postgres only**. Anything the docs route through the worker runs in `node-cron`.

**`apps/admin` does exist** — five screens (`20 §5.3`): word editor, content-quality dashboard, learner
support, content status/publish, audit-log viewer. Its auth is a **separate, simpler path** from the learner
JWT flow: one seeded admin row, Argon2id, httpOnly cookie session. Do not reuse learner auth for it, and do
not build the lesson editor, bulk importer, journey builder, or an analytics rebuild — PostHog already has a
UI.

---

## 7. Traps specific to this project

Every row here is a mistake that has actually been made on this codebase or its plan.

| Don't | Because | Do |
|---|---|---|
| Hardcode `'#00B3A0'` as "the brand colour" | `teal.500` is 2.9:1 — fails contrast for text | `semantic['brand/fill']`; tokens encode which step is text-safe |
| White text on gold | 1.8:1, illegible | Dark text on gold, always (`04 §3.4`) |
| Award XP in a controller | Not idempotent; offline replay doubles it | Engine + ledger + idempotency key |
| Call `Date.now()` in the engine | Destroys determinism and testability | Inject a `Clock` |
| `UPDATE gp_events` to fix a value | Append-only | Insert a correcting event, recompute |
| Decrement GP for inactivity | I4 | Reduce `vigour` only |
| Generate a mnemonic at runtime with an LLM | Unreliable, uncacheable, unreviewable, culturally risky | Authored content only (D12) |
| Put the Bangla gloss in `words.gloss_bn` | Breaks multi-L1 (`05 §6`) | The `translations` table |
| Serve a tournament `reveal_key` before `started_at` | A player can pre-study; the race is void | Gate the endpoint *and* trust the DB CHECK (`06 §8.3`, `05 §15.6`) |
| Rank a tournament from the cache | The board is cosmetic and may be stale | Settle from `tournament_answers` in Postgres (`07 §12.4`) |
| Grade a tournament miss as FSRS `AGAIN` | One stressful race collapses the whole schedule into relearning | `HARD` + Mistake Ledger; `AGAIN` only on a calm re-miss (`07 §12.5`) |
| Use client wall-clock for `elapsedMs` | Trivially manipulated, and the tie-break depends on it | Monotonic clock, server-capped (`07 §12.6`) |
| Meter tournament **joins** | Kills the acquisition loop the feature exists to create | Meter hosting only (D15) |
| Add a WebSocket for live standings | A new failure class for a board where 2 s of staleness is imperceptible | Polling + ETag (D14, `05 §15`) |
| Block progress when speech scoring fails | Punishes the learner for our outage | Store `unscored`, retry, never cost a heart |
| Show all 12 pathway requirements | Reads as impossible | The 2 nearest unmet (`07 §11`) |
| Trust a payment redirect URL | Trivially spoofable | Webhook + reconciliation only (`08 §4.4`) |
| Quote a store commission from memory | 2026 rules changed and differ by storefront | Read Google's/Apple's current docs (`08 §5`) |
| Assume `uuidv7()` exists | Built in **only from PostgreSQL 18** — verified absent in 16 | PG 18, or the `pg_uuidv7` extension / app-side shim (`06 §0`) |

---

## 8. How to run a task

1. Read `PLAN.md`, `20-MVP-SCOPE.md`, and your task's **Read** column in `22-MVP-TASKS.md`.
2. `rg -n "<the thing>" packages apps` — find prior art.
3. Read two existing files of the same kind (R4).
4. **State the acceptance criteria back in one or two sentences before coding.** If they are ambiguous,
   that is R1: ask.
5. Build it. Test it. Verify it — on a physical Android phone if it is user-facing.
6. Report what you changed, why, and **how you verified it**, naming anything you could not verify.

**When the spec is silent**

| Situation | Action |
|---|---|
| Small and reversible (an icon, a log message, a variable name) | Decide, follow the nearest precedent, move on |
| A user-visible behaviour (error copy, what a tap does) | **Ask.** Implement the most conservative option meanwhile, marked `// TODO(spec): …` |
| A data shape or API contract | **Ask.** Expensive to change later. |
| A product trade-off (what to paywall, how punishing a mechanic is) | **Ask.** Founder decision. |

**Definition of done** (`22 §12`) — every task:

- [ ] Matches the written acceptance criteria, not your interpretation of them
- [ ] TS strict; no unjustified `any`; Zod at every boundary; DTOs in `packages/schemas`
- [ ] No hardcoded strings (`bn` + `en` in `packages/i18n`), colours, spacings or durations
- [ ] Idempotency key handled if it awards XP, GP, pearls, a streak day or an achievement
- [ ] Append-only respected; nothing a learner earned can decrease
- [ ] Both themes; reduced-motion and `lite` paths work
- [ ] Bangla renders correctly with the **bn line-height tokens**
- [ ] Offline path considered — does this mutation need an outbox entry?
- [ ] Tests: unit for logic, integration for endpoints, story for UI, **property tests for the engine**
- [ ] Analytics event registered and emitted
- [ ] Verified on a **physical Android phone**, not only an emulator

---

## 9. Testing

Coverage floors are CI-enforced: **`learning-engine` 95%**, `schemas` / `content-kit` 90%, `apps/api` 80%
plus an integration test for every endpoint, `packages/ui` a story and a behaviour test per component,
everything else 70%.

**Property tests (fast-check) are required**, not optional, for the invariants listed in `11 §8.2` — GP never
negative and `sum(gp_events) === tree.gp`; XP idempotent under replay; a timezone change can neither mint nor
destroy a streak day; replaying a review log in `(clientTs, id)` order reproduces the same card state; a `GOOD`
rating never shortens an interval; θ stays in range and never moves more than `maxSessionDelta` in a session;
wilt never touches GP, stage or journal; a word appears in at most one tree journal; a tournament draw is
reproducible from `(seed, thetaBasis)` and identical for every player; the tournament rank comparator is a
total order. These are the properties that example-based tests miss and that users notice.

The **Bangla conjunct golden-image test** (`11 §8.3`) is a release blocker. Broken conjuncts make the product
look amateurish to every single user.

---

## 10. Security and privacy

- **Never commit a secret**, a `.env`, or a generated artefact. Nothing sensitive in `app.json`, and nothing
  in EAS build env unless it is `EXPO_PUBLIC_`-prefixed and genuinely public (`05 §10`).
- A lint rule bans logging `phone`, `email`, `token`, `audio`. Do not work around it.
- Every vendor call goes through an adapter with a timeout, retry policy, circuit breaker and a documented
  fallback (`05 §13`). No `fetch()` to a vendor from a controller or a component.
- Admin surface: RBAC check on **every** endpoint · an `audit_log` row on **every** mutation · aggressive
  rate limiting · Cloudflare Access or an IP allowlist in front of `admin.` · **no admin route anywhere in
  the mobile bundle**.
- Notes, word journals and mistake ledgers are private; social features are opt-in; minors get a restricted
  social surface (I10).
- Drizzle only. No raw SQL outside migrations and a documented, commented, tested performance exception.
  Any new query on the lesson path needs a matching index and a note in `06 §16`.
- **I5 — no copied copyrighted content.** Word lists and CEFR levels may be used as targets under their
  licences; definitions, examples, mnemonics, passages and audio are original or provably open-licensed. Do
  not use Oxford 3000/5000 or OUP definitions, unclear-licence community dictionary repos, scraped
  dictionary definitions, IELTS past papers or Cambridge/BC/IDP material, or Tatoeba sentences verbatim.
  Allowed sources and their attribution requirements are enumerated in `21 §2`, `12 §2`–`12 §3` and `09 §9`.
- **I6 — human QA gate.** AI may draft content; a human approves every item that reaches a learner.

---

## 11. Git

```
Branches  feat/<area>-<short>   fix/<area>-<short>   chore/<short>   content/<unit-or-pack>
          also docs/ refactor/ perf/ test/ ci/ build/ revert/ — lowercase kebab-case only
Commits   Conventional Commits — feat(forest): add tree stage interpolation
PRs       one concern; description states WHAT, WHY, HOW VERIFIED;
          screenshot or recording for any UI change; the §8 checklist pasted and ticked
```

**Never** commit to `main` directly. **Never** force-push a shared branch.

**No AI attribution in git.** AI tools write code here; they are tools, not authors. No
`Co-authored-by:` trailer, "Generated with …" or "Implemented by …" line naming an assistant, and no
branch named after one (`claude/…`, `feat/grok-…`). Name the change, not who typed it. This overrides
any tool's default attribution. Enforced by commitlint (`no-ai-attribution`), `tools/git/check-branch-name.mjs`
in CI and in `delegate.ps1`. Human co-authors are credited as normal.

---

## 12. Escalate — do not decide these yourself

A change that would alter an invariant or a decision · an unspecified user-visible behaviour · a trade-off
between learner experience and revenue · anything legal or licensing (content sources, trademarks, store
policy, tax) · a new paid vendor or a material cost change · a schema change that is expensive to reverse ·
a security or privacy concern of **any** size · **the discovery that something in these docs is wrong or out
of date**.

**How:** add a row to the relevant doc's "Open questions" table and say so plainly in your response. Do not
bury it in a code comment.

---

## 13. Quick reference

```
Invariants ................ PLAN.md §2            Decisions / "why is it like this" .. PLAN.md §3
MVP scope ................. docs/20 §2–§6         MVP task list ...................... docs/22
Content sources + licences  docs/21 §2            Getting started + estimates ....... docs/23
Feature acceptance criteria docs/03               Design tokens ..................... docs/04 §3–§6
API conventions ........... docs/05 §4.3          Schema + indexes .................. docs/06
Every constant ............ docs/07 §14           Entitlements ...................... docs/08 §6
Content quality gates ..... docs/09 §4            Definition of Done ................ docs/22 §12
Agent conventions, in full  docs/11               Mnemonic style guide .............. docs/13 §4.2
What is built, and verified  docs/24              Decisions not in the docs .......... docs/24 §5
Asset prompts + free tools . docs/25
```
