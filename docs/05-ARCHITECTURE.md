# 05 — Technical Architecture

← back to [`PLAN.md`](../PLAN.md) · schema in [`06-DATABASE.md`](06-DATABASE.md)

---

## 1. Stack at a glance

| Layer | Choice | Version target (Nov 2026) |
|---|---|---|
| Language | **TypeScript** (strict) everywhere | 5.7+ |
| Monorepo | **pnpm workspaces + Turborepo** | pnpm 10, turbo 2 |
| Mobile | **Expo (React Native)**, Expo Router, New Architecture | **SDK 58** (RN 0.88) — current as of 2026-11-04; `expo@58.0.23` on npm |
| Mobile animation | **Reanimated 4** + **Gesture Handler 2** + **React Native Skia** | `react-native-reanimated@4.7.1`, `@shopify/react-native-skia@2.14.0` |
| Learner web + marketing | **Next.js** App Router (RSC where it helps, client components for the lesson player) | 15/16 |
| Admin dashboard | **Vite + React + TanStack Router + TanStack Query** (SPA) | — |
| Shared UI | `packages/ui` — RN primitives + `react-native-web` for web | — |
| API | **NestJS** on the **Fastify** adapter, REST + OpenAPI 3.1 | Nest **12** (`@nestjs/core@12.3.3`) |
| Validation / contracts | **Zod** schemas in `packages/schemas`, shared by server and clients | **Zod 4** (`zod@4.6.7`) — API differs from v3 |
| DB | **PostgreSQL 18** (16+ works, see `06 §0`) | managed (Neon or RDS) |
| ORM / migrations | **Drizzle ORM** + `drizzle-kit` | `drizzle-orm@0.45.4` (Apache-2.0), `drizzle-kit@0.31.11` |
| Cache / queues | **Redis 7** + **BullMQ** | `bullmq@6.6.0`, `ioredis@6.0.0` |
| Tournament realtime | **HTTP polling + ETag** (no WebSocket, no SSE) | see `§15` for the reasoning |
| Object storage | **Cloudflare R2** behind Cloudflare CDN | — |
| Search / similarity | Postgres **FTS + pg_trgm**; **pgvector** for semantic dedupe & recommendation | — |
| Offline store (mobile) | **expo-sqlite** + Drizzle (same schema dialect) | `expo-sqlite@58.0.15` |
| Auth | own service: phone OTP + email/password + Google + Apple; JWT access + rotating refresh | — |
| Push | **FCM** (Android/web) + **APNs**, via `expo-notifications` | — |
| Email | **Resend** (primary) / **SES** (bulk fallback) | — |
| SMS (OTP) | BD gateway (SSL Wireless / Robi / Banglalink bulk) + a second provider for failover | — |
| Speech scoring | **Azure AI Speech — Pronunciation Assessment** | — |
| TTS | **Azure Neural TTS** (en-GB, en-US, en-IN, bn-BD), cached to R2 | — |
| AI (content draft, writing feedback, Adda) | provider-agnostic gateway (Claude / GPT / Gemini) | — |
| Analytics | **PostHog** (events, funnels, flags, experiments) | — |
| Errors / tracing | **Sentry** + **OpenTelemetry** | — |
| CI/CD | **GitHub Actions**; **EAS Build/Update** for mobile | — |
| Infra | **AWS ap-south-1 (Mumbai)** — ECS Fargate (or Fly.io for Phase 1) | — |
| IaC | **Terraform** | — |

---

## 2. Monorepo layout

```
boro-eilish/
├── apps/
│   ├── mobile/                 Expo app (iOS + Android)
│   ├── web/                    Next.js — marketing + learner web app
│   ├── admin/                   Vite SPA — admin dashboard
│   └── api/                    NestJS — the single backend
├── packages/
│   ├── tokens/                 design tokens → CSS vars / RN / Figma / Tailwind preset
│   ├── ui/                     cross-platform component library (RN + react-native-web)
│   ├── schemas/                Zod schemas: DTOs, content model, events. THE contract.
│   ├── learning-engine/        pure functions: FSRS, θ/IRT, XP, streak, GP, forest, leagues, tournaments
│   ├── content-kit/            lesson/exercise validators, item generators, fixtures
│   ├── db/                     Drizzle schema, migrations, seed scripts
│   ├── api-client/             generated typed client from OpenAPI + TanStack Query hooks
│   ├── i18n/                   bn-BD + en string catalogues, ICU plurals, formatters
│   ├── analytics/              event taxonomy + typed emit() for all platforms
│   ├── forest-scene/           declarative scene description + Skia & Canvas renderers
│   ├── payments/               provider adapters (SSLCOMMERZ, bKash, Nagad, Play, App Store)
│   ├── speech/                 pronunciation scoring client + phoneme mapping + GOP fallback
│   ├── config/                 env parsing (Zod), feature-flag typings
│   └── testing/                test utilities, factories, MSW handlers
├── services/
│   ├── worker/                 BullMQ workers (audio, enrichment, scoring, share cards, emails)
│   └── cron/                   scheduled jobs (leagues, streaks, reports, wilt, retention)
├── infra/                      Terraform, Dockerfiles, ECS task defs, k6 load tests
├── tools/                      codegen, contrast checker, content linter, release scripts
└── docs/                       this plan set
```

**Rules**
- `packages/learning-engine` is **pure** — no I/O, no dates from `Date.now()` (inject a clock), no
  framework imports. It is the most-tested package in the repo. Both server and offline client run the
  *same* code, which is how offline results reconcile.
- `packages/schemas` is the contract. A change there is a breaking change; it bumps the API version.
- `apps/*` may import `packages/*`. `packages/*` may **never** import `apps/*`. Enforced by a dependency
  lint rule.
- Turborepo pipeline: `lint` → `typecheck` → `test` → `build`, with remote caching.

---

## 3. Clients

### 3.1 Mobile (`apps/mobile`)

| Concern | Decision |
|---|---|
| Router | **Expo Router** (file-based), native stack + native tabs. As of **SDK 58** its data loaders, SSR, middleware, native tabs and toolbars are **stable** (no experimental flags). ⚠️ SDK 58 reworked the navigation core and moved/removed some APIs — read the migration guide before porting any older example code. Projects now default to server output. |
| State | **TanStack Query** for server state; **Zustand** for ephemeral UI state; **SQLite** for durable offline state. No Redux. |
| Offline DB | `expo-sqlite` with Drizzle. Holds: downloaded lesson packs, SRS cards, pending mutation outbox, notes, word journal cache. |
| Animation | Reanimated 4 worklets only. `react-native-gesture-handler` for all gestures. |
| Forest | `@shopify/react-native-skia`, one canvas, sprite atlases, `useFrameCallback`. |
| Audio | `expo-audio` (playback) + `expo-audio` recording for speech. Pre-fetch next item's clip only. |
| Images | `expo-image` with blurhash placeholders. |
| Lists | `@shopify/flash-list`. |
| OTA updates | **EAS Update** with Hermes bytecode diffing (≈75% smaller downloads; opt-in from SDK 55, default from SDK 56). Channels: `production`, `beta`, `dev`. |
| Widgets | `expo-widgets` — iOS since SDK 55, and **Android since SDK 58** (own JS bundle on a dedicated Hermes runtime, interactions, Material Colors, `cornerRadius`). So the "Word of the day + streak" widget ships on **both** platforms without a custom native module. |
| Share extension | iOS Share Extension + Android `ACTION_SEND` for My Words capture (`03 RV-5`). |
| Deep links | `boroeilish://` + universal/app links on `boroeilish.com`. Every share card URL deep-links. |
| Build | EAS Build. Local dev via `expo run:android` / dev client. |

**Screen-level code splitting:** `Forest`, `IELTS`, and `Adda` are lazy routes. The lesson player and home
are in the initial bundle.

### 3.2 Learner web (`apps/web`)

- Next.js App Router. Marketing pages and the OG/share pages are **static or ISR** and CDN-cached — they are
  the viral loop's landing surface and must be fast from Dhaka.
- The authenticated learner app is a client-side island reusing `packages/ui` through `react-native-web`.
- Service worker for offline review (a reduced subset — mobile is the primary offline target).
- Web does **not** get speaking assessment in v1 (browser mic reliability); the Speaking Lab shows a
  "continue on mobile" card.

### 3.3 Admin (`apps/admin`)

- Vite SPA. No SEO need, so no SSR cost; fastest possible DX for the surface that changes most.
- TanStack Router + Query, a data-grid (TanStack Table), a rich-text/JSON editor for lesson content with
  **live schema validation against `packages/schemas`** and a **preview-as-learner** iframe that renders the
  real `ExerciseShell`.
- Role-gated at the route level; every mutation goes through the same API as the clients (no admin-only
  database access path).

---

## 4. API design

### 4.1 Shape

REST, resource-oriented, versioned by path: `/v1/...`. OpenAPI 3.1 generated from Nest decorators + Zod,
and `packages/api-client` is generated from that spec (so clients cannot drift).

**Why REST and not tRPC/GraphQL:** three heterogeneous clients plus future third parties; aggressive HTTP
caching matters on BD networks; and offline replay is far simpler against idempotent REST endpoints.

### 4.2 Module map (NestJS modules)

```
auth          sessions, OTP, tokens, device registration, account merge
users         profile, settings, preferences, deletion/export
social        follows, blocks, reports, buddies
tournaments   create, invite, join, lobby, start, answers, standings, settle, report, quota
content       public read API for curriculum (units, lessons, words, stories, passages…)
cms           admin write API for content + versioning + review queue
learn         lesson sessions, exercise submission, progress, unlocks
review        SRS queue, card updates, mistake ledger, my-words
assess        placement, quizzes, exams, attempts, scoring orchestration
speech        pronunciation attempt intake, scoring, phoneme mastery
writing       submissions, rubric scoring, feedback
gamify        xp, streaks, hearts, pearls, quests, achievements, leagues
forest        gp ledger, trees, stages, word journal, forest score
journeys      enrolment, schedule, re-plan, milestones
certs         eligibility, issuance, verification, revocation
billing       plans, subscriptions, entitlements, payments, webhooks, promo
ads           reward verification, frequency state
notify        push/email dispatch, preferences, frequency caps, send-time
share         share-card generation, short links, OG pages
media         upload, TTS generation, transcode, CDN URL signing
analytics     event intake (batch), experiment assignment
admin         rbac, audit log, support tools, moderation
health        liveness, readiness, version
```

### 4.3 Conventions (agents must follow exactly)

| Topic | Rule |
|---|---|
| Naming | Plural resource nouns, kebab-case paths: `/v1/learn/lesson-sessions` |
| Auth | `Authorization: Bearer <access JWT>`; access TTL 15 min; refresh rotates on use |
| **Idempotency** | Every mutating endpoint accepts `Idempotency-Key`. **Required** for: exercise submission, session completion, payment, GP/XP award, reward claim. Server stores `(user_id, key) → response` for 48 h and replays it. This is what makes offline replay safe. |
| Pagination | Cursor-based: `?cursor=&limit=` → `{ data, nextCursor }`. Never offset for user-facing lists. |
| Errors | RFC 9457 problem+json: `{ type, title, status, detail, code, fields?, traceId }`. `code` is a stable machine string (`SRS_CARD_NOT_DUE`). Clients map `code` → localised Bangla copy; the server never returns user-facing Bangla prose. |
| Dates | ISO 8601 UTC in payloads. The server also returns `userLocalDate` where a day boundary matters (streaks). |
| Money | Integer minor units + currency: `{ amount: 14900, currency: 'BDT' }`. **Never floats.** |
| Rate limits | Per-user and per-IP, tiered by endpoint class; `429` + `Retry-After`. |
| Caching | Content endpoints: `ETag` + `Cache-Control: public, max-age=300, stale-while-revalidate=86400`. User endpoints: `no-store`. |
| Compression | Brotli. |
| Field casing | `camelCase` in JSON; `snake_case` in the database. Mapping lives in Drizzle schema only. |
| Versioning | Additive changes only within `/v1`. Breaking change → `/v2` with a 6-month overlap. |

