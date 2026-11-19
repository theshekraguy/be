# 24 · Progress and handoff

> **Read this second**, after `PLAN.md` and before `22-MVP-TASKS.md`. It is the state of the build:
> what exists, what is verified and by what, what is deliberately missing, and every decision taken
> that is not written in `docs/01`–`13` or `20`–`23`.
>
> **Keep it current.** A session that lands a task updates §2's row and, if it decided anything the
> docs do not cover, adds a row to §5. A stale progress file is worse than none — the next agent will
> trust it.

**Last updated:** 2026-11-18 · T-026's `complete` with the reward ledgers is built (migration `0008`, DBQ8). T-011, T-019, T-020, T-030a, T-038a, FU-1, FU-2, FU-3, FU-5 merged; CI green
on `main`. The dev identity shim (P15) is gone: every learner route is behind `AuthGuard`, and the app
starts a guest on first use. **Next: T-026 with the reward ledgers, then T-030b and T-038b on top**
(founder, 2026-11-18).

**Where things live**

| | |
|---|---|
| Repo | <https://github.com/sagormahtab/boro-eilish> |
| Issue board | <https://github.com/sagormahtab/boro-eilish/issues> — one issue per `docs/22` task, labelled `status: *` and `needs: *`, grouped into eight milestones |
| Decisions waiting on the founder | [`needs: founder`](https://github.com/sagormahtab/boro-eilish/labels/needs%3A%20founder) — issues #74–#84 |
| Kanban | Notion, **Boro Eilish — MVP board** (group by Status) |

GitHub Projects v2 is GraphQL-only and this session's GitHub access is REST-only, so
the Kanban lives in Notion. The GitHub issues are the source of truth for state; a
Projects board added by hand in the UI will pick them up automatically.

---

## 1. Where this stands in one paragraph

The foundation is built and the vertical slice is not. Every ring-0 and ring-1 package exists and is
tested hard — tokens, schemas, the full 125-table database, the pure learning engine, i18n, analytics.
The API boots with `problem+json` and idempotency but serves only `/health`. The mobile app builds a
real Android bundle, renders Bangla correctly and mounts the design system, but no learner can do
anything in it yet. **T-008 — one `mcq_text` exercise seeded, served and answered — is the next task
and the first point where all four layers meet.** Nothing has been run on a physical Android phone,
which `22 §12` requires for anything user-facing.

---

## 2. Task status

Task ids are `22-MVP-TASKS.md`'s. "Verified by" is literal — if it is not listed, it was not checked.

| Task | State | Verified by | Not verified |
|---|---|---|---|
| T-001 monorepo scaffold | ✅ done | `pnpm install`, all 16 turbo tasks green | — |
| T-002 `packages/tokens` | ✅ done | 59 tests, 100% statements; contrast + CIE Lab ΔE gate in CI | the palette on a real phone screen |
| T-003 `packages/schemas` | ✅ done | 68 tests; all 30 exercise types as a discriminated union | — |
| T-004 `packages/db` | ✅ done | 125 tables applied clean; 37 tests; `verify` 13/14 strict | **pgvector `hnsw` indexes never exercised**; applied on PG 16.15 with `06 §0`'s two shims, not PG 18 |
| T-005 `apps/api` skeleton | ✅ done | 73 tests; problem+json, Zod pipe, idempotency interceptor | only `/health` exists; no auth, no learn routes |
| T-023/024/025 engine core | ✅ done | 353 tests incl. the `11 §8.2` property tests | **no constant is tuned** — `07 §15` says every one is a reasoned default awaiting an A/B test |
| T-035/040/041 XP, streak, hearts, GP, forest | ✅ done | part of the 353 | same |
| T-009 CI + Actions | 🟡 partial — **Android 14 conjuncts verified on a physical phone, 2026-11-18** | **CI is green on `main`**: lint/typecheck/format, test + coverage against PG 18, migration dry-run, the Android bundle and the font budget, and HarfBuzz conjunct shaping | the `11 §8.3` **pixel** comparison per OS version — a release blocker, needs a device |
| T-060 `packages/analytics` | ✅ done | 32 tests, 96.6% | no sink is wired; events go to `nullSink` |
| T-061 `packages/i18n` | ✅ done | 48 tests; bn/en parity is a compile error | no learner has read a string of it |
| T-007 `packages/ui` | ✅ done | 60 tests, 94.8%; `storybook build` compiles every story; **rendered natively on a physical Android 14 phone (Expo Go), 2026-11-18** — cards, slab button, icons | the 2 GB Android 10 floor device; dynamic type at 200% |
| T-006 `apps/mobile` | ✅ done | 38 tests; a real Metro export + font-budget check; **ran on a physical Android 14 phone (Expo Go), 2026-11-18**: fonts, Bangla numerals, conjuncts, safe area (after the fix in §6) | frame budget and cold start on the 2 GB floor device (T-059) |
| **T-008 one exercise end to end** | ✅ done | 93 API + 47 db tests against a real Postgres; **answered on a physical Android 14 phone, 2026-11-18**: correct → ঠিক আছে!, wrong → এবার হলো না + the right answer (after the fix in §6) | — |
| **T-019 auth** | ✅ done (#88) | `packages/identity` 10 tests (97.6%); 39 API unit tests (RS256 incl. `alg:none` and HS256-with-public-key confusion, Argon2id, limiter, env key checks); **`auth.spec.ts` 26 integration tests green on PostgreSQL 18.4** (embedded, `migrate:shimmed`), all 139 API tests green, `apps/api` coverage 94.9% / 84.9% branches; the Google race test fails with the fix reverted (`[409, 200]`); full `pnpm lint`, typecheck, `format:check` clean | nothing on a device; HIBP check not built (AQ11); learn routes not yet behind `AuthGuard` (P19) |
| **T-020 guest + merge** | ✅ done (#89, and the app side in `feat/mobile-guest-session`) | API: `0005_guest_users.sql` on PG 18.4, 7 db + 14 API guest tests, three mutation checks. App side: `src/auth/session.ts` — guest on first use, tokens in `expo-secure-store`, single-flight refresh, a guest resumes by install id, a full account is signed out rather than swapped for a guest — 15 unit tests, 100% lines; learn routes behind `AuthGuard` and the P15 shim deleted; `learn.spec.ts` now runs as a real guest; 177 API + 76 db tests on PG 18.4, API 94.0%; a booted API answered 401 → guest → session 201 → graded answer → review queue 200; `pnpm --filter @boro/mobile build` within budget; three mutation checks caught (guard removed; idempotency unscoped by learner; scoped by route pattern) | The "your guest progress won't carry over" warning (DBQ6) belongs to the sign-in screen (T-021). **Device verified 2026-11-18 (Android 14, Expo Go):** one guest and one `android` device across 4 sessions and a full app restart; the refresh token rotated |
| **T-039 achievements** | 🟡 API done (this PR) | 20 achievements as reference data (`0010`); engine `newlyUnlocked` (monotone property test); unlocks derived after `complete`, `grade` and the chest, recorded once, pearls paid once; `GET /v1/achievements`; `complete` returns `achievementsUnlocked`; 3 API + 5 db integration tests on PG 18.4 (perfect first lesson → first-catch + flawless, 20 pearls once; a racing re-unlock pays nothing); engine 471, db 96 (74.8% branches), api 221; mutation checks caught (already-unlocked filter dropped; paying proposed instead of inserted ids) | the achievements screen and unlock toast (UI); unit / Mistake Ledger / reading / grammar achievements cannot unlock until those features exist; device |
| **T-038b daily quests + chest** | 🟡 API done (this PR) | engine `TRACKED_QUEST_METRICS`, `questProgress`, `chestClaimable`, `chestReward`; `GET /v1/quests/today` (assign once per local day, progress derived — GQ20) and `POST /v1/quests/chest/claim` (15 pearls + 5 GP through `persistRewards` — GQ21); 6 API + 3 db integration tests on PG 18.4 (assign once; untitled quest never offered; failed-twice history; chest pays once, refused while incomplete, 404 before assignment; ledger = rollup); API 202 tests, 94.2%; db 86; mutation checks caught (title filter dropped; already-claimed guard dropped) | the home-screen quest UI (T-036); `complete`'s `questProgress` stays `[]` — the client reads `GET /v1/quests/today` (P45); device |
| **T-030c review screen** | 🟡 built (this PR) | `app/review.tsx`: queue → one `mcq_text` card at a time → `gradeCard` → feedback, the right answer on a miss, XP; skeletons, localised problem copy, one idempotency key per card with the first tap's body kept for retries; mobile 70 tests, i18n 48, real Metro build in budget; mutation check caught (skip filter dropped). Implemented by Cursor Agent (grok-4.7-high), reviewed by Claude | **device** — needs a learner with due cards (a card is first due ~10 min after its lesson answer) |
| **T-030b review grading** | 🟡 API done (this PR) | `POST /v1/review/cards/{id}/grade`: the server grades the answer (AQ13) and derives the rating; one transaction takes the learner lock, appends the review, derives the card and appends `reviewReward`'s XP (GQ13: 2 per correct), GP (1 per review under the 30/day sub-cap, 12 for a newly journaled word), streak (5th review qualifies) and pearls through the same `persistRewards` as lesson `complete`; engine 13 new tests incl. fast-check; 9 integration tests on PG 18.4 (ledger = rollup, replay awards nothing, not-due 409, another learner's card 404, foreign item 422, unsupported type 422 with nothing recorded); API 196 tests, 93.9%; db 83; mutation checks caught (answer trusted blindly; not-due guard removed) | the review **screen** (T-030c); only `mcq_text` is graded until T-027/T-028; device |
| **T-030a review queue (read half of T-030)** | 🟡 API done (#93) | `GET /v1/review/queue` behind `AuthGuard`; 17 integration tests on PG 18.4 (`0005` applied) cover every case in the brief — 401, overdue-ratio order, cap vs `dueTotal`, suspended/new/not-due excluded, mature-set exercise, `reps % n` rotation, no-exercise card counted but omitted, and `newCardsAllowedToday` on the learner's local day in `Pacific/Auckland` against a pinned clock; engine 361 tests, 98.9%; db 70 tests, 93.7%; API 170 tests, 94.6%; two mutation checks caught (rotation pinned to index 0; maturity boundary `<` → `<=`). Implemented by Cursor Agent (grok-4.7-high); reviewed and re-verified by Claude Code | grading (`POST /v1/review/cards/{id}/grade`) and the screen — the rest of T-030; device. Two `TODO(spec)` gaps raised as GQ11, GQ12; CQ6 covers the unplaced types |
| **T-011 content fetch/normalise/join** | ✅ done (#95) | `tools/content`: 40 tests, 98.7% / 94.8% branches; from an empty cache all 7 sources fetched, re-run fully cached, `join` twice byte-identical (sha256); **7,088 lexicon rows, NGSL→CEFR-J unmatched 2.3%, 0 NGSL lemmas without IPA, 1 without a definition** (answers CSQ1, CSQ3); one mutation check caught. Implemented by Cursor Agent (grok-4.7-high); IPA rules (CSQ5) and the `fetch-sources` rename by Claude | `data/final/` location (T-016) |
| **T-026 lesson session API** | 🟡 `complete` + reward ledgers done (#102 engine, this PR) | `completeLesson` (engine, 21 tests incl. fast-check: no negative amount, rows sum to totals, 110 cap, deterministic); `POST /v1/learn/lesson-sessions/{id}/complete` appends `xp_events`, `gp_events`, `wallet_transactions`, `tree_word_journal`, `streak_events`, `tree_stage_events` and derives `user_xp_daily`, `user_xp_totals`, `streaks`, `trees`, `wallets`, `lesson_progress` in one transaction; 10 API + 7 db integration tests on PG 18.4 (`0008` applied) — ledger = rollup, replay and new-key double-complete award nothing, I8 (client summary ignored), rollback on an incomplete session; API 187 tests, db 83 (92.7%); `verify --strict` 14/14; mutation checks caught (claim without `completed_at IS NULL`; completeness guard removed; goal bonus repeated; cap ignored) | T-026a (this PR): `create` mixes due cards into the lesson (GQ18) and stores the queue (DBQ9, `0009`); `answers` persists hearts (GQ19) and returns the live combo — engine 467, db 91, api 218 tests on PG 18.4; mutation checks caught (queue membership dropped; hearts grace bypassed). `create` takes an `Idempotency-Key` and stores it, so a retry — even after a restart — returns the same session rebuilt from `item_ids` (this PR; API 224 tests, mutation caught). Still out: tiered difficulty and `07 §5.4` adaptation (no tiered content); achievements (T-039) return `[]`; concurrency between two simultaneous completions relies on the `streaks` row lock and is not load-tested; device |
| **T-058 account deletion (half of T-058)** | 🟡 API done (this PR) | `POST /v1/me/delete` (`confirmText: 'DELETE'`) anonymises in one transaction (DBQ5 b; field list in `06 §17`): personal fields cleared, identities / refresh tokens / devices deleted, `token_version` bumped; ledgers untouched; `0011` lets the tombstone have no email; 3 API + 2 db tests on PG 18.4 (the token dies at once, the email signs nothing in and can register again, the review history survives); mutation caught (no `token_version` bump) | **Export added (this PR):** `GET /v1/me/export` returns the `ExportBundle` (account, XP, pearls, streak, lessons, trees, achievements, SRS cards with lemmas, word journal; notes and certificates empty until built), JSON only (delegated); 3 API + 3 db tests; mutation caught (another learner's cards leaking in). Still: the in-app screens; device |
| **T-056 entitlements endpoint** | ✅ done (this PR) | `GET /v1/billing/entitlements` returns the engine's `entitlementsFor([])` — the free tier — as the `08 §6` contract, `no-store`; the app gains `getEntitlements`; 2 API tests on PG 18.4 | nothing reads it on a screen yet (paywall hints arrive with metered features) |
| **T-027a learning components** | ✅ built (this PR) | `ExerciseShell`, `HeartRow`, `OptionChip`, `WordTile`/`TileTray`, `BlankInput`, `MatchGrid`, `AudioButton` + injected `AudioProvider` / `LocaleProvider`; ui 93 tests (96.5% / 92.5%), stories for every state in both themes, `build-storybook` passes; mutation caught (MatchGrid reporting pairs reversed). Implemented by Cursor Agent (grok-4.7-high), reviewed by Claude | native rendering and 60 fps on a device; T-027b wires them into the lesson screen |
| **T-027b lesson flow** | 🟡 built (#125); device pass pending | The lesson walks the whole queue (GQ23: a miss goes to the end with `attemptNo + 1`, nothing is dropped), all five server-graded types through one `ExerciseBody`, then `complete` and a results screen (XP, pearls, streak, tree GP/stage, daily goal, one CTA from `nextSuggestion`); `OUT_OF_HEARTS` → its copy and home. The review screen renders the same five types. `expo-audio` 58.0.12 (playback only: no microphone, no background service) behind `src/platform/audio.ts`. One idempotency key per attempt, held with its body across retries. Mobile 106 tests, i18n 48; 2 mutations caught (a miss dropping the item; chip → wrong answer kind); Metro export 4.6 MB, fonts 15/15 | **device** (Android, Expo Go); live API walk; `attemptNo` > 10 would 422 (hearts run out first in practice); `match_pairs` miss shows no answer line (`expected: []`, P50); mistake-ledger CTA goes home |
| **T-036 home screen** | 🟡 built (#128); device pass pending | Replaces the T-006 shell: streak as served (P55) with a not-yet-today hint, a static `GoalRing` (new in `packages/ui`, token sizes, story + test), continue card from `nextLessonId`, due-reviews card, active tree (species, stage, progress), today's three quests with an idempotent chest claim; three independent queries with their own skeleton/problem card, refetch on focus; `SEED_LESSON_ID` removed. ui 98, mobile 117, i18n 48 tests; 2 mutations caught (ring clamp; chest state order); Storybook + Metro (4.6 MB) build | **device**; live API; tab bar; tree art (T-042); goal-ring sweep and other motion moments |
| **T-039b achievements UI** | 🟡 built (#132); device pass pending | Generic `AchievementBadge` (tier rings `badge/bronze|silver|gold`, both themes, contrast-tested; locked state) and a static `Toast` (`duration.toastDismiss`) in `packages/ui`; `/achievements` grid (unlocked newest first, then locked), reachable from home; one toast per unlock on lesson results (ids mapped via `GET /v1/achievements`, duplicates and unknown ids skipped). tokens 71, ui 106, mobile 127, i18n 48; 2 mutations caught (dedupe; bronze contrast); Metro 4.6 MB. By Grok (run interrupted once by host memory, resumed), verified by Claude | device; unlock dates use the UTC calendar day (a late-evening unlock can show the previous Dhaka day); rickshaw-art badges (commissioned) |
| **T-058b account screens** | 🟡 built (#133); device pass pending | `/account` (from home): export via `GET /v1/me/export` → OS share sheet (RN `Share`, no new dependency); delete requires typing `DELETE`, optional reason, single-shot `POST /v1/me/delete` (a 401 from it counts as done), then `SessionManager.forgetAccount` (clears session + signed-out flag; an epoch stops an in-flight refresh writing the old tokens back) and the app restarts as a new guest. mobile 138, i18n 48; 2 mutations caught (epoch guard; confirm text); Metro 4.7 MB. By Grok, verified by Claude | **device** (share sheet, live delete round trip); T-058 is then done |
| **T-033 unit map** | 🟡 built (#134); device pass pending | `/path` from the home continue card: every unit + live lesson from `GET /v1/learn/path` (#129) in a FlashList (`@shopify/flash-list` 2.3.2, Expo SDK 58's pin) with stable keys and `getItemType`; `PathNode` in `packages/ui` (complete / current / locked, zig-zag lanes); complete/current open the lesson, locked is disabled with a spoken reason; jump-to-current button, first load lands on current, reduced motion respected; refetch on focus. ui 113, mobile 146, i18n 48; 2 mutations caught (jump target; zig-zag lanes); Metro 4.8 MB. By Grok, verified by Claude | **60 fps on the 2 GB floor device (I7)**; device; river art + hilsha; unit icon/colour not drawn |
| **T-045c Mistake Ledger screen** | 🟡 built (this PR); device pass pending | `/mistakes` (home due-reviews card, and the results screen's `mistake_ledger` suggestion): open mistakes with infinite scroll, progress toward clearing from `MISTAKE_LEDGER.resolveAfterCorrects` (mobile now depends on `@boro/learning-engine`, as `§3.2` intends), empty state; `/mistakes/retry` walks up to 10 once with `ExerciseBody`, one idempotency key per item held with its body, cleared / not-yet feedback, summary; `MISTAKE_NOT_FOUND` skips. mobile 160, i18n 48; 2 mutations caught (skip detection; cleared count); Metro 5.0 MB. By Grok, verified by Claude | device; offline (T-032) |
| **Path read API** (T-033 prerequisite) | ✅ done (this PR) | `GET /v1/learn/path` (AQ15): units + lessons in teaching order, `complete`/`current`/`locked` from engine `pathStatuses` (P60, property test), titles from `translations` (bn+en or null), no N+1. 4 API + 2 db tests on PG 18.4; the path's current equals progress's next lesson (tested); mutation caught (lesson order reversed). Found and fixed: units sharing an ordinal made the two disagree | the unit-map screen (T-033); refusing a locked lesson at `create` |
| **T-045 Mistake Ledger — write side** | 🟡 done (#127) | Every miss collected in the same transaction as its review, from lessons and review grades (I3); exit after 2 counted corrects on later local days (P58, engine `mistakeStep` + property test); `0012` adds `mistakes.last_event_on` (DBQ10). Engine 496, api 246, db 110 on PG 18.4; mutations caught (spacing check removed; review path not writing) | **read side**: `GET` the grouped ledger, the retry quiz (`02 §8.2`, 10 items), the screen; mistakes are not yet in the data export (T-058) |
| **T-045b Mistake Ledger — read + retry API** | ✅ done (this PR) | `GET /v1/review/mistakes` (keyset, display strings), `GET …/retry` (10, live + server-graded, no answer key), `POST …/{exerciseId}/answer` (idempotent, one transaction, no rewards — P59), `MISTAKE_NOT_FOUND`. api 265, db 117 on PG 18.4; 2 mutations caught (list order; itemId guard). By Grok, verified by Claude | the screen (T-045c); a retry that matures a card is not journaled; rewards for retries (founder, P59) |
| **Forest read API** | ✅ done (#122) | `GET /v1/forest` (engine `forestScore`, `treeVisual`) and `GET /v1/forest/trees/{id}/journal` (keyset-paginated, newest first, `forgotten` per P54); 4 API + 4 db tests on PG 18.4; mutation caught (keyset boundary skipping rows) | wilt (P54); the forest scene (T-042) and journal UI (T-043); device |
| **Progress read API** (T-036 prerequisite) | ✅ done (this PR) | `GET /v1/me/progress` (AQ14): today's XP, goal, lessons and reviews from `user_xp_daily`; streak as of today (P55, engine `liveStreakLength`, 3 unit tests); pearls; total XP; due reviews; next lesson. 4 API + 2 db tests on PG 18.4; mutation caught (serving the stored streak length) | the home screen itself (T-036); device |
| **T-012** `03-select` | 🟡 code done (#124); packs in draft (#121) | `selectMvpWords` per `21 §5` (A1→A2 by frequency, definition required, 1,100 + 400), BD packs read from `tools/content/bd-packs/NN-*.txt`, priority packs first (P56); writes `mvp-words.jsonl` + `select.report.json`, byte-identical on rerun; 8 tests, select.ts 92% branches; 2 mutations caught (priority order, spine dedupe). **Real run 2026-11-19** (fetched sources → 7,088 joined rows, + the 3 draft packs): 1,196 words = 1,100 spine (804 A1, 296 A2) + 96 BD (145 listed, 49 already in the spine), 57 `needsDefinition` | 15 of 18 packs not drafted; the 3 drafted need the founder's I6 read (#121) |
| **T-013** `04-enrich-ai` | 🟡 pipeline done (#126); **blocked on CSQ6** (vendor) | Verbatim `§6` prompt + `PROMPT_VERSION`, Zod validation of the prompt's schema and mnemonic rules, one retry, quarantine to `failed.jsonl`, resume by lemma (P57), `model`/`promptVersion`/`timestamp`/tokens on every row; model call injected (`CompleteFn`). 12 tests with a fake model; 2 mutations caught (no retry; resume ignoring prompt version) | the vendor adapter + `04-enrich-ai.ts` entry (CSQ6); definitions for 57 words (CSQ7); never run against a real model |
| **T-040 rank insignia** | 🟡 data served (#138) + component built (this PR); not on a screen yet | `GET /v1/me/progress` returns `level.rank` (AQ17). `RankInsignia` in `packages/ui`: placeholder silhouettes for the 4 stages, stage-4 gold gill rim, 5 sub-level pips, sizes `xs`/`sm`/`lg`; tokens `rank/beginner` `silver.500`, `rank/medium` `teal.600`, `rank/advanced` `gold.700` (the lowest gold clearing 3:1 — `gold.500` is 1.71:1), `rank/pip-empty`, all in the contrast gate in both themes; bn + en spoken label with Bangla digits; ui 120 tests, `RankInsignia.tsx` 100% lines; Storybook builds; contrast mutation caught | silhouettes not judged by eye (placeholder art until commissioned); wiring next to the XP total on home; device |
| **T-022 placement** | 🟡 API done (this PR); screen next; **AQ20 open (founder, I3)** | `POST /v1/assess/placement` (start/resume) and `/{id}/answers` (server-graded, in order) — AQ19; engine `placementFinished` + `levelAfterPlacement` (property tests: never lowers a level); 9 integration tests on PG 18.4 (no form → 404, authoring order and no keys, resume, perfect run → Beginner 5 at the ceiling, early stop after 3 wrong, replay, privacy, 30-day retake that keeps the higher level, 1-day expiry); API 274 tests, 94.1%; 2 mutations caught (level floor, retake window) | placement screen; real placement content (15 authored items, I6); SRS writes pending AQ20; device |
| **T-021 onboarding** | 🟡 API done (this PR); screens next | `POST /v1/me/onboarding` (AQ18): reason (the docs' five — code realigned) + daily goal → engine XP target; 5 integration tests on PG 18.4 (completes onboarding, engine target, replace on repeat, guest, 422 on an unknown reason or a client XP number, 401); mutation caught (goal ignored) | onboarding screens (mobile); founder read of the new bn reason copy; device |
| **T-028 the other five types** | 🟡 grading done (this PR); rendering next | Engine `gradeAnswer` grades `word_form` (normalised exact), `type_translate_en` / `dictation` / `mnemonic_recall` (fuzzy, `07 §3.3`), `error_correct` (span IoU ≥ 0.6 and a fuzzy fix — GQ24); `spanOverlap` property tests; engine 507 tests, 99.06%; two mutations caught. The API serves only `CLIENT_RENDERED_TYPES` (the five the app draws), so nothing new reaches the phone until its renderers land | mobile renderers for the five, and widening `CLIENT_RENDERED_TYPES` in that PR; generators (T-016); device |
| **T-040 rank insignia** | 🟡 data served (this PR); component next | `GET /v1/me/progress` returns `level` (`band`, `subLevel`, `thetaOverall`, `rank` from the engine's `rankBadge`) — AQ17; 2 integration tests on PG 18.4 (new learner = Jatka 1/5; beginner 4 → Kishor, advanced → Boro); API 266 tests, 94.1%; mutation caught (band ignored) | `RankInsignia` component (brief written, `.agents/briefs/T-040.md`); not shown on any screen yet; device |
| **T-034 checkpoint** | 🟡 engine (#145) + API (this PR); screen next | GQ25 (`07 §15`): first-attempt score, pass at 70%, never a hard block, GP once per checkpoint from the ledger, repair set of ≤ 3 same-unit lessons by misses. `complete` returns `checkpoint` (null for other lessons); 4 integration tests on PG 18.4 (authoring order; 75% passes and pays 15 GP once, a second pass pays nothing; 50% fails, pays nothing, offers the two lessons teaching the misses in order; a pass after a fail pays); API 270 tests, 94.2%; mutations caught (paid-before ignored; last attempt scored instead of first) | the results-screen repair offer; checkpoint content; skills in repair matching; device |
| T-014→T-018 content pipeline | ⬜ not started | — | — |
| **T-070a admin auth (API)** | 🟡 PR open — **founder security review** (AQ16) | Cookie session (stateless HMAC, `token_version`-revocable), CSRF header, RBAC guard failing closed, per-IP + per-account login limits, audit rows, off without `ADMIN_SESSION_SECRET`, `admin:seed` script. 9 API integration + 5 unit + 3 db tests on PG 18.4; 3 mutations caught (undecorated route allowed; token-version check skipped; account lockout removed) | Cloudflare Access / IP allowlist (T-010); the admin SPA (T-070b) |
| T-070b→T-074 admin CMS | ⬜ not started | — | — |

---

## 3. How to run things

```bash
pnpm install                      # pnpm 10, node 22.19 (.nvmrc)
pnpm lint && pnpm typecheck       # 16 workspace tasks
pnpm test                         # 768 tests
pnpm format:check

pnpm --filter @boro/tokens tokens:contrast     # the 04 §3.4 gate
pnpm --filter @boro/db migrate:dry             # one transaction, rolled back
pnpm --filter @boro/db verify:strict           # counts every object against docs/06
pnpm --filter @boro/ui storybook                # both themes, 100/130/200% type, lite, reduced motion
pnpm --filter @boro/mobile build                # real Metro export + font budget check
```

`DATABASE_URL` is the only variable the tests need. **Booting the API** also needs `JWT_PRIVATE_KEY`
(RS256, ≥ 2048-bit, no default — `pnpm --filter @boro/api keys:dev >> apps/api/.env` makes a local one);
`GOOGLE_CLIENT_IDS` is optional, and Google sign-in answers 503 without it. **Never commit a `.env`.**

**No Docker on a Windows box?** `embedded-postgres` (npm, PG 18.4) in a scratch directory, `initdb`
+ `pg_ctl -o "-p 5433" start`, create the five extensions from `infra/postgres-extensions.sql` minus
`vector`, then `pnpm --filter @boro/db migrate:shimmed`. This is how T-019's integration suite was run.

---

## 4. What each package is for

| Package | Ring | Holds | Watch out for |
|---|---|---|---|
| `packages/tokens` | 0 | colour, type, space, motion, **font faces**, perf thresholds | imports nothing; `textStyle` emits a FACE (`Inter_600SemiBold`), never a bare family |
| `packages/schemas` | 0 | every DTO, the 58 problem codes, all 30 exercise types | a change here bumps the API version |
| `packages/learning-engine` | 1 | FSRS, θ/IRT, XP, streak, hearts, GP, forest, selection | **pure** — no clock, no RNG, no I/O; lint-enforced |
| `packages/db` | 3 | Drizzle schema for 125 tables, migrations, partitions | schema files are generated from `docs/06` by `tools/extract-schema.mjs` — edit the doc, re-run, don't hand-patch |
| `packages/i18n` | 3 | bn + en catalogue, problem-code copy, Bangla numerals | `en` is typed `Record<BnKey, string>`, so a missing translation will not compile |
| `packages/analytics` | 3 | 40-event typed registry, sinks | `emit()` will not compile for an unregistered name |
| `packages/ui` | 4 | primitives, theme provider, lite mode | the theme provider lives here, not in the app — see §5 |
| `packages/identity` | 3 | the Google ID-token adapter (`05 §13`: timeout, one retry, breaker) | the only code that talks to Google; the API receives a verdict, never a JWKS |
| `apps/api` | 2/4 | NestJS on Fastify | `/health`, T-008's learn routes (dev shim only), and `/v1/auth/*` + `/v1/me` on `feat/api-auth` |
| `apps/mobile` | 4 | Expo SDK 58 + Expo Router | local imports are EXTENSIONLESS here, unlike `packages/*` — see §5 |

---

## 5. Decisions taken that are not in the docs

Each of these was forced by something real. If one is wrong, change it — but read the reason first.

| # | Decision | Why | Where |
|---|---|---|---|
| P1 | `textStyle` emits a registered face name, not a family | Android does not synthesise weights: `{fontFamily:'Inter', fontWeight:'600'}` loads Regular and fakes bold, which is worse on conjuncts than on Latin | `packages/tokens/src/fontFaces.ts` |
| P2 | `Text` splits mixed-script runs into one node per script | `04 §4.1` prescribes a CSS font stack, which React Native has no equivalent for. Without this, Bangla inside a Latin run falls to an OS font and loses `lineHeightBn` | `packages/ui/src/text/script.ts` |
| P3 | দাড়ি (U+0964) is treated as neutral, not Bangla | It lives in the DEVANAGARI block. Classifying it by block put the Bangla full stop in Inter | same |
| P4 | The theme provider lives in `packages/ui` | The primitives need the theme at render time and `packages/*` may never import `apps/*` (§3.1). `apps/mobile` mounts it | `packages/ui/src/theme/` |
| P5 | Haptics are injected into `packages/ui`, not imported | A device module is a ring-3 adapter concern (§3.3). The MVP implementation is inert | `apps/mobile/src/platform/haptics.ts` |
| P6 | Fonts are imported by per-weight subpath | The package root re-exports every weight and italic; importing it bundled **62 TTFs instead of 15** | `apps/mobile/src/fonts/fonts.ts` |
| P7 | `disableHierarchicalLookup` stays OFF in Metro | The usual monorepo setting, but pnpm's isolated store needs the upward walk — with it on, `react-native` cannot resolve its own `invariant` | `apps/mobile/metro.config.js` |
| P8 | A Metro resolver rewrites `.js` specifiers to their `.ts` source | `packages/*` use the `.js` suffix TS and Node ESM want; Metro will not map it | same |
| P9 | `apps/mobile` local imports are extensionless | Metro resolves extensionless; the `.js` convention stays in `packages/*` | same |
| P10 | `react-native-svg` is stubbed in the web test and story pipelines | Its entry reaches Flow-typed RN internals the `react-native-web` alias does not cover | `packages/ui/src/__tests__/svgWeb.tsx` |
| P11 | `eslint-plugin-react-hooks` added with both rules as errors | Not style: Reanimated's `useAnimatedStyle` throws outside Metro without an explicit dependency array | `eslint.config.mjs` |
| P12 | The buffered analytics sink is bounded at 500, oldest dropped | A week offline is normal under I2; progress lives in Postgres regardless | `packages/analytics/src/sinks.ts` |
| P13 | `apps/mobile` coverage threshold is 0, with reasons recorded | Nothing here runs outside Metro yet; testing no-ops would raise the number and prove nothing. **Raise to 70 when T-008 lands.** | `apps/mobile/vitest.config.ts` |
| P14 | Five of my own analytics event names were renamed | They lacked an object and broke `05 §11.1`'s `domain.object_action` convention | `packages/analytics/src/events.ts` |
| P15 | ~~**A dev-only identity header for T-008**, guarded three ways~~ **Deleted 2026-11-18 (T-020).** | T-008 precedes auth in `22`'s chain but needs a learner id. The flag defaults off, `loadEnv` refuses to boot with it on in production, and the learn routes are not registered without it. **Outlived T-019 — see P19.** | `apps/api/src/common/auth/dev-learner.ts` |
| P16 | A contract violation in the server's own response is `INTERNAL`, not 422 | The response parse is worth keeping — it catches bad content — but the failure is ours, not the caller's | `apps/api/src/modules/learn/learn.service.ts` |
| P17 | The T-008 fixture upserts and has **no teardown** | Every delete reaching a ledger row is rejected by the append-only trigger, so tests take a fresh learner each instead of cleaning up | `packages/db/src/seed/mvp.ts` |
| P18 | `migrate --allow-shims` and `scripts/dev-db.sh` for a local PG 16 box | `06 §0`'s two shims, applied explicitly and printed, with what they cost stated. CI uses PG 18 + pgvector and needs neither | `packages/db/scripts/` |
| P19 | ~~The learn routes stay behind the P15 shim after T-019, not `AuthGuard`~~ **Done 2026-11-18: behind `AuthGuard`.** | The app has no way to obtain a token until a sign-in or guest screen exists (T-020/T-021); moving them now breaks the T-008 device check before it has run. **Move them and delete the shim in T-020** | `apps/api/src/app.module.ts` |
| P20 | A refresh token is bound to the device it was issued to | `RefreshRequest` already carries `deviceInstallId`; a token presented from another install is a stolen token, so the whole family is revoked. Not in `05 §7.2` — it is stricter than the doc | `auth.service.ts` `refresh()` |
| P21 | A wrong password and an unknown email return the same code, and both run Argon2 | `05 §7.3` credential-stuffing control: neither the response nor its timing says which emails have accounts | `auth.service.ts` `login()`, `password.ts` |
| P22 | A new Google account is created only when Google says `email_verified` | Accounts are keyed on email; otherwise anyone could squat an address and lock its owner out of signing up | `auth.service.ts` `signInWithGoogle()` |
| P23 | No `Idempotency-Key` on the auth routes | None awards anything. A retried sign-in makes a second session, which is harmless; a retried refresh with the same token *is* the reuse the rotation scheme detects | `auth.controller.ts` |
| P24 | A guest is identified by its **own access token** on `register` / `google`, not by `MergeGuestRequest` | `MergeGuestRequest { guestUserId }` puts a claim in a body that proves nothing about who holds that guest. Left exported but unused — removing a schema export is a contract change | `auth.guard.ts` `OptionalAuthGuard` |
| P25 | The install id is a guest's only credential, and stops being one at upgrade | Idempotent guest start (`03 ON-6`) needs a stable key; a random UUID that leaves the device only for this API is enough for a guest. `upgradeGuest` deletes the `guest` identity in the same transaction, so it can never sign anyone into a full account | `packages/db/src/queries/auth.ts` |
| P26 | On a route that accepts an optional token, a **present but bad** token is a 401 | Otherwise a guest whose token expired would sign up into a NEW account and strand its own progress | `OptionalAuthGuard` |
| P27 | A retried upgrade answers as a sign-in — but only with the password | `03 ON-6` asks for idempotency; a lost response must not leave the learner facing a 409 for their own email. A leftover guest token alone is not enough | `auth.service.ts` `register()` |
| P28 | A guest's `display_name` is `''` | `user_profiles.display_name` is NOT NULL; the client shows its own placeholder until onboarding asks (T-021), as for a Google account with no name | `auth.service.ts` `startGuest()` |
| P29 | The review queue groups a word-sense card by its own sense id for `07 §2.6`'s per-skill cap | A word sense has no skill; grouping all vocabulary into one bucket would cap a vocab-heavy day at a handful of words. Per-sense grouping means the cap never binds on vocabulary until GQ11 is answered | `review.service.ts` `skillKeyFor` |
| P30 | One live exercise that fails the contract makes the whole review queue `INTERNAL` | Same rule as P16 — bad content is our bug and should be loud. The alternative (skip the card silently) would hide broken content from the quality dashboard | `review.service.ts` `parseOwnResponse` |
| P31 | Content pipeline output lives in `tools/content/.cache/raw/` and `tools/content/out/stage/` | Those paths were already gitignored; `21 §3`'s `data/raw` / `data/stage` map onto them. The fetch script is `fetch-sources`, because `pnpm … fetch` is pnpm's own command | `tools/content/package.json` |
| P33 | The app starts its guest **lazily**, on the first call that needs a learner, not at launch | A launch that waits on the network is a blank screen on 3G and a crash offline (I2). The first lesson fetch needs the network anyway | `apps/mobile/src/auth/session.ts` |
| P34 | A full account whose refresh is rejected is **signed out and stays signed out**; it is never replaced by a new guest | A silent new guest would show an empty account and make the real one look lost. A guest, whose credential is its install id, resumes instead. `TODO(spec)`: T-021's sign-in screen is where the signed-out state goes | same |
| P35 | Token operations are single-flight per process | Two screens refreshing at once present one rotated refresh token twice; `05 §7.2` reuse detection then revokes the whole family and signs the learner out | same |
| P36 | `complete` scores from the answers the **server recorded** (`srs_reviews.session_id`), never the request's `answers` summary | I8: the summary is the client's claim. It stays in the contract for offline reconciliation (T-032) | `learn.service.ts` `completeSession` |
| P37 | `complete` is refused (`422 SESSION_INCOMPLETE`) until every queued item was answered correctly once; the refusal rolls the claim back | Otherwise start-then-complete farms completion XP, 8 GP and 2 pearls with no learning. The code and its bn/en copy (`error.sessionIncomplete`) were added 2026-11-18 — delegated to Claude | same |
| P38 | The first tree (Hijol) is planted on the learner's first completion, at 0 GP | `03 §7.2` ties it to account creation; planting lazily is indistinguishable to the learner and needs no write at sign-up. Later trees are only ever planted by the learner (GQ16) | `packages/db/src/queries/completion.ts` `activeTree` |
| P39 | A completion's local day comes from `clientCompletedAt`, capped at server now | An offline lesson finished at 23:50 must land on that day (I2), and a future timestamp can mint nothing | `completeSession` |
| P40 | Each ledger row's idempotency key is `<request key>:<ledger>:<source>` | The ledgers' unique `(user_id, idempotency_key)` indexes then reject a replay row by row, as a second guard behind the session claim | `completion.ts` `persist` |
| P41 | `nextSuggestion`'s "due reviews" counts due non-new, non-suspended cards, not only servable ones | Approximate on purpose: the GQ12 servable filter needs the exercise pool. Worst case the learner is sent to a review queue that is shorter than the badge | `completion.ts` `loadState` |
| P42 | A graded review lands on `min(clientTs, now)`: its local day, its schedule and its due check | P39's rule for lessons, so an offline review counts on the day it was done and a future timestamp mints nothing | `grade.service.ts` |
| P43 | Grading refuses (`422 VALIDATION_FAILED`) an item that is not a live exercise for that card's sense or skill | Otherwise a learner could grade a hard card with an easy item from another card. Delegated to Claude: no dedicated code, since no learner can hit it through the app | same |
| P44 | Lesson `complete` and review `grade` append rewards through one function, `persistRewards`, after one `loadDay` that takes the learner lock | Two copies of "how a GP row reaches a tree" would drift; one lock order means two rewards for a learner always serialise | `packages/db/src/queries/completion.ts` |
| P45 | Lesson `complete` returns `questProgress: []`; the client reads `GET /v1/quests/today` after a lesson | Quest progress is derived on read (GQ20), so a second copy in `complete` would only be a cache that can go stale. Delegated to Claude | `learn.service.ts` |
| P46 | `weakestSkill` and `followCount` are passed to the quest draw as `null` and `0` | No skill-mastery estimate is computed in v0.1 and social is v0.2; the draw stays correct, just unbiased | `quests.service.ts` |
| P47 | Achievement unlocks run after the reward commits, and a failure there is logged, not returned | The reward is already paid; a 500 would make the client retry into `SESSION_ALREADY_COMPLETE`. Unlocks are derived, so the next reward heals a missed one | `apps/api/src/modules/achievements/unlock.ts` |
| P48 | Counts on the review screen use Bangla digits whenever the locale is `bn` | `04 §4.3` makes Bangla numerals a setting, but it has no screen yet; the home screen already shows Bangla digits. Revisit when Settings lands. Delegated to Claude | `apps/mobile/src/review/session.ts` |
| P49 | The review header counts the cards the screen will show, not every card served | Until T-027 renders more types, a non-`mcq_text` card is skipped; counting it would promise "আজকের ৫টা" and show 3 | `apps/mobile/app/review.tsx` |
| P50 | The server grades five types through one engine dispatcher, `gradeAnswer` (`07 §3.2`); anything else is `EXERCISE_TYPE_UNSUPPORTED` before any write | A lesson answer, a review grade and an offline replay must score an item identically. `match_pairs` is all-or-nothing; a `fill_blank` chip is resolved to its text server-side | `packages/learning-engine/src/scoring/grade.ts` |
| P51 | A `fill_blank` answered by tapping a chip is not production, so it never earns `EASY` | `07 §2.2` keeps `EASY` for produced answers; a tap is recognition even when the type is a production type. Delegated to Claude | `isProductionAnswer` |
| P52 | Account deletion is immediate, not a 30-day grace | `05 §10` says PII goes "within 30 days"; immediately is stricter and needs no job. No undo window exists in the spec. Delegated to Claude | `anonymiseUser` |
| P53 | The learning components' edge behaviours (T-027a): a chip answer is `{ kind: 'chip', id }`; re-tapping the chosen chip clears it; only the first `___` is the gap; `chips: []` is a text field; the prompt shows the current locale; a right-column tap with nothing armed does nothing; an unknown tile id stays removable; `HeartRow` does not cap at 5; only `lite` picks low-quality audio; a press while playing stops | Raised by the worker as `TODO(spec)`; accepted as recommended defaults under the founder's 2026-11-18 instruction | `packages/ui/src/learning/` |
| P54 | A journal word is `forgotten` when its card is back in `relearning`; `vigour` is served as stored | `03 §7.5`'s "words I've forgotten" needs a rule; relearning is the honest lapse signal. The wilt job (`07 §13.3`) is not wired: the spec leaves open how wilt and recovery combine over time, and nothing reads vigour until the forest scene (T-042) — it lands there. Delegated to Claude | `forest.service.ts` |
| P55 | The home screen shows the streak **as of today**: the stored length when last active today or yesterday, or two days ago with a freeze held (it will cover the gap, `07 §9.3`); otherwise 0. Nothing is written — the break is recorded on the next qualifying action, and `longestLength` is kept (I4) | The stored length only moves when the learner acts (`resolveStreak`), so a learner back after a week would see their old streak as if it were alive. Delegated to Claude | engine `liveStreakLength`; `GET /v1/me/progress` (AQ14) |
| P56 | `03-select`: the three priority packs (01, 02, 18) are read first so the 400 cap never cuts them; a pack lemma already in the spine is kept once, as spine, and every word carries the packs that list it; a pack lemma the lexicon knows but cannot define keeps its IPA/level and is marked `needsDefinition` | `21 §5`'s sketch slices the BD list in input order, which with all 18 packs would cut Interview (18) — a priority pack. Pack membership is what T-071's editor and pack screens show. Delegated to Claude | `tools/content/src/select.ts` |
| P57 | `04-enrich-ai` sends **one word per request**, 20 requests in parallel per batch; a word gets one retry, then is quarantined; `enriched.jsonl` and `failed.jsonl` are rewritten atomically after each batch; resume skips lemmas already enriched **at the current `PROMPT_VERSION`** | `21 §6.1` says "20 words per request", but the `§6` prompt (required verbatim) takes one `WORD`. Batching the requests keeps the prompt verbatim and still limits a bad response to one word. An atomic rewrite means a crash never leaves a half line that breaks the next run. Delegated to Claude | `tools/content/src/enrich.ts`, `run.ts` |
| P58 | Mistake Ledger (`03 RV-2`): every graded miss — lesson answer or review grade — opens the learner's row for that exercise (or reopens a resolved one) and restarts the count. A correct counts only on a **later learner-local day** than the last counted event (the miss or the last counted correct), so the in-lesson re-ask (GQ23) and same-day repeats do not count; the second counted correct resolves the row. The ledger moves in the same transaction as the review, so a replay cannot double-count | RV-2 says "2 consecutive corrects at ≥ 1-day spacing" without saying spacing from what, or in whose day. Local days match how streaks count (`07 §9.3`). Needs `mistakes.last_event_on` (DBQ10). Delegated to Claude | engine `mistakeStep`; `packages/db` `writeMistake` |
| P59 | Mistake Ledger read side: `GET /v1/review/mistakes` lists **open** mistakes newest first (keyset), with `givenAnswer`/`expectedAnswer` as display strings built from the item's own content; `patternLabel` is null and grouping by error pattern is deferred until reviewed error-pattern content exists. `GET …/retry` serves up to 10 (`02 §8.2`), oldest first; `POST …/{exerciseId}/answer` grades through the same card store and ledger rule (I3) and **awards nothing** — no XP, GP, pearls, hearts or streak | `03 RV-2` and `02 §8.2` say what the ledger is, not what a retry pays; paying nothing is the conservative reading and keeps the reward paths untouched. Known gap: a card that matures through a retry gets `matured_at` but no journal entry (journaling runs on the reward paths). Delegated to Claude | `apps/api/src/modules/review/mistakes.*` |
| P60 | Path node states: a lesson finished at least once is `complete` (and stays so — I4); the **first** unfinished live lesson in teaching order is `current`; every other unfinished lesson is `locked`. Teaching order is unit ordinal, **unit id**, lesson ordinal, lesson id — the unit id breaks an ordinal tie so a unit's lessons stay together, and `findNextLesson` uses the same order, so the path's `current` is always the home screen's next lesson | The spec shows locked/current/complete (`03 PA-1`) without the rule. This is the rule `findNextLesson` already applied; the tie-break fixed a real disagreement found in testing when two units shared an ordinal. Starting a locked lesson is not yet refused by the server (open). Delegated to Claude | engine `pathStatuses`; `packages/db` `loadPath`, `findNextLesson` |
| P61 | No AI attribution in git: no `Co-authored-by:`/"Generated with"/"Implemented by" line naming an assistant, no branch named after one; branches are `<type>/<kebab-summary>` | Founder, 2026-11-19: history and branch names should read as industry-standard; AI tools are not authors. Overrides any tool's attribution default. Commits before 2026-11-19 keep their trailers — rewriting `main` would need a force-push | `CLAUDE.md §11`, `11 §3.4`, `tools/git/`, commitlint `no-ai-attribution`, CI `hygiene` job |
| P32 | IPA writes `R` as `r`, not `ɹ` | Part of CSQ5's "standard conversion": `21 §4` already wrote `ER` as `ɜr`, so `ɹ` put two symbols for one sound in one word. Learner dictionaries use `r` | `tools/content/src/arpabet.ts` |

---

## 6. Defects found and fixed — so they are not reintroduced

All of these were mine unless marked. Each has a test now.

| What | Why it mattered |
|---|---|
| `clientTs` alone is not a total order | Two reviews in the same millisecond replayed differently, so `11 §8.2`'s "replay reproduces the card" was false. Fixed with a `sequence` tiebreaker — **`11 §8.2` should say "(clientTs, id) order"** |
| `updateTheta` dropped the prior precision | One 50/50 item moved θ by 1.7 and saturated the ±0.35 session cap on the *first* item of every session, so θ ratcheted regardless of evidence |
| `ts-fsrs@6` ignores `maximum_interval` on `fsrs().next()` | An `EASY` on a very late card returned 375 days against a 365 policy. Clamped in the adapter |
| `isExpired('')` returned true | `Number('') === 0`. The partition prune step would have **dropped a partition it could not identify** |
| The migration dry run rolled back per migration | `0002` could not see `0001`'s tables on a fresh DB, so CI would have failed for its own reasons |
| The ring dependency rule enforced nothing | Three holes at once: a v5 API that matched nothing, `checkAllOrigins` needed for pnpm symlinks, and relative paths unchecked. `tools/architecture/rings.test.ts` now runs ESLint as a subprocess and proves it |
| `breakTypeRuns` could not fix a run it had passed | Found by a property test with a 6+5+1 queue |
| `levenshtein` measured UTF-16 length before splitting code points | Would have over-penalised Bangla conjuncts |
| `canonicalizeBn` missed ড়/ঢ়/য় | Bangla nukta forms are composition-excluded, so they are 2 code points under NFC |
| A 5xx `HttpException` message leaked as `detail` | An upstream error string reached the client. `detail` is 4xx-only now |
| `name in EVENTS` walked the prototype chain | A client posting `{"name":"toString"}` passed the registry check and crashed on `.safeParse` |
| Importing a font package root | 62 TTFs in the APK instead of 15 |
| `SessionMode` had eight values; the DB enum has six | Four of them could never be stored. I had invented `timed`, `repair`, `checkpoint` and `placement` and dropped `lab` and `journey` |
| `CardState` omitted `suspended` | `07 §2.6` reaches it at 8 lapses, so a real response could not be serialised |
| `CardState` in `learn/review.ts` built an import cycle | It typechecked and threw at runtime (TDZ). It lives in `common/primitives.ts` now |
| A stale `__arch_probe__.ts` broke an unrelated build | The rings test cleans up after itself, but a killed run left one behind. It now cleans up before as well, and every tsconfig excludes the name |
| `turbo.json` did not declare `DATABASE_URL` | The integration suites silently skipped and the failure looked like a coverage problem |
| `@boro/db` tests raced the same way, and the checkpoint fixture raced on `lessons_unit_id_ordinal_key` | #141 fixed only the API suite. `packages/db` now seeds once in its own `globalSetup`, and `seedCheckpointUnit` re-reads the next ordinal and retries when a parallel file takes it. 3 of 3 fresh db runs pass |
| API integration specs raced inside `seedMvp` on a fresh database | Vitest runs spec files in parallel and each seeds in `beforeAll`; two first inserts of the same row collide on a NON-arbiter unique index (`units_course_id_slug_key`, `lessons_unit_id_slug_key`, `word_senses_word_id_ordinal_key`) as a 23505, and a whole file's suite is skipped — 2 of 2 fresh runs failed. Fixed with a Vitest `globalSetup` that seeds once first (`apps/api/src/__tests__/globalSetup.ts`); 3 of 3 fresh runs pass |
| The seed's `onConflictDoUpdate` set only some fields | A re-seeded row stayed half-old, and the first symptom was a contract violation three layers away |
| Two racing first Google sign-ins: the loser got `409` | `createAccount` inserts `users` before `auth_identities`, so same-account racers collide on the **email** and never reach the `identity_taken` branch the service handled. Found while writing `auth.spec.ts`; the service now looks the identity up on either conflict. **The test that proves it has not run yet** (T-019 row) |
| The idempotency interceptor scoped keys by `request.userId`, which nothing set, and by the route **pattern** | Every learner shared one key space, so a key collision would replay learner A's stored response to learner B and skip B's write; and one key reused on two sessions with the same body replayed the first session. Now scoped by `request.learner.userId` (set by `AuthGuard`) and the concrete URL. Found while moving the learn routes behind auth |
| Every screen drew under the Android status bar | SDK 54+ is edge to edge with no opt-out, and nothing reserved the inset. Found on a physical Android 14 phone; the root layout now wraps the stack in `SafeAreaView` (top + bottom) |
| A wrong answer never showed the right one | `05 §4.4` reveals `expected` once the item cannot be earned; the T-008 screen ignored it. Found on the same phone; it now says "সঠিক উত্তর: …" |
| The "Bangla never resolves to a Latin family" test went vacuous | Once faces carried a weight suffix, set membership was false for every input — it would have passed while Bangla rendered in Inter |

---

## 7. Blocked, and on whom

| Blocker | Owner | Detail |
|---|---|---|
| ~~GitHub access~~ | — | ✅ Resolved. 16 commits pushed, CI green on `main` |
| **Physical Android phone** | founder | `22 §12` requires one for anything user-facing. T-006 and T-007 are complete by every other measure and unverified on this one |
| **`11 §8.3` golden images** | — | A **release blocker**. The shaping half now runs in CI (HarfBuzz, all 8 conjuncts, all 3 Bangla families). The pixel comparison per OS version needs an emulator or device and does not exist |
| ~~DSQ1–DSQ5~~ | — | ✅ Decided 2026-11-17 (`04 §11.1`): `kelp.700` for white-on-success, `text/tertiary` → `silver.600`, `focus/ring` → `teal.600`, chart series 8 replaced, hairline floor clarified. Applied (FU-3); series 8 is `korai.500` |
| ~~DBQ1, DBQ4, DBQ5~~ | — | ✅ DBQ4 merged (#87). Decided 2026-11-17 (`06 §17`): DBQ1 groups 1+2 applied (`0006`, FU-5); DBQ5 **anonymise** — `T-058` unblocked |
| ~~AQ4, AQ7 (`07`)~~ | — | ✅ Decided 2026-11-17 (`07 §15.1`): one edit allowed on words ≤ 4 chars (**FU-1**); stay on `fsrs().next()`, `PLAN.md` D6 amended to FSRS-6 |
| ~~DBQ6~~ | — | ✅ Decided 2026-11-17: server-side guest upgraded in place; an existing account wins over a guest. Built in T-020 |
| ~~AQ8–AQ12 (`05`)~~ | — | ✅ Decided 2026-11-17 (`05 §16`): link Google after one password sign-in; revoke-only until T-055 push; looser per-IP limits; password min 8, HIBP v0.2; optional `platform` field now. **All pending (FU-4)** |
| ~~GQ11, GQ12, DBQ7~~ | — | ✅ Decided 2026-11-17: group vocab by earliest unit; badge counts only servable cards, orphans to T-072 (**FU-2**); DBQ7 fixed |
| ~~Doc wording~~ | — | ✅ Fixed 2026-11-18 (delegated to Claude): `06 §0` names all six append-only ledgers; `11 §8.2`, `22` and `CLAUDE.md §9` say "(clientTs, id) order"; `PLAN.md §10`'s counts (DBQ3) were already current |

---

## 8. What to do next, in order

Founder decisions of 2026-11-17 are recorded in each doc's open-questions table. They leave these
implementation follow-ups (**FU**), each small and each one PR:

| FU | What | Docs | Who |
|---|---|---|---|
| FU-1 | Engine: review types for the four unplaced MVP types (CQ6), quest backfill from volume (GQ9), one edit on ≤ 4-char words (`07` AQ4) | `02 §6.4`, `07 §9.6`, `07 §3` | ✅ Grok — engine 404 tests, 99.2%; api 175, db 76 on PG 18.4; two mutation checks caught. GQ14 raised (1–2-letter answers) |
| FU-2 | Review queue: group vocab by earliest unit (GQ11); `dueTotal` counts only servable cards (GQ12) | `07 §15` | ✅ Grok — db 72, api 173 tests on PG 18.4; two mutation checks caught |
| FU-3 | Tokens: DSQ1–DSQ5 | `04 §3.4`, `§11.1` | ✅ Grok — gate 99/99, 0 known issues; tokens 70, ui 60, mobile 38 tests |
| FU-4 | Auth: link Google after a password sign-in (AQ8), per-IP limits (AQ10), password min 8 (AQ11, contract), optional `platform` (AQ12, contract) | `05 §16` | ✅ supervisor — API 204 tests on PG 18.4, 94.4%; link-guard mutation caught |
| FU-5 | Migrations: FK indexes groups 1+2 (DBQ1), `quests.metric` CHECK + Zod enum (GQ10) | `06 §17`, `07 §15` | ✅ supervisor — `0006`, `0007`; `verify --strict` 14/14 on PG 18 (shimmed); db 74, api 173 tests |
| FU-6 | Entitlements contract rewritten to `08 §6` (MQ10), then `T-056` | `08 §6` | ✅ supervisor — 15 features + `06` source enum; engine `ENTITLEMENTS` + `entitlementsFor` (grace 3 days, recompute); parity test; engine 486 tests |

Then, in order:

1. **T-010 infra.** `22 §2` says deploy on day ~5, not day 50 — needs the founder's server choice.
2. ~~Move the learn routes behind `AuthGuard` and delete the P15 shim~~ — done with T-020.
3. **T-026** lesson session API **with the reward ledgers** (`xp_events`, `gp_events` + trees, wallet), then
   **T-030b** review grading (AQ13: takes the answer; GQ13: 2 XP per correct card) and **T-038b** quest
   assignment + chest claim on top of them. Founder's order, 2026-11-18: each award is built once.
4. **T-058** account deletion by anonymisation (DBQ5).
5. **T-039** achievements — the 20 are approved in `03 GM-10`; ready to build.
6. **T-013→T-018** — the rest of the content pipeline (`04-enrich-ai` next; `03-select` is done). Licensing is I5 territory; read `21 §2` before fetching
   anything.

Before starting any of them: `PLAN.md`, then `20-MVP-SCOPE.md`, then your task's **Read** column in
`22-MVP-TASKS.md`, then this file.
