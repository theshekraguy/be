# 10 — Roadmap, Phases & Definition of Done

← back to [`PLAN.md`](../PLAN.md)

**Assumed team:** 1 founder (product + content lead, part-time code review) + AI agents as primary
implementers + 1 part-time Bangla–English editor from Phase 1 + 1 part-time illustrator from Phase 2.

Durations are **calendar weeks at this team shape**, assuming agents do the bulk of implementation and the
founder reviews. A funded 4-engineer team would compress this roughly 2×.

---

## 1. Phase overview

| Phase | Name | Weeks | Exit criterion |
|---|---|---|---|
| **0** | Foundations | 2–3 | A lesson renders from the database on a phone, in CI, with tokens |
| **1** | The Loop + CMS | 5–7 | The editor can author a unit; a learner can study it offline and keep a streak |
| **2** | Content Engine + Forest | 5–7 | Beginner band authored; the Forest works end to end |
| **3** | Assessment + Money | 5–6 | Placement, exams, certificates, bKash/Nagad checkout, Super live |
| **4** | Depth: Labs, IELTS, Social, Tournaments | 8–10 | All six Labs, IELTS Lab, leagues, sharing, নৌকা বাইচ end-to-end |
| **5** | Beta → Launch | 4–6 | Web beta, store submissions, launch |
| **6** | Post-launch: Medium band, v1.5 | ongoing | Medium band complete, v1.5 features |

**Total to public launch: ~29–39 weeks (≈ 7–9 months).** Be suspicious of any plan that says 3 months.

---

## 2. Phase 0 — Foundations (2–3 weeks)

**Goal:** the scaffolding, so every later task is "fill in the shape" rather than "invent the shape".

| # | Deliverable | Done when |
|---|---|---|
| 0.1 | Monorepo (pnpm + Turborepo), TS strict, ESLint, Prettier, commitlint | `pnpm lint typecheck test build` passes from a clean clone |
| 0.2 | `packages/tokens` with colours, type, space, radii, motion + exporters (CSS vars / RN / Tailwind preset / Figma JSON) | `pnpm tokens:build` emits all four; `pnpm tokens:contrast` passes |
| 0.3 | `packages/schemas` — Zod for exercise types, lesson payload, core DTOs | A sample lesson JSON validates; an invalid one fails with a readable error |
| 0.4 | `packages/db` — Drizzle schema for §2–§4 of `06`, first migration, local Docker Postgres | `pnpm db:migrate && pnpm db:seed:reference` works |
| 0.5 | `apps/api` — NestJS + Fastify skeleton, health, OpenAPI, error envelope, request tracing | `GET /v1/health` returns 200; `/v1/docs` serves the spec |
| 0.6 | `apps/mobile` — Expo SDK 55+, Expo Router, fonts bundled (incl. full Bangla), theme provider | Runs on a physical Android; Bangla conjuncts render correctly |
| 0.7 | `packages/ui` — `Text`, `Box`, `Button`, `Card`, `Pressable`, Storybook | Stories render in both themes on web and native |
| 0.8 | **One exercise end to end**: `mcq_text` from the DB → API → mobile screen | A seeded exercise is answerable on a phone |
| 0.9 | CI: lint, typecheck, test, build, migration dry-run, contrast check | Green on a PR |
| 0.10 | Sentry + PostHog wired, `packages/analytics` with a typed `emit()` | One event visible in PostHog from the device |
| **0.11** | **Company + merchant onboarding started** (`PLAN.md` Q4) | Application submitted to SSLCOMMERZ/bKash — **this takes weeks, start now** |
| 0.12 | `docs/` committed; `CLAUDE.md` / agent instructions pointing at `11-AGENT-WORKFLOW.md` | An agent given a task reads the right doc without being told |

**Phase 0 anti-goals:** no feature work, no content authoring beyond fixtures, no design polish.

---

## 3. Phase 1 — The Loop + CMS (5–7 weeks)