### 4.4 Critical endpoint sketches

```http
POST /v1/learn/lesson-sessions
     { lessonId, mode: 'normal'|'practice'|'legendary', clientStartedAt }
  →  { sessionId, items: ExerciseItem[], hearts, srsInjected: n }
     # The server builds the item queue (adaptive selection + SRS injection, 07 §5).
     # The client never chooses items. For offline packs, the client runs the SAME
     # selector from packages/learning-engine over its local card store.

POST /v1/learn/lesson-sessions/{id}/answers      [Idempotency-Key required]
     { itemId, answer, elapsedMs, attemptNo, usedHint, clientTs }
  →  { correct, expected?, explanationId?, heartsLeft, comboMultiplier, srsUpdate }

POST /v1/learn/lesson-sessions/{id}/complete     [Idempotency-Key required]
     { clientCompletedAt, answers: AnswerSummary[] }
  →  { xpAwarded, gpAwarded, streak: {...}, treeDelta: {...}, pearls,
       questProgress[], achievementsUnlocked[], nextSuggestion }

GET  /v1/learn/path                              # AQ15: the unit map — units, lessons, complete/current/locked
GET  /v1/learn/units/{unitId}/pack               # 24 §5 P96: offline lesson pack manifest (no-store)
GET  /v1/learn/units/{unitId}/packs/{packId}     # P96: the pack body, canonical JSON, ETag = sha256, immutable
GET  /v1/learn/explanations/{id}                 # AQ28: "বুঝিয়ে দাও" — live, both rule locales, or 404
POST /v1/admin/learners/search · GET /learners/{id} # AQ25: support reads (support/admin), audited
GET  /v1/admin/content?kind=&status=&q=        # AQ23: units/lessons/words by status, newest change first
PATCH /v1/admin/content/{kind}/{id}/status       # AQ22: draft/in_review/live/archived, role-gated (I6), audited
GET  /v1/admin/audit?cursor=&actorId=&action=    # AQ21: the audit log viewer (admin/owner only)
GET  /v1/admin/words?status=&cursor=&limit=      # AQ33: word editor queue, most frequent first, + total
GET  /v1/admin/words/{id}                         # AQ33: one word whole — senses, bn-BD texts, candidates, packs
PATCH /v1/admin/words/{id}                        # AQ33: edit changed fields; expectedUpdatedAt (stale → 409); audited
POST /v1/admin/words/{id}/approve · /reject       # AQ33: in_review → live / draft (I6), with picks and a note; audited
POST /v1/assess/placement                        # AQ19: start or resume the placement test
POST /v1/assess/placement/{id}/answers           # AQ19: grade the next item → { done, result }
POST /v1/me/onboarding                           # AQ18: reason + daily goal → SessionUser
GET  /v1/me/settings                             # AQ26: synced settings → UserSettings
PATCH /v1/me/settings                            # AQ26: any subset → UserSettings (no key: nothing awarded)
GET  /v1/me/notifications                       # T-055a, 24 §5 P117–P119: push toggles per category, quiet hours, reminder time
PATCH /v1/me/notifications                      # T-055a: any subset (no key: nothing awarded; online only)
PUT  /v1/me/push-token  { token, tzOffsetMinutes, timezone? }  # T-055a: this session's device; the token leaves any other device
DELETE /v1/me/push-token                        # T-055a: stop pushes to this device (sign-out, permission off)
GET  /v1/me/progress?tzOffsetMinutes=           # AQ14: home screen — today's XP/goal, streak as of today, pearls, due, next lesson, level + rank (AQ17)
GET  /v1/me/report?period=week|month&tzOffsetMinutes=  # AQ27: weekly/monthly report — XP, study, words, streak, six-skill radar (03 AS-6, AS-7)
GET  /v1/vocab/packs                                  # AQ29: every live vocab pack + learner progress counts (03 LB-3)
GET  /v1/vocab/packs/{slug}/words?cursor=&limit=       # AQ29: pack words keyset page + mnemonic view fields
GET  /v1/vocab/packs/{slug}/deck                       # AQ35: deck study — due pack cards, then new words (P114)
POST /v1/review/senses/{senseId}/grade  [Idempotency-Key required] # AQ35: first answer to a word sense → creates its card, GradeCardResponse
GET  /v1/shop                                          # AQ34: the 8 cosmetics + owned/affordable, and the pearl balance
POST /v1/shop/purchases  { itemKey }  [Idempotency-Key required] # AQ34: one debit under the learner lock; online only
GET  /v1/notes?cursor=&limit=&folderId=               # AQ36: the learner's notes, newest-updated first (keyset)
GET  /v1/notes/search?q=&cursor=&limit=                # AQ36: full-text + fragment search, own notes only
GET  /v1/notes/{id} · /v1/notes/{id}/revisions         # AQ36: one note whole · bodies kept by sync conflicts
PUT  /v1/notes/{id}   [Idempotency-Key required]       # AQ36: create under the device id, or edit changed fields (field-level LWW)
DELETE /v1/notes/{id} { clientUpdatedAt } [Idempotency-Key required] # AQ36: soft delete at the client's time
GET  /v1/notes/folders · PUT|DELETE /v1/notes/folders/{id} [Idempotency-Key required] # AQ36: folders; a delete unfiles its notes
GET  /v1/my-words?cursor=&limit=                       # T-046 (P121): the learner's captures, newest first (keyset)
PUT  /v1/my-words/{id} { text, source, contextSentence? } [Idempotency-Key required] # P121/P122: capture under the device id; fast-path match or pending
DELETE /v1/my-words/{id}  [Idempotency-Key required]   # P122: out of My Words; the word's SRS card stays (I4); online only
POST /v1/my-words/lookup { text }                      # P121: a read — a passage's words with our gloss, and which are known (paste picker; tap-to-gloss later)
GET  /v1/my-words/deck                                 # P123: due cards on captured words, then unstarted ones (the P114 deck)
GET  /v1/review/queue?limit=30
  →  { cards: SrsCardWithItem[], dueTotal, newAvailable }

POST /v1/review/cards/{id}/grade                 [Idempotency-Key required]
     { itemId, answer, elapsedMs, attemptNo, usedHint, clientTs }   # AQ13: the server grades
  →  { card: { stability, difficulty, due, state }, maturedNow: boolean }

POST /v1/speech/attempts                         [multipart]
     audio=<m4a/wav>, { promptId, referenceText, locale }
  →  { attemptId, status: 'scoring' }             # async
GET  /v1/speech/attempts/{id}
  →  { overall, accuracy, fluency, completeness, prosody,
       words:[{ word, score, phonemes:[{ ipa, score, errorType }] }],
       phonemeMasteryDelta }

POST /v1/writing/submissions
     { promptId, text, taskType }
  →  { submissionId, status: 'scoring' }
GET  /v1/writing/submissions/{id}
  →  { rubric:{ task, coherence, lexical, grammar }, bandEstimate?,
       annotations:[{ start, end, type, messageBn, suggestion }], modelAnswerId }

POST /v1/billing/checkout
     { planId, interval, rail: 'bkash'|'nagad'|'card'|'bank'|'play'|'appstore', promoCode? }
  →  { checkoutId, redirectUrl? , providerPayload? }

POST /v1/billing/webhooks/{provider}             # signature-verified, idempotent
GET  /v1/billing/entitlements                    # the ONLY source of truth for premium
  →  { tier:'free'|'super', features:{...}, expiresAt, source, graceUntil? }

GET  /v1/forest                                  
  →  { forestScore, trees:[{ id, species, ordinal, gp, stage, within, vigour,
        startedAt, completedAt, wordCount }], activeTreeId }
GET  /v1/forest/trees/{id}/journal?cursor=
  →  { data:[{ wordId, lemma, glossBn, maturedAt, currentState }], nextCursor }

GET  /v1/certs/verify/{code}                     # PUBLIC, no auth
  →  { valid, revoked, level, cefr, issuedAt, expiresAt, skillScores, holderDisplayName }
```

---

## 5. Data layer

- **PostgreSQL** is the single source of truth for everything user-visible. Analytics is a mirror, never a
  source.
- **Drizzle ORM** with `drizzle-kit` migrations checked into `packages/db/migrations`. Migrations are
  forward-only; a revert is a new migration.
- **Read replicas** from Phase 4 for content reads and leaderboards.
- **Redis** holds: session blocklist, rate-limit counters, league standings (sorted sets), SRS due counts
  (cached), feature-flag snapshot, BullMQ queues, idempotency records.
- **Leaderboards** are Redis sorted sets, snapshotted to Postgres at season end (so history survives a
  Redis flush).
- **pgvector** on `words.embedding` and `mnemonics.embedding` for (a) detecting near-duplicate mnemonics at
  authoring time and (b) "words like this one" recommendations.
- Full schema: `06-DATABASE.md`.

---

## 6. Multi-L1 extensibility (don't paint ourselves in)

v1 ships Bangla→English only, but the schema must not hardcode it:

- All learner-facing translations live in `translations(entity_type, entity_id, locale, field, value)`, not
  in `bn_gloss` columns. (`06 §3`)
- Mnemonics carry a `locale` and a `technique` — a Hindi keyword mnemonic is a different row, not a schema
  change.
- Phoneme interference maps are **data**: `l1_phoneme_interference(l1_locale, target_ipa, substitute_ipa, priority)`.
- The error corpus is `l1_error_patterns(l1_locale, pattern, correction, explanation_key)`.
- `courses` has `(source_locale, target_locale)`.

Doing this costs ~2 days now and saves a rewrite later.

---

## 7. Auth & identity

### 7.1 Methods

| Method | Primary for | Notes |
|---|---|---|
| **Phone + OTP** | Bangladesh (default) | 6-digit, 5-min TTL, 3 attempts, then 15-min lock |
| Email + password | Web, diaspora | Argon2id; min 8 chars; breached-password check via k-anonymity HIBP range API |
| Google | Both | |
| Apple | iOS (required by App Store if any third-party sign-in exists) | |
| Guest (device-bound) | First-run before signup | Merges on signup (`03 ON-6`). **As built (DBQ6):** a server-side guest row keyed on the install id, upgraded in place when it registers or signs in with a NEW Google account. Signing into an existing account keeps that account; the guest is left untouched |

### 7.2 Tokens

```
access  : JWT (RS256), TTL 15 min, claims { sub, tier, band, roles, sid, ver }
refresh : opaque 256-bit random, hashed (SHA-256) at rest, TTL 90 days, ROTATES on every use
          reuse of a rotated refresh token ⇒ revoke the whole family + notify the user
storage : mobile → expo-secure-store (Keychain / EncryptedSharedPreferences)
          web    → refresh in httpOnly+Secure+SameSite=Lax cookie; access in memory only
```

`ver` is a per-user token version; bumping it invalidates all access tokens instantly (used on password
change, logout-all, and entitlement revocation).

### 7.3 Abuse controls

