# 01 — Product Specification

← back to [`PLAN.md`](../PLAN.md)

---

## 1. Positioning

### One-liner

> **Boro Eilish teaches English the way a Bangladeshi friend would — in Bangla, in five-minute bites, with a
> fish that grows a forest for you.**

### The promise, stated three ways

| Audience | Promise |
|---|---|
| Student (SSC/HSC/admission) | "তিন মাসে ইংরেজিতে কথা বলা শুরু করো" — Start speaking English in three months, with exam-ready grammar and vocabulary. |
| Job seeker / professional | Interview-ready English, email English, and a certificate you can put on a CV. |
| IELTS candidate | A full four-skill practice lab with scored writing and speaking, built for the mistakes Bangla speakers actually make. |

### Why this wins where Duolingo doesn't

Duolingo's English course for Bangla speakers (where it exists at all) teaches *English through English* with
thin Bangla support, no awareness of Bangla-L1 interference, no local payment rails, and no exam/certificate
transfer value. Our moat has four legs:

1. **L1-aware pedagogy.** We know that a Bangla speaker says *"ishkool"* for *school*, merges /s/ and /ʃ/,
   has no definite article in L1, uses one pronoun for he/she, and writes *"I am agree"*. We teach *against*
   those specific errors. Nobody else does this for Bangla. See `02 §7` and `13 §5–6`.
2. **Bangla keyword mnemonics as a product feature**, authored and curated, not generated on the fly.
   See `13 §4`.
3. **Bangladesh-native commerce.** bKash/Nagad from the first screen; price points set for BDT purchasing
   power; data-saver and offline modes designed for the real network. See `08`.
4. **A long-horizon emotional hook** (the Underwater Forest) that is culturally ours — hilsha, haor trees,
   rickshaw-art badges, river leagues. See `03 §7`.
5. **A social event with a learning payload** — **নৌকা বাইচ**, the boat race, as a friend-group tournament
   that ends in a report of what you and your friends got wrong and a one-tap practice session built from
   it. Competitors ship trivia quizzes; this one feeds the same memory engine as every other surface.
   See `03 §8`.

### Brand sentence

> **বড় ইলিশ — "ইলিশ করো বড়, ইংলিশ স্কিল গড়ো।"**
> *(Grow your hilsha, build your English.)*

---

## 2. Market context (researched, 2026)

| Fact | Figure | Source |
|---|---|---|
| Bangladesh population | ~176 million, median age 26.0 | DataReportal Digital 2026 |
| Internet users | ~82.8 million (47.0% penetration), +6.9% YoY | DataReportal Digital 2026 |
| Mobile connections | ~186 million (105% of population); 73.2% on 3G/4G/5G | GSMA via DataReportal |
| Social media identities | ~64.0 million (36.3%), +15.3% YoY | DataReportal Digital 2026 |
| Facebook ad reach | ~64.0 million — **the dominant social surface** | DataReportal Digital 2026 |
| TikTok ad reach (18+) | ~56.2 million | DataReportal Digital 2026 |
| YouTube ad reach | ~49.8 million | DataReportal Digital 2026 |
| Median mobile download | 36.84 Mbps (+32.7% YoY) | Ookla via DataReportal |

### What those numbers mean for product decisions

| Observation | Product consequence |
|---|---|
| Median age 26, large youth cohort | Target the 16–30 student/early-career segment first; gamification is appropriate, not childish |
| Facebook is the social layer, not Instagram or X | **Share cards must be Facebook-first**: 1200×630 OG and 1080×1350 feed sizes, with a Messenger-friendly deep link. See `03 §10.1`–`§10.2` |
| TikTok reach is enormous | Primary paid/organic acquisition channel is short vertical video. Build an in-app "record your progress" clip export in v1.5 |
| 53% still offline; mobile data is metered | **I2 (offline core) and data-saver are not nice-to-haves.** Audio must be tiered; lesson packs downloadable on Wi-Fi |
| Mobile connections > population | Phone-number identity is the natural primary auth, not email. See `05 §7` |
| Speeds improving fast but variable | Design for 150–400 ms RTT to Mumbai; aggressive client caching; optimistic UI on lesson submit |