**Goal:** the daily loop works, and a human can author content without an engineer. Both halves matter;
shipping the loop without the CMS is the classic trap (`03 §15`).

### 3.1 Learner loop

| # | Deliverable | Done when |
|---|---|---|
| 1.1 | Auth: phone OTP + email + Google/Apple + guest, token rotation | All five paths work; refresh reuse revokes the family |
| 1.2 | Guest → account merge | Local progress survives signup with no duplication |
| 1.3 | Onboarding: goal, daily goal, notification ask at the right moment | First exercise within 3 taps of cold install |
| 1.4 | Lesson player with 10 of the 30 exercise types (`mcq_*`, `match_pairs`, `tap_build`, `type_translate_en`, `fill_blank`, `dictation`, `word_form`) | All 10 playable, scored, with Bangla hints |
| 1.5 | `packages/learning-engine`: FSRS wrapper, rating derivation, XP, streak, hearts | ≥ 95% coverage; property tests for streak timezone invariance |
| 1.6 | SRS review queue + interleaving into lessons | Due cards appear inside lessons at the configured ratio |
| 1.7 | Home screen: streak, goal ring, continue card, due count | Matches `04` tokens and motion presets |
| 1.8 | **Offline**: lesson packs, SQLite store, outbox sync, idempotency | Airplane-mode lesson completes and syncs with correct (not doubled) XP |
| 1.9 | "বুঝিয়ে দাও" explanation sheets (tier 1 + tier 2) | Appears on first error per skill per session |
| 1.10 | Mistake Ledger | Wrong answers collected, grouped, retried, and exit after 2 correct |
| 1.11 | Notebook (খাতা) with offline-first + FTS | Create/edit/search offline; LWW conflict keeps a revision |
| 1.12 | Push notifications: daily reminder + streak-at-risk, with caps and preferences | Caps enforced centrally; quiet hours honoured |

### 3.2 Admin CMS (equal priority)

| # | Deliverable | Done when |
|---|---|---|
| 1.13 | `apps/admin` shell + RBAC + audit log | Roles gate routes; every mutation is audited |
| 1.14 | Curriculum tree (units/lessons CRUD, reorder, status) | A new unit can be created and ordered |
| 1.15 | **Lesson editor with live `ExerciseShell` preview** | An editor assembles a 15-item lesson and previews it as a learner |
| 1.16 | **Word editor, keyboard-driven** | A reviewer processes a word in ≤ 45 s |
| 1.17 | Bulk word importer (NGSL + CEFR-J spine) | 500 words imported with provenance recorded |
| 1.18 | TTS generation + audio manager, with dedupe | Audio generated for 100 words and 200 examples; no duplicate spend |
| 1.19 | Exercise generators (8 types) + spot-check flow | 10 approved words produce 60+ valid exercises |
| 1.20 | Review queue | AI drafts land there and can be approved/edited/rejected |
| 1.21 | `tools/content-lint` in CI | A lesson missing audio or a CEFR tag fails the build |

**Phase 1 exit:** the founder authors Unit 1 entirely in the CMS, and a learner on a real phone completes it
offline, keeps a 2-day streak, and reviews the words the next day.

---

## 4. Phase 2 — Content Engine + Forest (5–7 weeks)

**Goal:** content production reaches cruising speed, and the long-horizon retention mechanic lands.

