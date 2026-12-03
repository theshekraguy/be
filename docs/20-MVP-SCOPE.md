# 20 — MVP Scope (v0.1, Android, ad-supported)

← back to [`PLAN.md`](../PLAN.md) · execution set: [`21`](21-CONTENT-SOURCING.md) · [`22`](22-MVP-TASKS.md) · [`23`](23-GETTING-STARTED.md)

> **Docs 01–13 describe the product. Docs 20–23 describe the first thing you actually ship.**
> Where they disagree, **20–23 win for MVP work.** Nothing in 01–13 is cancelled — it is deferred, and
> every deferral below names the hook that keeps it cheap to add later.

| | |
|---|---|
| **Version** | v0.1 "MVP" |
| **Platform** | **Android only** |
| **Revenue** | **AdMob only.** No payments, no subscription, no IAP. |
| **Runtime cost ceiling** | **$0–4 / month** (Oracle Always Free, or a €3.79 Hetzner box) |
| **Team** | One developer (you) + AI agents |
| **Deliberately excluded** | speech scoring, runtime LLM, payments, iOS, learner web app |

---

## 1. The MVP thesis

> **A Bangla-speaking beginner can learn English in 5-minute daily bites, see their words remembered in a
> tree they grew themselves, and never once be asked for money.**

Three things must be true of v0.1, or it isn't worth shipping:

1. **It teaches.** Real spaced repetition, real Bangla scaffolding, real BD-specific error correction.
2. **It's interesting.** The Underwater Forest ships in v0.1. It is the one thing nobody else has, it costs
   nothing to run, and without it this is Duolingo-lite.
3. **It costs almost nothing to run.** No per-user API cost at all. Ads are pure margin.

**What v0.1 is not:** a complete course. It is Beginner band (A1–A2) only, ~1,500 words, 8 units. That is
roughly 6–10 weeks of daily study for a real learner — enough to prove retention and earn the right to
build the rest.

---

## 2. Hard constraints and what they force

| Constraint | What it forces |
|---|---|
| Android only | No iOS build, no Apple Developer Program ($99/yr saved), no Sign in with Apple requirement. Right call: Android dominates Bangladesh. |
| AdMob only, no payments | No billing module, no entitlements service, no payment rails, no merchant onboarding, no VAT question. **Removes the single largest compliance and integration workstream.** |
| $0–4/month hosting | One process, one database, no Redis, no separate worker, no CDN origin. See `§5`. |
| Sole developer | **A minimal admin CMS — 5 screens, not the 16 in `09 §2.2`** (`§5.3`). Authoring stays file-based (`21`); the CMS exists for *operating*: reviewing words, fixing content after launch, reading quality telemetry, and supporting learners. |
| No speech scoring | Removes the dominant variable cost (`08 §8.1`) and the Azure dependency. Pronunciation ships in v0.2 behind the hook in `§4`. |
| No runtime LLM | Removes per-token cost. All AI use moves to **authoring time**, one-off, on your machine (`21`). |

---

## 3. What ships in v0.1

IDs map back to `03-FEATURES.md` so nothing is reinvented. "Simplified" means the behaviour is narrower
than `03` specifies — the narrowing is stated.

### 3.1 Onboarding & account

| ID | Feature | MVP form |
|---|---|---|
| `ON-1` | First lesson before signup | ✅ as specified |
| `ON-2` | Goal selection | ✅ 5 options, sets home copy only |
| `ON-3` | Daily goal picker | ✅ 4 options |
| `ON-4` | Placement test | **Simplified** — fixed 15 items, no adaptive IRT (`§6.2`) |
| `ON-5` | Auth | **Simplified** — **Google Sign-In + email/password only. No phone OTP in v0.1** (SMS costs money per message and needs a BD gateway contract). Phone OTP is v0.2. |
| `ON-6` | Guest → account merge | ✅ as specified |
| `ON-7` | Notification permission at the right moment | ✅ |
| `ON-8` | Profile + Ilu avatar customiser | **Simplified** — name, avatar colourway + 3 accessories. No photo upload. |
| `ON-10` | Account deletion & export | ✅ **required by Play policy — not optional** |

### 3.2 Learning

