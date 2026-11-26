# 22 — MVP Task Breakdown

← back to [`PLAN.md`](../PLAN.md) · scope: [`20`](20-MVP-SCOPE.md) · content: [`21`](21-CONTENT-SOURCING.md) · start here: [`23`](23-GETTING-STARTED.md)

**73 tasks across 8 milestones.** Each is sized to one focused agent session. Work them roughly in order;
`§9` marks what can run in parallel.

---

## 1. How to run a task

Paste this to the agent, substituting the task:

```
Task: <T-0xx title> from docs/22-MVP-TASKS.md.

Before coding:
1. Read CLAUDE.md, PLAN.md, docs/20-MVP-SCOPE.md.
   (CLAUDE.md is the enforced contract and is usually auto-loaded; docs/11 is its long form.)
2. Read the docs listed in this task's "Read" column.
3. Find two existing files of the same kind and match their shape.
4. State the acceptance criteria back to me in two sentences.

Rules: CLAUDE.md §4 (the six rules) and §5 apply in full; docs/11 §4 has the rationale.
Where code goes: CLAUDE.md §3.3. Don't over-abstract: CLAUDE.md §3.4.
MVP overrides: docs/20-MVP-SCOPE.md wins over docs/01-13 where they differ.
If a user-visible behaviour is unspecified, STOP and ask — do not invent it.

Deliver: code + tests + a one-paragraph summary of what you changed and how you verified it.
```

**Size** = agent sessions (S ≈ 1, M ≈ 2–3, L ≈ 4+). **You** = your hours of review, decisions and debugging.

> **The ratio that matters:** budget roughly **1–2 hours of your time per agent session.** Agents write
> code fast; you review, decide, debug and integrate. That ratio, not the agent's speed, sets your timeline.

---

## 2. M0 — Foundations

Goal: a seeded exercise renders on your phone, from your own server, in your fonts.

| ID | Task | Depends | Read | Size | You |
|---|---|---|---|---|---|
| **T-001** | pnpm + Turborepo monorepo, TS strict, ESLint, Prettier, commitlint, the `apps/*`/`packages/*` layout from `05 §2` **minus** `apps/web`, `apps/admin`, `services/worker` | — | `05 §2`, `11 §3` | M | 2 |
| **T-002** | `packages/tokens` — colours, type scale, space, radii, motion + exporters (RN object, Tailwind preset) + `pnpm tokens:contrast` CI check | T-001 | `04 §3–§6` | M | 2 |
| **T-003** | `packages/schemas` — Zod for all 30 exercise types, lesson payload, core DTOs. Types via `z.infer` | T-001 | `02 §5.2`, `05 §4.3` | M | 2 |
| **T-004** | `packages/db` — Drizzle schema for **all** of `06-DATABASE.md`, first migration, partition-creation script, `docker-compose.yml` for local Postgres 18 + pgvector | T-001 | `06` entire | **L** | 4 |
| **T-005** | `apps/api` — NestJS + Fastify, `/v1/health`, RFC 9457 error envelope with stable `code`, OpenAPI at `/v1/docs`, request tracing, Zod validation pipe | T-003 | `05 §4` | M | 3 |
| **T-006** | `apps/mobile` — Expo SDK 58, Expo Router, **all fonts bundled incl. full Bangla** (no subsetting), theme provider, dark mode | T-002 | `04 §4`, `05 §3.1` | M | 3 |
| **T-007** | `packages/ui` — `Text`, `Box`, `Stack`, `Pressable`, `Button` (incl. the 3-D slab CTA), `Card`, `Skeleton`, `Icon` + Storybook, both themes, Bangla-text stories | T-006 | `04 §6.5` | **L** | 4 |
| **T-008** | **One exercise end to end** — seed an `mcq_text`, serve it, answer it on a physical Android phone | T-004,5,6,7 | `02 §5.1` | M | 3 |
| **T-009** | CI: lint, typecheck, test, build, migration dry-run, contrast check, **the Bangla conjunct golden-image test** from `11 §8.3` | T-008 | `11 §8` | M | 2 |
| **T-010** | **Infra** — Terraform for the box + Cloudflare DNS/WAF + R2 buckets; Caddy auto-TLS; Docker Compose (api + postgres); GitHub Actions deploy; **WAL-G + nightly `pg_dump` to R2**; Healthchecks.io dead-man's switch | T-005 | `20 §5`, prior session on hosting | **L** | 5 |