| # | Deliverable | Done when |
|---|---|---|
| 2.1 | Remaining exercise types (to 24 of 30; speaking/writing come in Phase 4) | Each has a component, a generator or authoring path, and tests |
| 2.2 | Stories: editor, player, voiced, inline questions | 4 stories playable |
| 2.3 | Reading passages + `read_passage_q` + tap-to-gloss | Tap-to-gloss adds to My Words and creates an SRS card |
| 2.4 | Listening tracks + `listen_track_q` + speed control | Multi-accent tracks playable at 0.75/1/1.25× |
| 2.5 | **My Words** — all capture routes except share-sheet/camera | Typed/pasted/tap-gloss capture works with enrichment |
| 2.6 | Word packs browser (frequency / function / BD-context / exam) | 20 packs browsable and studiable |
| 2.7 | Mnemonic workbench + votes + quality job | 500 mnemonics authored and reviewed |
| 2.8 | **⭐ The Underwater Forest**: GP ledger, tree model, stages, wilt, Skia scene, forest map | A tree visibly grows after each session on a 2 GB device at 60 fps |
| **2.8a** | **⭐ Hilsha rank insignia**: 4 silhouettes + pip treatment + `RankInsignia` at three sizes | Legible at 16 px in a leaderboard row; derived from band with no stored column; visually unmistakable from both the Ilu avatar and the rickshaw-art achievement badges |
| 2.9 | **⭐ Tree Word Journal** | A matured word appears as a leaf on the active tree; journal browsable and filterable |
| 2.10 | Pearls, daily quests, achievements (first 20) | Quests drawn daily; chest claim works |
| 2.11 | Share cards (streak + forest), OG pages, short links | A forest card renders the learner's real forest and shares to Facebook |
| 2.12 | `lite` mode auto-detection + perf gate in CI | Floor-device TTI and frame-drop budgets enforced |
| 2.13 | **Beginner band content: 8 units (A1) complete** | 8 units × 6 lessons live, lint-clean, previewed |
| 2.14 | Weekly report email + in-app report | Real numbers, Bangla copy, share card |

**Phase 2 exit:** a learner can study A1 for four weeks, grow a tree to Sapling, browse the words it holds,
and share it.

---

## 5. Phase 3 — Assessment + Money (5–6 weeks)

**Goal:** the product can measure learning and take payment. These ship together because the certificate is
the main conversion argument.

| # | Deliverable | Done when |
|---|---|---|
| 3.1 | IRT engine: θ update, calibration job, placement selector | Property tests; θ never moves > 0.35/session |
| 3.2 | **Adaptive placement test** | 20 items, 9 minutes, places into a sensible band; capped at Medium 3 |
| 3.3 | Unit checkpoints + repair sets | Fail offers a 3-lesson repair, never a hard block |
| 3.4 | Exam engine: forms, seeds, timers, exposure control, async scoring | A 45-min exam runs, pauses once, auto-submits |
| 3.4a | Rank insignia wired into band promotion | Passing the Beginner Exit Exam transforms the rank badge inside the promotion celebration; the new stage then appears beside the XP total, on the profile, in leaderboard rows, in tournament lobbies, on share cards and on the certificate |
| 3.5 | **Beginner Exit Exam** + Beginner→Medium pathway UI | Pathway map shows the 2 nearest unmet requirements with an honest ETA |
| 3.6 | Anti-cheat signals + flag review queue | Signals logged; severity policy applied; nothing auto-bans |
| 3.7 | **Certificates**: issuance, PNG + PDF, verification page, Open Badges 3.0 | A certificate verifies at a public URL and imports to LinkedIn |
| 3.8 | Skill radar (6-skill θ chart) + reports | Renders with real θ and a confidence indicator |
| 3.9 | Plans, prices, `entitlements` recompute, quota enforcement | A free user is blocked at the 21st speaking attempt with a paywall hint |
| 3.10 | **Payments: SSLCOMMERZ (bKash + Nagad + card)** | Sandbox and then one real ৳149 purchase end to end |
| 3.11 | **Reconciliation job + support repair tool** | A deliberately dropped webhook is repaired within the hour |
| 3.12 | Dunning / manual-renewal flow for MFS | T−3/T−1/expiry notifications; one-tap re-pay; 3-day grace |
| 3.13 | Play Billing + StoreKit 2, server receipt validation, store notifications | Sandbox purchase grants the same entitlement row |
| 3.14 | Paywall screens (3 variants) + trial | Never interrupts a lesson; terms visible |
| 3.15 | Ads: rewarded (with SSV) + interstitial with all the rules | Caps enforced; none in first 3 days; none for Super |
| 3.16 | VAT handling + price display | `vat_minor` recorded per payment |