| ID | Feature | MVP form |
|---|---|---|
| `PA-1` | Unit map (the Path) | ✅ 8 units |
| `PA-2` | Lesson player | ✅ with the 10 exercise types in `§6.1` |
| `PA-3` | Checkpoint quiz | ✅ 1 per unit, 70% to pass, repair set on fail |
| `PA-6` | Offline lesson packs | ✅ **keep — this is a core differentiator in BD** |
| `PA-7` | Unit completion celebration | ✅ |
| `LB-1` | Grammar Lab | **Simplified** — 24 topics, Bangla explanation + 2 practice tiers (not 3), no diagnostic |
| `LB-2` | Error-targeted grammar drills | ✅ **keep — reads the Mistake Ledger, cheap, differentiating** |
| `LB-3` | Vocabulary Lab | **Simplified** — pack browser, deck study, mnemonic view. No word-family tree. |
| `LB-4` | Listening Lab | **Simplified** — word/sentence audio items only, no long tracks. Speed control kept. |
| `LB-9` | Reading Lab | **Simplified** — 20 short passages (60–200 words) with tap-to-gloss |
| `RV-1` | SRS review | ✅ **full FSRS. This is the engine — do not simplify.** |
| `RV-2` | Mistake Ledger | ✅ as specified |
| `RV-4` | My Words | **Simplified** — typed + paste + tap-to-gloss capture only. No OCR, no share-sheet. |
| `RV-7` | Notebook | ✅ offline-first, FTS search |
| `RV-8` | Word of the day | ✅ push + in-app card. No home widget. |
| `RV-9` | Activity heat-map | ✅ cheap and motivating |

### 3.3 Gamification + the Forest

| ID | Feature | MVP form |
|---|---|---|
| `GM-1`–`GM-5` | XP, streak, freeze, repair, goal ring | ✅ as specified |
| `GM-6` | Hearts | ✅ gentle rules from `02 §5.4`, **rewarded-ad refill included** |
| `GM-7` | Pearls | ✅ earn + spend on cosmetics only |
| `GM-8` | Daily quests | ✅ 3/day from a pool of ~15 |
| `GM-10` | Achievements | **Simplified** — 20 achievements with the founder's rickshaw-art badges (`24 §5` P89); a commissioned final set is v0.2 |
| `GM-13` | Combo multiplier | ✅ |
| `GM-14` | Perfect lesson bonus | ✅ |
| `GM-17` | Hilsha rank insignia | ✅ 4 silhouettes + pips (`04 §1.2.2`) |
| **`§7` Forest** | **Underwater Forest** | ✅ **FULL. Hijol tree, 6 stages, GP ledger, Word Journal, wilt, forest map, share card.** Non-negotiable — it is the reason to download. |

### 3.4 Monetisation and messaging

| ID | Feature | MVP form |
|---|---|---|
| `MN-4` | Rewarded ads | ✅ heart refill, pearl bonus, streak freeze |
| `MN-5` | Interstitial ads | ✅ between sessions, max 1 per 2 lessons, max 6/day, **none in first 3 days** |
| `MN-7` | Shop | **Simplified** — pearls → 8 cosmetic items. Pearls are **not purchasable with money** in v0.1. |
| `NT-1`–`NT-5` | Daily reminder, streak at risk, reviews due, tree state | ✅ FCM, free |
| `NT-8` | Weekly report | ✅ push + in-app. **Email deferred** (saves a domain-sender setup). |
| `NT-11`/`NT-12` | Preferences + frequency caps | ✅ **required, not optional** |
| `SO-9` | Share cards | **Simplified** — rendered **on-device** (`react-native-view-shot`), not server-side. No satori worker. |

### 3.5 Content volume for v0.1

| Asset | v0.1 target | Full plan (`02 §10`) |
|---|---|---|
| Words (full records) | **1,500** | 6,200 |
| Mnemonics | **600** (abstract/hard words only) | 3,800 |
| Units | **8** | 36 |
| Lessons | **40** (8 × 5) | 198 |
| Exercises | ~900 (mostly generated) | 3,300 |
| Grammar topics (Bangla explanation) | **24** | 62 |
| BD error patterns | **250** — already drafted in `13 §5` | 250 |
| Reading passages | **20** short | 125 |
| Audio clips | ~4,500 (words + examples) | 22,000 |

