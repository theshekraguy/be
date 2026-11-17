# 02 — Curriculum, Levels, Pathways & Assessment

← back to [`PLAN.md`](../PLAN.md) · see also [`13-VOCABULARY-SEED.md`](13-VOCABULARY-SEED.md)

---

## 1. Pedagogical foundation

Six evidence-informed principles that every piece of content must serve. Sources in `12 §1`.

| Principle | What it means in the product |
|---|---|
| **Retrieval practice** | Learners produce answers, they do not re-read. Every lesson is ≥ 80% production/recognition items; ≤ 20% exposition. |
| **Spaced repetition** | One FSRS-scheduled card store across the whole product (invariant I3). Reviews are interleaved into lessons, not quarantined into a separate chore. |
| **Interleaving** | A lesson mixes exercise types and mixes new material with due reviews (default 70/30 for a new lesson, 0/100 for a review session). |
| **Desirable difficulty** | The adaptive selector targets 80–88% success. Too easy is as bad as too hard. See `07 §5`. |
| **Comprehensible input + output** | Each unit pairs input (story, reading, listening) with forced output (speak, write, type-what-you-hear). |
| **L1 leverage, then L1 fade** | Bangla is scaffolding, not a crutch. A word's first encounter shows the Bangla gloss; by the third SRS interval the gloss is hidden behind a tap; by "mature" state, items are English-only. See §6.4. |

### What we explicitly reject

- **Translation-only drilling** (the Duolingo criticism): mitigated by Speaking, Writing and Story items from unit 1.
- **Grammar-rule-first teaching**: rules appear as *explanations on demand* ("বুঝিয়ে দাও"), after the learner has seen examples. Pattern before rule.
- **Streak-at-all-costs**: a 1-exercise "streak saver" that teaches nothing is not offered. The minimum streak-qualifying action is a real 5-item review.

---

## 2. Level system

### 2.1 Three visible bands, CEFR-backed

| Band (user-facing) | Bangla | CEFR | Vocabulary target (cumulative lemmas) | What the learner can do |
|---|---|---|---|---|
| **Beginner** | শুরু | A1 → A2 | ~2,800 | Introduce self, shop, ask directions, simple past/future, read a short notice, hold a 1-minute self-introduction |
| **Medium** | মাঝারি | B1 → B2 | ~5,200 | Describe experiences, argue a simple opinion, understand most TV/news gist, write a 150-word email, handle a job interview's easy half |
| **Advanced** | উচ্চ | C1 (+C2 seeds) | ~7,000+ | Argue with nuance, understand implicit meaning, write a structured 250-word essay, IELTS 7.0+ territory |

Each band has **5 sub-levels** shown as a progress bar (e.g. *Beginner 3/5*). Sub-levels are earned by XP
within the band *and* gated by ability estimate (see §5.2) — XP alone cannot promote you.

### 2.2 Internal representation

User-facing bands are a presentation layer over two internal values:

```ts
// packages/learning-engine/src/level.ts
type Band = 'beginner' | 'medium' | 'advanced';
type Cefr = 'A1' | 'A2' | 'B1' | 'B2' | 'C1' | 'C2';

interface LevelState {
  band: Band;
  subLevel: 1 | 2 | 3 | 4 | 5;
  cefrEstimate: Cefr;          // derived, shown only in reports & certificates
  theta: Record<SkillKey, number>; // continuous ability, -3..+3, per skill (IRT logit scale)
  thetaOverall: number;        // weighted mean, see 07 §4.5
}
type SkillKey =
  | 'grammar' | 'vocabulary' | 'listening'
  | 'speaking' | 'reading'   | 'writing';
```

**Why hide CEFR from the main UI?** Field-tested reasoning: "A2" means nothing to a Mymensingh HSC student,
while "Beginner, level 3 of 5" is immediately legible. CEFR appears in: the weekly report, the certificate,
the IELTS Lab (where candidates know the vocabulary), and the admin dashboard.

### 2.3 Level visibility and the "upgrade" moment

The learner always sees, on the Me tab:
- **Their hilsha rank insignia** (জাটকা → … → বড় ইলিশ, with sub-level pips) — the most immediate, least numeric read on progress (`04 §1.2.2`)
- Their band + sub-level, as a ring
- A per-skill radar chart of `theta` (six spokes) — **this is the most motivating screen in the app**
- "What's blocking your upgrade" — a concrete, ranked list (see §5.3)

---

## 3. Pathways (Beginner → Medium → Advanced)

A **Pathway** is the explicit, visible route between bands. It is not the same as a Journey (§4.3): a Pathway
is a *gate*, a Journey is a *schedule*.

### 3.1 Beginner → Medium Pathway ("পদ্মা পার")

| Requirement | Threshold | Rationale |
|---|---|---|
| Path progress | Complete all Beginner units (8 units × ~6 lessons) | Coverage |
| Vocabulary | ≥ 2,400 lemmas at SRS state `review` or better, of which ≥ 1,200 `mature` | Mature = survived ≥ 21-day interval |
| Grammar lab | ≥ 85% mastery on the 24 A1–A2 grammar topics | Topic list in §7.2 |
| Listening | θ_listening ≥ 0.0 | Mid of the IRT scale, calibrated to A2 ceiling |
| Speaking | ≥ 20 scored attempts, mean pronunciation score ≥ 70, and the 6 priority phonemes (§7.1) each ≥ 65 | L1 interference must be addressed, not bypassed |
| Writing | ≥ 5 submissions at rubric score ≥ 3/5 | |
| **Milestone exam** | Pass the **Beginner Exit Exam** (§8.3) with ≥ 70% | The gate |
| Anti-rush | Account age ≥ 21 days AND ≥ 15 active days | Prevents a 3-day cram from claiming A2 |

Reward: band promotion, **Beginner Certificate (CEFR A2)**, **rank advances to পূর্ণ ইলিশ** (`04 §1.2.2`),
a new tree species unlocked (Koroch), a rickshaw-art badge, and a shareable card.

### 3.2 Medium → Advanced Pathway ("মেঘনা পার")

| Requirement | Threshold |
|---|---|
| Path progress | All Medium units complete |
| Vocabulary | ≥ 4,800 lemmas `review`+, ≥ 2,800 `mature`, including ≥ 400 from the academic/AWL-equivalent set |
| Grammar lab | ≥ 85% on the 28 B1–B2 topics |
| Reading | θ_reading ≥ +0.8, and ≥ 10 long passages (400+ words) at ≥ 75% |
| Listening | θ_listening ≥ +0.8, including ≥ 8 multi-accent tracks (en-GB, en-US, en-AU, en-IN) |
| Speaking | ≥ 60 scored attempts, mean ≥ 80, fluency sub-score ≥ 75, ≥ 10 unscripted 2-minute monologues |
| Writing | ≥ 12 submissions, ≥ 6 at rubric ≥ 4/5, incl. ≥ 3 argumentative essays ≥ 200 words |
| **Milestone exam** | Pass the **Medium Exit Exam** with ≥ 72% |
| Anti-rush | ≥ 60 days since band promotion AND ≥ 40 active days |