### Competitive landscape

| Player | What they do well | Where they leave room |
|---|---|---|
| **Duolingo** | Gamification craft, brand, content volume | Thin Bangla, no L1-error pedagogy, no local payments, no certificate with local transfer value, no exam prep |
| **Local YouTube English channels** (large audiences) | Trusted teachers, free, Bangla explanation | No practice loop, no retention system, no assessment, no personalisation |
| **IELTS coaching centres** (offline, Dhaka/Chittagong) | Credibility, human feedback | Expensive (৳8,000–25,000), location-bound, no daily habit |
| **Generic flashcard apps (Anki, Quizlet)** | Powerful SRS | No curriculum, no Bangla, no scaffolding, high setup cost |
| **ESL apps (Cake, Hello English, Memrise)** | Polish, some L1 support (Hello English has Bangla) | Shallow for exam prep; no local payments; no long-horizon mechanic |
| **AI chat tutors (generic LLM apps)** | Infinite patience, conversation practice | No structure, no progress model, no retention loop, cost per message |

**Positioning statement:** *Boro Eilish sits between the free YouTube teacher and the ৳20,000 coaching
centre — the structured daily habit with real assessment, at ৳149/month, in Bangla.*

---

## 3. Personas

### P1 — Rafi, 19, HSC student, Mymensingh

Studies in Bangla medium. Reads English passably, freezes when speaking. Has a ৳12,000 Android with 3 GB RAM
and a 1 GB/day data pack. Uses Facebook and TikTok heavily. Wants: better exam marks, and to not be
embarrassed in university admission interviews. **Will pay:** no, unless parents do — he is an ads user.
**Hook:** streak + league + the forest to flex in his friend group — and **নৌকা বাইচ**, which is the one feature he will actually organise for his friends. For Rafi, a tournament invite in a Messenger group *is* word of mouth.
**Churn risk:** exams week; a 3-day gap that feels like failure. → *This is why trees wilt instead of dying.*

### P2 — Nusrat, 24, fresh graduate, Dhaka, job hunting

Wants to pass a bank/MNC interview and write professional emails. Already knows grammar rules abstractly but
can't produce fluent speech. Has bKash, spends on data and food delivery. **Will pay:** ৳149/month if she
believes it works — needs proof fast. **Hook:** "Job Interview English in 30 Days" Journey + a certificate
for her CV + speaking scores that improve visibly.
**Churn risk:** gets a job and stops. → *Convert to annual early; offer "Workplace English" continuation.*

### P3 — Tanvir, 27, IELTS candidate, Chattogram, targeting 7.0

Paid ৳15,000 for a coaching centre and wants cheap unlimited practice between classes. **Will pay:** yes,
readily, and would pay more for mock tests with feedback. **Hook:** IELTS Lab, scored Writing Task 2,
Speaking Part 2 recordings with phoneme-level feedback, band-score estimate trend.
**Churn risk:** takes the test and leaves. → *Expected and fine. Monetise with a 3-month plan; upsell the
"Advanced English" band afterwards.*

### P4 — Shaheen, 34, expat worker / remittance earner, Malaysia or Gulf

Needs functional workplace and daily-life English. Low literacy in English script but fluent Bangla speech.
Often on a shared/low-end device, sometimes on hotel Wi-Fi only. **Will pay:** yes, small amounts, via bKash
from abroad (or family in BD pays). **Hook:** audio-first lessons, Bangla voice instructions, survival-English
packs, offline download.
**Also the reason Open Window mode exists** (`03 §8.2`): Shaheen and his sister in Rajshahi are never online
at the same hour, so a live race is impossible for them but a 24-hour race is natural. Split families are a
large share of this market.