---

## 4. What is deferred, and the hook that keeps it cheap

**Rule: every deferral below must leave its hook in place.** A hook is a column, an interface, or a
folder — something that costs an hour now and saves a week later. Agents must not "clean up" these hooks.

| Deferred | Why | **The hook to leave in place** | Target |
|---|---|---|---|
| **Pronunciation / speech scoring** | Azure cost per second; the dominant variable cost | Keep `l1_phoneme_interference` seeded (18 rows, `13 §6`) · keep `user_phoneme_mastery` and `speech_attempts` tables in the schema, unused · keep `exercises.target_phoneme` · define `packages/speech/` with the adapter **interface** and a stub that returns `unscored`. The Pronunciation Clinic screen then becomes UI work only. | **v0.2** |
| Writing feedback | LLM per-token cost | Keep `writing_submissions` + `rubrics` tables. Keep the deterministic Pass-1 error matcher (`07 §7.1`) — **it's free and works without the LLM**, so ship Pass 1 only if time allows. | v0.3 |
| Adda Mode | LLM cost | None needed beyond scenario content files | v0.3 |
| **Payments / subscription** | No merchant account, no VAT, no store billing | Keep `plans`/`prices`/`subscriptions`/`entitlements` tables **and the `GET /v1/billing/entitlements` endpoint returning the free tier**. Clients read entitlements from day one, so adding Super later changes one server function, not every screen. | v0.2–0.3 |
| **Tournaments (Nouka Baich)** | ~2 weeks of build; needs a friend graph | Keep the full `§8.3` schema. This is **the first feature to add after launch** — it is the acquisition loop. | **v0.2** |
| Leagues | Need population. A league with 6 people is depressing. | Keep `league_*` tables. Turn on at **≥ 500 DAU**. | v0.2 |
| Social / follows | Moderation surface, little value at zero scale | Keep `follows`/`blocks`/`user_reports` | v0.2 |
| Exams & certificates | Separate item bank + credibility work | Keep `exams`/`exam_attempts`/`certificates` tables | v0.3 |
| IELTS Lab | Largest content cost in the plan | Nothing — it is additive | v0.4 |
| Journeys | Scheduling + content curation | Keep `journeys`/`journey_days`/`journey_items` | v0.2 |
| iOS | $99/yr, second review process | Expo builds both; it is a build-config change | v0.2 |
| Learner web app | Android-first market | Next.js app exists as a stub only | v0.3 |
| **11 of the 16 admin screens** | A minimal 5-screen admin ships in v0.1 (`§5.3`); the remaining 11 are editors for content types v0.1 doesn't have | The 5 shipped screens establish the admin shell, auth, RBAC and audit log, so every further screen is purely additive | v0.2–0.3 |
| Human-recorded audio | Cost | TTS now, swap `media_assets.source_kind` later | v0.3 |
| Commissioned rickshaw-art badges | Commission cost and time | The founder's AI-assisted set ships now (P89), in the same asset slots | v0.2 |

---

## 5. MVP architecture — what got removed

```
┌──────────────────────────────────────────────────────────────┐
│  ANDROID APP (Expo, React Native)                            │
│  expo-sqlite (offline packs, SRS cache, outbox, notes)       │
└───────────────────────────┬──────────────────────────────────┘
                            │ HTTPS
┌───────────────────────────▼──────────────────────────────────┐
│  Cloudflare (free): DNS · WAF · CDN · R2 (audio, ~1 GB)      │
│  Pages: admin SPA — static, $0 hosting, behind CF Access     │
└───────────────────────────┬──────────────────────────────────┘
                            │
┌───────────────────────────▼──────────────────────────────────┐
│  ONE BOX — Oracle Always Free ARM, or Hetzner CX22 (~$4)     │
│  ┌────────────────────────────────────────────────────────┐  │
│  │ Caddy (auto-TLS)                                       │  │
│  │ api  — NestJS/Fastify, single process                  │  │
│  │        · in-memory cache  (no Redis)                   │  │
│  │        · node-cron        (no separate worker)         │  │
│  │        · Postgres job queue via FOR UPDATE SKIP LOCKED │  │
│  │ postgres 18 — with pgvector, pg_trgm                   │  │
│  └────────────────────────────────────────────────────────┘  │
│  Backups: WAL-G + nightly pg_dump → Cloudflare R2            │
└──────────────────────────────────────────────────────────────┘

REMOVED vs 05-ARCHITECTURE.md:  Redis · BullMQ worker service · learner web app ·
satori share-card worker · Azure Speech · Azure TTS at runtime · AI gateway ·
SMS gateway · payment providers · load balancer · read replica
KEPT, MINIMAL:  admin SPA — 5 screens (§5.3)
```