> **T-010 is not optional and not "later".** Deploy on day ~5, not day 50. An app that only runs on your
> laptop hides an entire class of problems, and you need a URL before you can test on a real phone on real
> mobile data. **Also: restore from your backup once, immediately** — an untested backup is not a backup.

---

## 3. M1 — Content pipeline

Goal: 300 reviewed words in the database, loaded by a repeatable script.

| ID | Task | Depends | Read | Size | You |
|---|---|---|---|---|---|
| **T-011** | `00-fetch` + `01-normalise` + `02-join` — NGSL, CEFR-J, CMUdict → `lexicon.jsonl`, with ARPAbet→IPA and an unmatched-lemma report | T-004 | `21 §2–§4` | M | 4 |
| **T-012** | `03-select` — the 1,500-word MVP set (1,100 spine + 400 BD-context), + the BD-context lemma lists from `13 §3` | T-011 | `21 §5`, `13 §3` | S | 2 |
| **T-013** | `04-enrich-ai` — batch script, the `21 §6` prompt verbatim, Zod validation, retry, quarantine, resumable by lemma, records model + promptVersion | T-012 | `21 §6` | M | 3 |
| ~~T-014~~ | ~~`05-review` terminal review tool~~ — **superseded by T-071**, the web word editor (`20 §5.3`). Skip it. | — | — | — | — |
| **T-015** | `06-audio` — Piper batch → 2 quality tiers → R2 upload, dedupe on `md5(voice+tier+text)` | T-012 | `21 §8` | M | 3 |
| **T-016** | `07-generate-ex` — deterministic generators for the 10 MVP types, with the `09 §5.1` distractor rules | T-071 | `09 §5`, `20 §6.1` | **L** | 5 |
| **T-017** | `08-validate` — the full `21 §9` rule list, **build-blocking** | T-016 | `21 §9` | M | 2 |
| **T-018** | `09-load` + `10-attribute` — idempotent upserts in seed order, glosses into `translations`, `ATTRIBUTIONS.md`, public derived wordlist | T-017 | `21 §10`, `06 §14` | M | 3 |

---

## 4. M1b — Admin CMS (minimal, 5 screens)

Goal: you can review words, fix content, read quality telemetry and support a learner — in a browser.

**Build this before content review ramps up (week 3).** T-071 replaces the terminal review tool, so the
word editor is on the critical path for all 1,500 words.

| ID | Task | Depends | Read | Size | You |
|---|---|---|---|---|---|
| **T-070** | `apps/admin` shell — Vite + React + TanStack Router/Query, reusing `packages/tokens` + `packages/ui`. **Separate admin auth**: one seeded admin row, Argon2id, httpOnly cookie session (**not** the learner JWT path). RBAC guard on every endpoint. `audit_log` write on every mutation. Rate limiting. Deployed to Cloudflare Pages behind **Cloudflare Access or an IP allowlist**. | T-005, T-007 | `20 §5.3`, `09 §2.3`, `05 §10` | **L** | 5 |
| **T-071** | **Word editor** ⭐ — one word per screen; senses, Bangla glosses, examples, IPA, collocations, the 3 AI mnemonic candidates side by side, inline audio playback, BD-error note, packs, CEFR. **Keyboard-driven**: `Tab` through fields, `1/2/3` to pick a mnemonic, `Ctrl+Enter` = approve-and-next. Target **45 s per word**. Writes `reviewedAt` + reviewer. | T-070, T-013 | `20 §5.3`, `21 §7`, `09 §2.2` | **L** | 5 |
| **T-072** | **Content quality dashboard** — items with `correct_rate` > 0.95 or < 0.35 (min 50 attempts), items with `irt_discrimination` < 0.3, mnemonics over 10% unhelpful votes, high abandon-at-item rate, **most-captured unknown words** from `word_capture_requests` | T-070 | `09 §2.2`, `03 AD-6` | M | 3 |
| **T-073** | **Learner admin / support** — search by id/email/username; view progress, streak, forest, subscription; grant comp; repair a stuck state; process deletion + export requests. Every action audited. | T-070, T-019 | `09 §2.2`, `03 AD-4` | M | 3 |
| **T-074** | **Content status & publish** + **audit log viewer** — draft → in_review → live toggles on words/lessons/units; publish a `lesson_versions` snapshot; searchable audit log with before/after diffs | T-070 | `09 §8`, `06 §12` | M | 2 |

> **The security work in T-070 is the real cost here, not the UI.** An admin surface on the public internet
> with a sole operator is a genuine risk. Do not skip Cloudflare Access, the per-endpoint RBAC check, or the
> audit log — and keep every admin route out of the mobile bundle.

---