**Phase 3 exit:** the founder's own phone buys Super with bKash, hits no quota, sits the Beginner Exit Exam,
and receives a verifiable certificate.

---

## 6. Phase 4 — Depth: Labs, IELTS, Social, Tournaments (8–10 weeks)

| # | Deliverable | Done when |
|---|---|---|
| 4.1 | Grammar Lab: 24 A1–A2 topics + error-targeted drills | A drill is generated from the learner's own Mistake Ledger and names the pattern in Bangla |
| 4.2 | Vocabulary Lab complete (word families, collocations, mnemonic view) | |
| 4.3 | Listening Lab complete (dictation, shadowing) | |
| 4.4 | **Speaking Lab + Azure Pronunciation Assessment** | An attempt returns phoneme scores in ≤ 4 s p95 |
| 4.5 | **⭐ Pronunciation Clinic** — 18-phoneme accent map + targeted drills | Heat-strip renders with real data; weak-phoneme drill works |
| 4.6 | Reading Lab complete (speed + comprehension tracking, skim/scan) | |
| 4.7 | **Writing Lab**: 2-pass feedback (deterministic + LLM rubric) | Pass 1 works with the LLM disabled; max 3 fixes shown |
| 4.8 | Writing rubric calibration (80-script set) | Mean drift vs human scores < 0.5 band |
| 4.9 | **IELTS Lab**: Listening + Reading full | 40-question sections with correct timings and band conversion |
| 4.10 | IELTS Writing Task 1 + 2 with rubric scoring | Band estimate with honesty disclaimer |
| 4.11 | IELTS Speaking Parts 1–3 | Recorded, scored, with pronunciation sub-score |
| 4.12 | **IELTS full mock** + band trend chart | Single-sitting mock produces a composite band |
| 4.13 | Social: follows, friends leaderboard, blocks, reports, minor restrictions | |
| 4.14 | **Riverside Leagues** with snake matching + rollover job | A 100k-user rollover completes in the load test |
| 4.15 | Study Buddy (sticker-only) | |
| **4.15a** | **⭐ Tournaments — core**: create, join by code/link/invite, lobby, countdown with encrypted reveal, the race, answer batching, settle, podium | Five people on five real phones, one on 3G, complete a 15-item Live Race; the 3G player drops connection mid-race and still finishes and ranks |
| **4.15b** | **⭐ Tournament learning layer**: post-match report with group-miss lines, practice-session CTA, Return Race, SRS integration with speed-adjusted rating | A miss in a race grades `HARD` and appears in the Mistake Ledger; the report CTA opens a practice session built from exactly those items |
| **4.15c** | Tournament fair draw + host quota + integrity | Property tests: a draw is reproducible from `(seed, thetaBasis)`; no item answered by any participant in the last 48 h; quota is a rolling 7-day window with a refund on void |
| **4.15d** | Open Window mode, head-to-head record, race-result share card, 1v1 Duel preset | A tournament between Dhaka and Kuala Lumpur settles correctly across timezones |
| **4.15e** | **Topic picker + pool-health endpoint** (10 topics incl. ⭐ Spot-the-mistake from the BD-error corpus; pack/unit races) | Selecting a narrow topic with a thin pool shows the honest "only 12 questions" message and offers Mixed — never silently serves a degraded race |
| **4.15f** | **Ad-funded hosting**: rewarded ad → SSV → single-use grant token → host slot; post-report interstitial | A free host past their allowance can race by watching an ad; a replayed grant token is rejected; **no ad appears in the join path, lobby, countdown, race, podium, or before the report** |
| **4.15g** | Polling cost validation | k6 at 300 concurrent matches meets `05 §15.4`; ETag 304 rate > 60% on a quiet board |
| 4.16 | Journeys: all 5, with re-plan and milestone exams | A missed day shifts the schedule instead of failing it |
| 4.17 | Adda Mode with guardrails | 12-turn cap, Bangla lifeline, scenario boundary holds under adversarial input |
| 4.18 | Share-sheet + camera word capture | 2-tap capture from another app |
| 4.19 | Achievements to 45 + rickshaw-art badges | |
| 4.20 | Learner web app (Next.js) reaching parity minus speaking | |
| 4.21 | **Beginner band complete: 16 units (A1 + A2)** | |