Reward: band promotion, **Medium Certificate (CEFR B2)**, **rank advances to বড় ইলিশ — the app's own name**
(`04 §1.2.2`), Sundari tree unlocked, badge, share card.

### 3.3 How a pathway is presented

Never as a wall of requirements. The UI shows a **5-node pathway map** with the learner's position:

```
  ●───────────●───────────◐───────────○───────────○
Vocabulary  Grammar   Listening    Speaking     Exit
 2,400/2,400 85%/85%   θ 0.0 → -0.2   20 attempts  locked
   ✓ done     ✓ done   ◐ in progress   ○ not started
```

And one sentence of guidance: *"এখন Listening-এ ফোকাস করো — সপ্তাহে ৩টা listening lesson করলে ২ সপ্তাহে
আনলক হবে।"* (Focus on Listening now — 3 listening lessons a week unlocks this in 2 weeks.) The estimate
comes from the learner's own observed rate (`07 §4.6`).

### 3.4 Placement: entering at the right band

New users take an adaptive placement test (§8.1). Placement can start a learner at any band/sub-level. A
learner may also **choose to start from Beginner** regardless of placement — always offer this; many adults
with partial knowledge want foundations.

---

## 4. The three learning surfaces

All three read from **one curriculum graph**. This is the single most important architectural idea in the
curriculum.

```
                     ┌──────────────────────────────────┐
                     │      CURRICULUM GRAPH            │
                     │  units → lessons → exercises     │
                     │  skills (grammar topics)         │
                     │  words → senses → examples       │
                     │  stories · passages · tracks     │
                     │  prompts · rubrics · exam items  │
                     └──────┬──────────┬──────────┬─────┘
                            │          │          │
            ┌───────────────┘          │          └───────────────┐
            ▼                          ▼                          ▼
     ┌─────────────┐          ┌─────────────────┐        ┌─────────────────┐
     │  THE PATH   │          │   SKILL LABS    │        │    JOURNEYS     │
     │ ordered DAG │          │ filtered slices │        │ dated playlists │
     │ of units    │          │ + lab-only      │        │ over units,     │
     │             │          │   generators    │        │ lessons, exams  │
     └─────────────┘          └─────────────────┘        └─────────────────┘
```

### 4.1 The Path (ইলিশপথ)

A linear-with-branches unit map, Duolingo-style, scrollable vertically with the hilsha swimming upstream.

**Unit anatomy** (constant across the product):

| Node | Count per unit | Purpose |
|---|---|---|
| Lessons | 4–6 | Core teaching + practice |
| Story | 1 | Narrative comprehension, voiced, BD-set |
| Speaking spot | 1 | Mandatory produce-aloud node |
| Checkpoint quiz | 1 | 15 items drawn from the whole unit; gates the next unit at ≥ 70% |

**Unit sequencing rules**
- A unit introduces ≤ 2 new grammar topics and ≤ 60 new lemmas.
- Every unit recycles ≥ 25% of the previous two units' vocabulary (spaced coverage).
- Unit themes are concrete and local, not abstract (see §4.4 for the Beginner unit list).

### 4.2 Skill Labs (ছয়টি ল্যাব)

Each Lab is independently enterable, has its own progress, and its own exercise generators.

| Lab | Bangla | What's inside | Lab-exclusive mechanics |
|---|---|---|---|
| **Grammar** | ব্যাকরণ | 52 topics across bands, each = explanation (Bangla) + 3 practice tiers + a diagnostic | **Error-targeted drills**: the lab reads your Mistake Ledger and generates drills for *your* top error patterns |
| **Vocabulary** | শব্দভাণ্ডার | Themed packs, SRS decks, mnemonics, collocations, word families | **Mnemonic view**, **word-family tree**, **My Words** inbox, **Word Hunt** (camera → object → word) |
| **Listening** | শোনা | Graded audio: words → sentences → dialogues → monologues → lectures; multi-accent | **Speed control** (0.75×/1×/1.25×), **shadowing mode**, **dictation**, **gap-fill at phrase boundaries** |
| **Speaking** | বলা | Minimal pairs → words → sentences → read-aloud → picture description → free monologue → Adda roleplay | **Pronunciation Clinic** (phoneme map), **shadow & compare** waveform, **Adda Mode** (scenario AI partner) |
| **Reading** | পড়া | Graded passages 60 → 900 words; news, notices, emails, stories, academic | **Tap-to-gloss** any word (adds to SRS), **reading speed + comprehension** tracked, **skim/scan timed drills** |
| **Writing** | লেখা | Sentence building → paragraph → email → essay | **Rubric-scored AI feedback**, **error heat-map on your own text**, **model answer diff** |

**Lab progress model:** each Lab has its own `theta` and its own 1–10 "Lab Level" shown as a shell/coral
icon. A Lab Level is *not* the same as band sub-level; it's a local sense of mastery.

### 4.3 Journeys (যাত্রা) — time-boxed programmes

A Journey is a **dated schedule over existing content** plus Journey-exclusive milestone exams and a
completion certificate-of-effort (distinct from band certificates).

| Journey | Length | For | Structure |
|---|---|---|---|
| **৩০ দিনে ভিত্তি** — Foundation in 30 Days | 30 days | Absolute beginners | 30 daily blocks: 1 lesson + 1 review + 1 speaking spot. Weekly mini-quiz. Day-30 exam. |
| **৩ মাসে প্রো** — 3 Months to Pro ⭐ *hero* | 90 days | Beginner→Medium ambition | 12 weeks × 6 days. Weeks 1–4 foundation, 5–8 expansion, 9–11 fluency, 12 exam week. 3 milestone exams (day 30/60/90). Explicitly maps onto the Beginner→Medium Pathway. |
| **IELTS ৯০ দিন** — IELTS in 90 Days 💰 *monetisation workhorse* | 90 days | Band 6.0→7.0+ | 4 skill tracks in parallel + 1 full mock test every 2 weeks (6 mocks). Band estimate trend chart. |
| **৩০ দিনে ইন্টারভিউ** — Job Interview English in 30 Days | 30 days | Graduates | Scenario-heavy: self-intro, strengths/weaknesses, situational, salary, questions-for-them. 10 recorded mock answers scored. |
| **SSC/HSC ইংরেজি** | 60 days | School exam | Board-exam formats: paragraph, application, completing story, transformation of sentences, right form of verbs. |
| **ফ্রিল্যান্সার ইংলিশ** (v1.5) | 45 days | Freelancers | Client email, proposal writing, scope negotiation, call English, Upwork/Fiverr profile copy. |
| **প্রবাসী সার্ভাইভাল** (v1.5) | 30 days | P4 persona | Audio-first: airport, workplace safety, doctor, bank, rent, phone call. |