| Surface | Control |
|---|---|
| OTP send | 1 per 60 s per phone, 5 per hour, 10 per day; per-IP cap; silent CAPTCHA (Turnstile) on web after 2 |
| OTP verify | 3 attempts then 15-min lock; constant-time compare |
| SMS cost abuse | Cost alarm per hour; automatic hard stop if spend exceeds a threshold |
| Signup | Device fingerprint + install-referrer; referral rewards only after the invitee completes 5 lessons |
| Credential stuffing | Per-IP and per-account throttling, exponential backoff, anomaly alerting |
| Account sharing | Max 4 concurrent devices per account on Super; 6th login prompts a device logout |

### 7.4 Authorisation

CASL-style ability definitions in `apps/api/src/authz`. Roles: `learner`, `support`, `analyst`,
`content_editor`, `content_reviewer`, `admin`, `owner`. Every CMS and admin mutation writes an
`audit_log` row with actor, action, entity, before/after diff.

---

## 8. Offline-first and sync (invariant I2)

### 8.1 What works offline

| Works offline | Needs network |
|---|---|
| Downloaded lesson packs (all exercise types except speech) | Speech scoring, writing AI feedback |
| **Racing in a tournament already started** (items are on-device; answers queue) | Creating, joining or starting a tournament; live standings |
| SRS review from the local card store | Exams, certificates |
| Notes (create/edit/search) | Leagues, social, duels |
| My Words capture (queued for enrichment) | Share-card generation, payments |
| Word journal browsing (cached) | Adda Mode |
| XP/GP/streak accrual (provisional, locally computed) | Leaderboard position |
| | Pearl-shop purchases (I8; P104) |

### 8.2 The outbox pattern

```
┌──────────────────────────── MOBILE ────────────────────────────┐
│ UI action ──► learning-engine (pure) ──► SQLite write           │
│                                      └─► outbox INSERT          │
│                                            { id (uuid v7),      │
│                                              endpoint, body,    │
│                                              idempotencyKey,    │
│                                              clientTs, attempts}│
│ Sync loop (on connectivity, on app foreground, every 60 s):     │
│   take up to 50 outbox rows in clientTs order                   │
│   POST /v1/sync/batch  { ops: [...] }                           │
│   ← per-op results; on 2xx or 409-already-applied → delete row  │
│     on 4xx (validation) → quarantine + report to Sentry         │
│     on 5xx/network → exponential backoff (1s→2→4→…→5min, jitter)│
└─────────────────────────────────────────────────────────────────┘
```

### 8.3 Conflict rules (server is authoritative, invariant I8)

| Conflict | Resolution |
|---|---|
| Same answer submitted twice (retry) | Idempotency key → replay stored response. No double XP. |
| SRS card graded offline, then graded on web | Apply in `clientTs` order; FSRS is order-dependent but convergent. Server recomputes the card from `srs_reviews` history, which is append-only. **The card row is a materialised view of its review log.** |
| XP/GP accrued offline beyond the daily cap | Server re-applies caps. Client shows provisional values marked with a subtle "syncing" dot; the reconciled value animates in. Never show a number going *down* without the sync indicator — that reads as a bug. |
| Streak day computed offline in a different timezone | Server recomputes using the device-reported `tzOffset` at the time of the action, stored per event. A timezone change does not grant or remove a streak day (`07 §9.3`). |
| Note edited on two devices | Last-write-wins per note at the **field** level, with the loser's text preserved in `note_revisions` and a one-tap "restore" offer. |
| Lesson completed offline that the server has since changed (new content version) | Accept the completion against the version the client had (`lesson_version_id` is in the payload). Progress is never rejected for content drift. |

### 8.4 Lesson pack format

```
pack_{lessonOrUnitId}_v{n}.zip
├── manifest.json        { ids, version, checksums, totalBytes, audioQuality }
├── content.json         lessons + exercises + words + explanations (validated by packages/schemas)
└── audio/               *.m4a at the requested quality tier
```
Signed URL from R2, SHA-256 verified on the device, unpacked into SQLite + the app's audio cache.
Packs are immutable; a content update publishes `v(n+1)` and the client fetches a delta manifest.

**MVP (`24 §5` P96):** an API-served JSON pack per unit, no R2 and no audio yet. The manifest
(`GET /v1/learn/units/{unitId}/pack`) points at the API's own `/packs/{packId}`; the body is canonical JSON
whose SHA-256 is the manifest's `sha256`, and `packId` is derived from the content, so no table is kept.

---

## 9. Infrastructure

### 9.1 Region & topology

**Primary: AWS `ap-south-1` (Mumbai)** — the lowest-latency major region to Dhaka (~1,700 km vs ~3,000 km to
Singapore). Media is served from **Cloudflare's edge, which has a Dhaka PoP**, so the heavy bytes (audio,
images, share cards) never cross a border.

```
                  ┌─────────────── Cloudflare (DNS, WAF, CDN, R2) ───────────────┐
  Learner ───────►│  static web + OG pages + media + share cards (edge-cached)   │
                  └───────────────────────────────┬─────────────────────────────┘
                                                  │ /v1/* (proxied, cached per rules)
                                   ┌──────────────▼──────────────┐
                                   │   ALB  (ap-south-1)         │
                                   └──────┬───────────────┬──────┘
                                   ┌──────▼──────┐ ┌──────▼──────┐
                                   │ api (ECS    │ │ worker (ECS │
                                   │ Fargate, 2+)│ │ Fargate, 2+)│
                                   └──┬───┬───┬──┘ └──┬───┬──────┘
                                      │   │   │       │   │
                     ┌────────────────▼┐ ┌▼───────┐ ┌▼───▼────────┐
                     │ PostgreSQL 18   │ │ Redis  │ │ R2 / S3     │
                     │ (Multi-AZ)      │ │(cache, │ │ (audio,     │
                     │ + read replica  │ │ queues)│ │  cards, pdf)│
                     └─────────────────┘ └────────┘ └─────────────┘
          external: Azure Speech · Azure TTS · AI gateway · FCM/APNs · Resend
                    SSLCOMMERZ/bKash/Nagad · PostHog · Sentry
```

**Phase 1 shortcut:** run `api` + `worker` + managed Postgres + Redis on **Fly.io or Railway in a South-Asia
region** to move fast, with Terraform written against ECS from the start so the migration is a config change,
not a rewrite.

### 9.2 Environments

| Env | Purpose | Data |
|---|---|---|
| `local` | Docker Compose: postgres, redis, minio, mailpit | seeded fixtures |
| `preview` | Per-PR ephemeral API + web (branch deploy) | anonymised snapshot |
| `staging` | Full stack, store sandbox credentials, payment sandboxes | anonymised snapshot |
| `production` | | |

### 9.3 Scaling plan and cost sketch

| Stage | MAU | Shape | Rough monthly infra |
|---|---|---|---|
| Phase 1–2 | < 1 k | 1 api + 1 worker, small Postgres, small Redis, R2 | **$60–120** |
| Launch | 10 k | 2 api + 2 worker, db.t4g.medium + replica, Redis small | **$250–450** |
| Growth | 100 k | 4–8 api (autoscale), db.r6g.large + 2 replicas, Redis cluster, CDN heavy | **$1.2–2.5 k** |
| Scale | 1 M | multi-AZ, partitioned event tables, ClickHouse for analytics, self-hosted GOP for speech | **$8–18 k** |

**The variable costs that actually matter** (not servers):

| Cost | Driver | Control |
|---|---|---|
| **Azure Pronunciation Assessment** | per audio second | Hard quota/tier (free: 20 scored attempts/day; Super: 200/day). On-device VAD + length check pre-filters. Cache identical reference-text attempts. Plan the self-hosted GOP migration at ~50 k DAU (`07 §6.4`). |
| **TTS** | per character, **once** | Generate at authoring time, store on R2 forever. Marginal runtime cost ≈ 0. This is why TTS is cheap and speech scoring is not. |
| **AI (writing feedback + Adda)** | per token | Writing: 1 call per submission, capped (free 2/day, Super 20/day). Adda: short context window, scenario-bounded, hard turn cap. Use a cheap model for the deterministic error pass and a strong one only for the rubric. |
| **SMS OTP** | per message | Hard hourly spend cap; prefer Google/Apple sign-in on the second device. |
| **CDN egress** | audio bytes | Audio tiering + lesson packs (download once, replay many). R2 has no egress fee to the internet — this is a major reason to use R2 over S3. |

---

## 10. Security & privacy