**Design consequence:** **Bangla TTS for instructions** and a near-zero-reading onboarding path are required
for this persona. Keep it in v1.5 scope.

### P5 — Mrs. Shirin, 41, school English teacher, Rajshahi (secondary persona)

Would use it with students and recommend it. **Hook:** classroom/group code, progress visibility.
**Not in v1** — but don't architect it out. Keep `group_id` nullable on enrolments (see `06`).

### P6 — The Founder / Admin (you)

Needs: author and version content without touching code; see funnels, revenue and content quality metrics;
moderate reports; issue refunds and comps; run experiments. See `09 §2` for the admin feature list.

---

## 4. The core loop

```
            ┌──────────────────────────────────────────────────────┐
            │ NOTIFICATION (push/email) at the learner's best hour │
            └───────────────────────────┬──────────────────────────┘
                                        ▼
         ┌──────────────────────────────────────────────────────────┐
         │ HOME: streak · today's goal · due reviews · tree state    │
         └───────────────────────────┬──────────────────────────────┘
                                     ▼
         ┌──────────────────────────────────────────────────────────┐
         │ ONE SESSION = 5–7 min: 12–18 exercises, mixed types,      │
         │ difficulty targeted to ~85% success, Bangla hints on tap  │
         └───────────────────────────┬──────────────────────────────┘
                                     ▼
         ┌──────────────────────────────────────────────────────────┐
         │ REWARD BEAT: XP · streak tick · GP → tree grows visibly   │
         │ · league position moves · maybe an achievement            │
         └───────────────────────────┬──────────────────────────────┘
                                     ▼
         ┌──────────────────────────────────────────────────────────┐
         │ NEXT-STEP NUDGE: "আরেকটা?" (one more) OR share card       │
         │ OR "tomorrow's goal" — never a dead end                   │
         └──────────────────────────────────────────────────────────┘
```

**Design rules for the loop**

| Rule | Spec |
|---|---|
| Time to first exercise from app cold start | ≤ 3.5 s on the floor device; ≤ 1.5 s warm |
| Taps from launch to first exercise | ≤ 2 (home → "Continue") |
| Session length | Target 5–7 min. Hard cap the exercise count, not the time |
| Target accuracy | 80–88%. The adaptive selector aims here (`07 §5`) |
| Reward latency | The tree/XP animation starts within 120 ms of the last answer |
| Never a dead end | Every terminal screen has exactly one primary next action |
| Hints are free | The "বুঝিয়ে দাও" (explain) button never costs hearts or XP |

---

## 5. Information architecture

```
Tab bar (mobile) / sidebar (web)
├── 🏠  Home (বাড়ি)
│     ├── Streak + daily goal ring
│     ├── Continue card (resumes Path or active Journey)
│     ├── Due reviews card
│     ├── Tree widget (tap → Forest)
│     └── Daily quests (3/day)
├── 🐟  Learn (শেখো)
│     ├── The Path  — unit map, lessons, stories, checkpoints
│     ├── Skill Labs — Grammar · Vocabulary · Listening · Speaking · Reading · Writing
│     └── Journeys  — enrolled + catalogue
├── 🔁  Review (রিভিউ)
│     ├── Due cards (SRS)
│     ├── Mistake Ledger (ভুল খাতা)
│     ├── Weak phonemes
│     └── My Words (নিজের শব্দ)
├── 🌳  Forest (বন)
│     ├── Current tree + growth
│     ├── Forest map (navigate past trees)
│     └── Word Journal per tree
├── 👥  Social (আড্ডা)
│     ├── নৌকা বাইচ — tournaments ⭐ (create · join by code · live · history)
│     ├── League (this week)
│     ├── Friends / following
│     └── Study Buddy
└── 👤  Me (আমি)
      ├── Level & ability chart
      ├── Reports (weekly/monthly)
      ├── Certificates
      ├── Notebook (খাতা)
      ├── Achievements (rickshaw-art badges)
      ├── Boro Super / billing
      └── Settings (language, notifications, data saver, lite mode, a11y)
```