**Journey rules**
- A learner may have **1 active Journey** (free) or **2** (Super). Prevents thrash.
- A Journey day is "made up" if missed — the schedule shifts, it does not fail. Max 7 days of debt, then the
  Journey offers a one-tap re-plan.
- Journey completion requires ≥ 80% of days done and passing the final exam. Issues a **Journey Certificate**
  (effort + outcome, clearly distinct from the CEFR band certificate — see §9.2).
- A Journey never contains content the learner cannot access (no hidden paywall mid-journey).

### 4.4 Beginner band — unit list (authoring target)

| # | Unit | Bangla | Grammar focus | Lemmas | Culture anchor |
|---|---|---|---|---|---|
| 1 | Hello, I am… | পরিচয় | be-verb, I/you, a/an | 55 | Introducing yourself at a new school |
| 2 | My family & home | পরিবার | possessives, have/has, this/that | 58 | Joint family, who lives where |
| 3 | Numbers, time, money | সংখ্যা ও সময় | there is/are, plurals, prices | 60 | Bazaar prices, bus fares |
| 4 | Food & the bazaar | খাবার ও বাজার | countable/uncountable, some/any, want/like | 60 | Kacha bazaar, hilsha season, iftar |
| 5 | Daily routine | দৈনন্দিন | present simple, adverbs of frequency, prepositions of time | 58 | A student's day, Friday |
| 6 | Getting around Dhaka | চলাফেরা | imperatives, directions, can/can't | 60 | CNG, bus, rickshaw, Metro Rail |
| 7 | Shopping & clothes | কেনাকাটা | comparatives, too/enough, past simple intro | 58 | Eid shopping, New Market, bargaining |
| 8 | Last weekend | গত সপ্তাহে | past simple (reg+irreg), time markers | 60 | A trip to the village, a wedding |
| — | **Beginner Exit Exam** | | all of the above | — | |

A2 continues units 9–16: health & doctor, work & jobs, weather & seasons, phone & internet, future plans,
feelings & opinions, problems & solutions, telling a story. (Full table to be filled by the content lead;
schema is fixed, titles are editable in the CMS.)

### 4.5 Medium band — unit themes

Education & exams · Work & office · Money & banking · Travel & booking · Technology & social media ·
Health & fitness · Environment & climate (BD-relevant: flooding, rivers) · News & current affairs ·
Culture & festivals · Relationships & advice · Describing data & trends · Agreeing & disagreeing politely ·
Complaints & customer service · Interviews & self-presentation · Narrating past experience ·
Hypotheticals & regret.

Grammar spine: present perfect, past continuous, future forms, modals of deduction, passive voice,
relative clauses, reported speech, conditionals 1–2, gerunds vs infinitives, articles (deep dive —
see §7.2 priority), phrasal verbs, used to / would, comparatives advanced, question tags, linking devices.

### 4.6 Advanced band — unit themes

Argument & rhetoric · Academic reading · Abstract & hypothetical · Nuance & hedging · Idiom & collocation ·
Register & formality · Inference & implication · Data & research English · Debate · Cultural analysis ·
Long-form writing · Professional negotiation.

Grammar spine: conditionals 3 & mixed, inversion, cleft sentences, subjunctive, advanced passives, nominalisation,
discourse markers, ellipsis & substitution, complex noun phrases, hedging language, cohesion devices.

---

## 5. The lesson

### 5.1 Anatomy of one lesson (canonical structure — do not vary)

```jsonc
{
  "id": "lsn_bgn_u04_l02",
  "unitId": "unt_bgn_u04",
  "title": { "en": "At the bazaar", "bn": "বাজারে" },
  "band": "beginner", "cefr": "A1",
  "estimatedMinutes": 6,
  "objectives": [
    { "bn": "দাম জিজ্ঞাসা করতে পারবে", "en": "Ask the price of something" },
    { "bn": "some / any ব্যবহার করতে পারবে", "en": "Use some and any" }
  ],
  "teachesSkills": ["skl_gram_some_any"],
  "teachesWords": ["wrd_price", "wrd_fresh", "wrd_kilo", "wrd_cheap", "wrd_expensive"],
  "newItemRatio": 0.7,          // 70% new, 30% pulled from the learner's due SRS cards
  "exercises": [ /* 12–18 items, see 5.2 */ ],
  "stageGates": {
    "heartsEnabled": true,
    "passThreshold": 0.0        // lessons never "fail"; they end when the item queue empties
  },
  "version": 3,
  "status": "live"
}
```

**Exercise count:** 12–18. Below 12 the session feels trivial; above 18 completion rate drops (watch metric
in `01 §8.3`).

**Item ordering within a lesson** (fixed template — this is a teaching sequence, not a shuffle):

| Position | Type class | Why |
|---|---|---|
| 1 | Warm-up recall (easy, from due SRS) | Build momentum, one guaranteed win |
| 2–3 | New word introduction (match / pick image / hear-and-choose) | Recognition before production |
| 4–6 | New pattern recognition (choose correct form, tap-to-build) | Pattern before rule |
| 7 | **Teaching beat** — optional "বুঝিয়ে দাও" card appears automatically on first error | Rule after pattern |
| 8–11 | Production (type translation, write what you hear, speak aloud) | Retrieval at difficulty |
| 12–14 | Interleaved review (due SRS cards, mixed types) | Spacing |
| 15–16 | Consolidation (sentence build with new + old) | Transfer |
| 17–18 | Challenge item (slightly above level) + Speaking spot | Desirable difficulty, end on effort |

### 5.2 Exercise type catalogue

Every type has a stable `type` id. Clients switch on it. **Agents must not invent new type ids** without
adding them to this table and to `packages/schemas`.

