> **Archived.** This is the v1 `PLAN.md` written by a previous agent, kept for reference.
> It is superseded by [`../../PLAN.md`](../../PLAN.md) (v2.0, 2026-11-04) and the `docs/` set.
> Its structure was reused; its depth was replaced.

---

# Boro Eilish — Product & Engineering Plan

> **North-star document** for any AI agent or engineer working on this product.  
> App name: **Boro Eilish** (বড় ইলিশ) — “big hilsha fish.”  
> Target: Bangla-speaking learners in Bangladesh learning English.  
> Status: Planning / founder review. Last updated: 2026-11-04.

---

## Table of contents

1. [Vision & positioning](#1-vision--positioning)
2. [Research findings & pedagogy](#2-research-findings--pedagogy)
3. [Learning resource strategy](#3-learning-resource-strategy)
4. [Level system, pathways & certificates](#4-level-system-pathways--certificates)
5. [Feature catalog](#5-feature-catalog)
6. [Signature feature: Underwater Forest](#6-signature-feature-underwater-forest)
7. [Monetization](#7-monetization)
8. [Brand, color, typography & design language](#8-brand-color-typography--design-language)
9. [Tech stack](#9-tech-stack)
10. [Architecture](#10-architecture)
11. [Design system & motion](#11-design-system--motion)
12. [Content production & admin CMS](#12-content-production--admin-cms)
13. [Phased roadmap](#13-phased-roadmap)
14. [Agent working guidelines](#14-agent-working-guidelines)
15. [Success metrics](#15-success-metrics)
16. [Open questions for founder](#16-open-questions-for-founder)

---

## 1. Vision & positioning

### One-liner

**Boro Eilish** is a Bangla-first, Duolingo-style English learning platform with skill hubs, IELTS practice, streak-grown underwater forests, and Bangladesh-native payments — cute, addictive, and serious about results.

### Problem

Most global apps teach English *in English*. Bangladeshi beginners stall on instructions, lack Bangla mnemonics/context, and can’t pay with bKash/Nagad easily. Local tools often lack gamification, speaking practice, or a clear path to Intermediate/Advanced and IELTS.

### Promise

- Learn English **through Bangla** (explanations, hints, mnemonics).
- Habit loops as sticky as Duolingo (streaks, XP, leagues, stories).
- **All-in-one**: path + Grammar / Vocab / Listening / Speaking / Reading / Writing + IELTS + exams + certificates.
- Cultural mascot and signature **Underwater Forest** that makes progress visible and shareable.

### Platforms

| Surface | Purpose |
|--------|---------|
| Mobile app (iOS + Android) | Primary daily learning |
| Web app | Desktop learning, sharing, parent/older students |
| Admin dashboard | Content, users, payments, moderation, analytics |

### Personas (primary)

1. **SSC/HSC & university student** — exams, campus English, confidence.
2. **Job seeker / call-center / bank exam aspirant** — interviews, formal English.
3. **IELTS aspirant** — structured 4-skill practice toward band targets.
4. **Casual adult learner** — travel, remittance calls, social English.

---

## 2. Research findings & pedagogy

### What works (evidence-informed)

| Principle | Implication for Boro Eilish |
|-----------|----------------------------|
| **Bite-sized lessons** (Duolingo Method) | 3–7 min sessions; “one more lesson” frictionless |
| **Immediate feedback + celebration** | Micro-rewards per exercise; XP after lesson |
| **Recall → production progression** | Match → cloze → translate → speak/write |
| **Frequency > raw minutes** | Daily goals, streaks, smart notifications |
| **Spaced repetition (FSRS-class)** | Vocab & weak skills resurface near forgetting point |
| **Context over word lists** | Every lemma ships with EN+BN example sentences |
| **CEFR as spine** | Curriculum tagged A1–C1; UI levels map to CEFR |
| **L1 scaffolding** | Bangla tips for Beginner/Medium; fade toward English-only tips at Advanced |

### Sources informing method

- Duolingo Method / efficacy whitepapers — engagement systems that maximize productive time-on-task.
- Spaced repetition practice (Anki FSRS lineage) — schedule reviews by predicted retention (~90% target), atomic cards, sentence context.
- CEFR descriptors — can-do statements for placement, pathways, certificates.

### Pedagogical pillars (product rules)

1. **Teach in Bangla, practice in English** (level-aware).
2. **Never introduce a word without meaning + example + audio**.
3. **Mistakes feed a Mistake Bank** → personalized practice.
4. **Skill hubs exist beside the path** — path is default; hubs are deep practice.
5. **Assessment is continuous** (quizzes) and periodic (milestones, exams, certificates).

---

## 3. Learning resource strategy

### 3.1 Recommended content spine (licensing-safe)

**Do not scrape or copy** Oxford, Cambridge, British Council, or competitor course text. Use public **word lists / level tags** as *targets*, then produce **original** Bangla glosses, examples, mnemonics, audio scripts, and exercises.

| Priority | Resource | Use | License / caution |
|----------|----------|-----|-------------------|
| P0 | **Oxford 3000 / 5000 lemma lists by CEFR** | Core vocab curriculum targets | Lists are widely referenced; **write original** definitions/examples/Bangla. Do not paste OUP dictionary entries. |
| P0 | **CEFR-J / Open Language Profiles** (`olp-en-cefrj`) | Cross-check CEFR tags; grammar item inventory | Research/commercial OK with citation |
| P1 | **Longman Communication 3000** | Frequency cross-check spoken core | Same: original content only |
| P1 | **Academic Word List / OPAL-style topics** | Advanced + IELTS academic vocab | Create original entries |
| P1 | **Bangladesh thematic packs** (original) | SSC/HSC, job interview BD, bank/govt exam English, Dhaka daily life, remittance/travel, medical, customer service | Fully owned IP |
| P2 | **Public-domain reading** (Project Gutenberg selections, adapted) | Reading skill passages | Adapt length/level; verify PD status |
| P2 | **IELTS format models** (British Council sample *structure*) | Question-type templates | Original prompts/passages/audio only |
| Ref | Zero English, Vinlingo bn–en, LanGeek BN | UX / coverage inspiration | Do not copy assets or item banks |

### 3.2 Audio & pronunciation

| Need | Recommendation |
|------|----------------|
| English word/sentence TTS | Azure Neural TTS or Google Cloud TTS (en-GB + en-US toggle) |
| Speaking scoring (MVP) | Device STT + phonetic similarity; later Whisper / cloud STT |
| Human audio (premium quality) | Record critical story/IELTS listening with BD + international accents over time |
| Bangla UI voice (optional) | Bangla TTS for accessibility / younger learners |

### 3.3 Curated vocabulary plan

**Targets**

| Band | App level | Approx. lemmas | Source mix |
|------|-----------|----------------|------------|
| A1–A2 | Beginner | ~2,500–3,000 | Oxford 3000 core + BD daily life |
| B1–B2 | Medium | +~2,000 (≈5,000 total) | Oxford 5000 + workplace/exam |
| C1 | Advanced | +~1,500 (≈6,500+) | AWL / academic / IELTS / nuance |

**Word entry schema (CMS / DB)**

```text
lemma, pos[], cefr, app_level,
bangla_gloss[], en_simple_def,
examples: [{en, bn, audio_id}],
ipa, audio_id, am_audio_id?,
synonyms[], antonyms[], collocations[],
bangla_mnemonic, mnemonic_hooks[],   // sound-alike, story, image cue
topic_tags[], frequency_rank,
srs_default_ease, status (draft|qa|live)
```

### 3.4 Bangla mnemonic guidelines

Most suitable mnemonics for this audience are **Bangla sound-alikes + meaning hooks + local imagery**.

**Rules for content authors**

1. One mnemonic per primary sense (split senses into separate cards).
2. Prefer **sound → Bangla word/phrase → meaning** chain.
3. Keep it short (1–2 lines); funny OK, vulgar no.
4. Always pair with a real example sentence.
5. Avoid forcing mnemonics when the Bangla cognate/loan is already clear (`bus`, `doctor`) — use “direct map” tip instead.

**Examples (illustrative — expand in CMS)**

| English | Bangla gloss | Mnemonic idea |
|---------|--------------|---------------|
| Reluctant | অনিচ্ছুক | “রিলাক্ট — রিলাক্সড হতে চায় না” |
| Enormous | বিশাল | “ই-নরমস — নরম না, একদম বড়!” |
| Purchase | কেনা | “পারচেজ — পারসেল কিনে আনা” |
| Deadline | শেষ সময়সীমা | “ডেড + লাইন — লাইন পার হলে ‘ডেড’ (শেষ)” |
| Negotiate | দরকষাকষি করা | “নেগো — নেগোসিয়েট = দোকানে দর করা” |
| Hilsha (brand) | ইলিশ | Mascot lines: “ইলিশ যত বড় হয়, ইংরেজি তত জোরে সাঁতার কাটে” |

### 3.5 Content pipeline

```text
Lemma/CEFR import → AI draft (gloss, examples, mnemonic) →
Bangla linguist edit → English teacher QA → Audio gen →
Exercise auto-gen + human spot-check → Publish →
Analytics (error rates) → Rewrite weak items
```

**Quality bar:** ≥95% gloss accuracy; examples natural; mnemonic culturally OK; no copyrighted passage reuse.

---

## 4. Level system, pathways & certificates

### 4.1 Level mapping

| App level (UI) | CEFR | User-facing Bangla |
|----------------|------|--------------------|
| Beginner | A1–A2 | প্রাথমিক |
| Medium | B1–B2 | মধ্যম |
| Advanced | C1 (+C2 stretch) | উন্নত |

Users always see **current level**, **CEFR badge**, and **% to next level**.

### 4.2 Placement

Onboarding: short adaptive placement (≈15–25 items) across vocab, grammar, listening.

Outcomes: assigned level + recommended path + optional “1 month / 3 month” plan.

### 4.3 Pathways

**A. Follow-along Path (default, Duolingo-like)**  
Units → rows of lessons → legendary/practice crown optional later.  
Gate: complete prior row or pass test-out.

**B. Skill hubs (always available by level)**  
Grammar · Vocabulary · Listening · Speaking · Reading · Writing · IELTS Lab.

**C. Timed journeys**

| Journey | Duration | Intent | Cadence |
|---------|----------|--------|---------|
| Sprint | 1 month | Habit + one sub-level boost | Daily 15–20 min + weekly quiz |
| Pro Path | 3 months | Beginner→Medium or Medium→Advanced push | Daily goal + biweekly milestone + final exam |
| IELTS Focus | 4–8 weeks | Band-oriented 4-skill | Skill rotation + full mock |

Each journey: milestones, quizzes, mid-exam, final exam, shareable card.

### 4.4 Level upgrade criteria

Example **Beginner → Medium** (tunable in admin):

- Path progress ≥ 80% of Beginner units **OR** placement retest ≥ B1 threshold
- Vocab mastery ≥ 70% of Beginner core deck (SRS “mature”)
- Milestone exam ≥ 75%
- At least 1 Speaking + 1 Writing practice scored “pass”
- Not under academic integrity flags (exam abuse)

**Medium → Advanced:** harder thresholds (exam ≥ 80%, academic vocab %, IELTS-style reading/listening sets).

### 4.5 Certificates

| Certificate | Criteria (v1 proposal) |
|-------------|------------------------|
| **Hilsha Hatchling** | 7-day streak + 50 lessons + placement done |
| **Beginner Graduate** | Beginner path complete + final exam ≥ 75% + vocab mature ≥ 70% |
| **Medium Graduate** | Same pattern at Medium |
| **Advanced Graduate** | Advanced path + exam ≥ 80% + writing & speaking rubrics pass |
| **Journey Finisher** | Complete 1-mo or 3-mo plan + final exam |
| **IELTS Prep Ready** | 2 full mocks + skill averages ≥ target band estimate (informational, not official IELTS) |

Certificates: unique ID, QR verify page, share card, PDF.  
Disclaimer: **not** an official IELTS/Cambridge certificate.

---

## 5. Feature catalog

### 5.1 Core Duolingo-like engagement

| Feature | Spec notes |
|---------|------------|
| Learning path | Vertical unit path; locked nodes; chests/rewards |
| Bite-sized lessons | 8–15 exercises; 3–7 minutes |
| Exercise types | Match, translate BN↔EN, listen-tap, listen-type, cloze, reorder, speak-record, image-pick, story tap |
| Teach / tip screens | Short Bangla grammar/vocab tip before or mid-lesson |
| Hints | Cost energy or free (Premium); show BN hint / letter reveal |
| Stories | Illustrated dialogues with comprehension taps; hilsha narrator |
| Hearts / Energy | Limited fails on Free; refill with time, ads, or gems; unlimited on Premium |
| XP & daily goal | 10 / 20 / 30 XP goals; weekly XP |
| Streaks | Midnight Asia/Dhaka; streak freeze item; weekend amnesty optional experiment |
| Practice / Review | SRS + Mistake Bank |
| Test out / Jump | Placement or unit quiz to skip |
| Leagues | Weekly XP leaderboard buckets |
| Notifications + email | Streak risk, friend activity, re-engage, weekly report (Duolingo-like cadence; respect quiet hours) |

### 5.2 Skill hubs

**Grammar**  
Sections (POS, tenses, conditionals, articles — BD common error focus: articles, tense, SVA, prepositions). Formula + BN explanation + examples + drill.

**Vocabulary**  
Browse by level/topic; flashcards; SRS review; **Bangla mnemonics**; collocations; user “Outside Words” inbox.

**Listening**  
Graded clips; dictation; IELTS-style question types; accent variety roadmap.

**Speaking**  
Prompt → record → transcript + score (fluency/pronunciation proxy); dialogue role-play; IELTS part 1–3 practice.

**Reading**  
Graded passages; highlight → add to vocab; IELTS question types.

**Writing**  
Guided prompts; checklist rubrics; AI feedback with teacher-style BN notes (guardrailed); IELTS Task 1/2 practice.

### 5.3 Quizzes, exams, reports

- **Lesson quiz** — end of lesson  
- **Unit quiz** — unlock next unit  
- **Milestone exam** — journey checkpoints  
- **Level exam** — upgrade attempts  
- **Full mock** — IELTS-format timed  

**User reports:** weekly email/app report — minutes, XP, streak, words learned, weak skills, forest growth, league rank. Charts in profile.

### 5.4 IELTS Lab

Format-faithful **original** practice for Listening, Reading, Writing, Speaking (Academic + General Training toggles later).  
Band *estimates* only; link out to official test booking partners optionally.

### 5.5 Social & sharing

- Accounts, profiles, follow/followers  
- Friends quests / optional challenge XP  
- Leaderboards (global, friends, institute/code later)  
- **Achievement photo cards** — story-sized image with mascot + streak/forest/cert; share to Facebook, Instagram, WhatsApp, TikTok  

### 5.6 Personal tools

- **Outside word tracker:** add word → auto gloss assist → SRS sync  
- **Notebook:** personal notes linked to lessons/words; markdown-lite; sync across devices  

### 5.7 Accounts & sync

Email + **phone OTP** (BD-critical) + Google; optional Apple on iOS.  
Cloud sync for progress, SRS, notebook, forest state.

---

## 6. Signature feature: Underwater Forest

### Fantasy

Under the Padma/Meghna-inspired water, the learner plants a **hilsha-guarded seed**. Daily learning grows an **underwater tree**. Finish a tree → plant another → grow a **forest**. Friends flex forest size. Tapping a tree shows **vocabulary learned while it grew**.

### Trees by level

| Tree | Unlocked when | Theme |
|------|---------------|-------|
| Tree 1 — **Nodi Seedling** | Account start (Beginner band) | Soft green kelp-tree, tiny |
| Tree 2 — **Chadpur Grove** | Beginner tree maxed **or** user reaches Medium | Silver-leaf hilsha motifs |
| Tree 3 — **Bay Giant** | Medium tree maxed **or** Advanced | Tall bioluminescent canopy |
| Extra trees | After all three maxed, while staying active | Variants; forest expands horizontally |

User may only **actively grow** the tree matching current focus level; previous trees remain browsable.

### Growth model (v1 formula)

Define daily **Growth Points (GP)**:

```text
GP = (lessons_completed * 10)
   + (srs_reviews_completed * 2)
   + (new_words_matured * 15)
   + (streak_bonus: 5 if streak maintained that day)
   + (milestone_exam_pass: +50 once)
Cap GP per day = 80 (anti-grind fairness)
```

**Tree stages** (per tree):

| Stage | Cumulative GP on that tree | Visual |
|-------|----------------------------|--------|
| Seed | 0–49 | Seed in sand |
| Sprout | 50–149 | Tiny stalk |
| Sapling | 150–349 | Small canopy |
| Young | 350–699 | Medium tree + fish visitors |
| Mature | 700–1199 | Large tree |
| Max / Legendary | ≥1200 | Full glow; unlock next tree slot |

Approx. calendar: consistent daily goal ≈ **4–8 weeks per tree** (tunable).

### Streak & wilt logic (fair, not punishing)

- Miss 1 day: no GP; leaf sparkle dims.  
- Miss 2–3 days: **wilt −5% visual vigor** (not GP loss).  
- Miss 4+ days: vigor floors at 40%; tree **does not die**.  
- Return lesson: vigor restores +10%/day until 100%.  
- Streak freeze / Premium vacation mode: no wilt.  
- **Never delete learned vocab** from a tree’s journal.

### Forest navigation

- Forest map: swim between trees (light parallax).  
- Tree detail: stage, GP, date range, **Word Journal** (words first-matured in that GP window).  
- Filter journal by POS/topic; tap word → flashcard.  
- Share: “My forest has 3 trees · 1,842 words.”

### Social flex rules

- Leaderboards can sort by forest score = `sum(tree_stage_weights) + total_mature_words`.  
- No paying to skip to max tree (cosmetic pots/fish OK in shop).  
- Report/hide offensive notebook content if ever public (journals default private).

---

## 7. Monetization

### Model (Duolingo-like)

| Tier | Includes |
|------|----------|
| **Free** | Path, limited hearts, ads between sessions, basic SRS, 1 active journey, forest, social |
| **Boro Super (Premium)** | No ads, unlimited hearts, streak freeze monthly, advanced insights, offline lesson packs, priority AI writing feedback, exclusive forest cosmetics, early IELTS mocks |

**Ads:** rewarded ads for hearts/refills; interstitial sparingly (never mid-exercise). AdMob / BD-friendly mediation.

### Payments (Bangladesh)

| Priority | Rail | Role |
|----------|------|------|
| P0 | **SSLCommerz** | Aggregator: cards, many banks, multiple MFS |
| P0 | **bKash** Tokenized Checkout | Trust + conversion |
| P0 | **Nagad** | Reach + fees |
| P2 | International Stripe | Only if foreign entity later |

**Rules:** server-side verify (Execute / Validation / IPN); idempotent webhooks; BDT pricing; VAT-ready invoices in admin.

**Plans:** monthly / quarterly / yearly Super; family plan later.

---

## 8. Brand, color, typography & design language

### Brand personality

Cute · witty · encouraging · minimal · riverine Bangladesh · **not** generic purple SaaS.  
Mascot: **Eilish** — rounded hilsha, big eyes, tiny fins, expressive like Duo but culturally local.

### Color system (proposed)

River dawn / silver-scale hilsha — cool teal water, warm sand, silver fish.

| Token | Hex | Use |
|-------|-----|-----|
| `--water-950` | `#0A2E36` | Deep backgrounds (sparingly) |
| `--water-700` | `#0E7490` | Primary actions |
| `--water-500` | `#14B8C6` | Highlights, links |
| `--water-100` | `#E0F7FA` | Soft surfaces |
| `--sand-50` | `#F7F3EB` | App background (warm, not cream-cliché overload) |
| `--sand-200` | `#E8DFD0` | Dividers |
| `--hilsha-silver` | `#C5D0D8` | Mascot / FOIL accents |
| `--coral-cta` | `#FF6B4A` | Primary CTA energy (sparingly) |
| `--leaf-grow` | `#3DDC97` | Forest growth / success |
| `--warn` | `#F5A524` | Hearts / streak risk |
| `--error` | `#E5484D` | Errors |
| `--ink` | `#12212A` | Body text |
| `--ink-muted` | `#5C6B73` | Secondary text |

Dark mode: optional v2; default **light luminous** for daytime study culture.

### Typography

| Role | Font | Notes |
|------|------|-------|
| Latin UI | **Plus Jakarta Sans** or **Satoshi** | Geometric, friendly, Apple-adjacent clarity |
| Bangla UI | **Hind Siliguri** or **Noto Sans Bengali** | Excellent bn screen rendering |
| Display / moments | **Fraunces** or **Literata** (Latin) + careful bn pairing | Certificates, story titles — use sparingly |
| Mono (admin) | JetBrains Mono | CMS / IDs |

Type scale: Apple-like large titles, comfortable body 16–17px, tight tracking on display.

### Design language

- **One composition** per screen; path is a journey, not a dashboard.  
- Soft continuous surfaces; **hairline** separators; generous padding.  
- Corner radius system: 12 / 20 / 28; avoid pill overload.  
- Mascot reacts to success/fail (light motion).  
- Forest & path use **real visual anchors** (water, fish, trees) — not abstract purple blobs.  
- Cards only for interactive containers (lesson node sheets, shop).  
- Share cards: full-bleed water art + one stat + logo.

---

## 9. Tech stack

### Decision: monorepo, TypeScript-first

**Rationale:** One design system shared by web + admin; mobile via Expo keeps JS/TS talent pool unified; faster hiring in BD + remote; single CI.

| Layer | Choice | Why |
|-------|--------|-----|
| Monorepo | **pnpm + Turborepo** | Fast pipelines, clear packages |
| Mobile | **Expo (React Native)** + Expo Router | OTA, push, shared TS; Reanimated for fluid UI |
| Web (learner) | **Next.js (App Router)** | SEO landing + authenticated app |
| Admin | **Next.js** + role guards | Same stack |
| API | **NestJS** + REST/OpenAPI (+ WebSockets later) | Clear modules: auth, learn, billing, social, CMS |
| DB | **PostgreSQL** (Neon/Supabase/RDS) | Relational curriculum + users |
| Cache / queues | **Redis** + BullMQ | SRS scheduling, notifications, leagues |
| ORM | **Prisma** or Drizzle | Prefer **Drizzle** for SQL control |
| Auth | **Phone OTP + email** via custom Nest + Twilio/local SMS gateway; sessions in Redis; optional Google/Apple | BD phone-first |
| Object storage | **Cloudflare R2** | Audio, share cards, avatars |
| Push | FCM + APNs (Expo notifications) | |
| Email | Resend or SES | Weekly reports, marketing digests |
| Analytics | **PostHog** | Funnels, feature flags |
| CMS | Admin app + DB (not Wordpress) | Versioned lesson JSON |
| AI | Provider-agnostic SDK (OpenAI/Gemini) for draft content + writing feedback | Human QA required for publish |
| Payments | Adapters: SSLCommerz, bKash, Nagad | |
| Observability | OpenTelemetry + Sentry | |
| Feature flags | PostHog / Unleash | |

### Packages (suggested)

```text
apps/
  mobile/          # Expo
  web/             # Learner Next.js
  admin/           # Admin Next.js
  api/             # NestJS
packages/
  ui/              # Design system (Tamagui or native + web tokens)
  tokens/          # Color, type, space JSON
  eslint-config/
  tsconfig/
  learning-engine/ # SRS/FSRS, XP, streak pure functions
  payment-adapters/
```

### Alternatives considered

| Option | Verdict |
|--------|---------|
| Flutter everywhere | Excellent UI perf; weaker code share with Next admin — reject for v1 team shape |
| Firebase-only backend | Too limiting for complex curriculum/payments — reject as primary |
| Separate native iOS/Android | Too slow for MVP |

---

## 10. Architecture

### High-level

```mermaid
flowchart TB
  subgraph clients
    M[Expo Mobile]
    W[Next.js Web]
    A[Admin Next.js]
  end
  subgraph edge
    CDN[CDN / R2 assets]
  end
  API[NestJS API]
  PG[(PostgreSQL)]
  RD[(Redis)]
  Q[BullMQ workers]
  Pay[bKash / Nagad / SSLCommerz]
  Push[FCM / APNs]
  Mail[Email]
  AI[LLM / TTS]

  M --> API
  W --> API
  A --> API
  M --> CDN
  W --> CDN
  API --> PG
  API --> RD
  API --> Q
  Q --> Push
  Q --> Mail
  API --> Pay
  API --> AI
```

### Core domains

- **Identity** — users, profiles, follows  
- **Catalog** — courses, units, lessons, items, media  
- **Progress** — path position, XP, hearts, streaks, leagues  
- **SRS** — cards, scheduling (FSRS-inspired), mistake bank  
- **Forest** — trees, GP, journals  
- **Assessment** — quizzes, exams, certificates  
- **Social** — follow, leaderboards, share cards  
- **Billing** — subscriptions, entitlements, ads config  
- **Notes** — notebook, outside words  
- **Notify** — push/email preferences  

### Sync strategy

- Authoritative server progress.  
- Mobile: cache current unit + SRS due set offline; queue answer submissions; conflict = server timestamp wins with merge for notebook.  
- Idempotent `attempt_id` on every exercise submit.

### Security

- RBAC for admin (admin, editor, reviewer, support, finance).  
- Signed URLs for media.  
- Rate-limit OTP and exam submit.  
- No secrets in clients; payment verify server-side only.

---

## 11. Design system & motion

### Principles

Apple-like **fluid polish**: predictable springs, meaningful transitions, never decorative lag.

| Motion | Spec |
|--------|------|
| Lesson correct | 120–180ms scale + mascot nod |
| Lesson complete | 400–600ms XP burst + light confetti (particle cap low) |
| Path unlock | Node spring into place |
| Forest growth | Stage morph crossfade ≤ 500ms; ambient bubbles ≤ 8 particles |
| Tab change | Shared element fade 200ms |

**Tech:** `react-native-reanimated` + Moti; web CSS / Framer Motion lightly.  
**Budget:** 60fps mid-range Android (e.g. Helio G devices common in BD); honor OS reduce-motion.  
**No:** heavy 3D, full-screen Lottie loops on scroll, multi-layer glow stacks.

### UI kit deliverables

Tokens → components: Button, Chip (rare), ProgressRing, LessonBoard, HeartMeter, StreakFlame, PathNode, ForestCanvas, CardShare, TipSheet, Bangla/English text styles.

---

## 12. Content production & admin CMS

### Admin capabilities

- CRUD courses/units/lessons/exercises/words  
- Rich exercise builder + JSON preview  
- Mnemonic editor with preview  
- Audio upload / TTS generate  
- Publish workflow: draft → in_review → live  
- User lookup, ban, subscription adjust  
- Payment reconciliation  
- Push/email campaign lite  
- Metrics: funnel, retention, item error rates  
- Certificate template manager  

### Lesson unit structure (canonical)

```text
Unit
  Lesson
    warm_tip? (BN)
    exercises[] (typed)
    end_summary
  UnitQuiz
Story? (optional parallel)
```

### Exercise type IDs

`match_pairs | translate_en_bn | translate_bn_en | listen_choice | listen_type | cloze | reorder | speak_prompt | image_choice | story_tap | grammar_drill`

---

## 13. Phased roadmap

### Phase 0 — Foundations (2–4 weeks)

Monorepo, design tokens, auth OTP, empty path shell, admin login, CI.

### Phase 1 — MVP (learner's loop)

- Placement + Beginner path (first 4–6 units, original content)  
- Core exercise types (no speak yet or speak-lite)  
- XP, hearts, streak, basic notifications  
- Vocab deck + Bangla mnemonics for unit words  
- Forest Tree 1 growth  
- Free + ads stub + SSLCommerz subscription  
- Web read-only progress mirror optional  

### Phase 2 — v1 product

- Full Beginner → Medium pathway content  
- Grammar hub + Vocabulary hub SRS (FSRS)  
- Stories, leagues, follow, share cards  
- Outside words + notebook  
- Quizzes/exams + Beginner certificate  
- bKash + Nagad  
- Speaking practice v1  

### Phase 3 — v2 platform

- Advanced path + IELTS Lab  
- 1-mo / 3-mo journeys  
- Writing AI feedback  
- Full forest (3 trees) + forest leaderboards  
- Deeper reports + email digests  
- Institute/class codes  

### Phase 4 — Scale

- Offline packs, family plan, live events, partner schools, human tutoring add-on.

---

## 14. Agent working guidelines

Any AI agent implementing this repo should:

1. **Read this PLAN.md first**; do not invent conflicting product rules.  
2. Prefer **small vertical slices** (e.g. “streak service + UI”) over drive-by refactors.  
3. Keep **learning-engine** pure and unit-tested (XP, GP, SRS, wilt).  
4. All learner-facing strings via **i18n** (`bn` default, `en` secondary).  
5. Content changes go through CMS/seed scripts — not hardcoded lessons in UI.  
6. Performance budgets: TTI web &lt; 2.5s 4G; lesson interaction &lt; 100ms feedback.  
7. Accessibility: screen reader labels on exercises; tap targets ≥ 44px; contrast AA.  
8. Never commit secrets; use `.env.example`.  
9. Payments: implement verify-before-entitle pattern only.  
10. When adding exercise types, update admin builder + mobile renderer + docs.  
11. Mascot/forest art: store under `packages/ui/assets` with license notes.  
12. Match design language in §8–§11; avoid purple-gradient AI defaults.

### Suggested git workflow

`main` protected ← `develop` ← feature branches; PR + CI lint/test/typecheck.

---

## 15. Success metrics

| Funnel | KPI |
|--------|-----|
| Activation | Placement complete + 1st lesson &lt; 24h of install |
| Habit | D1 / D7 / D30 retention; streak ≥ 7 rate |
| Learning | Words matured / week; unit completion rate |
| Engagement | Sessions / day; forest stage progression |
| Social | Shares / WA forwards; follow graph edges |
| Revenue | Free→Super conversion; ad ARPU; payment success by rail |
| Quality | Exercise error clusters; support tickets; NPS |

North-star metric proposal: **Weekly Learning Hours × D30 Retention** (quality engagement).

---

## 16. Open questions for founder

1. **British vs American English** default for BD exams (often British) — confirm en-GB default?  
2. **Hearts vs energy vs lives** naming in Bangla?  
3. Age targeting: include under-13 (COPPA-like + BD parental consent) or 13+ only for MVP?  
4. Official content partnerships (British Council BD, local publishers) interest?  
5. Freemium hard gates: which hubs locked on Free?  
6. Mascot final name: **Eilish** only, or Bangla nickname too (**ইলি**)?  
7. Institute/school mode needed in first 6 months?  
8. Human tutoring marketplace in-scope within year 1?

---

## Appendix A — Sample 3-month “Beginner → Medium” outline

| Week | Focus | Checkpoint |
|------|-------|------------|
| 1–2 | A1 path units 1–4; 15 new words/day max | Quiz 1 |
| 3–4 | A2 start; listening daily; grammar: tenses | Milestone exam |
| 5–6 | Stories + speaking prompts; outside words habit | Quiz 2 |
| 7–8 | B1 bridge units; writing short paragraphs | Mid exam |
| 9–10 | Weak-skill repair from Mistake Bank | Quiz 3 |
| 11 | Mixed mock + forest Tree 1 max push | |
| 12 | Level upgrade exam + certificate + share card | Beginner Graduate / Medium unlock |

---

## Appendix B — Competitive posture

| Product | Take |
|---------|------|
| Duolingo | Gold standard habits; weak Bangla teaching → our wedge |
| Zero English | Strong local vocab UX; we add gamification + forest + payments + mobile-first path |
| local coaching apps | Fragmented; we become all-in-one |

---

## Appendix C — Glossary

| Term | Meaning |
|------|---------|
| GP | Growth Points for underwater trees |
| SRS | Spaced repetition system |
| Path | Primary guided curriculum graph |
| Hub | Skill-specific practice area |
| Super | Paid subscription tier |
| Eilish | Hilsha mascot |

---

*End of plan. Review and annotate §16 before implementation kickoff.*