**Rationale for 6 tabs:** Duolingo uses 5. We add Forest because it is the signature mechanic and burying it
in a profile tab wastes it. Six is the maximum before tap targets degrade on small screens; on <360 dp widths
collapse Social into Me (see `04 §6.4`).

---

## 6. Non-goals (things we will say no to)

| Non-goal | Reason |
|---|---|
| Teaching languages other than English | Focus. Architecture permits it; roadmap doesn't. |
| Being a general chat companion | Unbounded cost, unbounded safety surface. Adda Mode is scenario-boxed. |
| Social feed / timeline | Moderation cost, and it competes with the learning loop for attention. |
| Live classes, tutor marketplace | Different business with different unit economics. |
| Kids-under-13 product | COPPA/app-store child categories add large compliance burden. Min age 13, with restricted social under 18. |
| Desktop app | Web covers it. |
| Open user-generated course creation | Moderation and quality cost. |
| Crypto / NFT anything | No. |

---

## 7. Accessibility and inclusion commitments

| Commitment | Spec |
|---|---|
| Bangla script rendering correctness | Conjuncts (যুক্তাক্ষর), reph, hasanta must render correctly on all target OS versions. Test matrix in `11 §8.3`. Never use a Latin-only font for Bangla text with fallback — specify the Bangla family explicitly. |
| Numerals | User-selectable Bangla (০–৯) or Latin (0–9) numerals. Default: Latin for stats, Bangla in prose. |
| Contrast | WCAG AA (4.5:1 body, 3:1 large) in both light and dark themes. Tokens in `04 §3` are pre-validated. |
| Motion | Respect `prefers-reduced-motion` / iOS Reduce Motion / Android animation scale. Reduced mode = cross-fades only, no spring overshoot, no particles. |
| Screen reader | All exercises operable with TalkBack/VoiceOver. Audio exercises expose a transcript path. |
| Low vision | Dynamic type up to 200%; layouts must not clip. No text baked into images. |
| Audio-only path | Every lesson's instruction text has a Bangla TTS play button (v1.5 for full coverage, P4 persona). |
| Colour-blind safety | Never colour-alone for correct/incorrect — always icon + shape + copy. |
| Low-end devices | `lite` render mode, auto-detected (see `04 §7.3`). |

---

## 8. Success metrics — definitions and instrumentation

### 8.1 North star

> **Weekly Active Learners who completed ≥ 3 sessions that week (WAL3).**

Not DAU: a single-tap open is not learning. Not lessons completed: that rewards content shortening. WAL3
captures habit formation, which is the only thing that predicts both retention and revenue in this category.

### 8.2 Metric tree

```
WAL3
├── Acquisition
│   ├── Installs / web signups
│   ├── **Tournament-invite installs** (the organic loop, `03 TN-3`)     [target ≥ 15% of installs by M6]
│   ├── Activation = completed placement + ≥1 lesson in first session   [target ≥ 65%]
│   └── Channel CAC (TikTok / Facebook / organic / referral)
├── Engagement
│   ├── D1 / D7 / D30 retention
│   ├── Sessions per active day                                          [target ≥ 2.5]
│   ├── Daily goal hit rate                                              [target ≥ 55%]
│   ├── Tournament participation (share of WAL3 who raced that week)     [target ≥ 20%]
│   ├── Tournament → ≥2 joined (invite flow health)                      [target ≥ 50%]
│   ├── Report CTA taken ("practise my misses")                          [target ≥ 35%]
│   └── Return Race accepted after a race                                [target ≥ 25%]
│   ├── 7-day streak rate among new users                                [target ≥ 18%]
│   ├── Lesson completion rate                                           [target ≥ 85%]
│   ├── Review (SRS) completion rate when due                            [target ≥ 60%]
│   └── Tree stage distribution (how many reach Mature?)                 [target ≥ 15% of D30]
├── Learning efficacy  ← the credibility metric
│   ├── Ability θ gain per 10 hours of study, per skill
│   ├── Words reaching "mature" SRS state per active week
│   ├── Milestone exam pass rate                                         [target 55–75%]
│   ├── Pronunciation phoneme accuracy trend on target phonemes
│   └── Pre/post placement delta at 30 / 90 days
└── Revenue
    ├── Free → trial → paid conversion                                   [target 1.5–3.0%]
    ├── Paid retention M1 / M3 / M12
    ├── ARPDAU from ads                                                  [target ≥ ৳0.35]
    ├── Blended ARPU                                                     [target ≥ ৳18/mo]
    └── Payment success rate by rail (bKash / Nagad / card / IAP)        [target ≥ 92%]
```

