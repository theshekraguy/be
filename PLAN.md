# Boro Eilish (বড় ইলিশ) — Master Plan

> **An English-learning platform for Bangla speakers.** Duolingo-grade engagement, IELTS-grade depth,
> Bangladesh-native payments, and a signature "underwater forest" progression system.

| | |
|---|---|
| **Document version** | 3.2 (supersedes the v1 `PLAN.md` written by a previous agent) |
| **Last updated** | 2026-11-10 |
| **Status** | **MVP scoped. Read `CLAUDE.md`, then execute `docs/22-MVP-TASKS.md`.** |
| **Owner** | Founder (solo/small team), with AI agents as primary implementers |
| **Primary language of product** | Bangla (bn-BD) UI, English (en) target language |

---

## 0. How to use this document set

This plan is deliberately split into focused files so that **an AI coding agent can load only what it needs**
for a given task without blowing its context window. Read `PLAN.md` (this file) first — it is the index,
the decision log, and the glue. Then open only the documents your task touches.

```
CLAUDE.md                        ← the enforced contract for writing code: read this first
PLAN.md                          ← you are here: index, decisions, invariants, reading order
docs/
  01-PRODUCT-SPEC.md             Vision, market, personas, scope, non-goals, success metrics
  02-CURRICULUM.md               CEFR mapping, levels, pathways, journeys, lesson anatomy, IELTS Lab, certificates
  03-FEATURES.md                 Full feature catalogue with acceptance criteria; Underwater Forest spec
  04-DESIGN-SYSTEM.md            Brand, mascot cast, colour/type/space tokens, motion, components, a11y
  05-ARCHITECTURE.md             Tech stack, monorepo, services, API design, offline sync, infra, security
  06-DATABASE.md                 Complete ERD + PostgreSQL DDL + indexes + migration & seed strategy
  07-ALGORITHMS.md               FSRS, placement IRT, XP/streak/GP maths, pronunciation & writing scoring
  08-MONETIZATION.md             Pricing, ads, Bangladesh payment rails, store policies, tax, entitlements
  09-CONTENT-PIPELINE.md         Authoring workflow, admin CMS, QA gates, audio, AI-assist, licensing
  10-ROADMAP.md                  Phases, milestones, team shape, estimates, definition of done
  11-AGENT-WORKFLOW.md           Conventions an AI agent MUST follow; task protocol; prompts; testing
  12-RESOURCES.md                Every researched link, categorised, with licence notes
  13-VOCABULARY-SEED.md          Curated word lists, Bangla mnemonics, BD-error corpus, phoneme drills
  legacy/
    PLAN-v1.md                   The previous agent's plan, archived for reference (superseded)

  ── MVP EXECUTION SET (read these to actually build v0.1) ──
  20-MVP-SCOPE.md                What ships in v0.1, what's deferred, and the hook for each deferral
  21-CONTENT-SOURCING.md         Exact sources + licences + runnable pipeline to fill the database
  22-MVP-TASKS.md                73 ordered, agent-sized tasks with acceptance criteria
  23-GETTING-STARTED.md          Day 1, the agent working rhythm, honest time estimates, the Play gate
  24-PROGRESS.md                 What is built and what verifies it; decisions taken outside these docs
```

> **Building v0.1? Start at [`docs/20-MVP-SCOPE.md`](docs/20-MVP-SCOPE.md), then live in
> [`docs/22-MVP-TASKS.md`](docs/22-MVP-TASKS.md).** Docs 01–13 describe the full product; docs 20–23
> describe the first shippable slice. **Where they disagree, 20–23 win for MVP work.**

### Reading order by task type

| If your task is… | Read |
|---|---|
| **Building the MVP (start here)** | `20` → `22` → `23` |
| **Filling the database with content** | `21` → `13` |
| Understanding the product at all | `PLAN.md` → `01` → `03` |
| Building a screen or component | `04` → `03` (the relevant feature) → `11` |
| Building an API endpoint | `05` → `06` → `11` |
| Writing a migration | `06` → `11` |
| Implementing learning logic | `07` → `02` → `06` |
| Authoring lesson content | `02` → `09` → `13` |
| Payments / subscriptions | `08` → `06` (billing tables) → `05` (webhooks) |
| Planning a sprint | `10` → `01` |

---

## 1. The 60-second summary

**Boro Eilish** teaches English to Bangla speakers through bite-sized, voiced, culturally-grounded lessons.
The mascot is a cute hilsha fish; the metaphor is a river. Learners swim a **Path** (Duolingo-like linear
course), drill in six **Skill Labs** (Grammar, Vocabulary, Listening, Speaking, Reading, Writing), and enrol
in time-boxed **Journeys** ("3 Months to Pro", "IELTS in 90 Days", "Job Interview English in 30 Days").
Everything a learner touches feeds a single spaced-repetition memory engine.