## 5. M2 — The core loop

Goal: a learner signs up, places, does a lesson offline, and reviews it the next day.

| ID | Task | Depends | Read | Size | You |
|---|---|---|---|---|---|
| **T-019** | Auth — **Google Sign-In + email/password only**. JWT access 15 min + rotating refresh, reuse detection, `token_version` | T-005 | `05 §7`, `20 §3.1` | **L** | 5 |
| **T-020** | Guest mode + account merge, idempotent on `device_install_id` | T-019 | `03 ON-6` | M | 3 |
| **T-021** | Onboarding — goal, daily goal, notification ask at the right moment (not first launch) | T-020 | `03 ON-2,3,7` | M | 3 |
| **T-022** | **Simple placement** — fixed 15 items, early stop after 3 wrong, honest Beginner ceiling message | T-021 | `20 §6.2` | M | 2 |
| **T-023** | `learning-engine/srs` — **FSRS-5 via `ts-fsrs`** (check the v6 API first), rating derivation, maturity, card creation per direction, new-card throttle. **≥ 95% coverage + property tests** | T-003 | `07 §2` | **L** | 5 |
| **T-024** | `learning-engine/scoring` — normalisation, fuzzy match, **Bangla input tolerance incl. Avro transliteration** + the test-vector fixtures | T-003 | `07 §3` | **L** | 4 |
| **T-025** | `learning-engine/selection` — item queue builder, target 85%, interleaving rules, SRS injection | T-023 | `07 §5` | M | 3 |
| **T-026** | Lesson session API — create / answer / complete, **`Idempotency-Key` on all three** | T-025 | `05 §4.4` | **L** | 4 |
| **T-027** | `ExerciseShell` + the first 5 components: `mcq_text`, `mcq_audio`, `match_pairs`, `tap_build`, `fill_blank` | T-007,T-026 | `04 §6.5`, `02 §5.2` | **L** | 5 |
| **T-028** | The other 5: `type_translate_en`, `word_form`, `dictation`, `error_correct`, `mnemonic_recall` | T-027 | same | **L** | 4 |
| **T-029** | **"বুঝিয়ে দাও" explain sheet** — tier 1 + tier 2, auto-opens on first error per skill per session | T-028 | `02 §5.3` | M | 2 |
| **T-030** | SRS review queue API + screen, due badge, overdue-first ordering, 40-card session cap | T-023 | `07 §2.6` | M | 3 |
| **T-031** | **Offline** — expo-sqlite + Drizzle, lesson-pack download/verify/unpack, audio cache | T-026 | `05 §8.4` | **L** | 5 |
| **T-032** | **Offline sync** — outbox, batch replay, idempotency, conflict rules, provisional-value UI | T-031 | `05 §8.2–8.3` | **L** | 6 |
| **T-033** | Unit map (the Path) — vertical river, locked/current/complete, jump-to-current, 60 fps on the floor device | T-028 | `03 PA-1` | M | 3 |
| **T-034** | Checkpoint quiz + repair set on fail (never a hard block) | T-033 | `02 §8.2` | M | 2 |

> **T-032 is the single hardest task in the MVP.** Offline reconciliation is where subtle double-XP and
> lost-progress bugs live. Insist on the property tests from `11 §8.2` — especially "replaying a review log
> in (clientTs, id) order always reproduces the same card state."

---

## 6. M3 — Gamification and the Forest

Goal: the thing that makes people come back.

| ID | Task | Depends | Read | Size | You |
|---|---|---|---|---|---|
| **T-035** | XP + streak + hearts + goal engine; `xp_events` append-only ledger; **streak timezone property tests** | T-026 | `07 §9` | **L** | 4 |
| **T-036** | Home screen — streak, goal ring, continue card, due count, tree widget, quests | T-035 | `01 §5`, `04 §5.3` | M | 3 |
| **T-037** | Pearls, wallet ledger, shop with 8 cosmetics | T-035 | `07 §9.2` | M | 2 |
| **T-038** | Daily quests — 3/day weighted draw from ~15, chest claim | T-035 | `07 §9.6` | M | 2 |
| **T-039** | Achievements — 20, generic badge frames, unlock toasts | T-035 | `03 GM-10` | M | 2 |
| **T-040** | Rank insignia — 4 silhouettes + pips, `RankInsignia` at 3 sizes, derived not stored | T-002 | `04 §1.2.2`, `07 §4.7` | S | 1 |
| **T-041** | **GP ledger + tree model** — `gp_events` append-only, daily cap 110, sub-caps, stage thresholds, wilt floor 40, word-journal insertion on maturity. **Property tests mandatory** | T-023,T-035 | `07 §13` | **L** | 4 |
| **T-042** | **Forest Skia scene** — sprite atlases per stage, continuous within-stage growth, 3-layer parallax, pinch-zoom, `lite` mode, ≤ 350 draw calls. *Since P82 (2026-11-26): full-screen, every tree on screen, still trees, calm ambience, tap → tree sheet; no pan / pinch / parallax.* | T-041 | `03 §7.7`, `04 §7` | **L** | 6 |
| **T-043** | **Word Journal** — leaves on the tree, tap → word card, filters incl. "words I've forgotten", per-tree stats | T-042 | `03 §7.5` | M | 3 |
| **T-044** | Forest share card — on-device render, FB-first sizes, real forest silhouette | T-042 | `04 §9`, `20 §3.4` | M | 3 |