### 8.3 Guardrail metrics (watch for cannibalisation)

| Guardrail | Alarm threshold |
|---|---|
| Ad-attributable session abandonment | Any increase > 2pp after an ad-placement change |
| Hearts-depleted exits | > 8% of sessions ending because hearts ran out |
| Notification opt-out rate | > 20% within 7 days of install |
| Uninstall after streak loss | Cohort D+1 uninstall after a break > 2× baseline |
| Mnemonic "didn't help" flags | > 10% on any single item → auto-pull to review queue |
| Speech API cost per paying user | > ৳25/month |

### 8.4 Instrumentation rules

- One event taxonomy, defined in `06 §12` and `05 §11`. Agents **must not** invent ad-hoc event names.
- Every event carries: `user_id`, `session_id`, `platform`, `app_version`, `locale`, `ts_client`,
  `ts_server`, `experiment_assignments[]`.
- Learning events are written to Postgres (source of truth for progress) **and** mirrored to the analytics
  sink. Analytics is never the source of truth for progress.
- Client events are buffered and flushed; they must be idempotent on `event_uuid`.

---

## 9. Localisation and copy voice

| Aspect | Rule |
|---|---|
| Default locale | `bn-BD`. English UI (`en`) is a toggle, not the default. |
| Tone in Bangla | Warm, informal-respectful (তুমি, not তুই or আপনি, for the learner). The mascot can be playful; system messages are calm. |
| Tone in English | Simple, short sentences. Never idiomatic in instructional copy. |
| Code-switching | Allowed and encouraged where natural ("Streak ধরে রাখো!"). Do not force pure Bangla for technical loanwords that Bangladeshis actually use in English (streak, XP, level, quiz, exam). |
| Numbers & currency | ৳ with Latin digits for money. Lakh/crore in Bangla prose, millions in English prose. |
| Dates | Bangla month names in Bangla UI; ISO in exports and APIs. |
| Error messages | Always: what happened + what to do next, in Bangla. Never a raw error code alone. |
| Forbidden | Religious appeals in gamification copy; political references; regional stereotyping; anything mocking rural speech. |

All strings live in `packages/i18n` as flat JSON keyed by dotted path. No hardcoded strings in components —
enforced by lint rule (see `11 §4.6`).

---

## 10. Open questions

| # | Question | Blocking |
|---|---|---|
| PQ1 | Confirm min age 13 and the under-18 social restriction model | Social features, store listing |
| PQ2 | Do we want the P5 teacher/classroom persona in v2, or never? | `group_id` design in `06` |
| PQ3 | Bangla TTS vendor for the audio-only path (P4) — Google has bn-BD voices; quality check needed | v1.5 scope |
| PQ5 | Tournaments are both a retention *and* an acquisition feature. Should launch marketing lead with নৌকা বাইচ ("challenge your friends") rather than the course? It is the more shareable idea, but it risks reading as a quiz app rather than a learning app. Proposal: lead with the course, make the tournament the *second* beat in every creative. | Marketing |
| PQ4 | Which single Journey do we market at launch? Proposal: "3 Months to Pro" as hero, "IELTS 90 Days" as the monetisation workhorse | Marketing, content priority |