| `type` | Name | Input | Scoring | Skills fed | Band |
|---|---|---|---|---|---|
| `mcq_text` | Multiple choice (text) | tap 1 of 3–4 | exact | any | all |
| `mcq_image` | Pick the picture | tap | exact | vocab | B |
| `mcq_audio` | Hear & choose | tap | exact | listening | all |
| `match_pairs` | Match EN ↔ BN | drag/tap pairs | all-or-partial | vocab | all |
| `tap_build` | Build the sentence from word tiles | ordered tap | exact sequence, 1 alt order allowed | grammar | all |
| `type_translate_en` | Translate BN → EN (type) | keyboard | fuzzy + alternates list | grammar, vocab | all |
| `type_translate_bn` | Translate EN → BN (type) | keyboard | fuzzy, generous | reading | B,M |
| `dictation` | Type what you hear | keyboard + audio | fuzzy, punctuation-lenient | listening | all |
| `fill_blank` | Gap fill (typed or chip) | keyboard/tap | exact/alternates | grammar | all |
| `fill_blank_multi` | Multi-gap cloze | keyboard | per-gap | grammar, reading | M,A |
| `word_form` | Right form of the verb/word | keyboard | exact | grammar | all |
| `error_correct` | Find & fix the mistake | tap span + type | span + text | grammar | M,A |
| `sentence_transform` | Transform the sentence (active↔passive, etc.) | keyboard | rule-checked + alternates | grammar | M,A |
| `order_paragraph` | Order the sentences | drag | sequence | reading, writing | M,A |
| `speak_repeat` | Say this sentence | mic | pronunciation API | speaking | all |
| `speak_minimal_pair` | Say the right one of a pair | mic | phoneme-targeted | speaking | all |
| `speak_answer` | Answer the question aloud | mic | pronunciation + relevance | speaking | M,A |
| `speak_describe` | Describe the picture (45 s) | mic | fluency + content | speaking | M,A |
| `speak_monologue` | 2-minute talk on a card | mic | full rubric | speaking | A, IELTS |
| `write_sentence` | Write one sentence to a prompt | keyboard | rubric-lite + grammar check | writing | all |
| `write_paragraph` | Write 50–120 words | keyboard | rubric + AI feedback | writing | M,A |
| `write_essay` | Write 200–300 words | keyboard | full rubric + AI feedback | writing | A, IELTS |
| `read_passage_q` | Read passage, answer questions | tap/type | per-question | reading | all |
| `listen_track_q` | Listen to track, answer questions | tap/type | per-question | listening | all |
| `story_tap` | Story line with tap-to-reveal + inline question | tap | per-question | reading, listening | all |
| `shadow` | Shadow the speaker | mic + audio | timing + pronunciation | speaking, listening | M,A |
| `label_image` | Label parts of a picture | drag to hotspots | exact | vocab | B |
| `mnemonic_recall` | Given the mnemonic, recall the word | keyboard | fuzzy | vocab | all |
| `collocation_pick` | Which word goes with this? | tap | exact | vocab | M,A |
| `adda_turn` | One turn in a scenario conversation | mic or keyboard | LLM-rubric, bounded | speaking | M,A |

**Scoring note:** `fuzzy` = normalised Levenshtein ≥ 0.85 with a curated alternates list and
diacritic/case/punctuation normalisation. Bangla typing must accept both Avro-phonetic and Unicode input;
see `07 §3.4`.

### 5.3 The teaching layer: "বুঝিয়ে দাও"

Every exercise can surface an explanation. This is a core differentiator — Duolingo's tips are thin and
English-only.

| Trigger | Behaviour |
|---|---|
| Learner taps the ℹ️ "বুঝিয়ে দাও" button | Bottom sheet: Bangla explanation of the grammar point or word, 1 rule line + 2 examples + 1 common-BD-error warning |
| Learner answers wrong, first time on this skill | The sheet appears automatically (once per skill per session) |
| Learner answers wrong twice on the same item | Sheet appears with a *simpler* variant of the explanation + an easier practice item injected |
| Learner long-presses any English word anywhere | Mini-gloss popover: BN meaning, IPA, audio, "add to My Words" |

Explanation content lives in `skills.explanation_bn` / `skills.explanation_en` and is authored per grammar
topic, plus `words.*` for lexical items. Never LLM-generated at runtime (cost, latency, and reliability).

### 5.4 Hearts, and why they are gentle here

| Rule | Value | Reason |
|---|---|---|
| Free hearts | 5, refill 1 per 2.5 hours (full in ~12.5 h) | Softer than Duolingo's 5h/heart |
| Super | unlimited | |
| Heart lost | Only on a *second* wrong attempt at the same item | First mistakes are learning, not failure |
| Heart refill paths | wait · rewarded ad · 15 SRS reviews ("practice to heal") · gem purchase | **Practice-to-heal** is the one we promote |
| Hearts in Labs | Disabled in Review, Reading, Writing, Speaking labs | Those are practice surfaces; gating them is hostile |
| Hearts in exams | Disabled (exams are timed instead) | |
| Hearts for new users | Disabled for the first 3 days | Do not punish day-1 learners |

---

## 6. Vocabulary system

### 6.1 Source strategy and licensing

**Rule (invariant I5):** word *lists* and CEFR *level tags* may be used as curriculum targets under their
licences. All glosses, definitions, examples, mnemonics and audio are **original work**. We never paste
dictionary entries.

| Source | Use | Licence (verified) | Attribution obligation |
|---|---|---|---|
| **NGSL 1.2** (2,809 words, ~92% text coverage) | Core frequency spine for Beginner+Medium | **CC BY-SA 4.0** | Must credit Browne, Culligan & Phillips. ⚠️ ShareAlike: our *derived word list* must be shareable alike — so keep the derived list in a separate, publishable `data/wordlists/` file; our definitions/examples stay our own IP. |
| **NAWL / TSL / BSL / FEL 1.2** | Academic / TOEIC / Business / Fitness vocab packs | CC BY-SA 4.0 | Same |
| **CEFR-J Vocabulary Profile v1.5** | CEFR level tagging A1–B2 | **Free for research and commercial use with citation**; © Tono Laboratory, TUFS | Cite in-app credits + docs |
| **Octanove Vocabulary Profile C1/C2 v1.0** | Advanced level tagging | CC BY-SA 4.0 | Credit Octanove Labs |
| **CEFR-J Grammar Profile (20180315)** | Grammar topic inventory + levels | Same as CEFR-J | Cite |
| **Oxford 3000/5000** | *Cross-check only* | Proprietary list | **Do not redistribute the list.** Use as a private sanity check on coverage; never ship the list or OUP definitions |
| **Princeton WordNet 3.x** | Synonyms, antonyms, sense inventory, hypernyms | WordNet licence — permissive, commercial use allowed with copyright notice | Include notice |
| **Tatoeba** | Example-sentence *candidates* (en + bn pairs) | CC BY 2.0 FR (sentence-level; some CC0) | Per-sentence attribution required → we treat Tatoeba as *inspiration*, and rewrite. Simpler and safer. |
| **CMUdict** | US pronunciation / syllable + stress data | BSD-style, free | — |
| **Mozilla Common Voice** | Speech data for future self-hosted scoring | CC0 | — |
| **VOA Learning English** | Listening/reading source material | US federal government work → generally public domain | Verify per-item; credit as courtesy |
| **Project Gutenberg** | Public-domain reading passages (adapted/levelled) | PD in the US; check per text | Note source |
| **Simple English Wikipedia** | Reading passage source (adapted) | CC BY-SA 4.0 | Attribute + share-alike the adapted text |

See `12 §2` for all links and `09 §9` for the compliance checklist.

### 6.2 Curated vocabulary architecture

```
Vocabulary = FREQUENCY SPINE  ∪  FUNCTION PACKS  ∪  BD-CONTEXT PACKS  ∪  EXAM PACKS
```