| Area | Control |
|---|---|
| Transport | TLS 1.3 only; HSTS; certificate pinning on mobile for the API host (with a kill-switch config) |
| At rest | RDS/Neon encryption; R2 SSE; app-level encryption for nothing (no secrets stored in user rows) |
| Secrets | AWS Secrets Manager / Fly secrets. **Never** in the repo, never in `app.json`, never in EAS build env unless `EXPO_PUBLIC_`-prefixed and genuinely public |
| PII inventory | phone, email, display name, optional photo, device ids, IP (30-day retention), audio recordings, writing submissions |
| Audio retention | Speech recordings deleted after scoring + 30 days (kept for dispute/appeal), unless the learner opts into keeping them in their Speaking history. Documented in the privacy policy. |
| Writing submissions | Retained (they're learner-owned work), deletable, exportable |
| Minors | min age 13; age-gate at signup; under-18 → restricted social surface (`03 SO-10`), no behavioural ad personalisation |
| Ads | Non-personalised ads for under-18 and for anyone who hasn't consented; AdMob configured accordingly |
| Deletion | Self-serve; hard-deletes PII within 30 days; retains anonymised aggregate learning events (documented) |
| Export | JSON bundle: profile, progress, SRS cards, notes, word journal, certificates |
| Input validation | Zod at every boundary. Parameterised queries only (Drizzle). No dynamic SQL from user input. |
| Uploads | Audio: type sniffing, 2 MB / 60 s cap, re-encode in the worker. Images: strip EXIF, re-encode, size cap, moderation pass on avatars. |
| Webhooks | Signature verification mandatory; replay-protected by `event_id` uniqueness; processed in a transaction |
| Rate limits & WAF | Cloudflare WAF + per-endpoint app limits |
| Dependencies | `pnpm audit` in CI, Dependabot, lockfile integrity, provenance checks |
| Logging | Structured JSON, **PII-redacted** (a lint rule bans logging `phone`, `email`, `token`, `audio`); trace ids everywhere |
| Pen test | Before public launch, and annually |
| Incident response | Documented runbook, on-call rotation of one (founder) with paging via Sentry + CloudWatch alarms |

---

## 11. Observability

| Signal | Tool | What's required |
|---|---|---|
| Errors | **Sentry** (api, worker, mobile, web, admin) | Source maps uploaded per release; release tagging; user-id scrubbed to a hash |
| Traces | **OpenTelemetry** → Sentry/Tempo | Every request traced; spans around DB, Redis, external APIs, AI calls |
| Metrics | CloudWatch + Prometheus-style app metrics | RED metrics per endpoint; queue depth/age per BullMQ queue; external-API latency and error rate; **cost counters** (speech seconds, AI tokens, SMS sent) |
| Logs | Structured JSON → CloudWatch Logs | Correlated by `traceId`; 30-day hot retention |
| Product analytics | **PostHog** | Event taxonomy from `packages/analytics` only |
| Uptime | External checks on `/v1/health` + a synthetic "complete a lesson" journey every 10 min | |
| Mobile perf | Sentry performance + a custom TTI/frame-drop metric per release | |
| **Alerts (page the founder)** | p95 latency > 1.5 s for 5 min · 5xx rate > 2% · payment success rate < 85% · queue age > 10 min · speech or AI spend > daily budget · DB connections > 80% · crash-free sessions < 98% | |

### 11.1 Event taxonomy rules

Event names: `domain.object_action`, snake_case, past tense. Examples:
`learn.lesson_completed`, `review.card_graded`, `forest.tree_stage_reached`,
`billing.checkout_started`, `speech.attempt_scored`, `social.user_followed`.

The full registry is `packages/analytics/src/events.ts` with a Zod schema per event. **`emit()` is typed and
will not compile for an unregistered event.** This is the enforcement mechanism for `01 §8.4`.

---

## 12. Notification & email infrastructure

```
   business event ──► notify.enqueue(userId, templateKey, data, policy)
                                   │
                        ┌──────────▼──────────┐
                        │  Decision pipeline   │
                        │ 1 preferences check  │
                        │ 2 quiet hours        │
                        │ 3 frequency cap      │  ← 2 push/day, 4 email/week (non-transactional)
                        │ 4 dedupe (24 h key)  │
                        │ 5 send-time optimiser│  ← 07 §10
                        │ 6 A/B copy variant   │
                        │ 7 locale selection   │
                        └──────────┬──────────┘
                     ┌─────────────┴─────────────┐
               ┌─────▼─────┐               ┌─────▼─────┐
               │ FCM / APNs│               │  Resend   │
               └─────┬─────┘               └─────┬─────┘
                     └────────────┬──────────────┘
                        notification_sends (audit + dedupe + analytics)
```

- Templates live in `packages/i18n/notifications/*.json` with Bangla + English and ICU plurals.
- **Transactional messages bypass caps and preferences** (OTP, payment failed, refund, account security)
  but are still logged.
- Every push carries a deep link and an `analytics_id` so open-rate attribution works.
- Email: DKIM/SPF/DMARC configured on `boroeilish.com`; one-click unsubscribe (RFC 8058) on all
  non-transactional mail; separate subdomains for transactional vs marketing to protect deliverability.

---

## 13. Third-party integration contracts

| Service | Used for | Failure mode & fallback |
|---|---|---|
| Azure Speech (Pronunciation Assessment) | `speak_*` scoring | On error/timeout: store the attempt as `unscored`, show "স্কোর পরে আসবে", retry in the worker ×3, then mark `failed` and **do not charge a heart or block progress** |
| Azure Neural TTS | audio generation at authoring time | Authoring-time only; failure blocks a CMS action, never a learner |
| AI gateway | content drafts, writing rubric, Adda turns | Writing: queue + retry; if exhausted, fall back to the deterministic error-pattern feedback only, clearly labelled. Adda: show a graceful "আড্ডা এখন বিশ্রামে" state |
| FCM / APNs | push | Retry with backoff; dead-token pruning |
| Resend / SES | email | Failover provider; queue persists |
| SMS gateway | OTP | Two providers with automatic failover on >10% failure in 5 min; always offer email/Google as an alternative route |
| SSLCOMMERZ / bKash / Nagad | payments | See `08 §4.4` — reconciliation job, never trust the client redirect |
| Play Billing / StoreKit 2 | IAP | Server-side receipt validation + Real-Time Developer Notifications / App Store Server Notifications v2 |
| PostHog | analytics, flags | Flags cached locally with a bundled default; analytics loss is acceptable, never blocking |

**Rule:** every external call goes through an adapter in `packages/*` with a timeout, a retry policy, a
circuit breaker, and a documented fallback. No `fetch()` to a vendor from inside a controller.

---

## 14. Testing strategy

| Level | Tool | Coverage requirement |
|---|---|---|
| Unit — learning engine | Vitest | **≥ 95%** on `packages/learning-engine` (FSRS, θ, XP, GP, streak, forest, leagues). Property-based tests (fast-check) for: GP never negative, caps respected, FSRS monotonicity, streak timezone invariance |
| Unit — other packages | Vitest | ≥ 80% |
| Contract | Zod + generated client | Every endpoint's request/response validated against `packages/schemas` in CI |
| Integration — API | Vitest + Testcontainers (real Postgres + Redis) | Every endpoint; every webhook; idempotency replay tests; offline-batch replay tests |
| Component | Storybook + Testing Library | Every `packages/ui` component; a11y assertions (jest-axe on web) |
| Visual regression | Storybook + Chromatic (or Playwright screenshots) | All components, both themes, **plus Bangla conjunct golden images** |
| E2E — web | Playwright | Signup, placement, lesson, review, paywall, checkout (sandbox) |
| E2E — mobile | Maestro | Onboarding, lesson, offline lesson + sync, speech attempt, purchase (sandbox) |
| Load | k6 | 2,000 concurrent lesson submissions; league season rollover with 100 k users; webhook burst |
| Content validation | custom (`tools/content-lint`) | Every content item validates against schema; required fields; audio exists; no duplicate mnemonics (pgvector); CEFR tag present |
| Security | `pnpm audit`, Semgrep rules | No new high/critical in CI |

---

## 15. Tournament realtime: why polling, not WebSockets

Decision `PLAN.md` **D14**. This is the one place the plan deliberately refuses a "real-time" technology,
so the reasoning is written out in full.

### 15.1 The design makes the transport question easy

`03 §8.1` chose a **lobby-synced, locally-paced race**: all players get the same item set and then run
through it at their own speed. The consequence is decisive — **at any instant every player is on a
different item**, so nobody is ever blocked waiting for anyone else. A leaderboard that is 2 seconds stale
is therefore imperceptible.

Had we chosen lockstep (everyone on question 7 simultaneously, Kahoot-style), sub-second push would be
mandatory. We didn't, so it isn't.

### 15.2 The comparison

| Option | Server cost | Client cost | Failure behaviour on a flaky BD network |
|---|---|---|---|
| **⭐ HTTP polling** (chosen) | Stateless. One Redis `ZREVRANGE` per poll. ETag 304s on an unchanged board. | **Zero new dependency** — `refetchInterval` on the TanStack Query already in the stack. | A dropped poll is a non-event; the next one succeeds. |
| WebSocket | Connection state per player, sticky sessions or a shared pub/sub fan-out, heartbeats, a new class of "connected but dead" bug. | Native in RN, so no new package — but needs reconnect, backoff, resubscribe and duplicate suppression hand-written. | A drop needs reconnect **and** state resync. On a 4G handover this happens often. |
| SSE | Stateless-ish, but still a held-open response per player, and HTTP/2 stream limits to think about. | ⚠️ **React Native has no native `EventSource`** (verified 2026-11-05). Needs `react-native-sse@1.2.1` — MIT, but a low version number and thin maintenance for something on the critical path. | Better than WS, worse than polling. |

### 15.3 What we actually build

```
Lobby      GET /v1/tournaments/{id}        refetchInterval 5000 ms
Race       GET /v1/tournaments/{id}/standings   refetchInterval 2000 ms
Both       If-None-Match → 304, empty body when nothing changed
Answers    POST /v1/tournaments/{id}/answers    normal request, Idempotency-Key, batchable
Countdown  computed CLIENT-SIDE from `startsAt` returned by the lobby poll, with a
           server-time offset measured at join. No tick stream needed for a countdown.
```

Redis keys per tournament (`07 §12.4`): a `ZSET` board, a `HASH` of meta, a `STR` etag.
No new infrastructure: Redis and BullMQ are already in the stack for leagues and queues.

### 15.4 Cost, honestly

| Scenario | Polls/s | Notes |
|---|---|---|
| 1 match, 10 players, 2 s interval | 5 rps | |
| 100 concurrent matches | 500 rps | Each poll is one sub-millisecond Redis read; most return 304 with no body |
| 300 concurrent matches | 1,500 rps | **Upgrade trigger** — revisit here, not before |
| 1,000 concurrent matches | 5,000 rps | Would want push by now |

300 concurrent live matches means roughly 3,000 people racing simultaneously, which at a 0.30 DAU/MAU ratio
and realistic tournament participation implies **several hundred thousand MAU**. Until then polling is not
merely adequate, it is the lower-risk engineering choice. The upgrade path is documented in `§15.5` and
costs one adapter swap, because the client reads standings through a single hook.

### 15.5 The documented upgrade path

When concurrency justifies it: keep the REST endpoints exactly as they are and add a push channel that
carries the *same* standings payload. Swap `usePollingStandings` for `usePushStandings` behind a feature
flag, keep polling as the fallback when the channel fails to connect, and keep settlement unchanged
(it already reads from Postgres, never from the live board). Nothing about the data model or the API
contract changes — which is the point of putting the live board in Redis and the truth in Postgres.

### 15.6 API surface

```http
GET    /v1/tournaments/topics?playerIds=…       # pool health per topic for THIS group
   →   { topics:[{ key, available, eligibleCount, maxItemCount, warning? }] }
       # drives the create screen's honest "this topic has only 12 questions" message (07 §12.1.2)

POST   /v1/tournaments                          [Idempotency-Key]
       { mode, format, itemCount|durationS, topic, topicPackId?, topicUnitId?,
         handicap, visibility, title?, adGrantToken? }
   →   { id, joinCode, lobbyExpiresAt,
           quota: { used, adFreeRemaining, adGrantsLeft, canHostFree, canHostWithAd, nextFreeSlotAt } }
       # 402 TOURNAMENT_HOST_NEEDS_AD    → allowance spent, ad grants left: client offers the rewarded ad
       # 403 TOURNAMENT_HOST_LIMIT       → both spent: carries `nextFreeSlotAt` (a real date) + upsell
       # `adGrantToken` is issued by POST /v1/ads/rewarded/verify after SSV, and is single-use.
       # The server never trusts a client claim that an ad was watched (08 §3.1).

POST   /v1/tournaments/{id}/invites             { userIds[] }    # followers only
GET    /v1/tournaments/by-code/{code}           # public-ish preview: host, mode, format, roster size
POST   /v1/tournaments/by-code/{code}/join      [Idempotency-Key]
POST   /v1/tournaments/{id}/leave
POST   /v1/tournaments/{id}/kick                { userId }       # host only, lobby only

GET    /v1/tournaments/{id}                     # LOBBY POLL (5 s) + ETag
   →   { status, mode, format, topic, topicLabel, startsAt?,
         roster:[{userId, displayName, avatarConfig, band, state}],
         bandSpread, handicap, isHost, itemCount, itemCountReducedFrom?, serverTime }
       # topic is shown in the lobby so joiners know what they are racing (03 TN-21)

POST   /v1/tournaments/{id}/start               [Idempotency-Key]  # host only
   →   { startsAt, itemsEnvelope }   # encrypted payload, delivered at T−10 s
GET    /v1/tournaments/{id}/reveal-key
   →   410 before startsAt; { key } at/after startsAt      # enforced in DB too (06 §8.3)

GET    /v1/tournaments/{id}/standings            # RACE POLL (2 s) + ETag
   →   { version, entries:[{userId, rank, score, answered, finished}], meAhead, meBehind }

POST   /v1/tournaments/{id}/answers             [Idempotency-Key]
       { answers:[{ ordinal, answer, elapsedMs, timedOut, clientSeq }] }   # batchable for offline
   →   { accepted, rejected:[{ordinal, reason}], score, answered }

POST   /v1/tournaments/{id}/finish              [Idempotency-Key]
GET    /v1/tournaments/{id}/result               # podium + final ranks
GET    /v1/tournaments/{id}/report               # ⭐ per-player learning report (07 §12.5)
POST   /v1/tournaments/{id}/practice-session     # builds a practice session from MY misses
POST   /v1/tournaments/{id}/return-race          [Idempotency-Key]   # free, no quota (03 TN-12)
GET    /v1/tournaments/history?cursor=
GET    /v1/tournaments/head-to-head/{userId}
```

### 15.7 Scheduled jobs (BullMQ)

| Job | Trigger | Does |
|---|---|---|
| `tournament-countdown` | delayed to `startsAt − 10 s` | generates `item_seed`, draws items, writes `tournament_items`, delivers the encrypted envelope, sets `status = countdown` |
| `tournament-go` | delayed to `startsAt` | releases `reveal_key`, `status = live`, initialises the Redis board, pushes the "starting now" notification |
| `tournament-settle` | at `startsAt + maxDuration` (live) or `window_ends_at` (open) | marks unfinished players `dnf`, computes `settleScore` + `rankParticipants`, writes `tournament_item_stats`, awards rewards, updates head-to-head, `status = settled`, enqueues report notifications |
| `tournament-lobby-expire` | at `lobby_expires_at` | `status = expired` if never started. **No quota consumed** |
| `tournament-quota-refund` | after settle | refunds the host slot when fewer than 2 finished — including re-crediting an ad grant if the race was ad-funded |
| `tournament-board-gc` | hourly | drops Redis keys for tournaments settled > 1 h ago |

### 15.8 Failure modes

| Failure | Behaviour |
|---|---|
| Player loses connection mid-race | Keeps playing. Answers queue in the SQLite outbox (`§8.2`) and sync on reconnect. Still ranked if the batch lands before settle; otherwise `dnf` with partial score. |
| Player's answers arrive **after** settle | Recorded for SRS and the Mistake Ledger (learning is never discarded) but **do not** change the final ranking. The report shows them. |
| Host disappears before starting | Lobby expires at 15 min, nobody is charged. v1.5: host transfer to the longest-joined player. |
| Host disappears mid-race | Irrelevant — the race is server-timed, not host-driven. |
| Redis flushed mid-match | Live board goes stale and rebuilds from Postgres on the next answer; the result is unaffected because settlement reads Postgres. |
| `tournament-go` job delayed | `reveal-key` is gated on `started_at` in the database, so clients simply wait; nobody gets an early look. Clients show "শুরু হচ্ছে…" and retry. |
| Two players submit the same ordinal twice (replay) | `UNIQUE (tournament_id, user_id, ordinal)` rejects it at the database level — **verified by test** (`06 §8.3`). |
| Fewer items available than requested | Host is told before start and the count is reduced, with the original intent kept in `item_count_reduced_from` (`07 §12.1.2`). |
| Rewarded ad fails to load or fill when funding a host slot | Host is **not** left at a dead end: show the wait-or-subscribe state with the real `nextFreeSlotAt` date. Ad fill in Bangladesh is not guaranteed (`08 §3.4`). |
| Client replays an `adGrantToken` | Single-use and server-tracked; the second attempt returns 402 and the race is not created. The `tournament_ad_funding` CHECK means an ad-funded race cannot exist without its verified `ad_events` row (`06 §8.3`). |
| Everyone leaves except the host | Start is disabled below 2 players; a mid-race exodus settles as `voided` with a quota refund. |

---

## 16. Open questions

| # | Question |
|---|---|
| AQ1 | Fly.io/Railway for Phase 1, or go straight to ECS? Recommendation: Fly.io for speed, Terraform-for-ECS written in Phase 3. |
| AQ2 | Neon (serverless, branching — great for preview envs) vs RDS (predictable, VPC-local)? Recommendation: Neon for Phases 1–2, evaluate RDS at 50 k MAU. |
| AQ3 | Do we need ClickHouse for analytics in v1, or is Postgres + PostHog enough? Recommendation: PostHog only until ~200 k MAU. |
| AQ4 | Mobile e2e on real devices (BrowserStack/Firebase Test Lab) vs emulators? Real-device testing on 3 cheap BD-market phones is worth the cost; recommend buying 3 physical devices. |
| AQ6 | Tournaments: confirm the polling cost model (`§15.4`) with a k6 run at 300 concurrent matches before launch, so the upgrade trigger is a measured number rather than an estimate. |
| AQ7 | Encrypted item envelope (`03 TN-6`): AES-GCM via `expo-crypto` on device. Confirm the key-release endpoint cannot be raced by a client clock skewed ahead — the DB CHECK covers the server side, but verify the client refuses to decrypt before its measured server time. |
| AQ5 | Certificate PDFs: generate on demand or at issuance? Recommendation: at issuance, store on R2 immutably (certificates must be reproducible forever). |
| AQ8 | **Google sign-in on an email that already has a password account** — link the Google identity to it, or refuse? T-019 **refuses** (`409 EMAIL_ALREADY_REGISTERED`): v0.1 sends no email (`20 §5`), so a password account's email is unverified, and auto-linking would hand the account to whoever typed that address first. A learner who signed up with a password and later taps "Continue with Google" is currently stuck. Options: refuse (current); link only after the learner signs in with the password once; link when Google vouches for the email and the password account has never been signed into from another device. ✅ **Decided 2026-11-17 (founder):** **link after the learner signs in with the password once** — proves ownership of both. Until linked, the client offers "sign in with your password to connect Google". **Done (FU-4):** `POST /v1/auth/google` called with a signed-in (non-guest) account's token links Google to it — only when Google's verified email is that account's email (delegated to Claude; otherwise `409 CONFLICT`). |
| AQ9 | `§7.2` says refresh-token reuse should "revoke the whole family **+ notify the user**". T-019 revokes; it does not notify — v0.1 has no email, and push arrives with T-055. Is push enough when it exists, and until then is revoke-only acceptable? ✅ **Decided 2026-11-17 (founder):** revoke-only until `T-055`; a push ("you were signed out for security") on family revocation is part of `T-055`. |
| AQ10 | `§7.3` asks for per-IP and per-account throttling but sets no figures. T-019 uses: **30 sign-ins / 15 min / IP**, **5 failed sign-ins / 15 min / account** (checked before the password, so a locked account is not an oracle), **10 registrations / hour / IP**, **30 guest starts / hour / IP** (T-020 — looser, because a guest start is every learner's first launch). Fixed window, in-process (`20 §5`), so a restart clears it. No exponential backoff and no anomaly alerting yet. Confirm or replace the numbers — a campus or mobile-carrier NAT puts many learners behind one IP. (`apps/api/src/modules/auth/rate-limit.ts`) ✅ **Decided 2026-11-17 (founder):** loosen per-IP for shared NAT: **100 sign-ins / 15 min / IP, 30 registrations / h / IP, 100 guest starts / h / IP**. Per-account stays **5 failed sign-ins / 15 min**. **Done (FU-4):** `AUTH_LIMITS`. |
| AQ11 | **Password policy disagrees with the contract.** `§7.1` says min **8** characters; `packages/schemas` `Password` says min **10** (and max 128). The schema is what runs. Which is right? Changing the schema is an API-contract change. Separately, `§7.1`'s **HIBP breached-password check is not implemented** — it is a network call to a vendor and needs a `§13` adapter. In scope for v0.1, or deferred to v0.2? ✅ **Decided 2026-11-17 (founder):** **minimum 8** (as `§7.1` says), max 128 — `packages/schemas` `Password` changes (contract change). **HIBP deferred to v0.2.** **Done (FU-4):** `Password` min 8. |
| AQ12 | `devices.platform` is written as `'android'` for every session because the auth request DTOs carry no platform field (v0.1 is Android-only, `20 §1`). Add `platform` to `RegisterRequest`/`LoginRequest`/`GoogleSignInRequest`/`RefreshRequest` before any iOS or web client exists — a contract change. ✅ **Decided 2026-11-17 (founder):** add an optional `platform` (default `'android'`) to the four auth requests **now**. **Done (FU-4):** `Platform` on register, login, google, refresh — and guest start (delegated to Claude: it issues a session too); written to `devices.platform`. |
| AQ13 | `POST /v1/review/cards/{id}/grade` takes the client's FSRS `rating` (`§4.4`), which the server cannot verify — and a matured card earns 12 GP (`07 §2.4`), so a modified client could always send `EASY` and farm GP, against I8. The lesson path sends the **answer** and grades it on the server. ✅ **Decided 2026-11-18 (founder):** grading takes the **answer**, like `lesson-sessions/{id}/answers`; the server grades it and derives the rating with the engine's `deriveRating`. `GradeCardRequest` changes before any client uses it. Offline replay sends the answer through the outbox (T-032). **Done (T-030b):** `GradeCardRequest = SubmitAnswerRequest`; the response adds `correct`, `matchKind`, `expected`. |
| AQ14 | The home screen (T-036, `01 §5`) needs today's XP and goal, the streak, pearls, due reviews and the next lesson, and no read endpoint returns them — `§4.4` only returns them as a side effect of `complete`. ✅ **Decided 2026-11-19 — delegated to Claude (recommended default):** one read, `GET /v1/me/progress?tzOffsetMinutes=` → `ProgressResponse` (`packages/schemas` `gamify/progress.ts`), the local day computed from the offset the client sends, exactly as `review/queue` does. The streak shown is as of today, not as stored (`24 §5` P55). |
| AQ15 | The unit map (T-033, `03 PA-1`) needs every unit and lesson in teaching order with the learner's node state, and no endpoint returns them. ✅ **Decided 2026-11-19 — delegated to Claude (recommended default):** `GET /v1/learn/path` → `PathResponse` (`packages/schemas` `learn/path.ts`): units with `cefr`, `icon`, `colorToken` (a token name), a `LocalisedText` title or null, and their lessons with `kind`, `estimatedMinutes`, `timesCompleted`, title, and `status` from the engine's `pathStatuses` (`24 §5` P60); `currentLessonId` equals `GET /v1/me/progress`'s `nextLessonId` by construction (same order, tested). Not paginated: v0.1 has 8 units. |
| AQ16 | **Admin authentication** (`20 §5.3`, T-070) — the spec fixes the shape (one seeded admin row, Argon2id, httpOnly cookie, not the learner JWT, RBAC on every endpoint, audit every mutation, aggressive rate limiting) but not the session mechanism. 🟡 **Built 2026-11-19 — awaiting founder security review (CLAUDE.md §12):** an admin is a `users` row with an `admin_roles` row. The session is a **stateless HMAC-SHA256 cookie** `__Host-boro_admin` (`HttpOnly; Secure; SameSite=Strict; Path=/`, 8 h) carrying `users.token_version`, so logout bumps the version and kills every cookie at once (and the learner JWTs of that account). No session table, no migration. **CSRF:** every admin request needs `x-boro-admin: 1`, which a cross-site form cannot send. **Off by default:** without `ADMIN_SESSION_SECRET` every admin route 404s. RBAC: `@AdminRoles(...)` on every route; a route without it is refused (fails closed); `owner` passes all. Login: 10/15 min per IP, 5 failures/15 min per account (checked before the password), timing-equalised; `admin.login`, `admin.login_failed` (no email stored), `admin.logout`, `admin.seed` audited. A learner account with the right password but no role gets the same 401. Seed: `pnpm --filter @boro/api admin:seed` with `ADMIN_EMAIL`/`ADMIN_PASSWORD` (≥ 16) from the environment. **Still required before exposing it:** Cloudflare Access or an IP allowlist in front of `admin.` (T-010 infra). |
| AQ17 | The rank insignia (T-040, `04 §1.2.2`) is shown next to the XP total on home, and no read endpoint returns the learner's band, sub-level or rank. ✅ **Decided 2026-11-19 — delegated to Claude (recommended default):** `GET /v1/me/progress` gains `level: LearnerLevel` (`band`, `subLevel`, `thetaOverall`, and `rank` = the engine's `rankBadge`), the existing schema, so home needs no second request. Derived on every read, never stored. Additive to the contract. `highestReached` is not passed: in v0.1 a band only rises (placement, promotion), so the rank cannot drop; if demotion is ever added, it must derive the highest stage from history first (I4). |
| AQ18 | Onboarding (T-021, `03 ON-2`/`ON-3`) had no endpoint, and the reason list in code (`job`, `study_abroad`, `exam`, `travel`, `self_improvement` — schemas, analytics, i18n) disagreed with `03 ON-2` and `06 §2` (`exam`, `job`, `ielts`, `travel`, `general`). ✅ **Decided 2026-11-19 — delegated to Claude (recommended default):** the docs win (precedence) — `LearningReason` = the docs' five, code realigned before any client used it; `POST /v1/me/onboarding` `{ reason, dailyGoal }` → `SessionUser` (`onboardingComplete` true). The XP target comes from the engine's `dailyGoalXp`, never the client (I8); it applies to every local day without an XP row yet, so a day already started keeps its goal and its goal-met bonus cannot be re-earned by lowering the target. No `Idempotency-Key` (nothing awarded; a repeat overwrites). Works for guests. The `ON-7` notification ask is not part of it — it comes after the first lesson, into `notification_preferences`. **Founder: read the new bn copy** (`onboarding.reason.ielts` / `.travel` / `.general`). |
| AQ19 | Placement (T-022, `03 ON-4`, `20 §6.2`) had no endpoints, no form source, no stop/resume/retake rules and no rule for a placement that would LOWER a level. ✅ **Decided 2026-11-19 — delegated to Claude (recommended default):** `POST /v1/assess/placement` starts or resumes → `PlacementStartResponse`; `POST /v1/assess/placement/{attemptId}/answers` grades one item on the server → `{ done, result }`. The form is the live `placement` exam's pool in `exercises.ordinal` order, up to `PLACEMENT_ITEM_COUNT`, frozen into `exam_attempt_items` at start; items the server cannot grade are dropped. Answers go in form order (the early stop is defined on it); a replayed answer changes nothing. The learner is never told per-item correctness. An unfinished attempt expires after `C.ability.placementAttemptTtlMs` (1 day). Retake 30 days after the last scored one (`02 §8.1`; the "too easy/hard in 3 days" fast path waits for UI). **The level never goes down**: `levelAfterPlacement` keeps the higher of current and placed (`04 §1.2.2`, I4). No live form → `PLACEMENT_UNAVAILABLE` (404) and the app skips placement (Beginner 1). No `Idempotency-Key`: nothing is awarded. |
| AQ20 | ⚠️ **Founder — invariant I3.** I3 says every exercise outcome writes to the one SRS store. Should a placement answer append an `srs_reviews` row and create/update a card for the item's word? Placement items are exam-only (`02 §8.3`) and a new learner mostly answers items on words they have not been taught. | ✅ **Decided 2026-12-05 by the founder**: placement answers set the starting level only and create no SRS cards or reviews, because placement items are exam-only and mostly on words the learner has not been taught. This is the founder's reading of I3: placement is an assessment, not a learning outcome. Already built this way; the only work left is removing the `TODO(spec)` in `placement.service.ts`. |
| AQ21 | The audit log viewer (`20 §5.3` screen 5, T-074) had no read endpoint, no role rule and no paging rule. ✅ **Decided 2026-11-19 — delegated to Claude (recommended default):** `GET /v1/admin/audit?cursor=&limit=&actorId=&action=&entityType=&entityId=` → `{ data, nextCursor }`, newest first, keyset on `(created_at, id)`, `limit` ≤ 100 (default 50). **`admin` (and `owner`) only** — the log holds IPs and before/after rows, so `support`, `analyst` and `readonly` do not read it. Reading is not itself audited (it changes nothing). Filters are exact matches; actor and entity ride `audit_actor_idx` / `audit_entity_idx`. Not in the public API docs. |
| AQ22 | Content status & publish (`20 §5.3` screen 4, T-074, `09 §8`) named the statuses but not the moves, who may make each, or what stops two editors overwriting each other. ✅ **Decided 2026-11-19 — delegated to Claude (recommended default):** `PATCH /v1/admin/content/{unit\|lesson\|word}/{id}/status` `{ from, to }` → `{ kind, id, status }`. Moves (engine `CONTENT_TRANSITIONS`): draft→in_review and in_review→draft (content_editor, content_reviewer, admin); **in_review→live (content_reviewer, admin) — I6: the drafting editor cannot approve their own work**; live→archived and archived→draft (admin). `owner` may make any listed move; nothing skips review (draft→live is 422 for everyone); support/analyst/readonly make none. `from` must equal the current status or the request is 409 (no lost updates); the row is locked, changed and audited (`content.status`, before/after) in one transaction. No `Idempotency-Key`: nothing is awarded and a repeat is a stale 409. Publishing a `lesson_versions` snapshot on lesson → live is a follow-up. |
| AQ23 | The content status screen (`20 §5.3` screen 4) needs to FIND units, lessons and words by status, and no endpoint listed them. ✅ **Decided 2026-11-20 — delegated to Claude (recommended default):** `GET /v1/admin/content?kind=unit\|lesson\|word&status=&q=&cursor=&limit=` → `{ data: { kind, id, label, status, updatedAt }[], nextCursor }`: one kind per request, most recently changed first (keyset on `(updated_at, id)`), `limit` ≤ 100 (default 50). `label` is a unit's or lesson's slug, a word's lemma; `q` is a case-insensitive **prefix** with `%`, `_` and `\` escaped, so a search is never a wildcard. Every admin role may read it — content is not sensitive; changing it stays AQ22's. |
| AQ24 | `09 §8` says lessons publish as immutable `lesson_versions` and "T-074 … publish a `lesson_versions` snapshot", but not WHEN a snapshot is taken, what it holds, or how versions are numbered. ✅ **Decided 2026-11-20 — delegated to Claude (recommended default):** a lesson moving **in_review → live** (AQ22) is frozen in the **same transaction**: one `lesson_versions` row (append-only) holding the lesson, its **live** exercises (with answer keys) and its `lesson_words`, plus a SHA-256 checksum of a canonical (key-sorted) JSON encoding; `lessons.current_version` then points at it. The number is one past the newest snapshot — or past `current_version` when sessions were already recorded at it without a snapshot (lessons live before publishing existed), so history is never relabelled. The audit row's `after` carries `publishedVersion`, and so does the PATCH response (null for units, words and other moves). A rollback is re-publishing as a new version (`09 §8`); nothing is ever updated in `lesson_versions`. |
| AQ25 | Learner support (`20 §5.3` screen 3, `03 AD-4`, T-073) is personal data, and the spec did not say who may read it, how a learner is found, or whether reads are audited. ✅ **Decided 2026-11-20 — delegated to Claude (conservative default; ⚠️ founder may tighten):** read-only first slice. `POST /v1/admin/learners/search` `{ q }` (≥ 2 chars; a body, not a query string, so an email never sits in a URL and so never in proxy/CDN access logs): a UUID matches the id, an `@` the email (exact, case-insensitive), anything else a literal username prefix; ≤ 20 hits with a **masked** email (`a***@example.com`). `GET /v1/admin/learners/{id}` → account, level, XP, pearls, lessons completed, open mistakes, streak, forest — the full email here, because support needs it. **`support` and `admin` only.** **Every search and every view is audited** (`learner.search` with the match kind and result count — never the query text, so the log holds no typed email or name; `learner.view` against the learner). Comp grants, stuck-state repair and deletion/export processing are separate, specified mutations later. |
| AQ26 | The settings screen (T-057, `03 §14`) needs to read and change the learner's settings, and no endpoint did; `UserSettings` in `packages/schemas` predated the table and disagreed with it (booleans where `06` has `off/on/wifi_only`, `auto/on/off`, `low/standard/high`). ✅ **Decided 2026-11-20 — delegated to Claude (recommended default):** `GET /v1/me/settings` and `PATCH /v1/me/settings` (any non-empty subset) → `UserSettings`, whose values are the database's: `locale` (`users.ui_locale`), `audioVariety`, `numerals`, `dataSaver`, `audioQuality`, `liteMode`, `theme`, `soundEffects`, `haptics` (`user_settings`) and `dailyGoal` (`user_profiles.daily_goal_xp` mapped through the engine both ways; null for a target that is none of the four). Not served in v0.1: reminder time and quiet hours (no push), leaderboard and contact matching (no social), vacation (Super). Reduce motion and font size follow the OS and stay on the device. No `Idempotency-Key`: nothing is awarded and a replay writes the same values, so an offline change can sit in the outbox as a plain last-write-wins patch. A goal change, like onboarding's, applies from the next local day without an XP row. |
| AQ27 | The weekly/monthly report (`03 AS-6`, `AS-7`, T-051; `20` NT-8 keeps email deferred) had no read endpoint. ✅ **Decided 2026-11-20 — delegated to Claude (recommended default):** `GET /v1/me/report?period=week\|month&tzOffsetMinutes=` → `ReportResponse` (`packages/schemas` `gamify/report.ts`). The period is the last 7 (`week`) or 30 (`month`) local days ending today, today included; the local day is the offset the client sends, as `GET /v1/me/progress` does. `from` / `to` are ISO local dates. Read-only: nothing is awarded, no idempotency key, guests may call it. XP is summed on each `xp_events` row's recorded local day, never recomputed with today's offset. `daysActive` is days with any XP row. `lessonsCompleted` counts sessions whose `completed_at` falls on a local day in the period, using that session's recorded `client_tz_offset_minutes`, or the request offset when the column is null (CLAUDE.md §5 — a past day is not recomputed from today's zone). The fetch widens the UTC window by `REPORT.fetchMarginHours` (26 — the span from UTC−12 to UTC+14, not the 14 h of the largest single offset) on both sides and the engine makes the exact local-day cut. `minutesStudied` sums `completed_at − started_at` for those sessions, each floored to whole minutes and capped at `REPORT.sessionMinutesCap` (60). `reviews` count `srs_reviews` in the period placed with the **request** offset, because a review stores no offset. `accuracy` is the share with rating > 1, null when there are none. `wordsLearned` counts **distinct word senses** whose first review — the earliest across every direction of that sense — falls in the period. `wordsMature` counts **distinct word senses** with at least one word-sense card whose `scheduled_days` is now at least the engine's maturity constant (21). Skill, phoneme and collocation cards do not count as words. The streak is the live length today (P55). `days` is one `{ date, xp }` per local day, zeros included, oldest first. `skills` is always the six keys in order (grammar, vocabulary, listening, speaking, reading, writing), theta and observations from `ability_estimates`, the column default (−1.5, 0) where a row is missing. `focusNext` is the key with the lowest θ among skills with observations > 0, ties broken by that order, else null. No θ trend and no phoneme section in v0.1. |
| AQ28 | "বুঝিয়ে দাও" (`02 §5.3`, T-029a) had `explanationId` and `autoOpenExplanation` hard-coded to null/false, and no read for the sheet. ✅ **Decided 2026-11-20 — delegated to Claude (recommended default):** the text lives in `translations` (`entity_type = 'skill_explanation'`, `entity_id = skill_explanations.id`, `field` is `rule` or `bd_error_warning`, locales `bn-BD` and `en`). `rule_key` and `bd_error_warning_key` stay authoring slugs. `examples` jsonb is `[{ en, bn }]`; an invalid entry is dropped and logged, never a 500. `GET /v1/learn/explanations/{id}` (signed-in learner or guest) → `Explanation` `{ id, skillId, tier: 1 or 2, rule, examples, bdErrorWarning }`. The explanation row must be `status = 'live'`, and a `translations` row counts only when its own `status` is `live` — a draft string is absent (404 when that drops a `rule` locale, null for the warning). Both locales of `rule` must be present (I1); otherwise 404 `EXPLANATION_NOT_FOUND`. One translations query. On every answer, a servable tier 1 (live, both live rule locales) sets `explanationId` to that id so the button can open it; otherwise null and `autoOpenExplanation` false. When the sheet auto-opens on tier 2, `explanationId` is tier 2's id, because that one field is the sheet that opens; otherwise it stays tier 1. Auto-open is the engine's `explainDecision`: never on a correct answer; the first wrong on the skill in this session opens tier 1; a second-or-later wrong on the same item opens tier 2 if it is servable, else tier 1; any other wrong does not auto-open. Counts are this session's `srs_reviews` with rating 1, joined to `exercises.skill_id`, including the answer just appended. An idempotent replay returns the stored response. The easier injected item and the long-press mini-gloss are not part of this. |
| AQ29 | Vocabulary Lab pack browser + pack words (`03 LB-3`, T-049a) had no read API. ✅ **Decided 2026-11-21 — delegated to Claude (recommended default):** `GET /v1/vocab/packs` → `VocabPacksResponse { data: VocabPack[] }` — every **live** pack, no pagination (~70 rows). Order: `pack_type` via `VOCAB_PACK_TYPE_ORDER` from `packages/schemas` (`frequency`, `function`, `bd_context`, `exam`, `collocation`, `phrasal`), then `ordinal`, then `slug`. `VocabPack`: `slug`, `packType`, `band`, `icon`, `title` (`LocalisedText.nullable()` from live `translations` `word_pack`/`title`), `wordCount` (live words with a live sense), `startedCount` / `matureCount` (engine `packWordStatus` on the learner's word-sense cards: none → `new`; any `scheduled_days >= maturityDays` → `mature`; else `learning`), plus `ordinal` for the untitled client fallback. `GET /v1/vocab/packs/{slug}/words?cursor=&limit=` → `{ pack, data: VocabPackWord[], nextCursor }`: live words only, keyset on `(word_pack_items.ordinal, word_id)`, limit default 30 max 50; 404 `VOCAB_PACK_NOT_FOUND` for unknown/non-live slug; 422 on a bad cursor/limit. Each word carries the first live sense (lowest ordinal): definition, `glossBn` (`bn-BD` live), first live example, live `bn-BD` mnemonic (`{ body, technique }` or null), and `status`. AuthGuard; guests may call; read-only (no idempotency, no server analytics). Batched queries only — no N+1. |
| AQ30 | ⚠️ **Security / integrity — escalated to the founder (CLAUDE.md §12), not decided.** A lesson completion lands on the learner's local day taken from the **client's** clock, bounded only above: `completeSession` uses `min(clientCompletedAt, now)`, and the session's `started_at` is the client's `clientStartedAt`, unbounded. So a modified client (or a hand-written request with the learner's own token) can create a session today, complete it with a timestamp on a day the learner missed, and the streak, the daily goal and that day's XP are credited to the missed day: a streak gap is filled without studying on that day. The same applies to review grading (`clientTs`). The lower bound is not free to choose, because T-032's offline replay **must** accept genuinely old timestamps: a learner offline for three days syncs three real days. Found by the supervisor, 2026-12-03, while designing T-032. | ✅ **Decided 2026-12-05 by the founder**: the completion time is bounded below as well — a completion, or any offline-replayed event, whose client time is more than 7 days before the server receives it is clamped or refused, so a changed phone clock cannot mint or move a streak day. In the founder's words: "if the user changes their phone clock they shouldn't be able to bypass our system." The exact bound is a constant to add to `07 §14` when this is built. Possible conflict with I4: refusing, rather than clamping, a genuine offline lesson older than 7 days would discard real learning. **Recommended before the decision:** (1) Online calls: a completion may not be earlier than the session's server `created_at` minus a small clock skew (5 min). The same rule holds for an answer or a grade against the server's receipt of what it belongs to. A session cannot then be backdated after the fact. (2) Offline replay (`POST /v1/sync/batch`, T-032): accept `clientTs` back to at most **7 days** before the batch arrives, never before the moment the device downloaded the pack it played (`offline_packs.downloadedAt`, sent with the entry), and non-decreasing per device across batches. Anything older is applied for **learning** (SRS reviews, mistakes), but its day is clamped to the oldest allowed day for **streak and daily-goal** purposes. Never rejected outright: I4 says absence is not punished, and dropping a real offline lesson would be a loss. (3) Log every clamp (`sync.clock_clamped`) so the size of the problem is measured before anything stricter is considered. Industry practice (Duolingo, Anki sync) trusts the device clock for offline work within a bounded window and does not try to prove it. Implementation: PR #246 (`24 §5` P131). |
| AQ31 | **What does `POST /v1/sync/batch` accept, and how does it answer?** `§8.2` draws the loop and `packages/schemas` had `OutboxEntry`/`SyncBatchResponse`, but neither said what an entry's `payload` holds, how an entry relates to its online endpoint's idempotency, or what the server does with an entry it cannot take right now. Found while building T-032a, 2026-12-03. | **Delegated to Claude (the founder's standing instruction), 2026-12-03:** (1) **Payload** = the online endpoint's path parameter plus its request `body`, unchanged: `session.answer` `{sessionId, body}`, `session.complete` `{sessionId, body}`, `review.grade` `{cardId, body}`, `quest.claim` `{body}` (`SyncSessionAnswerPayload` etc.). (2) **One idempotency scope.** Each entry runs the same service as its online endpoint, under the scope the online interceptor uses (`user:POST:/v1/<path>:key`) and the same raw-body fingerprint. An entry that already landed online comes back `replayed` with the stored response, and the same key with a different body is `rejected` `IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_BODY`. A replay therefore cannot award anything an online retry would not. (3) **Order:** `(clientTs, key)`, as instants rather than strings. (4) **Results:** `applied` or `replayed` → the device deletes the row. `rejected` + the service's own `code` → quarantine (`§8.2`'s 4xx). A **transient** failure (`INTERNAL`, `SERVICE_UNAVAILABLE`, `RATE_LIMITED`, or an unexpected throw) stops the batch: that entry and every later one get **no result**, so the device keeps them and retries with backoff. Rejecting them would quarantine valid work. `superseded` is unused for now. (5) **Not replayable yet**, so `rejected` `SYNC_OPERATION_UNSUPPORTED` and the device must not queue them: `word.capture` and `note.upsert` (their online endpoints are not in v0.1). **Update:** `note.upsert` became replayable in T-047a (AQ36) and `word.capture` in T-046 (P121: payload `{captureId, body}`, the online `PUT /v1/my-words/{id}`), so every operation is now replayable. `session.create` became replayable in T-032c; see (8). (6) **`authoritative`** is read after the batch, with the streak as of the last entry's `tzOffsetMinutes`. (7) **Late grades — done in T-032b (P98):** a `review.grade` done before the card's latest review is slotted into its log and the card replayed, as `§8.3` requires. The lesson-answer path (`session.answer`) still schedules on top of the current card; it only meets a late review once T-032c lets a session be created offline. Backdating bounds are AQ30's, not decided here. (8) **`session.create` — T-032c, P99:** payload `{sessionId, body: {lessonId, lessonVersionId, itemIds, clientStartedAt, tzOffsetMinutes}}` (`OfflineSessionCreate`). The **device** names the session (a UUID), so the answers and completion it queued after it can refer to it. The server accepts **any published version** of that lesson (`§8.3`: no rejection for content drift), but only with exactly that snapshot's exercise ids, in snapshot order (`VALIDATION_FAILED` otherwise; `LESSON_NOT_FOUND` for an unknown version). It creates a `normal` session with no SRS items injected, idempotent by key and by id. An id another learner holds is `VALIDATION_FAILED`, revealing nothing. Result: `OfflineSessionCreated {sessionId, lessonVersion, itemCount}`; idempotency scope `/v1/sync/lesson-sessions/<id>`. Known property: `submitAnswer` stamps a review with the **server's receipt time**, not `clientTs`, so an offline lesson's SRS schedule starts at sync. That only ever delays a due date. Revisit once AQ30 bounds client time. Hearts at sync: AQ32. |
| AQ32 | **Learner experience vs revenue — escalated to the founder (CLAUDE.md §12).** An offline answer replayed through `/v1/sync/batch` runs `submitAnswer`, which checks hearts **at the moment the server receives it**. A learner who played a pack offline with hearts left on the device, but has none when the batch arrives, gets every remaining answer refused (`OUT_OF_HEARTS`). The device then quarantines them: the learning is lost, and the lesson can never complete. The device enforces hearts while offline (`02 §5.4`), so the server sees the same game twice, with different heart counts. Found while building T-032c, 2026-12-04. | ✅ **Decided 2026-12-05 by the founder: (c) offline download is a Super feature; free learners cannot download units.** (The founder first chose (b), one unit at a time, then changed to (c) the same day.) In the founder's words: "I don't want the user to download every section offline… at least without subscription they need to watch ads." **Offline answers spend hearts on sync but are never refused** — the recommendation below, adopted with the decision: an answer replayed through `/v1/sync/batch` is applied whatever the learner's hearts when it arrives, a wrong one spends a heart down to 0 and never below, and online answers keep `02 §5.4`'s `OUT_OF_HEARTS` refusal. The code did refuse at sync before this; it now spends down to 0 (`24 §5` P145). `08 §6`: free `offline_packs` 2 → **0**. Offline stays in the MVP (`20` PA-6, "a core differentiator in BD"), behind Super; v0.1 sells nothing (`20 §4`), so until payments ship only a comp makes a learner Super. Server: the pack **body** is refused with `402 ENTITLEMENT_REQUIRED` to a learner whose `offline_packs` is 0, conditional requests included; the manifest (the size) is still served (P142). Never punish: a pack already on the phone keeps working offline and its answers sync, and leaving Super deletes nothing (P143). App: the download sheet explains that offline is part of Super, and offers no purchase (P144; the conversion surface is `08 §10` MQ11). **Recommended before the decision (applied for hearts):** a replayed offline answer is never refused for hearts. The server still spends the heart (down to 0, never below) so the ledger matches what the device showed, and a learner out of hearts on the device could not have played on anyway. Online answers keep today's refusal. Options put to the founder: (a) 2 units at a time, (b) 1 unit, (c) offline for Super only. Implementation: PR #252. |
| AQ33 | **The word editor (T-071, `20 §5.3` screen 1, `21 §7`) had no API.** `21 §7` and `09 §2.2` fix what the screen shows and its keys, not the endpoints, what approve does to a word's senses, examples and texts, how a mnemonic is picked against the one-live constraint, or where `reviewedAt` + reviewer go when `words` has no such column. Found while building T-071, 2026-12-04. | **Delegated to Claude (the founder's standing instruction), 2026-12-04 — P101:** (1) `GET /v1/admin/words?status=&cursor=&limit=` → `{ data, nextCursor, total }`: one status (default `in_review`), ordered by `frequency_rank` (unranked last) then id, keyset, `limit` ≤ 100 (default 20); `total` is that status's count, for the progress counter. (2) `GET /v1/admin/words/{id}` → `AdminWordDetail`: the word, every sense with its `bn-BD` gloss and examples with their `bn-BD` text (from `translations`, any status), its non-archived `bn-BD` mnemonics oldest first, its packs, and `lastReview` (the newest `word.approve`/`word.reject` audit row: decision, time, actor, note). Reads are open to every admin role (content is not sensitive, as AQ23) and not audited. (3) `PATCH /v1/admin/words/{id}` `{ expectedUpdatedAt, cefr?, band?, ipaGb?, ipaUs?, senses?: [{ id, defSimpleEn?, glossBn?, collocations? }], examples?: [{ id, textEn?, textBn? }] }` → the word as it now is. Who may edit is the engine's `canEditContent`: draft and in-review words by editors, reviewers and admins; **a live word only by reviewers and admins**, because an edit to live content reaches learners at once (`09 §8`) and so is a publish (I6); archived by admins; `owner` always. `words.updated_at` versions the whole record: a stale `expectedUpdatedAt` is 409, an id that is not this word's is 422 `not_on_word`. One `word.edit` audit row with only the changed fields, before and after, in the same transaction; a no-op writes nothing. A Bangla text cannot be blanked. A new `translations` row is `live` on a live word, otherwise `draft`. (4) `POST /v1/admin/words/{id}/approve` `{ expectedUpdatedAt, mnemonicIds?, note? }` → `{ id, status, updatedAt, review }`: `canTransition(in_review → live)` (reviewer, admin, owner — I6); the word must be `in_review` at that version (else 409). It makes the reviewed record live with it: every non-archived sense, those senses' draft/in-review examples, and their `bn-BD` gloss and example texts. Each picked mnemonic (at most one per sense, 422 `one_per_sense`; one not on the word, 422 `not_on_word`) becomes its sense's live `bn-BD` mnemonic with `reviewed_by`/`reviewed_at`; the sense's previous live one goes back to `draft` first (`mnemonics_one_live` is not deferrable). A sense with no pick keeps what it has. (5) `POST /v1/admin/words/{id}/reject` `{ expectedUpdatedAt, note }` → the same shape: in_review → draft (`canTransition`, so an editor may withdraw too); the note — the reason — is required (`09 §2.2` "reject with a reason"). Nothing else changes. (6) **Skip is the client's alone** and sends nothing; a skipped word returns the next time the queue loads. (7) The approve/reject **audit row is the review record** (`word.approve` / `word.reject`, actor = reviewer, `created_at` = reviewed at, `after.note`), because `words` has no reviewer, review-time or note column and `content_review_queue` is unused in v0.1 (`20 §7`) — see DBQ12. No `Idempotency-Key`: nothing is awarded, and a repeat carries a stale version, so it is a 409, not a second change. Not in the public API docs. **Since 2026-12-05 (#249):** approve refuses a word that fails `09 §4.1` with `WORD_NOT_READY` (422), one `fields` entry `{ path, code }` per gap, and `PATCH /v1/admin/content/word/{id}/status` → `live` does the same (NQ5, `24 §5` P136); approve and reject also set `words.reviewed_by` / `reviewed_at` / `reviewer_note` beside the audit row (DBQ12 (a), P135); the detail returns `wordFamily` and `PATCH` takes it as a whole list (CSQ15, P137). **Still open:** audio — `words.audio_*_id` and `word_examples.audio_id` are `media_assets` ids, and nothing in v0.1 turns one into a URL the admin can play (no R2 public base URL is configured), so the screen shows a disabled play control. Decide where admin audio is served from when T-017 (audio) lands. |
| AQ34 | **The pearl shop (T-037, `03 MN-7`, `20 MN-7`) had no API**, no ownership store, and no rule on whether a purchase may queue offline. Found building T-037a, 2026-12-04. | **Delegated to Claude (the founder's standing instruction), 2026-12-04 — P104:** `GET /v1/shop` → `ShopResponse { pearls, items: [{ key, kind, pricePearls, owned, affordable }] }` in catalogue order; `POST /v1/shop/purchases { itemKey }` with `Idempotency-Key` → `{ itemKey, pricePearls, pearls }` (the balance after). Refusals: `COSMETIC_NOT_FOUND` 404, `COSMETIC_ALREADY_OWNED` 409, `INSUFFICIENT_PEARLS` 403 — nothing is written on any of them. One transaction: the learner lock, the wallet row `FOR UPDATE`, the engine's `purchase`, one appended ledger row (`cosmetic:<key>`), the wallet set to the balance after. **Online only**: not an outbox operation (`§8.1`). Contracts in `packages/schemas` `gamify/shop.ts`. |
| AQ35 | Vocabulary Lab **deck study** (`03 LB-3`, `20 LB-3`, T-049) had no API: nothing served a pack as a study session, and the review grader refuses a `new` card, so a word met outside a lesson had no way to get one (I3). Found building T-049b, 2026-12-04. | ✅ **Delegated to Claude (recommended default), 2026-12-04** — `24 §5` P114. `GET /v1/vocab/packs/{slug}/deck` → `VocabDeckResponse { pack, items: VocabDeckItem[], dueTotal, newAvailable, newCardsAllowedToday }`, items a union on `kind`: `review` (`card`, `exercise`, `itemId` — the queue's shape) or `new` (`word: VocabPackWord`, `exercise`, `itemId`). Read-only, AuthGuard, 404 `VOCAB_PACK_NOT_FOUND`. `POST /v1/review/senses/{senseId}/grade` takes `GradeCardRequest` and returns `GradeCardResponse`: 422 unless `itemId` is a live recognition exercise (`07 §2.3`) for that sense; 409 `NEW_CARD_LIMIT_REACHED` when today's new-card allowance is spent; otherwise creates the `recognition` card and grades it through the review transaction. A sense with a card is graded as that card. `Idempotency-Key` required (it awards XP and GP). No outbox operation: deck study is online-only in v0.1. |
| AQ36 | **The Notebook (T-047a, `03 RV-7`, `06 §7.6`) had no API, no offline operation beyond the name `note.upsert`, and `§8.3`'s "last-write-wins per note at the field level" could not be built on one `client_updated_at` per note.** Found building T-047a, 2026-12-04. | **Delegated to Claude (the founder's standing instruction), 2026-12-04 — P115, P116:** (1) **Endpoints** as sketched in `§4.4`; contracts in `packages/schemas` `learn/notebook.ts`. Every mutation requires `Idempotency-Key` (nothing is awarded, but a replay must not keep a losing body twice). (2) **The device names notes and folders** (UUIDs), so a create and an edit are one `PUT`, and offline entries can refer to a note or folder the server has not seen — the T-032c precedent. (3) **Field-level LWW** (`§8.3`): fields `title`, `body` (`bodyRich` + `bodyPlain` together), `folderId`, `pinned`, `links` (a set), and the soft delete. A `PUT` sends only the fields it changed, with `clientUpdatedAt` (device time of the edit) and `baseUpdatedAt` (the note's `clientUpdatedAt` as the device last had it). Each field keeps the client time of the edit that set it (`notes.field_clocks`, `0013`, DBQ13); a later time wins, an exact tie goes to the larger value, so the result is independent of arrival order (the engine's `mergeNoteEdit`, property-tested). The **losing body** — an older edit's, or a stored one a later edit overwrote without having seen it (its time after `baseUpdatedAt`) — is kept in `note_revisions` (`sync_conflict`, once per distinct body); the response's `revisionId` is the client's cue for the one-tap restore, and `GET /v1/notes/{id}/revisions` lists them. A losing title, pin, folder or link set is not kept (`note_revisions` holds a body only). (4) **Delete** is a clock: a note stands deleted while its delete is later than every content edit, so an edit made later on a device that had not heard of the delete brings it back (`TODO(spec)` — the no-loss choice). (5) **Offline operations** (`§8.2`, AQ31 (1)): `note.upsert` `{noteId, body}`, `note.delete` `{noteId, body: {clientUpdatedAt}}`, `note_folder.upsert` `{folderId, body: {name, ordinal?}}`, `note_folder.delete` `{folderId}` — replayed under the online route's method and path (`PUT`/`DELETE`, so the sync scope now carries the method). (6) **Owner scoping**: another learner's note or folder is `NOTE_NOT_FOUND` / `NOTE_FOLDER_NOT_FOUND` (404) on every route, read or write. (7) A note filed under a folder that is gone or not the learner's lands in no folder, as `ON DELETE SET NULL` would put it, rather than refusing the edit and its text. ~~**Still open:** the rich-text document model (`06 §17` DBQ14).~~ **Decided 2026-12-05 by the founder (DBQ14):** `bodyRich` is a `NoteDoc` (`packages/schemas` `learn/noteDoc.ts`), a strict subset of ProseMirror's document JSON; a write outside it is `VALIDATION_FAILED` (T-047b, `24 §5` P125). The server still indexes the client's `bodyPlain`. |
| AQ37 | ⚠️ **Privacy (I10) — escalated to the founder (CLAUDE.md §12), not decided.** T-055a sends pushes, and a push is shown on the lock screen and passes through Expo's push service (then FCM) on its way. Three things the docs do not settle: (1) **what a push may say on a lock screen, especially for a minor** — v0.1's copy (`packages/i18n` `notify.*`) carries only a streak length, a due count, a tree species and stage, never a word from notes, the journal or the Mistake Ledger, but `03`/I10 do not say whether even that is acceptable for a minor, or whether Android's channel `lockscreenVisibility` (set by the app, T-055b) should be `private`; (2) **Expo as a processor** — the push title, body and a deep link transit Expo's servers; `05 §13`'s vendor list names FCM/APNs, not Expo (24 §5 P117 records the choice); (3) **sign-out** — the server clears a device's token only when the app calls `DELETE /v1/me/push-token`; a sign-out that never reaches the server (offline) leaves the phone receiving that account's pushes until another account signs in on it. Found building T-055a, 2026-12-04. | ✅ **Decided 2026-12-05 by the founder** (Claude's recommendation): lock-screen text stays generic and never shows words or progress details, and for a learner under 18 the Android notification shows only "Boro Eilish" on the lock screen (private visibility). Sending push text through Expo's push service (then FCM) is acceptable because it carries no personal data, and `POST /v1/auth/logout` also clears that device's push token on the server. Implementation: not started. |
| AQ39 | **My Words keeps a learner's own text: how much, and for how long?** (T-046, privacy — CLAUDE.md §12.) A capture stores `raw_input`, and `word_capture_requests.context_sentence` exists for "the sentence the word was met in". A pasted sentence can be a private message (WhatsApp, email); a pending capture is also the content team's "most-captured unknown words" signal (`02 §6.6`, `03 AD-6`), so the text is read by staff in aggregate. Found building T-046, 2026-12-04. | ✅ **Decided 2026-12-05 by the founder** (Claude's recommendation): the sentence a word was met in is never stored — `context_sentence` stays null and the app never sends it — only the captured word is kept, and removing a capture deletes its text. The "most-captured unknown words" signal counts aggregates only. The app already behaves this way (P121, P122); the API still accepts `contextSentence`. Implementation: PR #246 (the server drops `contextSentence` before storage; the field is deprecated). |
| AQ40 | **A Notebook search sends the learner's query in the URL** (`GET /v1/notes/search?q=`, T-047a). Notes are private (I10), and a query can quote one; a URL is what proxies, CDNs and access logs keep. The API itself logs no URL, but `05 §10`'s Cloudflare in front and any later request logger would. My Words' lookup moved the same kind of text into a POST body for this reason (P121). Found building T-047b, 2026-12-05. | **Open — founder (privacy).** Built meanwhile: the app searches its own copy first and asks the server only when online (P128), and sends the query as the API defines it. To decide: keep `GET ?q=` (and make sure nothing in front logs query strings), or add `POST /v1/notes/search` with the query in the body. |
| AQ44 | **The content-quality table shows an exercise or lesson id as its first 8 characters** (the T-072 brief). Our ids are UUIDv7, whose first 8 hex characters are a timestamp that rows created within about a minute share, so a seeded or imported batch prints the same 8 characters on every row (the full id is on hover). The audit log now shows the random tail instead (`…` + last 8, `24 §5` P166). Should content quality do the same? Recommendation: yes, the same `…` + last 8; it is a one-line change in `apps/admin/src/quality.ts` `shortId`. Left as the brief says until the founder answers. |