> **T-042 is where you will lose time to polish.** Timebox it to two agent sessions plus one of your own
> days. Sprite atlases, not procedural geometry (`04 §7.2`). The *growth animation* is the payoff — spend
> your craft there, not on water caustics.

---

## 7. M4 — Supporting features

| ID | Task | Depends | Read | Size | You |
|---|---|---|---|---|---|
| **T-045** | Mistake Ledger — auto-collect, group by pattern, retry, exit after 2 consecutive corrects | T-026 | `03 RV-2` | M | 2 |
| **T-046** | My Words — typed + paste + tap-to-gloss capture, enrichment fast path, "AI draft" badge | T-045 | `02 §6.6` | M | 3 |
| **T-047** | Notebook — rich text, offline-first, FTS search, folders, link to word/lesson | T-031 | `06 §7.6` | M | 3 |
| **T-048** | Grammar Lab — 24 topics, 2 practice tiers, **error-targeted drills from the Mistake Ledger** | T-045 | `03 LB-1,LB-2` | **L** | 4 |
| **T-049** | Vocabulary Lab — pack browser, deck study, mnemonic view | T-030 | `03 LB-3` | M | 2 |
| **T-050** | Reading Lab lite — 20 passages, tap-to-gloss → SRS card, wpm tracking | T-030 | `03 LB-9` | M | 3 |
| **T-051** | Reports — weekly/monthly stats, 6-skill radar, activity heat-map | T-035 | `03 AS-6,AS-7` | M | 3 |

---

## 8. M5 — Money, messaging, polish

| ID | Task | Depends | Read | Size | You |
|---|---|---|---|---|---|
| **T-052** | **AdMob SDK + Google UMP consent**; non-personalised for under-18 and non-consenters; category blocklist | T-036 | `20 §8`, `08 §3.3` | **L** | 4 |
| **T-053** | Rewarded ads — heart refill, pearls, streak freeze; **server-side verification before granting** | T-052 | `08 §3.1` | M | 3 |
| **T-054** | Interstitials — between sessions only, 1-per-2-lessons, 6/day, none in first 3 days | T-052 | `20 §8` | M | 2 |
| **T-055** | Push + `node-cron` — daily reminder, streak at risk (20:30 local), reviews due, tree stage-up; **central frequency caps**; granular prefs + quiet hours | T-036 | `05 §12`, `03 NT-*` | **L** | 4 |
| **T-056** | `GET /v1/billing/entitlements` returning the free tier; clients read it from day one | T-019 | `20 §4`, `08 §6` | S | 1 |
| **T-057** | Settings — language, numerals, data saver, **lite mode auto-detect**, audio quality, haptics, reduce motion | T-036 | `03 §14`, `04 §7.3` | M | 3 |
| **T-058** | **Account deletion + data export** — self-serve. **Play policy requirement, not a nicety** | T-019 | `03 ON-10`, `05 §10` | M | 2 |
| **T-059** | Perf pass — CI bundle-size + TTI + frame-drop gates on a floor-device emulator profile | T-042 | `04 §7`, `11 §8.4` | M | 4 |

---

## 9. M6 — Ship it