**Ilu**, a cute little hilsha, is the mascot and the learner's avatar — a fixed character, never growing,
so it works as an app icon and a notification glyph. Progression instead rides on a **hilsha rank
insignia**: জাটকা → কিশোর ইলিশ → পূর্ণ ইলিশ → **বড় ইলিশ**, one stage per band, shown wherever level is
shown. Reaching the top rank means literally earning the app's own name as a title.

The signature retention mechanic is the **Underwater Forest**: daily learning grows a real Bangladeshi
wetland tree (Hijol → Koroch → Sundari) from a seed; completed trees join a navigable forest; each tree
stores a **Word Journal** of the vocabulary the learner mastered while it grew. Learners flex forest size on
leaderboards and shareable photo cards. Trees wilt but **never die** — the system is motivating without
being punishing.

The second signature feature is **Nouka Baich (নৌকা বাইচ)** — the traditional Bangladeshi boat race, as a
friend-group tournament. A learner creates a race, shares a 6-character code, friends pile into a lobby, and
everyone races the same 15 items on a topic the host picks — vocabulary, grammar, listening, "spot the
mistake", a BD-life pack, or just Mixed. Highest score wins; a tie goes to the fastest. Then the part that makes it
a learning feature rather than trivia: a report showing what you missed **and what the whole group missed**,
a one-tap practice session built from your own misses, and a free **Return Race** on the items everyone got
wrong. On the free tier, hosting is ad-supported — three races a week ad-free, then a rewarded ad per race —
while **joining is always free and never ad-gated**, because an invitation is the product's best acquisition
channel. Super is unlimited and ad-free.

Revenue: free tier with ads, **Boro Super** subscription (monthly/quarterly/annual, Bangladesh-priced),
and a family plan. Payments via bKash, Nagad, cards and banks through an aggregator, plus store IAP where
policy requires it.

Three level bands — **Beginner / Medium / Advanced** — are visible to the user, backed internally by CEFR
(A1–C1) and a continuous ability estimate. Explicit **upgrade pathways** take a learner from one band to the
next with milestone exams and a verifiable **certificate** at each band boundary.

---

## 2. The ten invariants

These are non-negotiable. Any change requires founder sign-off and an update to this file.

| # | Invariant | Why |
|---|---|---|
| **I1** | **Bangla first, English target.** All instruction, hints, explanations and error messages are available in Bangla. English-only UI is never the default. | The entire market thesis. Competitors fail Bangla speakers by teaching English in English. |
| **I2** | **Offline-capable core loop.** A learner with no connection must be able to finish a downloaded lesson and review SRS cards; results sync later. | Bangladesh data cost and coverage reality. See `05 §8`. |
| **I3** | **One memory engine.** Every exercise outcome anywhere in the product writes to the same SRS card store. No feature keeps a private progress silo. | Prevents the "five disconnected apps in one" failure mode. See `07 §2`. |
| **I4** | **Never punish absence with loss.** Streaks pause, trees wilt, vigour drops — nothing a learner earned is ever deleted or reset to zero. | Loss-aversion mechanics drive uninstalls in low-income markets. See `03 §7.6`. |
| **I5** | **No copied copyrighted content.** Word *lists* and CEFR *levels* may be used as targets under their licences; all definitions, examples, mnemonics, passages and audio are original or provably open-licensed. | Legal survival. See `09 §9` and `09 §4.4`. |
| **I6** | **Human QA gate before publish.** AI may draft content; a human reviewer must approve every item that reaches a learner. | Mnemonics and Bangla glosses fail in culturally embarrassing ways. See `09 §4`. |
| **I7** | **Budget the frame.** 60 fps on a 2 GB RAM Android 10 device. Animation is spring-based and interruptible; heavy effects are opt-in and auto-disabled on low-end devices. | Most of the market is on low-end Android. See `04 §7`. |
| **I8** | **Money is server-truth.** Entitlements are computed server-side from subscription + payment state. Clients never grant themselves premium. | Fraud resistance. See `08 §6`. |
| **I9** | **Certificates must be defensible.** Issued only after proctored-lite, item-banked, time-boxed exams with anti-cheat signals, and verifiable at a public URL. | A certificate nobody trusts is worse than none. See `02 §9`. |
| **I10** | **Privacy by default.** Notes, word journals, mistake ledgers are private. Social features are opt-in. Minors get restricted social surface. | Trust, and app-store compliance. See `05 §10`. |

---

## 3. Decision log (ADR summary)

Full rationale lives in the linked docs. This table is the fast answer to "why is it like this?"