### 5.1 The three removals that matter, and why each is safe

| Removal | Replacement | Why it's safe |
|---|---|---|
| **Redis** | In-memory `Map` cache + Postgres queue | One process means one cache — no coherence problem. `05 §5` already says **Redis is never the source of truth**, so nothing is lost. Rate limiting is in-process. Re-add Redis the day you run two instances. |
| **Separate worker** | `node-cron` in the API process | MVP background work is: streak rollover, tree wilt, daily quest assignment, notification dispatch, nightly content stats. All small, all idempotent, all fine in-process. |
| **Server-rendered share cards** | `react-native-view-shot` on device | Removes the satori worker and R2 write path. Slightly less crisp; nobody will notice. |

### 5.2 Stack (delta from `05 §1`)

Unchanged: TypeScript, pnpm + Turborepo, Expo SDK 58, NestJS on Fastify, PostgreSQL 18, Drizzle, Zod,
Reanimated 4, Skia, FlashList, expo-sqlite, Sentry, PostHog, Terraform.

| Removed for v0.1 | Added for v0.1 |
|---|---|
| Redis, BullMQ, ioredis | `node-cron` |
| `apps/web` (learner web app) | **`apps/admin` — minimal, 5 screens** (`§5.3`) |
| — | `tools/content/` pipeline scripts |
| `services/worker` | `react-native-view-shot` |
| satori, @resvg/resvg-js | Piper TTS (authoring-time only, local) |
| Azure Speech SDK, AI gateway, SMS | — |

---

### 5.3 ⭐ The minimal admin CMS

**Why this is in v0.1 after all.** My first pass cut the CMS entirely, reasoning that a technical sole
developer can just edit files. That reasoning was right about **authoring** and wrong about **operating**:

| Job | Are files enough? | Why |
|---|---|---|
| Authoring the initial 1,500 words | ✅ **Better than a UI** | Diffable, reviewable in git, and agents edit JSON far more reliably than they drive a browser |
| **Reviewing** 1,500 words at 45 s each | ❌ Worse | You need inline audio playback, the IPA, and three mnemonic candidates side by side. A browser does that well; a terminal does it badly. |
| **Fixing a bad gloss after launch** | ❌ Much worse | edit → commit → CI → deploy → reload is minutes and a deploy risk, for a one-word typo a learner just reported |
| **Reading content telemetry** | ❌ Impossible | `09 §5.2`'s signals — items above 95% or below 35% correct, non-discriminating items, mnemonics flagged unhelpful — are invisible without a screen. You'd be writing SQL by hand. |
| **Supporting a learner** | ❌ Dangerous | "My streak broke unfairly", with no admin tool, means running `UPDATE` against production. That is how data gets corrupted. |
| **Hiring a Bangla–English editor** (`09 §10` calls this the #1 non-engineering hire) | ❌ Blocking | They cannot edit JSONL in a repo. The CMS is what makes that hire possible at all. |

So: **authoring stays in files; operating gets a UI.** Five screens.

| # | Screen | Why it earns its place in v0.1 |
|---|---|---|
| 1 | **Word editor** ⭐ | Keyboard-driven, one word per screen, inline audio, the 3 AI mnemonic candidates side by side, `Ctrl+Enter` to approve-and-next. **This replaces the terminal review tool** (the old task T-014), so the marginal cost is far lower than it looks — and the review experience gets *better*, not merely different. |
| 2 | **Content quality dashboard** | `09 §5.2` / `03 AD-6`: items too easy or too hard, non-discriminating items, mnemonics with >10% unhelpful votes, and the most-captured unknown words (your content-priority signal). A handful of SQL queries behind a table — cheap to build, high value. |
| 3 | **Learner admin / support** | Find a user, view progress, grant a comp, repair a stuck state, process deletion and export requests. Turns a dangerous ad-hoc `UPDATE` into an audited action. |
| 4 | **Content status & publish** | Toggle draft → in_review → live on words, lessons and units; publish a `lesson_versions` snapshot. The one authoring action that genuinely has to be instant. |
| 5 | **Audit log viewer** | Every admin mutation with before/after. You will want this the first time you break something. |

**Deliberately NOT in v0.1:** the lesson editor with live `ExerciseShell` preview (the preview is the
expensive part), curriculum drag-reorder, bulk-importer UI, audio-manager UI,
story/passage/prompt/rubric/exam editors, journey builder, notification composer, experiments,
moderation — and no analytics rebuild: **PostHog already has a UI, do not reimplement it.**

**Cost and shape**

| | |
|---|---|
| Build cost | **5 tasks, ~13 agent sessions, ~16 h of your time** (`22 §4`) — about **+1 week** of calendar, not the 3–4 weeks a full CMS costs |
| Hosting cost | **$0.** Static SPA on Cloudflare Pages; its API endpoints live in the same NestJS process. |
| Stack | Vite + React + TanStack Router + TanStack Query, reusing `packages/tokens` and `packages/ui` |
| **Auth** | ⚠️ **A separate, simple admin path** — one seeded admin row, Argon2id password, httpOnly cookie session. **Not** the learner JWT flow. Safer (different threat model, no token in JS) *and* it unblocks the word editor before learner auth (T-019) exists. |
| **Security** | This, not the UI, is the real hidden cost of an admin surface. Required: an RBAC check on every endpoint · an `audit_log` row on every mutation · aggressive rate limiting · **Cloudflare Access or an IP allowlist in front of `admin.`** · and no admin route anywhere in the mobile bundle. |
| Host | Separate subdomain: `admin.boroeilish.com` |

## 6. Simplified learning mechanics

### 6.1 The 10 exercise types

Chosen for: zero external API cost, no image assets, high pedagogical value, generatable from a word record.

| `type` | Feeds |
|---|---|
| `mcq_text` | vocabulary, grammar |
| `mcq_audio` | listening |
| `match_pairs` | vocabulary |
| `tap_build` | grammar, word order |
| `type_translate_en` | production |
| `fill_blank` | grammar |
| `word_form` | grammar, morphology |
| `dictation` | listening + spelling |
| `error_correct` | ⭐ the BD error corpus |
| `mnemonic_recall` | ⭐ vocabulary retention |

**Not in v0.1:** every `speak_*` and `write_*` type, `mcq_image`, `label_image` (asset cost),
`read_passage_q` long form, `listen_track_q`, `story_tap`, `shadow`, `adda_turn`,
`sentence_transform`, `fill_blank_multi`, `order_paragraph`, `collocation_pick`, `type_translate_bn`.

The type ids, the Zod schemas and the DB CHECK constraint keep **all 30** values from `02 §5.2` — only
ten are authored and rendered. Adding a type later is content plus one component.

### 6.2 Placement: fixed, not adaptive

Full plan uses 2PL IRT with maximum-information selection (`07 §4.3`). **That needs calibrated item
parameters, and you have no response data yet** — so at launch every `irt_difficulty` would be a guess and
the adaptivity would be theatre.

v0.1 instead:

```ts
// packages/learning-engine/src/ability/placementSimple.ts
// 15 hand-ordered items, easy → hard, 3 per difficulty step.
// Stop early after 3 consecutive wrong answers (don't batter a true beginner).
export function placeSimple(correctByStep: boolean[]): PlacementResult {
  const score = correctByStep.filter(Boolean).length;      // 0..15
  if (score <= 3)  return { band: 'beginner', subLevel: 1, theta: -2.0 };
  if (score <= 6)  return { band: 'beginner', subLevel: 2, theta: -1.5 };
  if (score <= 9)  return { band: 'beginner', subLevel: 3, theta: -1.0 };
  if (score <= 12) return { band: 'beginner', subLevel: 4, theta: -0.6 };
  return             { band: 'beginner', subLevel: 5, theta: -0.3 };
}
```

**Note the ceiling: v0.1 places everyone inside Beginner**, because Beginner is all the content there is.
A learner who scores 15/15 is told honestly: *"তুমি এই কোর্সের জন্য তৈরি — Medium লেভেল শীঘ্রই আসছে।"*
Shipping a placement test that promises levels you don't have is worse than admitting the limit.

Keep `ability_estimates` and the real IRT functions in the codebase. Once you have ~200 responses per
item, run the calibration job from `07 §4.4` and switch on adaptive placement. **That is the moment v0.1's
data starts paying for v0.2's quality.**

### 6.3 What stays exactly as specified

Do **not** simplify these. They are the product.

| From `07` | Why it must ship whole |
|---|---|
| **§2 FSRS-5 scheduling** | The memory engine. A watered-down SRS makes the app not work, invisibly. |
| §2.2 rating derivation | What makes exercise outcomes into memory signals |
| §2.4 maturity (21-day rule) | Feeds GP **and** the Word Journal — the Forest's whole meaning |
| §3 answer checking incl. **§3.4 Bangla input tolerance** | Marking a learner wrong for an ই/ঈ slip will lose you that learner |
| §5 adaptive item selection (target 85%) | Cheap to implement, large effect on retention |
| §9 XP, streak, hearts, pearls | Standard, understood, cheap |
| **§13 Forest maths** (GP weights, caps, stages, wilt) | The signature feature's entire logic |
| §4.7 hilsha rank | 20 lines |

---

## 7. Database: what you actually create

Run **all** of `06-DATABASE.md`. It executes clean, it costs nothing to have empty tables, and it means
v0.2 features need no migration. But know which tables v0.1 writes to:

| Group | v0.1 writes | Created but unused in v0.1 |
|---|---|---|
| Identity | `users`, `user_profiles`, `user_settings`, `auth_identities`, `devices`, `refresh_tokens` | `otp_challenges` |
| Content | `courses`, `units`, `lessons`, `lesson_versions`, `exercises`, `skills`, `skill_explanations`, `words`, `word_senses`, `word_examples`, `mnemonics`, `word_packs`, `translations`, `media_assets`, `l1_error_patterns`, `reading_passages` | `stories`, `listening_tracks`, `prompts`, `rubrics`, `model_answers`, `l1_phoneme_interference` *(seed it anyway — it's free and it's the v0.2 hook)* |
| Progress | `enrollments`, `unit_progress`, `lesson_progress`, `lesson_sessions`, `exercise_attempts`, `srs_cards`, `srs_reviews`, `ability_estimates`, `skill_mastery`, `user_words`, `mistakes`, `notes`, `note_folders` | `speech_attempts`, `user_phoneme_mastery`, `writing_submissions`, `journey_*` |
| Gamification | `xp_events`, `user_xp_daily`, `user_xp_totals`, `streaks`, `streak_events`, `hearts_state`, `wallets`, `wallet_transactions`, `quests`, `user_quests`, `achievements`, `user_achievements`, `ad_events` | `league_*`, `duels`, `study_buddies` |
| **Forest** | `user_forests`, `trees`, `gp_events`, `tree_word_journal`, `tree_stage_events` | — |
| Billing | `entitlements` *(free tier only)* | `plans`, `prices`, `subscriptions`, `payments`, `provider_webhooks`, `promo_codes` |
| Ops | `notification_preferences`, `notification_sends`, `analytics_events`, `audit_log` | `experiments`, `content_review_queue`, `share_cards`, `tournament_*` |

**Partitioning still applies** to `exercise_attempts`, `analytics_events`, `notification_sends` — cheap
now, painful to retrofit (`06 §0`).

---

## 8. Monetisation in v0.1: ads only

| Placement | Rule |
|---|---|
| **Rewarded** | Heart refill (5 hearts), +25 pearls, +1 streak freeze. Opt-in, reward stated up front, **server-side verified (SSV)** before granting. |
| **Interstitial** | Between sessions only. Max **1 per 2 completed lessons**, max **6/day**, **none in the learner's first 3 days**, never mid-lesson. |
| **Banner** | **Not used.** |
| Ad content filters | Block gambling, dating, alcohol, political, get-rich-quick in the AdMob console. Brand and cultural requirement. |
| Under-18 / no consent | **Non-personalised ads only.** Wire Google UMP consent properly — this is a policy requirement, not a nicety. |

**Honest revenue expectation.** From `08 §3.4`: BD interstitial eCPM ~$0.25–0.45, rewarded ~$1.20–2.20.
At 1,000 free DAU that is roughly **৳2,000–7,000/month (~$17–58)**. It will not pay you a salary. Its job
in v0.1 is to (a) prove the ad plumbing works, (b) cover the $4 server, and (c) give you real ARPDAU
numbers to model the subscription against before you build billing.

**Do not set up AdMob payments until you cross the $100 payout threshold.** No tax or bank setup needed to
*serve* ads, only to *receive* money.

---

## 9. Success criteria — when is v0.1 "working"?

Judge v0.1 on learning and habit, not revenue.

| Metric | Target | Why this one |
|---|---|---|
| Install → first lesson complete | **≥ 60%** | If this fails, onboarding is broken and nothing else matters |
| D1 retention | **≥ 35%** | Lower bar than the full plan's 45% — you have 8 units, not 36 |
| D7 retention | **≥ 18%** | |
| 7-day streak rate (new users) | **≥ 12%** | Leading indicator of everything |
| Median lessons / active day | **≥ 2.0** | |
| **Reached tree stage 2 (Sapling)** | **≥ 25% of D7 users** | The Forest is the bet — this measures whether it lands |
| Words reaching `mature` per active user / month | **≥ 40** | The only honest learning metric you have |
| Crash-free sessions | **≥ 99.0%** | |
| p95 lesson-submit | **≤ 800 ms** from Dhaka | Loosened from 400 ms — one box, possibly far away |
| Server cost | **≤ $5/month** | |

**The kill/continue decision.** If D7 < 10% after 500 installs and two tuning passes, the problem is the
core loop, not the missing features — stop adding and fix the loop. If D7 ≥ 18%, build tournaments next.

---

## 10. The upgrade path (what v0.2 adds, in order)

Ordered by return on effort, not by what's most fun.

1. **Tournaments (নৌকা বাইচ)** — the acquisition loop. Schema already exists. ~2 weeks.
2. **Payments + Boro Super** — once ads prove ARPDAU and you have the merchant account. ~2 weeks.
3. **Pronunciation Clinic** — the biggest differentiator, now that revenue can fund Azure. ~2 weeks.
4. **Medium band content** — the retention cliff at unit 8 is real. Ongoing.
5. **Leagues** — switch on at ≥ 500 DAU.
6. **iOS** — a build config change plus $99.
7. **Phone OTP auth** — when SMS cost is justified.
8. **The remaining 11 admin screens** — lesson editor with live preview, curriculum tree, audio manager, story/passage/exam editors, journey builder, notification composer, experiments, moderation. Add each one when the content type it edits actually exists.

---

## 11. Open questions

| # | Question |
|---|---|
| MVPQ1 | **Google Play account type.** A *personal* account created after 13 Nov 2023 must run a 12-tester / 14-consecutive-day closed test before it can even apply for production (`23 §5`). An *organisation* account appears not to be subject to this but needs a D-U-N-S number. Decide early — it changes your launch date by ~3 weeks. |
| MVPQ2 | Is 1,500 words / 8 units enough to prove retention, or does the wall at unit 8 poison the D30 signal? Proposal: ship 8 units, and have units 9–12 authored and ready to release 3 weeks post-launch so early adopters never hit a wall. |
| MVPQ3 | Audio: Piper locally (free, decent) or a cloud TTS free tier (better, metered)? Proposal: Piper for v0.1 across all 4,500 clips; re-generate the top 500 words with cloud TTS in v0.2 if quality complaints appear. |
| MVPQ4 | Ship the deterministic writing-feedback Pass 1 (`07 §7.1`) in v0.1? It is free, it works without an LLM, and it uses the error corpus you already have. Cost: ~3 days. Proposal: only if M5 finishes early. |