| ID | Task | Depends | Read | Size | You |
|---|---|---|---|---|---|
| **T-060** | `packages/analytics` — typed event registry, `emit()` that won't compile for unregistered events, PostHog wiring | T-036 | `05 §11.1` | M | 3 |
| **T-061** | Sentry (api + mobile, source maps per release), uptime check, alert thresholds, **verified backup restore drill** | T-010 | `05 §11` | M | 3 |
| **T-062** | **Content completion** — 1,500 words reviewed, 8 units, 40 lessons, 24 grammar topics, 250 error patterns, 20 passages, all audio | T-018 | `21` entire | **XL** | **35+** |
| **T-063** | **Play Console setup** — account, app, signing key (+ Play App Signing), AAB build via EAS, Data Safety form, content rating | T-008 | `23 §5` | M | 4 |
| **T-064** | Store listing — icon, feature graphic, 6 screenshots, short + full description in **bn + en**, 30-second preview video | T-063 | — | M | 5 |
| **T-065** | Privacy policy + terms, hosted publicly, linked in-app and in the listing | T-058 | `05 §10` | S | 2 |
| **T-066** | **Internal test track** — install on 3 real devices incl. a 2 GB floor device | T-063 | — | S | 2 |
| **T-067** | **Closed test — 12 testers, 14 consecutive days.** ⚠️ **START THIS AT WEEK ~7, NOT AT THE END** | T-066 | `23 §5` | S | 3 |
| **T-068** | Apply for production access; complete all three Play Console sections; allow up to 7 days review | T-067 | `23 §5` | S | 2 |
| **T-069** | Launch — staged rollout 20% → 100%, watch crash-free rate and D1, first content hotfix ready | T-068 | `20 §9` | M | 4 |

---

## 10. Critical path and parallelism

```
T-001 → T-004 → T-005 → T-008 → T-010 ──────────────┐   (deploy early!)
                   │                                 │
                   └→ T-011 → T-013 ──┐              │
                                        ▼              │
                   T-070 (admin) ──► T-071 (word ed) ──┼─► T-062 CONTENT (longest single item)
                                                      │
T-019 → T-023 → T-026 → T-027 → T-028 → T-032 ───────┼─► T-033 → T-034
                          │                           │
                          └→ T-035 → T-041 → T-042 ──┼─► T-043, T-044
                                                      │
T-063 → T-066 → T-067 (14 days, wall-clock) ─────────┴─► T-068 → T-069
```

**The two things that set your launch date, and neither is code:**

1. **T-062 content** — ~35 hours of irreducible human review. Start in week 2. Do an hour a day.
2. **T-067 the 14-day closed test** — pure wall-clock. **Start it the moment you have an installable build
   worth testing (around week 7), not when you feel finished.** It runs in parallel with M4/M5. Getting
   this wrong is the difference between launching in week 12 and week 15.

**Safe to do in any order / in parallel:** T-002, T-040, T-056, T-065 · T-072 and T-074 any time after T-070 · all of M4 after T-045 ·
T-037/T-038/T-039 after T-035 · T-064 any time after you have screens worth screenshotting.

**Recruit your 12 testers now.** Friends, family, classmates, a Facebook group. They must each *stay opted
in* for 14 consecutive days — one who opts out on day 10 does not count. Over-recruit: aim for 18.

---

## 11. Totals

| Milestone | Tasks | Agent sessions | **Your hours** |
|---|---|---|---|
| M0 Foundations | 10 | ~26 | **30** |
| M1 Content pipeline | 7 | ~17 | **22** |
| **M1b Admin CMS** | **5** | **~13** | **16** |
| M2 Core loop | 16 | ~48 | **58** |
| M3 Gamification + Forest | 10 | ~28 | **30** |
| M4 Supporting | 7 | ~17 | **20** |
| M5 Money + polish | 8 | ~22 | **23** |
| M6 Ship | 10 | ~16 | **60** (35 of it content review) |
| **Total** | **73** | **~187** | **≈ 259 hours** |

Time estimates and what that means in calendar weeks: [`23 §4`](23-GETTING-STARTED.md).

---

## 12. Definition of done (every task)

From `10 §9.1`, the MVP-relevant subset:

- [ ] Matches the acceptance criteria in this doc, not the agent's interpretation of it
- [ ] TypeScript strict; no `any` without a justifying comment
- [ ] Zod validation at every boundary; DTOs in `packages/schemas`
- [ ] No hardcoded strings (all in `packages/i18n`, **bn + en**); no hardcoded colours/spacing/durations
- [ ] Idempotency key handled if it awards XP, GP, pearls, a streak day or an achievement
- [ ] Append-only tables respected; nothing a learner earned can decrease
- [ ] Both themes; reduced-motion and `lite` mode paths work
- [ ] Bangla text renders correctly using the **bn line-height tokens**
- [ ] Offline path considered — does this mutation need an outbox entry?
- [ ] Tests: unit for logic, integration for endpoints, story for UI, **property tests for `learning-engine`**
- [ ] Analytics event registered and emitted
- [ ] Verified on a **physical Android phone**, not only an emulator