| Layer | Size | Content | Priority |
|---|---|---|---|
| **Frequency spine** | 2,800 (Beginner) → 5,200 (Medium) → 7,000+ (Advanced) | NGSL + CEFR-J-tagged core | P0 |
| **Function packs** | ~40 packs × 30–60 words | Greetings, numbers, time, body, food, transport, weather, emotions, office, money, tech, health, travel, education, family, clothing, housing, nature, sports, media… | P0 |
| **BD-context packs** ⭐ | ~18 packs × 25–50 words | Bazaar & bargaining · CNG/bus/Metro Rail · Eid & festivals · Village & farming · Monsoon & flood · Garments/RMG workplace · Bank & mobile financial services · Government office & forms · Hospital & pharmacy in BD · Hilsha & fishing · Cricket · Wedding · Rickshaw & traffic · Load-shedding & utilities · Mobile data & recharge · Freelancing & remittance · Dhaka street food · Exam & admission | **P0 — this is the differentiator** |
| **Exam packs** | ~8 packs | IELTS academic (AWL-equivalent via NAWL), IELTS topic vocab (environment/education/technology/health/crime), BCS/bank job English, SSC/HSC literature terms, interview phrases, academic linkers | P1 |
| **Collocation & phrasal verb sets** | ~600 items | High-frequency verb+noun collocations; top 150 phrasal verbs | P1 |

### 6.3 The word record (content model)

```jsonc
{
  "id": "wrd_reluctant",
  "lemma": "reluctant",
  "pos": ["adj"],
  "cefr": "B2", "band": "medium",
  "frequencyRank": 4211,          // from NGSL/derived corpus
  "ipaGb": "/rɪˈlʌk.tənt/", "ipaUs": "/rɪˈlək.tənt/",
  "syllables": "re·luc·tant", "stressPattern": "0100",
  "audio": { "gb": "aud_...", "us": "aud_..." },
  "senses": [
    {
      "id": "sns_reluctant_1",
      "glossBn": ["অনিচ্ছুক", "রাজি নয়"],
      "defSimpleEn": "not wanting to do something",
      "register": "neutral",
      "examples": [
        { "en": "She was reluctant to speak in English.",
          "bn": "সে ইংরেজিতে কথা বলতে অনিচ্ছুক ছিল।", "audio": "aud_..." },
        { "en": "He gave a reluctant nod.",
          "bn": "সে অনিচ্ছাভরে মাথা নাড়ল।", "audio": "aud_..." }
      ],
      "collocations": ["reluctant to admit", "reluctant participant", "deeply reluctant"],
      "synonyms": ["unwilling", "hesitant"], "antonyms": ["eager", "willing"],
      "mnemonic": {
        "type": "sound_alike",
        "bn": "রি-লাক্ট্যান্ট → 'রিল্যাক্স' করতে চায়, কাজ করতে চায় না — তাই অনিচ্ছুক।",
        "hookImage": "a fish lying in a hammock refusing to swim",
        "qualityScore": 4.4, "helpfulVotes": 812, "notHelpfulVotes": 39
      },
      "wordFamily": ["reluctance (n)", "reluctantly (adv)"],
      "bdErrorNote": "Bangla speakers often say 'I am reluctant for' — the correct form is 'reluctant TO + verb'."
    }
  ],
  "topicTags": ["emotion", "workplace", "ielts-writing"],
  "packs": ["medium-core", "ielts-academic"],
  "status": "live", "version": 2,
  "authoredBy": "usr_...", "reviewedBy": "usr_...", "reviewedAt": "2026-..."
}
```

### 6.4 L1 fade schedule (how Bangla scaffolding is withdrawn)

| SRS state | Bangla gloss shown? | Audio? | Exercise types used |
|---|---|---|---|
| `new` | Always, prominently | Auto-play | `mcq_image`, `match_pairs`, `mcq_audio` |
| `learning` | Yes, below the English | Auto-play | + `type_translate_en`, `fill_blank`, `mcq_text`, `tap_build`, `mnemonic_recall` (CQ6) |
| `review` (interval < 21d) | Behind a tap | On tap | + `dictation`, `collocation_pick`, `speak_repeat`, `word_form` (CQ6) |
| `mature` (≥ 21d) | Hidden by default | On tap | English-only: `fill_blank`, `error_correct`, `write_sentence`, `speak_answer` |
| `relearning` | Returns to visible | Auto-play | Back to `learning` set |

This fade is the mechanism by which the app stops being a translation app. **It is a product requirement,
not an optimisation.**

### 6.5 Mnemonics: the method

Bangla **keyword mnemonics** (sound-alike bridge + meaning hook) are the house style. The keyword method is
one of the better-evidenced vocabulary techniques for L2 learners, particularly for abstract words, and it
works best when the L1 keyword is phonologically close and the resulting image is vivid and a little absurd.

**The five rules** (full style guide with 120+ worked examples in `13 §4`):

1. **Sound bridge first.** Break the English word into Bangla-pronounceable chunks that map onto a real
   Bangla word or phrase. `concise` → "কন-সাইজ" → "কম সাইজ" (small size) → concise.
2. **Then a meaning hook.** The bridge must land on the meaning, not just the sound. A pure sound joke with
   no semantic link is rejected at QA.
3. **One mnemonic per sense.** Polysemous words get separate cards.
4. **Short.** One or two lines. If it needs a paragraph, it's a bad mnemonic.
5. **Culturally safe.** Funny is good; vulgar, religious, political, caste/region-mocking, or
   body-shaming is rejected. Reviewer checklist in `09 §4.3`.

**When NOT to use a mnemonic:** when the word is already a Bangla loanword or transparent cognate (bus,
doctor, school, office, ticket, hospital, mobile). Use a **"direct map"** tip instead: *"এটা বাংলায়ও
একইভাবে বলি — শুধু উচ্চারণ ঠিক করো: /ˈhɒs.pɪ.təl/, 'হসপিটাল' নয় 'হস্‌পিটল'."*

**Mnemonic feedback loop:** every mnemonic card has a 👍 / 👎 ("এটা কাজে লাগেনি"). Items crossing 10%
negative are auto-pulled into the content review queue (`09 §5.2`). Mnemonic quality is tracked as a metric.

### 6.6 My Words (নিজের শব্দ) — external word capture

The user explicitly asked for this: learners track words they meet outside the app, and the app syncs and
enriches them.