---

## 7. Phase 5 — Beta → Launch (4–6 weeks)

| # | Deliverable | Done when |
|---|---|---|
| 5.1 | **Web beta with ~300 real learners** (`PLAN.md` Q7) | 4 weeks of real retention data |
| 5.2 | Difficulty recalibration from beta data | Items outside the 0.35–0.95 correct-rate band fixed |
| 5.3 | Price validation survey (20–30 learners) | ৳149 confirmed or revised |
| 5.4 | Load test: 2,000 concurrent submissions, league rollover, webhook burst | p95 < 400 ms sustained |
| 5.5 | Security review + pen test | No high/critical open |
| 5.6 | Accessibility audit (TalkBack/VoiceOver, 200% type, contrast, Bangla rendering matrix) | Passes on all target OS versions |
| 5.7 | Store assets, listings (bn + en), privacy forms, Small Business Program application | Submitted |
| 5.8 | **App Store + Play submissions** | Approved |
| 5.9 | Support: help centre (Bangla), in-app contact, canned responses | |
| 5.10 | Legal: Terms, Privacy Policy, refund policy, IELTS-copy legal review | Published |
| 5.11 | Launch marketing: TikTok/Facebook creative, 3 influencer partnerships, OG pages | |
| 5.12 | On-call runbook + alert thresholds verified by a drill | A simulated outage pages correctly |

---

## 8. Phase 6 — Post-launch

| Quarter | Focus |
|---|---|
| **Q+1** | Medium band content (16 units) · Advanced band first 4 units · retention tuning from real cohort data (GP cap, target success, notification timing) · Family plan · Student discount |
| **Q+2** | v1.5: **tournament crews/team mode** (`03 §8.6`) · host-slot gifting · Freelancer + Probashi journeys · human-recorded IELTS listening + stories · Word Hunt camera game · animated tree-growth MP4 export for TikTok · home-screen widgets · Bangla TTS instruction path (P4 persona) |
| **Q+3** | v2: real-time multiplayer practice · moderated Study Buddy text chat · teacher/classroom groups · self-hosted GOP pronunciation scoring · direct bKash/Nagad integration · contributor portal for mnemonics |
| **Q+4** | v3: second L1 (Hindi or Urdu speakers — architecture already supports it, `05 §6`) · C1 content completion · live tutoring marketplace evaluation |

---

## 9. Definition of Done

### 9.1 For a code task

- [ ] Behaviour matches the acceptance criteria in `03` (or the relevant doc) — not your interpretation of it
- [ ] TypeScript strict, no `any` without a comment explaining why
- [ ] Zod validation at every boundary; DTOs in `packages/schemas`
- [ ] Unit tests for logic; integration test for an endpoint; component test + story for UI
- [ ] `packages/learning-engine` changes have property-based tests
- [ ] No hardcoded strings (lint-enforced) — all copy in `packages/i18n`, bn + en
- [ ] No hardcoded colours/spacing/type — all from `packages/tokens`
- [ ] Both themes checked; contrast pairs added to the CI matrix if new
- [ ] Reduced-motion and `lite` mode paths work
- [ ] Offline path considered: does this mutation need an outbox entry and an idempotency key?
- [ ] Analytics events registered in `packages/analytics` and emitted
- [ ] Error states, empty states and loading states all designed (not spinners on learning screens)
- [ ] Perf: no JS-thread animation; lists virtualised; no new blocking network call on the lesson path
- [ ] Accessibility: labels, roles, 44×44 dp targets, screen-reader order
- [ ] Migration follows expand→migrate→contract; `CREATE INDEX CONCURRENTLY`
- [ ] Docs updated if behaviour changed (`06`/`07` especially)
- [ ] PR description says what changed, why, and how it was verified