| ID | Decision | Alternatives rejected | Doc |
|---|---|---|---|
| D1 | **pnpm + Turborepo monorepo**, TypeScript end-to-end | Nx (heavier), polyrepo (sync pain) | `05 §2` |
| D2 | **Expo (React Native) SDK 58** for mobile (RN 0.88), New Architecture only | Flutter (no code share with web/admin), bare RN (build pain), native twice (too slow) | `05 §3` |
| D3 | **Next.js** for marketing + learner web; **Vite SPA** for admin | Next for admin (SEO irrelevant, slower DX), Remix | `05 §3` |
| D4 | **NestJS on Fastify**, REST + OpenAPI | tRPC (poor for 3rd-party/mobile cache), GraphQL (overkill, N+1 risk), raw Express (no structure for ~15 domains) | `05 §4` |
| D5 | **PostgreSQL + Drizzle ORM** | Prisma (slower cold start, less SQL control), MongoDB (curriculum is deeply relational) | `05 §5`, `06` |
| D6 | **FSRS-6** via `ts-fsrs@6` (`fsrs().next()`) as the scheduler — *amended 2026-11-17 by the founder; was FSRS-5 (`07 §15.1` AQ7)* | SM-2 (worse retention/effort curve), Duolingo's HLR (needs huge data first) | `07 §2` |
| D7 | **Azure Pronunciation Assessment** for speech scoring, with on-device fallback | Whisper-only (no phoneme scores), building GOP in-house at MVP (too slow) | `07 §6` |
| D8 | **SSLCOMMERZ (or ShurjoPay) as primary aggregator** + direct bKash PGW later | Direct integration with every rail at MVP (5× the work), Stripe (does not serve BD merchants) | `08 §4` |
| D9 | **AWS ap-south-1 (Mumbai)** primary region, Cloudflare R2 + CDN for media | Singapore (farther from Dhaka), EU hosts (latency), BD datacentre (reliability) | `05 §9` |
| D10 | **Three user-facing bands** (Beginner/Medium/Advanced) over **CEFR internals** | Exposing A1–C2 directly (confusing to this market), levels 1–100 only (no transfer value) | `02 §2` |
| D11 | **Underwater Forest** as the long-horizon retention loop, cosmetic-only monetisation | Pay-to-grow (destroys the signal), leaderboard-only (no 90-day horizon) | `03 §7` |
| D12 | **Bangla keyword mnemonics** as a first-class content type, authored not generated-at-runtime | On-the-fly LLM mnemonics (unreliable, embarrassing, uncacheable) | `02 §6`, `13 §4` |
| D13 | **Tournaments are a "lobby-synced, locally-paced race"** — same item set, every player at their own pace | Lockstep real-time (one player's stall freezes the room; fatal on BD networks), pure async (no tension — just a slower Duel) | `03 §8.1` |
| D14 | **HTTP polling** for lobby and live standings (5 s lobby / 2 s race), with ETag 304s | WebSockets (connection state, sticky sessions, reconnect logic, a new failure class), SSE (**React Native has no native `EventSource`** — verified; needs a thin third-party polyfill). D13 makes a 2-second-stale leaderboard imperceptible, which removes the need for real-time transport altogether | `05 §15` |
| D15 | **Tournament hosting is ad-supported on the free tier; joining is free and never ad-gated** | A mandatory ad **on join** (staggers entry into a synchronised lobby, locks out anyone whose ad fails to fill, makes an invitee's first-ever interaction an advertisement, and is the rewarded-ad coercion `08 §3.3` already forbids); metering joins (strangles the acquisition loop); metering nothing (no conversion pressure at the product's highest-intent moment) | `03 TN-18`, `03 TN-23`, `08 §3.4` |
| D17 | **Three separate things, never conflated: Ilu is a fixed mascot · the avatar is identity · a hilsha *rank insignia* carries progression · the Forest carries accumulation** | Making the **mascot** grow (a mascot's whole value is recognisability — it must read at 24 px in a notification tray and be the same creature a novice and a veteran both talk about; a per-user mascot can be none of that). Making the **avatar** grow (identity shouldn't be gated behind achievement, and it multiplied art cost: cosmetics × stages, expression sheets × stages). Progression as a shoal of hilsha (fish move, so the word journal loses a stable address). Trees alone (leaves the app's own name unearned). | `04 §1.2.1–1.2.2`, `03 GM-17/18`, `03 §7` |
| D18 | **The rank tracks `band`, not XP** — 4 silhouette stages for rarity, sub-level pips for frequency | XP-derived rank (grindable, so "বড় ইলিশ" would be a participation trophy), band alone (moves only 4 times — too rare to feel like progress), pips alone (no prestige) | `04 §1.2.2`, `07 §4.7` |
| D16 | **Tournament topics are filters over the existing item pool**, not new content — 10 of them, defaulting to Mixed | A separate trivia/quiz content set (a whole second content workstream for a feature that is supposed to *reuse* the curriculum) | `03 §8.2.1`, `07 §12.1.2` |

---

## 4. Product architecture at a glance

```
                        ┌──────────────────────────────────────┐
                        │        THE LEARNER'S DAY             │
                        └──────────────────────────────────────┘
                                        │
        ┌───────────────┬───────────────┼───────────────┬───────────────┐
        ▼               ▼               ▼               ▼               ▼
  ┌──────────┐   ┌────────────┐  ┌────────────┐  ┌───────────┐  ┌────────────┐
  │ THE PATH │   │ SKILL LABS │  │  JOURNEYS  │  │  REVIEW   │  │ SOCIAL +   │
  │ (ইলিশপথ) │   │  ৬টি ল্যাব  │  │ (যাত্রা)    │  │  (SRS)    │  │ TOURNAMENTS│
  ├──────────┤   ├────────────┤  ├────────────┤  ├───────────┤  ├────────────┤
  │ Units    │   │ Grammar    │  │ 1-month    │  │ Due cards │  │ Leagues    │
  │ Lessons  │   │ Vocabulary │  │ 3-month    │  │ Mistakes  │  │ Friends    │
  │ Stories  │   │ Listening  │  │ IELTS 90d  │  │ Weak      │  │ ⭐নৌকা বাইচ │
  │ Checkpts │   │ Speaking   │  │ Job 30d    │  │  phonemes │  │ Buddy      │
  │          │   │ Reading    │  │ Exam prep  │  │           │  │ Share      │
  │          │   │ Writing    │  │            │  │           │  │  cards     │
  └────┬─────┘   └─────┬──────┘  └─────┬──────┘  └─────┬─────┘  └──────┬─────┘
       │               │               │               │               │
       └───────────────┴───────────────┴───────┬───────┴───────────────┘
                                               ▼
                    ┌────────────────────────────────────────────────┐
                    │   LEARNING ENGINE (shared, server-authoritative)│
                    │  FSRS cards · ability θ per skill · XP · GP     │
                    │  streak · hearts · mistake ledger · phoneme map │
                    └───────────────────┬────────────────────────────┘
                                        ▼
                    ┌────────────────────────────────────────────────┐
                    │        UNDERWATER FOREST (long horizon)        │
                    │  seed → tree → forest · word journal per tree  │
                    └────────────────────────────────────────────────┘
```

**Key insight:** the Path, Labs and Journeys are *three views over one curriculum graph*, not three
curricula. Tournaments are a fourth view over the same graph — a seeded, time-budgeted draw from the
existing item pool — which is why they add a social event without adding a content workstream. A Journey is a curated playlist of existing units/lessons/exams with a schedule attached. A Lab is
a filtered slice of the same lesson pool plus lab-exclusive drill generators. This is what keeps content
cost linear instead of cubic. See `02 §4`.

---

## 5. Scope fence for v1.0

### In scope for v1.0 (public launch)

- Mobile (Android + iOS) via Expo, learner web, admin dashboard
- Beginner + Medium bands fully authored; Advanced partially (first 2 units + Vocabulary/Reading labs)
- All six Skill Labs with at least 2 exercise generators each
- Path with ~8 units × ~6 lessons for Beginner, ~8 × ~6 for Medium
- SRS review, mistake ledger, My Words capture, personal Notebook
- Streaks, hearts, XP, daily goal, daily quests, leagues, achievements
- Underwater Forest (3 tree species, word journal, forest map, share card)
- **Tournaments / Nouka Baich**: Live Race + Open Window, fixed-item and timed formats, **10 topics**
  (vocabulary · grammar · spot-the-mistake · listening · spelling · word pairs · BD life · IELTS words ·
  a specific pack or unit · mixed), lobby with join code and link, post-match learning report, Return Race,
  ad-funded hosting, boat-race share card
- Placement test, milestone exams, Beginner→Medium certificate
- IELTS Lab: Reading + Listening full; Writing Task 1/2 with AI feedback; Speaking Part 1–3 with
  pronunciation scoring
- Free tier with ads + Boro Super subscription; bKash/Nagad/card via aggregator; Play/App Store IAP
- Push + email lifecycle messaging
- Bangla + English UI

### Explicitly NOT in v1.0

| Deferred | Why | Target |
|---|---|---|
| Live human tutoring / classes | Different business, ops-heavy | v3 |
| **Lockstep** real-time multiplayer (everyone on the same question at the same instant) | Infra cost, and one player's stall freezes the room on BD networks. **Note: tournaments ARE in v1** — the `03 §8.1` race model delivers the social event without the real-time infrastructure | v2, if ever |
| Tournament elimination brackets, public matchmaking, crews/teams | Bracket drop-off across days; matchmaking is a moderation surface. Crews are designed into the schema and land in v1.5 (`03 §8.6`) | v1.5–v2 |
| Advanced band fully authored | Content cost; small addressable share at launch | v1.5 |
| Other L1s (Hindi, Urdu, Arabic speakers) | Focus. Architecture supports it (see `05 §6`) | v3 |
| Web-based speaking assessment | Browser mic reliability; mobile-first is fine | v2 |
| Own payment licence / direct bKash settlement | Aggregator is faster to market | v2 |
| User-generated content / community decks | Moderation cost | v2.5 |
| C2 content and certificate | Market too small | v3 |

---

## 6. Success metrics (what "working" looks like)

See `01 §8` for full definitions and instrumentation. Headline targets at month 6 post-launch:

| Metric | Target | Why this number |
|---|---|---|
| D1 retention | ≥ 45% | Below 40% means onboarding/first-lesson is broken |
| D7 retention | ≥ 25% | Duolingo-class apps sit 20–30% |
| D30 retention | ≥ 12% | The forest + journey mechanics should beat generic 8% |
| DAU/MAU | ≥ 0.30 | Daily-habit product, not weekly |
| Median lessons/active day | ≥ 2.5 | One lesson/day means the daily goal is set wrong |
| Lesson completion rate | ≥ 85% | Abandonment above 15% = a difficulty-tuning bug |
| 7-day streak rate (new users) | ≥ 18% | Primary leading indicator of D30 |
| Free→paid conversion | 1.5–3.0% | Realistic for BD pricing power; Duolingo global is ~8% at much higher ARPU |
| Blended ARPU (BDT/month) | ≥ 18 | Ads + subs combined |
| Crash-free sessions | ≥ 99.5% | |
| p95 lesson-submit latency | ≤ 400 ms | From Dhaka, on 4G |
| Certificate exam pass rate | 55–75% | Outside this band the exam is miscalibrated |

---

## 7. Risk register

| Risk | Likelihood | Impact | Mitigation | Owner |
|---|---|---|---|---|
| **Content velocity is the real bottleneck** — engineering finishes, curriculum doesn't | High | Critical | Start content authoring in Phase 0, in parallel with code. Hire/contract a Bangla-English editor before the API is done. AI-draft + human-QA pipeline (`09`). Budget 60% of pre-launch effort to content. | Founder |
| Mnemonics land as cringe or offensive | Medium | High | Style guide (`13 §4.2`), two-reviewer rule, in-app "this mnemonic didn't help" flag with weekly triage | Content lead |
| Store policy blocks external payment, killing margin | Medium | High | Dual rail from day one: IAP for store traffic, web checkout for direct traffic, price differentiated (`08 §5`) | Founder |
| Speech API cost per active user runs away | Medium | High | Hard monthly quota per user tier; cache; on-device pre-filter so only scored attempts hit the API; migrate to self-hosted GOP at scale (`07 §6.4`) | Backend |
| Low-end Android performance kills retention | Medium | High | Perf budget in CI; `lite` render mode; Skia forest rendered at reduced particle count; test matrix includes a 2 GB device (`04 §7`, `11 §8`) | Mobile |
| Offline sync produces data conflicts/duplicate XP | Medium | Medium | Idempotency keys on every mutation, server-authoritative reconciliation, event outbox (`05 §8`) | Backend |
| Cheating devalues certificates | Medium | Medium | Item bank rotation, time boxes, tab/app-switch signals, answer-pattern anomaly scoring, re-sit cooldown (`02 §9.4`) | Backend |
| Tournaments go unused because learners have no friends on the platform yet | Medium | Medium | The loop runs the other way — a tournament invite is how friends *arrive* (`03 TN-3`). Seed it by surfacing "invite a friend to race" at the 7-day streak moment, and keep the OG install page fast. Watch `tournament.created → ≥2 joined`; below 50% the invite flow is broken, not the feature | Founder |
| Founder is the single point of failure for product decisions | High | Medium | This document set *is* the mitigation: decisions are written down so agents don't need to ask | Founder |
| Duolingo ships a serious Bangla→English course | Low | High | Moat is not the course, it's BD-specific error pedagogy + payments + culture + the forest. Keep shipping those. | Founder |

---

## 8. What a new AI agent should do first

1. Read **`CLAUDE.md`** at the repo root — the enforced contract: the dependency rule, the six rules, the
   hard implementation rules, the MVP overrides and the project-specific traps. It is short on purpose.
2. Read this file completely.
3. Read `docs/11-AGENT-WORKFLOW.md` for the long-form rationale behind `CLAUDE.md`, the prompt templates
   and the full testing requirements.
4. Read the doc(s) for your task per the table in §0.
5. Check `docs/10-ROADMAP.md` for the current phase and the definition of done — or, for MVP work,
   `docs/22-MVP-TASKS.md §12`.
6. **Do not invent product behaviour.** If a behaviour is not specified in these docs, add it to the
   "Open questions" section of the relevant doc and ask, rather than guessing.
7. **Do not change an invariant (§2) or a decision (§3)** without an explicit founder instruction. If you
   believe one is wrong, write your argument into §9 of this file and continue with the documented
   behaviour.

---

## 9. Open questions for the founder

These block or shape work. Answers should be written back into this file.

| # | Question | Why it matters | Default if unanswered |
|---|---|---|---|
| Q1 | Launch band priority: Beginner-only launch (faster, bigger market) or Beginner+Medium (stronger story)? | Determines content budget for Phase 2 | Beginner+Medium |
| Q2 | Monthly price point for Boro Super? Proposal in `08 §2`: ৳149/month, ৳349/quarter, ৳1,099/year | Everything in the revenue model | As proposed |
| Q3 | Is there budget for a part-time Bangla-English content editor from month 1? | This is the #1 risk | Assume yes, 1 part-time |
| Q4 | Company entity + bank account status (needed for bKash/SSLCOMMERZ merchant onboarding — takes weeks) | Blocks payments work in Phase 3 | Start onboarding in Phase 0 |
| Q5 | Do we want an "English for Freelancers / Remote Work" Journey in v1? BD has a large freelancer base | Content scope | Yes, as a Journey in v1.5 |
| ~~Q6~~ | ~~Mascot name: proposal is **Ilu (ইলু)**.~~ | | ✅ **Settled: Ilu — a cute little hilsha, fixed, Duo-style.** Hilsha *progression* lives on a separate rank insignia (`04 §1.2.2`): জাটকা → কিশোর ইলিশ → পূর্ণ ইলিশ → বড় ইলিশ |
| Q7 | Appetite for a web-only soft launch before mobile stores? | De-risks store review, gets real data earlier | Yes, 4-week web beta |
| Q8 | Target device floor: Android 10 / 2 GB RAM? Or lower (Android 8 / 1 GB)? | Perf budget and animation scope | Android 10, 2 GB |
| Q9 | Tournaments: **3 ad-free hosted races per rolling 7 days, then a rewarded ad per race (cap +3/week)** — right balance? | Trades acquisition reach against conversion pressure and ad revenue | ✅ **Settled 2026-11-05** as described. Instrument `tournament.host_allowance_used` and tune at 5k MAU |
| ~~Q10~~ | ~~Is **নৌকা বাইচ** the right name?~~ | | ✅ **Settled 2026-11-05: নৌকা বাইচ confirmed by the founder.** |
| ~~Q11~~ | ~~WebSocket or polling for live standings?~~ | | ✅ **Settled 2026-11-05: polling (D14), confirmed by the founder** — "that'd bring more complexity. we want it fun easy engaging." |
| Q13 | **Offline download is Super only (founder, 2026-12-05, `05 §16` AQ32) — does I2 need rewording?** I2 says "a learner with no connection must be able to finish a downloaded lesson and review SRS cards", and its reason is "Bangladesh data cost and coverage reality"; `20` PA-6 keeps offline packs as "a core differentiator in BD". A free learner can no longer download a lesson, so for most learners the "downloaded lesson" half of I2 now applies only to packs downloaded earlier or while Super. Built as decided (R2), nothing in §2–§3 edited. Recorded by the implementing agent, not argued for | I2 is an invariant: if it now means "for the learners entitled to download", it should say so, or the next agent will read the decision as a violation | I2 read as: whatever IS on the device works offline and syncs, for every learner (built: P143); downloading it is Super's |
| Q12 | Which topic becomes the **second default** after Mixed? "Spot the mistake" is the distinctive bet; Vocabulary is the safe expectation | Discoverability of the feature's best content | Launch with Mixed default, measure topic selection and per-topic repeat-rate |

---

## 10. Verification log

What in this plan was actually *checked*, not just asserted. Re-run these before each phase.

| What | How it was verified | Result |
|---|---|---|
| **The entire database schema** (`06`) | All 27 SQL blocks extracted and executed against a real **PostgreSQL 16.15** instance | ✅ **Zero errors.** Created **125 tables** (3 range-partitioned), **306 indexes**, **198 foreign keys**, **82 CHECK constraints**, **20 enum types**, 1 generated column (re-measured by `pnpm db:verify`, `06 §17` DBQ3; unique constraints not re-counted). **Every table has a primary key.** Shims used: `uuidv7()` (PG18-only) and a `vector` domain stand-in for pgvector |
| `uuidv7()` availability | Executed `select uuidv7()` on PG 16.15 | ❌ `ERROR: function uuidv7() does not exist` → **it is PostgreSQL 18+ only.** `06 §0` now documents the `pg_uuidv7` / app-side fallback |
| **All TypeScript code blocks** (34 of them across `02`, `03`, `04`, `07`, `08`, `09`, `11`) | Parsed with esbuild | ✅ **34/34 parse cleanly** |
| All JSON / JSONC blocks (5) | Parsed with Python `json` after comment stripping | ✅ **5/5 valid** |
| **Every recommended npm package** (25) | Queried `registry.npmjs.org` | ✅ All exist. Versions and licences recorded in `12 §13.1`. Two **MPL-2.0** packages flagged (`satori`, `@resvg/resvg-js`) |
| **Expo SDK version** | npm registry + the SDK 58 changelog | ⚠️ **Corrected: the current SDK is 58 (RN 0.88), released 2026-10-15** — not 55 as first drafted. Material consequence: `expo-widgets` now supports **Android**, so the home-screen widget ships on both platforms (`03 RV-8`) |
| Nest / Zod / Vitest majors | npm registry | ⚠️ Corrected to Nest **12**, Zod **4**, Vitest **5** in `05 §1` |
| `ts-fsrs` version | npm registry | ⚠️ At **6.0.0**; `07 §2.1` code is written against the FSRS-5 shape and carries a warning to check the installed API |
| Bangladesh market figures (`01 §2`) | DataReportal *Digital 2026: Bangladesh* — page fetched and read | ✅ Figures quoted directly from the source |
| NGSL size, coverage and licence | newgeneralservicelist.com — page fetched | ✅ 2,809 words, ~92% coverage, **CC BY-SA 4.0** |
| CEFR-J licence terms | openlanguageprofiles/olp-en-cefrj — page fetched | ✅ Free for research **and commercial** use with citation; © Tono Laboratory TUFS. Octanove C1/C2 is CC BY-SA 4.0 |
| Duolingo efficacy claims | blog.duolingo.com research index — page fetched | ✅ Claims in `12 §1` are as the page states |
| 2026 Google Play fee/billing changes | appbot.co summary — page fetched | ⚠️ **Secondary source.** Figures and the **Sept 2027 rest-of-world (incl. BD) rollout date** are as reported. `12 §17` V1 requires verifying against Google's own docs |
| 2026 Apple external-payment rules | neonpay.com summary — page fetched | ⚠️ **Secondary source, and it self-contradicts on Japan.** Key point for us — **external links prohibited in BD, IAP only** — is as reported. `12 §17` V1 requires verifying against Apple's own docs |
| **Tournament constraints behave as designed** | 13 negative/positive tests executed against the live schema | ✅ All pass: `reveal_key` cannot precede `started_at` · a duplicate offline answer replay is rejected · one host per tournament · live race capped at 10 players · open window requires a close time · a `pack` topic requires a pack and a non-pack topic forbids one · an **ad-funded race cannot exist without its SSV-verified `ad_events` row** |
| **DDL executes top-to-bottom in one pass** | Added `tournaments.host_ad_event_id` → `ad_events` as an inline FK and re-ran | ❌ **Caught a real bug**: `ad_events` is defined later in the document, which cascaded into **23 errors** and silently killed the whole `tournaments` table. Fixed by declaring the column without the FK and adding it via `ALTER TABLE` at the `ad_events` site; the ordering rule is now written into `06 §0` so it is not re-broken |
| **React Native realtime transport** (behind D14) | Queried npm for EventSource/SSE options | ⚠️ **RN ships WebSocket but has no native `EventSource`.** SSE needs a third-party polyfill (`react-native-sse@1.2.1`, MIT — low version, thin maintenance). This is why D14 chose polling over SSE |
| Cross-document references | Every `NN-NAME.md` link in every file checked against the filesystem | ✅ **All resolve; no broken links** |
| Contrast ratios in `04 §3.4` | Computed by hand with the WCAG 2.1 relative-luminance formula | ✅ Pairs marked ✅/❌ accordingly. **Not** machine-verified — `04 §3.4` requires a CI check (`pnpm tokens:contrast`) as the real gate |

### Not verified (do these before relying on them)

- Every link in `12` marked **[listed]** (search result, not opened) or **[from memory — verify]**.
  GitHub API access was unavailable in this session, so the GitHub URLs for CMUdict, LanguageTool,
  Source Serif, satori, Skia, Reanimated, FlashList, Drizzle, NestJS, hunspell, MFA and the Open Badges
  spec are **unconfirmed** — the npm packages behind them were confirmed, the repo URLs were not.
- All of `12 §17` (the money-and-legal list): store policy, gateway fees, bKash auto-debit,
  NGSL ShareAlike interpretation, BD VAT, IELTS trademark wording, Azure speech pricing and latency.
- Cost and revenue models in `08 §8` — these are reasoned estimates with stated assumptions, **not
  measured numbers**. Instrument and replace them.
- Every learning constant in `07 §14` — reasoned defaults, not tuned. `07 §15` lists the A/B tests.

---

## 11. Changelog

| Version | Date | Change |
|---|---|---|
| 1.0 | (prior) | Initial plan by previous agent — kept as reference; structure reused, depth replaced |
| 3.2 | 2026-11-10 | **Added `CLAUDE.md` at the repo root** — the enforced agent contract, auto-loaded in every session: the clean-architecture **ring model and dependency rule** (`CLAUDE.md §3`, including a "where does this code go?" table and an explicit **anti-ceremony rule** so "clean architecture" doesn't become forty interface files), the six rules, the hard implementation rules, the **MVP overrides** (what does not exist yet — Redis, the worker, `apps/web`, payments), the trap table and the task protocol. `docs/11` is now its long form; they must agree, and a rule change must touch both in the same PR. Also fixed five stale cross-references found by re-running the reference validator over all 19 files: R2 pointed at `10 §12` (a changelog) instead of `PLAN.md §9`; I5 pointed at `09 §6` (AI usage policy) instead of `09 §9`; `02` pointed at `09 §6` for the licensing checklist; `01` pointed at a non-existent `03 §10.3`; and `03 §10`'s subsections were mis-numbered 9.1–9.3. `PLAN.md §0` said 69 tasks, now 73. **All 19 files now cross-validate with zero suspect references.** |
| 3.1 | 2026-11-09 | **Minimal admin CMS added back into the MVP** (`20 §5.3`, new milestone M1b, tasks T-070–T-074). Founder call, and correctly so: cutting it was right for *authoring* and wrong for *operating* — post-launch content fixes, quality telemetry, learner support, and the ability to hire an editor at all. **5 screens, not 16**; the web word editor supersedes the terminal review tool (old T-014), so the net cost is ~16 h / ~1 calendar week rather than 3–4 weeks. $0 hosting on Cloudflare Pages. Totals: **73 tasks, ~259 h, ~25–29 weeks at 15 h/week.** |
| 3.0 | 2026-11-09 | **Added the MVP execution set (`20`–`23`).** v0.1 is **Android-only, AdMob-only, no payments, no speech scoring, no runtime LLM, no Redis, no separate worker** — one box at $0–4/month. The Underwater Forest ships in full; tournaments, payments, pronunciation, leagues, IELTS and certificates are deferred with explicit hooks. 69 tasks, ~245 hours of founder time, **~6 months at 15 h/week**. Flagged the Google Play 12-tester / 14-day closed-test gate as a schedule trap to start at week 7. |
| 2.5 | 2026-11-06 | **New tagline: ইলিশ করো বড়, ইংলিশ স্কিল গড়ো** (founder-chosen), replacing the old descriptive brand sentence. Double-rhymed and imperative; its mechanics are documented in `04 §1.1.1` with an explicit warning not to "correct" ইংলিশ → ইংরেজি, which would kill the pun. |
| 2.4 | 2026-11-06 | **Corrected D17.** Ilu goes back to being a **fixed, canonical cute hilsha** (Duo model) — a mascot that varies per user can't serve as an app icon, notification glyph or marketing asset, and a growing avatar multiplied art cost through cosmetics × stages. Hilsha progression moves to a **rank insignia** (`04 §1.2.2`, `03 GM-17`): a 16 px-legible silhouette beside the XP total, in `BandRing`, in every leaderboard row, in tournament lobbies, on share cards and certificates. Rank tracks **band**, not XP (D18), with sub-level pips for frequency. Art cost drops from ~18 drawings to **5**. |
| 2.3 | 2026-11-05 | *(superseded by 2.4)* Ilu grows with the band — four maturity stages derived from `band`. The Forest confirmed as the accumulation arc, unchanged. Q6 settled. |
| 2.2 | 2026-11-05 | **Tournament topics** (D16): 10 host-selectable topics as filters over the existing item pool, including ⭐ "spot the mistake" drawn from the BD-English error corpus, plus pack- and unit-scoped races. **Ad-funded hosting** (D15 revised): 3 ad-free hosts/week then a rewarded ad per race, one interstitial after the report, and **no ad in the join path** — ruled out with four recorded reasons. Founder settled Q9, Q10 and the transport question. Schema gains `topic`, `host_funding` and a deferred FK; 13 constraint tests pass. |
| 2.1 | 2026-11-05 | Added **Tournaments / Nouka Baich** (`03 §8`): hybrid race model (D13), polling transport (D14), host-metered monetisation (D15). Absorbed the old Duels feature into one engine. Schema, algorithms, endpoints, design, roadmap and metrics updated; DDL re-validated. |
| 2.0 | 2026-11-04 | Full rewrite, with a verification pass (§10): schema executed against real Postgres, all code blocks parsed, all dependencies resolved, Expo SDK corrected 55→58. Added: verified resource research with licences, complete DDL, algorithm specs, agent workflow protocol, BD-specific pedagogy (phoneme interference + error corpus), monetisation grounded in 2026 store policy, seed vocabulary with authored mnemonics, design tokens, 13-file structure |