| Capture route | Implementation |
|---|---|
| Type it in | Simple input in Review tab |
| Paste a sentence | We extract candidate unknown words (above their level, not already known) |
| **Share sheet** | iOS Share Extension + Android `ACTION_SEND` text intent: select a word anywhere → "Boro Eilish"-এ পাঠাও |
| **Camera OCR** | Point at a book/sign → OCR → tap words to capture (on-device ML Kit / Vision) |
| **Tap-to-gloss** | Any word tapped inside app Reading/Story auto-offers "add" |
| Voice | Say the word (for learners who heard but can't spell it) → ASR + fuzzy lexicon match |
| Import | CSV / plain list paste, for learners migrating from a notebook |

**Enrichment pipeline** (server, async, queued):
1. Lemmatise and look up in our word table. If present → create the user's SRS card immediately with full
   authored content. (Fast path; covers most captures.)
2. If absent → generate a *draft* record (definition, BN gloss, IPA via CMUdict/G2P, example, mnemonic) with
   the AI pipeline, mark `source: user_generated`, `confidence: low`, show it to the learner with a clear
   "AI draft — আমরা যাচাই করছি" badge, and push it into the content review queue.
3. Once a human approves, it is promoted to the shared lexicon and every user who captured it gets the
   upgraded content silently.

This turns user capture into a **content acquisition flywheel** — the most-captured unknown words tell the
content team exactly what to author next. Track `word_capture_frequency` as a content-priority signal.

---

## 7. Bangla-L1 specific pedagogy ⭐

This section is the moat. It must be implemented, not decorated.

### 7.1 Pronunciation interference map (priority phonemes)

Bangla phonology lacks several English contrasts and has a strong /ʃ/ preference. Each row becomes a
**Pronunciation Clinic** module with minimal-pair drills, and each is tracked as a per-user phoneme mastery
score (see `06 §7` `user_phoneme_mastery`, and `07 §6.3`).

| # | Target | Typical Bangla substitution | Minimal pairs for drilling | Priority |
|---|---|---|---|---|
| 1 | /v/ | [b] / [bʱ] | van–ban, vote–boat, very–berry, vest–best | **P0** |
| 2 | /z/ | [dʒ] | zoo–Jew, zip–jeep, rose–rouge, buzz–budge | **P0** |
| 3 | /s/ before front vowels | [ʃ] | see–she, sea–she, sin–shin, sell–shell, so–show | **P0** |
| 4 | /θ/ | [t̪ʰ] | think–tink, three–tree, bath–bat, mouth–mout | **P0** |
| 5 | /ð/ | [d̪] | this–dis, then–den, breathe–breed | **P0** |
| 6 | /f/ | [pʰ] | fan–pan, fine–pine, coffee–copy | **P0** |
| 7 | /w/ | [v] / [b] | west–vest, wine–vine, we–v | P1 |
| 8 | /æ/ vs /e/ | merged | bad–bed, man–men, sat–set, had–head | P1 |
| 9 | /ɪ/ vs /iː/ | merged (long) | ship–sheep, fit–feet, sit–seat, bin–bean | P1 |
| 10 | /ʊ/ vs /uː/ | merged | full–fool, pull–pool, look–Luke | P1 |
| 11 | /ɜː/ (NURSE) | [ar] / [or] | bird, work, shirt, learn, world | P1 |
| 12 | Final consonant clusters | vowel insertion / deletion | asked, texts, films, months, strengths, helped | **P0** |
| 13 | Initial /sp-/ /st-/ /sk-/ | prothetic vowel ("ish-kool") | school, student, speak, street, sky, sport | **P0** |
| 14 | Word stress | syllable-timed, flat | PHOtograph / phoTOGrapher / photoGRAPHic; REcord(n) / reCORD(v) | **P0** |
| 15 | Schwa reduction | full vowel in unstressed syllables | about, banana, computer, suppose, develop | P1 |
| 16 | /ŋ/ word-final | [ŋg] | sing, long, thing, young | P2 |
| 17 | /r/ post-vocalic | over-rhotic or trilled | car, hard, four, teacher | P2 |
| 18 | /ɒ/ vs /oʊ/ | merged | not–note, cot–coat, hop–hope | P2 |

**Product surface:** the Speaking Lab's **Pronunciation Clinic (শুদ্ধ উচ্চারণ)** shows the learner an
"accent map" — their 18 phoneme scores as a heat-strip — and offers a 3-minute targeted drill for the
weakest two. This is *the* screenshot people will share.

### 7.2 Grammar interference map (priority topics)

Ordered by how much damage the error does to intelligibility and exam marks, not by textbook order.

| # | Topic | The Bangla-L1 problem | Typical error | Priority |
|---|---|---|---|---|
| 1 | **Articles a/an/the/∅** | Bangla has no separate definite article (uses -টা/-টি suffixes), no indefinite article | "I am student", "I went to the Dhaka", "She is best girl" | **P0** |
| 2 | **He / she pronouns** | Bangla `সে`/`তিনি` is gender-neutral | "My mother, he is a teacher" | **P0** |
| 3 | **Subject–verb agreement** | Bangla agreement works differently (honorific, not number) | "He go", "They goes", "She have" | **P0** |
| 4 | **Auxiliary + base form** | Bangla has no do-support | "Did you went?", "I didn't went" | **P0** |
| 5 | **Present simple vs continuous** | Bangla present continuous covers habitual use | "I am going to school every day", "I am knowing him" | **P0** |
| 6 | **Prepositions** | Bangla uses postpositions; mapping is not 1:1 | "discuss about", "reach to", "married with", "good in English" | **P0** |
| 7 | **Word order (SOV → SVO)** | Bangla is SOV | "I rice eat", "Tomorrow I will to market go" | P1 |
| 8 | **Question formation / inversion** | Bangla questions use particles, not inversion | "You are coming?", "Why you are late?", "What you want?" | **P0** |
| 9 | **Countable / uncountable** | Bangla doesn't mark it the same way | "informations", "advices", "furnitures", "many money" | **P0** |
| 10 | **Present perfect vs past simple** | Bangla has no direct present-perfect equivalent in use | "I have gone yesterday", "I am here since 2 hours" | **P0** |
| 11 | **since / for** | one Bangla word covers both | "since two years" | P1 |
| 12 | **Phrasal verbs** | concept largely absent in Bangla | avoidance; over-literal translation | P1 |
| 13 | **Gerund vs infinitive** | Bangla uses one verbal noun form | "I enjoy to read", "I want going" | P1 |
| 14 | **Relative clauses** | Bangla correlatives (যে…সে) | "The man who he came", "which is I bought" | P1 |
| 15 | **Reported speech** | Bangla keeps direct order more often | "He said that he will come yesterday" | P2 |
| 16 | **Comparatives/superlatives** | double marking | "more better", "most best" | P1 |
| 17 | **Plural + quantifier** | Bangla `গুলো` differs | "two boy", "many childrens" | P1 |
| 18 | **Conditionals** | tense-backshift unfamiliar | "If I will go, I will see" | P2 |

Full grammar topic list (52 topics across bands) lives in the CMS, seeded from the CEFR-J Grammar Profile +
this priority map. **Beginner must cover topics 1–10 of this table before any textbook-order nicety.**

### 7.3 Banglish / BD-English error corpus

A curated corpus of ~250 high-frequency BD-English deviations, used for:
- `error_correct` exercise generation
- Writing-feedback pattern matching (cheap, deterministic, before the LLM pass)
- A fun "ভুল ধরো" (spot the mistake) daily quest

Sample (full list in `13 §5`):

| BD-English | Standard English | Note |
|---|---|---|
| I am agree with you | I agree with you | "agree" is a verb, not an adjective |
| He is my cousin brother | He is my cousin | |
| Open / close the light | Turn on / turn off the light | |
| Give me a miss call | Give me a missed call / ring me | |
| I have a doubt | I have a question | "doubt" = সন্দেহ, not প্রশ্ন |
| Please discuss about it | Please discuss it | |
| Do the needful | Please do what is necessary | avoid in international contexts |
| I passed out from DU | I graduated from DU | "passed out" = অজ্ঞান হওয়া |
| He is out of station | He is out of town | |
| What is your good name? | What is your name? | |
| Order for food | Order food | |
| Revert back / return back | Reply / return | |
| One of my friend | One of my friends | |
| Cent percent | A hundred percent | |
| I am having 2 brothers | I have 2 brothers | state verb |
| Till now I didn't get it | I haven't got it yet | |
| Last to last year | The year before last | |
| 20 lakh (to a foreigner) | 2 million | register/audience |
| Hotel (meaning restaurant) | Restaurant | |
| My all friends | All my friends | |

### 7.4 Bangla typing and input tolerance

Learners type Bangla in two ways: Unicode Bangla keyboards and **Avro/phonetic romanised input**. The
`type_translate_bn` scoring layer must:
- Normalise Unicode (NFC), strip zero-width joiners where semantically irrelevant
- Accept common orthographic variants (ি/ী, ু/ূ, ন/ণ, শ/স/ষ confusions) with a reduced penalty, flagged as
  "spelling" not "wrong"
- Accept romanised Bangla input, transliterate it, then compare (library: Avro-style phonetic mapping)
- Never mark a learner wrong for a Bangla *spelling* slip when the target skill is English comprehension

Spec and test vectors: `07 §3.4`.

---

## 8. Assessment system

### 8.1 Placement test (প্লেসমেন্ট টেস্ট)

| Property | Spec |
|---|---|
| Length | 18–25 items, adaptive, 8–12 minutes |
| Algorithm | 2PL IRT with maximum-information item selection; stop when SE(θ) < 0.35 or 25 items. See `07 §4` |
| Coverage | Vocabulary (6–8), Grammar (6–8), Listening (4–5), Reading (3–4). Speaking/Writing are *not* in placement (too slow) — their θ starts at band baseline and calibrates in week 1 |
| Output | `theta` per tested skill, overall θ, band + sub-level, CEFR estimate, and a "your starting point" narrative in Bangla |
| Skippable | Yes — "আমি একদম নতুন" starts at Beginner 1 |
| Retake | Allowed after 30 days, or immediately once if the learner says "this is too easy/hard" in the first 3 days |

### 8.2 Quizzes

| Quiz | Trigger | Items | Pass | Effect |
|---|---|---|---|---|
| **Lesson check** | end of each lesson | built into the item queue | n/a | SRS updates |
| **Unit checkpoint** | end of unit | 15 | 70% | Unlocks next unit; failing offers a targeted 3-lesson "repair" set, never a hard block |
| **Lab quiz** | every 5 lab levels | 12 | 75% | Lab level up |
| **Weekly quiz** | Journeys, end of week | 10 | 70% | Journey week complete |
| **Daily quick quiz** | daily quest option | 5 | — | XP + GP |
| **Mistake retry quiz** | user-initiated, Mistake Ledger | 10 from your own errors | — | Removes items from ledger on 2 consecutive correct |

### 8.3 Milestone exams

| Exam | When | Length | Sections | Pass |
|---|---|---|---|---|
| **Beginner Exit** | Beginner→Medium pathway gate | 45 min | Vocab 20 · Grammar 20 · Listening 10 · Reading 8 · Speaking 3 · Writing 1 | 70% weighted |
| **Medium Exit** | Medium→Advanced gate | 70 min | Vocab 25 · Grammar 25 · Listening 12 · Reading 10 (long) · Speaking 4 · Writing 2 | 72% weighted |
| **Advanced Assessment** | end of Advanced | 90 min | as above, C1 items + 1 essay 250w + 1 two-minute monologue | 75% weighted |
| **Journey milestone** | day 30 / 60 / 90 of a Journey | 20–35 min | scaled to the journey | 70% |

**Exam rules (all milestone exams)**
- Items are drawn from a **separate exam item bank** never used in lessons (prevents memorisation).
- Each attempt pulls a different random form; item exposure is tracked and rate-limited.
- Timed, with a visible timer; one pause of ≤ 5 min allowed, then auto-submit.
- Hearts off; hints off; no dictionary; no tap-to-gloss.
- Speaking and Writing sections are scored asynchronously (≤ 10 min) — the learner gets provisional
  objective-section results immediately and the final score when scoring completes.
- Re-sit cooldown: 7 days after a fail, 30 days after a pass (no grinding for a higher certificate score).
- Anti-cheat signals logged: app backgrounding, paste events, abnormal response-time distribution, identical
  answer-pattern matching against other attempts. See `07 §8`.

### 8.4 IELTS Lab (আইইএলটিএস ল্যাব)

Built to the **public IELTS format and public band descriptors**. We model the *format*; all passages,
tracks, prompts and answers are original. We do not reproduce any Cambridge/British Council/IDP item.

| Section | Our implementation | Scoring |
|---|---|---|
| **Listening** | 4 parts, 40 questions, 30 min + 10 transfer. Accents rotated: en-GB, en-AU, en-US, en-NZ. Question types: form completion, multiple choice, matching, map/plan labelling, sentence completion, short answer | Raw /40 → band conversion table |
| **Reading** | Academic: 3 passages, 40 questions, 60 min. General Training variant too. Types: T/F/NG, Y/N/NG, matching headings, matching information, sentence completion, summary completion, MCQ, diagram labelling | Raw /40 → band |
| **Writing** | Task 1 (Academic: chart/graph/process description 150w; GT: letter) + Task 2 (essay 250w), 60 min | Four criteria, 0–9 each: Task Achievement/Response, Coherence & Cohesion, Lexical Resource, Grammatical Range & Accuracy. AI scored with rubric anchors + human spot-check. See `07 §7` |
| **Speaking** | Part 1 (intro, 4–5 min), Part 2 (long turn, 1 min prep + 2 min talk), Part 3 (discussion, 4–5 min) | Four criteria 0–9: Fluency & Coherence, Lexical Resource, Grammatical Range & Accuracy, Pronunciation. Pronunciation sub-score uses the phoneme engine. See `07 §6` |
| **Mock test** | Full 4-skill mock, correct timings, single sitting | Composite band, rounded to nearest 0.5 per IELTS convention |

**Band estimate trend** is the hero chart: a line of estimated overall band over time, with per-skill
sparklines. Shown with an honest confidence band, and the disclaimer *"এটি আমাদের নিজস্ব অনুমান, অফিশিয়াল
IELTS স্কোর নয়।"* (This is our estimate, not an official IELTS score.) **Never imply official affiliation —
and never use the IELTS logo or trademarks in marketing.**

Free tier: 1 full mock, all practice sections with limited daily attempts. Super: unlimited practice, 6 mocks
per 90-day journey, full feedback.

---

## 9. Certificates

### 9.1 Certificate types

| Certificate | Earned by | Claims | Validity |
|---|---|---|---|
| **Boro Eilish Beginner (CEFR A2)** | Beginner Exit Exam ≥ 70% + Beginner→Medium pathway requirements | "Demonstrated A2-level English across six skills" | 2 years |
| **Boro Eilish Medium (CEFR B2)** | Medium Exit Exam ≥ 72% + pathway requirements | "Demonstrated B2-level English" | 2 years |
| **Boro Eilish Advanced (CEFR C1)** | Advanced Assessment ≥ 75% | "Demonstrated C1-level English" | 2 years |
| **Journey Certificate** (per journey) | ≥ 80% of journey days + final exam pass | "Completed the 3 Months to Pro programme" — *effort + outcome, not a proficiency claim* | no expiry |
| **Skill Badge** (6 of them) | Lab level 10 + lab exam | "Mastered the Listening Lab" | no expiry |

### 9.2 Honesty rules (non-negotiable)

- A certificate **never** says "equivalent to IELTS X" or implies accreditation we don't have.
- The CEFR claim is phrased as *"assessed at CEFR A2 by Boro Eilish's internal assessment"* with a link to a
  public methodology page describing the item bank, calibration and pass criteria. This is what makes it
  defensible to an employer.
- Journey certificates are visually distinct (different border, the word "Programme") so they can't be
  mistaken for proficiency certificates.

### 9.3 Certificate artefact

| Property | Spec |
|---|---|
| Format | PNG (1414×2000, A4 @150dpi) + PDF/A + a public verification page |
| Content | Learner name, certificate type, CEFR level, issue date, expiry, unique ID, per-skill sub-scores, QR to verification URL, signature mark, mascot art |
| Verification URL | `https://boroeilish.com/verify/{code}` — shows level, issue date, skill scores, validity status. Reveals no other personal data |
| Code | 12-char Crockford base32, checksummed, non-sequential |
| Standard | Also issued as an **Open Badges 3.0 / W3C Verifiable Credential** JSON-LD assertion so it can be imported into LinkedIn and badge wallets |
| Revocation | Possible (cheating detected) — verification page shows "revoked" |
| Localisation | Bilingual certificate (Bangla + English) by default |

### 9.4 Anti-cheat for certificate-bearing exams

| Signal | Action |
|---|---|
| App backgrounded > 10 s during exam | Logged; 3+ events → attempt flagged for review |
| Paste event in a typed answer | Logged; writing section flagged, AI asked to assess authenticity |
| Response times implausibly fast (< 15th percentile of item's distribution across all users) | Item flagged; pattern across > 30% of items → attempt voided |
| Answer-pattern cosine similarity > 0.95 with another recent attempt on the same form | Both flagged |
| Speaking audio matches a previously submitted recording (fingerprint) | Voided |
| Writing submission matches a known model answer or another user's submission | Voided |
| Same device/IP completing exams for multiple accounts | Rate-limited, flagged |
| Score jump > 2.5σ above the learner's own practice trend | Soft flag → offer an optional re-verification short exam |

Flagged attempts go to an admin review queue. **Never auto-ban**: always a human decision, with an appeal
path. Record in `exam_attempt_flags` (`06 §6`).

---

## 10. Content volume targets

What "enough content" means, so the roadmap can be costed.

| Asset | Beginner (v1) | Medium (v1) | Advanced (v1 partial) | Total v1 |
|---|---|---|---|---|
| Units | 16 | 16 | 4 | 36 |
| Lessons | 88 | 88 | 22 | 198 |
| Exercises (authored + generated) | ~1,400 | ~1,500 | ~400 | ~3,300 |
| Stories | 16 | 16 | 4 | 36 |
| Grammar topics (with Bangla explanation) | 24 | 28 | 10 | 62 |
| Word records (full: gloss+examples+audio+mnemonic) | 2,800 | 2,400 | 1,000 | **6,200** |
| Mnemonics | 1,400 (abstract/hard words only) | 1,600 | 800 | 3,800 |
| Reading passages | 40 | 60 | 25 | 125 |
| Listening tracks | 60 | 80 | 30 | 170 |
| Writing prompts + model answers | 25 | 40 | 25 | 90 |
| Speaking prompts | 60 | 80 | 40 | 180 |
| Exam items (separate bank) | 400 | 450 | 200 | 1,050 |
| IELTS mocks (full) | — | 4 | 4 | 8 |
| Audio clips (TTS + human) | — | — | — | ~22,000 |

**Reality check:** ~6,200 full word records is the dominant cost. At an AI-draft + human-review pipeline rate
of ~70 words/editor-hour (achievable with good tooling), that is ~90 editor-hours for Beginner alone. This is
why `09` specifies the pipeline tooling as a Phase-1 deliverable, not an afterthought — and why
`PLAN.md §7` lists content velocity as the top risk.

---

## 11. Open questions

| # | Question | Blocking |
|---|---|---|
| CQ1 | Confirm the NGSL ShareAlike approach: publish our derived level-tagged word list under CC BY-SA in a public repo, keep definitions/examples proprietary. Needs a 30-minute legal sanity check. | Content licensing |
| CQ2 | Do we author General Training IELTS as well as Academic in v1, or Academic only? | IELTS Lab scope |
| CQ3 | Certificate names: "Boro Eilish Beginner" vs something with more perceived weight ("Boro Eilish English Proficiency — Level A2")? | Branding, perceived value |
| CQ4 | Is a 45-minute Beginner Exit Exam too long for a 19-year-old on a phone? Consider splitting into 2 sittings. | Exam design |
| CQ5 | Human-voiced audio for stories and IELTS listening, or TTS only at launch? Human is much better but costs. Proposal: TTS for words/sentences, human for stories + IELTS listening from v1.5. | Audio budget |
| CQ6 | **`§6.4` does not place four of the ten MVP exercise types.** The L1-fade table assigns exercise types per SRS state, but `mcq_text`, `tap_build`, `word_form` and `mnemonic_recall` — all in `T-027`/`T-028` — appear in no row (and `mcq_image`, `collocation_pick`, `speak_*`, `write_*`, which it does list, are not MVP). Raised by T-030a (the review queue): until this is answered, a card with no exercise of an allowed type falls back to any live exercise for its target, marked `TODO(spec)`. Which state does each of the four belong to? ✅ **Decided 2026-11-17 (founder):** `mcq_text`, `tap_build` and `mnemonic_recall` join the `learning`/`relearning` set; `word_form` joins the young-`review` set. `§6.4` updated. Engine change (`REVIEW_TYPES_*` in `constants.ts`) pending. | T-030 review queue; T-031 offline packs |