### 9.2 For a content task

See the checklists in `09 §4.1`, `§4.2`, `§4.3`. Plus: provenance recorded, lint passing, previewed as a
learner on a phone-sized viewport.

### 9.3 For a phase

- [ ] Every deliverable's "done when" is demonstrably true (demoed, not asserted)
- [ ] CI green; perf budget met on the floor device
- [ ] No P0/P1 bugs open
- [ ] `10-ROADMAP.md` changelog updated
- [ ] Any constant changed in `07 §14` is noted in the changelog with the reason

---

## 10. Milestone demos (the real progress test)

Each phase ends with a demo the founder performs on a **physical, cheap Android phone**, not a simulator.

| Phase | The demo |
|---|---|
| 0 | "Here is one multiple-choice question, served from the database, in our fonts and colours." |
| 1 | "I authored this unit in the admin. Watch me do the lesson on a plane with no signal, then watch it sync." |
| 2 | "Here is my tree after four weeks. Tap it — these are the 86 words I learned while it grew. Here's the share card." |
| 3 | "I'm buying Super with bKash. Now I'm sitting the exam. Here's my certificate — scan the QR." |
| 4 | "Listen to me say 'very' wrong on purpose. Look — it caught the /v/ → /b/ substitution and gave me a drill." |
| 4 (second demo) | "I'm making a race. Here's the code — join on your phones. [five people race] Now look: we all got *these six words* wrong, and here's the button that drills exactly those. Now the rematch, on just those words." |
| 5 | "Here's four weeks of retention data from 300 real learners." |

---

## 11. Known risks per phase

| Phase | Biggest risk | Mitigation |
|---|---|---|
| 0 | Over-engineering the scaffolding | Hard 3-week cap. If the scaffolding isn't done, ship it uglier. |
| 1 | Building the learner app and skipping the CMS | CMS deliverables are *in the same phase* and gate the exit criterion |
| 2 | The Forest consumes the whole phase | Timebox the Skia scene to 2 weeks; sprite atlases, not procedural geometry |
| 3 | Merchant onboarding not finished (started in Phase 0 for this reason) | Follow up weekly; have a second aggregator application in flight |
| 4 | Speech API cost or latency surprises | Measure in week 1 of the phase, before building the whole Lab on it |
| 4 | **Tournaments slip or get cut** because the phase is already full | This is the one Phase-4 item with an *acquisition* return as well as a retention one (`PLAN.md` risk register), so it should be protected ahead of Adda Mode and the web app. If the phase overruns, ship `4.15a`+`4.15b` and defer `4.15d` to v1.5 — but **never ship the race without the learning report**, which is the only thing separating it from a trivia app |
| 5 | App Store rejection on account deletion / privacy forms / subscription metadata | Pre-empt the known list (`08 §5.4`) in Phase 3 |
| 6 | Content velocity collapses after launch when attention moves to features | Protect editor time; content is a standing commitment, not a project |

---

## 12. Changelog

| Date | Change | By |
|---|---|---|
| 2026-11-04 | Plan v2.0 created. 6 phases, ~7–9 months to launch. | Opus 5 |
| 2026-11-05 | Tournament topics (`03 §8.2.1`, 10 topics over the existing item pool) + ad-funded hosting (`08 §3.4`). Founder confirmed the name, the no-WebSocket decision, and the ad-supported free tier. Mandatory ad-on-join was ruled out with reasons recorded. Phase 4 gains items 4.15e–g. | Opus 5 |
| 2026-11-05 | Added Tournaments (Nouka Baich) as `03 §8`. Phase 4 grows from 6–8 to **8–10 weeks** (items 4.15a–e); total to launch becomes **~29–39 weeks**. Duels collapsed into the tournament engine, so `4.15` shrinks. New constants in `07 §14` under `tournament`. New entitlement `tournament_host_per_week`. | Opus 5 |
