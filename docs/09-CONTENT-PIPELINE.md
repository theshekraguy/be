# 09 — Content Pipeline, Admin CMS & Licensing

← back to [`PLAN.md`](../PLAN.md)

> **Content velocity is the #1 project risk** (`PLAN.md §7`). Engineering will finish before the curriculum
> does. This document exists to make content production an engineered system rather than a heroic effort.

---

## 1. The volume problem, stated honestly

From `02 §10`: v1 needs ~6,200 full word records, ~198 lessons, ~3,300 exercises, ~3,800 mnemonics,
~125 passages, ~170 listening tracks, ~1,050 exam items and ~22,000 audio clips.

| Asset | Volume | Naive rate | Naive effort | With pipeline | Pipeline effort |
|---|---|---|---|---|---|
| Word records | 6,200 | 8/hr (hand-authored) | **775 hrs** | 70/hr (AI draft + review) | **89 hrs** |
| Mnemonics | 3,800 | 10/hr | 380 hrs | 55/hr | **69 hrs** |
| Exercises | 3,300 | 15/hr | 220 hrs | 120/hr (generated + spot-check) | **28 hrs** |
| Lessons (assembly) | 198 | 1.5/hr | 132 hrs | 4/hr | **50 hrs** |
| Passages | 125 | 1/hr | 125 hrs | 3/hr | **42 hrs** |
| Listening scripts | 170 | 2/hr | 85 hrs | 5/hr | **34 hrs** |
| Grammar explanations | 62 | 1/hr | 62 hrs | 2.5/hr | **25 hrs** |
| Exam items | 1,050 | 12/hr | 88 hrs | 60/hr | **18 hrs** |
| Audio | 22,000 | — | — | automated | **~4 hrs** supervision |
| **Total** | | | **~1,867 hrs** | | **~359 hrs** |

**~359 hours ≈ 9 full-time weeks of editor time, or ~18 weeks at half-time.** That is a plan. 1,867 hours is
not. **The entire difference is tooling.** This is why the CMS and the generators are Phase-1 deliverables,
not Phase-3 nice-to-haves.

---

## 2. Admin CMS specification

### 2.1 Architecture

`apps/admin` (Vite SPA) → the same `/v1/cms/*` API the learner app uses for reads. **No direct database
access path for admins** — every mutation goes through the API, is validated by `packages/schemas`, and is
written to `audit_log`.

### 2.2 Core screens

| Screen | Must do |
|---|---|
| **Dashboard** | Content counts by status (draft/review/live) per band · review-queue depth · today's quality alerts · publish log |
| **Curriculum tree** | Drag-reorder units and lessons · inline rename · status badges · "preview as learner" on any node |
| **Lesson editor** ⭐ | Split view: exercise list (reorderable) ↔ live `ExerciseShell` preview rendering the *real* component. Live Zod validation with inline errors. Objectives editor. Skill/word tagging with autocomplete. "Generate exercises for these words" button. One-click publish → creates an immutable `lesson_versions` row. |
| **Word editor** ⭐ | One word per screen: senses, Bangla glosses, examples (with per-example audio generate/play), IPA (auto from CMUdict, editable), collocations, synonyms, word family, mnemonic editor, BD-error note, packs, CEFR/band. **Keyboard-driven**: `Tab` through fields, `Ctrl+Enter` to approve-and-next. Target: 45 seconds per word for a reviewer. |
| **Bulk word importer** | Paste or upload a list → lemmatise → match existing → queue AI drafts for the rest → progress view. Handles 500 words per run. |
| **Mnemonic workbench** ⭐ | Grid of mnemonics needing review, with the word, gloss, bridge, and the AI's 3 alternative suggestions side by side. Pick / edit / reject. Shows the pgvector near-duplicate warning. Shows live 👍/👎 for published ones. |
| **Story editor** | Line-by-line with speaker, audio per line, and inline comprehension questions |
| **Passage / track editor** | Body or transcript, auto word-count and readability, question builder, **mandatory licensing provenance fields** (`source_kind`, `source_ref`, `source_license`) |
| **Prompt & rubric editor** | Writing/speaking prompts, rubric criteria with band anchors, model answers with annotations |
| **Exam builder** | Sections, item counts, weights, time limits, pool assembly (from `is_exam_only` items), exposure stats per item |
| **Journey builder** | Day-by-day playlist assembly over existing content, with a calendar view and total-minutes-per-day validation |
| **Audio manager** | Queue TTS generation, listen inline, regenerate with a different voice, upload human recordings, bulk regenerate a unit, see cost |
| **Review queue** ⭐ | Unified inbox of everything needing human eyes: AI drafts, learner-flagged mnemonics, quality-alerted items, licence checks. Filter by type/priority. Approve / edit / reject with a reason. Keyboard shortcuts. |
| **Content quality dashboard** ⭐ | Items with `correct_rate > 0.95` (too easy) or `< 0.35` (too hard/broken) · high abandon-at-item · mnemonics > 10% unhelpful · `a < 0.3` (non-discriminating) · **most-captured unknown words** (the content-priority signal from `word_capture_requests`) |
| **Learner admin** | Search; view progress, subscription, exam flags; grant comp Super; reset a stuck state; issue a refund; process deletion/export |
| **Moderation** | Reported users, exam-integrity flags with evidence, referral/promo abuse |
| **Analytics** | Funnels, retention cohorts, revenue by rail, per-lesson difficulty |
| **Notification composer** | Segment → template → preview (bn + en) → dry-run count → send, respecting frequency caps |
| **Experiments** | Create/pause experiments, see assignment counts and primary metric |
| **Audit log** | Searchable, with before/after diffs |

### 2.3 RBAC

| Role | Can |
|---|---|
| `owner` | Everything, including role grants and billing config |
| `admin` | Everything except role grants and billing config |
| `content_editor` | Create/edit content, submit for review, generate audio. **Cannot publish.** |
| `content_reviewer` | Approve/reject/publish content. Cannot edit billing or users. |
| `support` | Learner admin, refunds up to a cap, comps up to 1 month. No content. |
| `analyst` | Read-only analytics and content metrics |
| `readonly` | Read-only everything |

**Separation of duties:** an editor cannot publish their own work. This is the mechanism behind invariant I6.

---

## 3. The production pipeline

```
┌──────────────────────────────────────────────────────────────────────────────┐
│ 0. PLAN                                                                      │
│    Content lead picks the next batch from: the unit plan (02 §4.4),           │
│    or the most-captured-unknown-words report (the learners tell us)           │
└────────────────────────────────┬─────────────────────────────────────────────┘
                                 ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│ 1. SOURCE                                                                    │
│    Pull lemmas from the licensed spine (NGSL + CEFR-J tags) via the importer. │
│    Attach IPA + stress from CMUdict. Record provenance fields.                │
└────────────────────────────────┬─────────────────────────────────────────────┘
                                 ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│ 2. AI DRAFT  (worker job, batched, cheap model for structure)                 │
│    Per word: senses · simple EN definition · 2 BN glosses · 2 example         │
│    sentences (EN + BN) · collocations · 3 CANDIDATE Bangla mnemonics ·        │
│    a BD-error note if the error corpus matches                                │
│    → status = 'draft', queued to content_review_queue                         │
└────────────────────────────────┬─────────────────────────────────────────────┘
                                 ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│ 3. HUMAN REVIEW  ⭐ THE QUALITY GATE (invariant I6)                           │
│    Bangla-English editor works the Word editor / Mnemonic workbench.          │
│    Checklist in §4.3. Picks one of the 3 mnemonics or writes their own.       │
│    Target 45 s/word. Approve-and-next is one keystroke.                       │
└────────────────────────────────┬─────────────────────────────────────────────┘
                                 ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│ 4. AUDIO  (automated)                                                        │
│    Azure Neural TTS for the word (en-GB + en-US) and every example.           │
│    Dedupe by (voice, tier, md5(text)) — never pay twice (06 §4.6).            │
│    Three quality tiers generated; low tier used in data-saver mode.           │
└────────────────────────────────┬─────────────────────────────────────────────┘
                                 ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│ 5. EXERCISE GENERATION  (deterministic code, not AI — §5)                     │
│    From an approved word + sense + examples, emit 6–10 exercises across        │
│    types, with distractors chosen by rule. Human spot-checks ~10%.             │
└────────────────────────────────┬─────────────────────────────────────────────┘
                                 ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│ 6. LESSON ASSEMBLY                                                            │
│    Editor assembles 12–18 items per the teaching template (02 §5.1),          │
│    previews as a learner, publishes → immutable lesson_versions row.           │
└────────────────────────────────┬─────────────────────────────────────────────┘
                                 ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│ 7. CONTENT LINT  (CI, blocking)                                               │
│    tools/content-lint: schema validity · required fields · audio exists ·     │
│    no duplicate mnemonic (pgvector) · CEFR tag present · licence provenance · │
│    forbidden-content scan · answer key sanity (no blank, no duplicate option) │
└────────────────────────────────┬─────────────────────────────────────────────┘
                                 ▼
┌──────────────────────────────────────────────────────────────────────────────┐
│ 8. PUBLISH → 9. MEASURE → 10. REWRITE                                         │
│    Live telemetry (correct_rate, abandon_rate, IRT a/b, mnemonic votes)       │
│    feeds the quality dashboard, which feeds step 0. The loop closes.          │
└──────────────────────────────────────────────────────────────────────────────┘
```

---

## 4. Quality gates

### 4.1 Definition of "live" for a word record

- [ ] ≥ 1 sense with a simple English definition **written by us**
- [ ] ≥ 2 Bangla glosses per sense, reviewed by a Bangla native speaker
- [ ] ≥ 2 example sentences per sense, natural, level-appropriate, with Bangla translations
- [ ] IPA (GB + US) present and correct
- [ ] Audio generated for the word and every example, all three tiers
- [ ] Mnemonic present **or** explicitly marked `direct_map` / not-needed
- [ ] CEFR + band tagged; at least one pack membership
- [ ] Provenance recorded (`ngsl_rank` / `cefrj_level` / `wordnet_ref` where applicable)
- [ ] Reviewed by a user with `content_reviewer`, who is **not** the author

### 4.2 Definition of "live" for a lesson

- [ ] 12–18 exercises, following the teaching template order
- [ ] ≤ 2 new grammar skills, ≤ 60 new lemmas
- [ ] ≥ 25% of vocabulary recycled from the previous two units
- [ ] ≥ 1 audio item per 6 items; ≥ 1 production item per 5 items
- [ ] No 3 consecutive items of the same type
- [ ] Every new skill has a tier-1 **and** tier-2 Bangla explanation
- [ ] Previewed end-to-end as a learner on a phone-sized viewport
- [ ] Estimated time 5–7 minutes (measured, not guessed)
- [ ] Content lint passes

### 4.3 Mnemonic review checklist ⭐

The reviewer must be able to answer **yes** to all of these:

- [ ] Does the sound bridge actually sound like the English word **to a Bangla speaker**?
- [ ] Does the bridge land on the **meaning**, not just the sound?
- [ ] Is it ≤ 2 lines?
- [ ] Would a 19-year-old in Mymensingh find it funny or memorable rather than confusing?
- [ ] Is it free of: vulgarity · religious reference · political reference · regional/caste mockery ·
      body-shaming · gender stereotyping · references to alcohol/drugs?
- [ ] Is it **not** a near-duplicate of an existing mnemonic (the pgvector warning is clear)?
- [ ] For a loanword/cognate: is `direct_map` with a pronunciation tip used instead of a forced mnemonic?
- [ ] Is the example sentence paired with it genuinely using the word in that sense?

**Two-reviewer rule:** mnemonics for the 500 highest-frequency words require two approvals. These are the
ones every learner will see.

### 4.4 Licensing provenance (enforced, not advisory)

Every passage, track and example sentence carries `source_kind`, and the content linter **blocks publish**
if it is missing:

| `source_kind` | Means | Extra required |
|---|---|---|
| `original` | We wrote it | — |
| `original_tts` / `original_human` | Our audio of our text | — |
| `public_domain` | e.g. Project Gutenberg, verified PD | `source_ref` |
| `gov_public` | e.g. VOA Learning English (US federal work) | `source_ref` |
| `cc_by_sa` | e.g. adapted Simple English Wikipedia | `source_ref` + `source_license` + attribution surfaced in-app |

**Never permitted:** text or audio from Oxford/Cambridge/British Council/IDP publications; competitor item
banks; copyrighted song lyrics; copyrighted book passages; scraped commercial dictionary definitions;
real IELTS past papers.

---

## 5. Exercise generation (deterministic, not AI)

Generators are **pure functions** in `packages/content-kit`. Deterministic generation is better than AI
generation here: it is free, instant, reproducible, auditable, and never hallucinates an answer key.

```ts
// packages/content-kit/src/generators/index.ts
export interface GenContext {
  word: Word; sense: WordSense; examples: WordExample[];
  distractorPool: Word[];          // same POS, same band, similar frequency
  rng: () => number;               // SEEDED — same input ⇒ same output
}

export const generators = {
  mcq_text:          genMcqText,          // gloss → 1 correct + 3 distractors
  mcq_audio:         genMcqAudio,
  match_pairs:       genMatchPairs,       // 5 pairs from the same pack
  type_translate_en: genTypeTranslateEn,  // BN gloss → EN, alternates from word_family
  fill_blank:        genFillBlank,        // blank the target word in an example
  dictation:         genDictation,
  collocation_pick:  genCollocationPick,
  mnemonic_recall:   genMnemonicRecall,
  word_form:         genWordForm,         // needs word_family ≥ 2
  error_correct:     genErrorCorrect,     // from l1_error_patterns ⨯ this word
  speak_repeat:      genSpeakRepeat,
  speak_minimal_pair:genSpeakMinimalPair, // from l1_phoneme_interference
} as const;
```

### 5.1 Distractor rules (this is where generated exercises are usually bad)

| Rule | Reason |
|---|---|
| Same part of speech as the answer | Otherwise the grammar gives it away |
| Within ±25% frequency rank | A rare distractor next to a common answer is a free point |
| Same band | Don't test A1 learners against C1 distractors |
| **At least one distractor must be semantically close** (same WordNet hypernym or high cosine similarity) | A plausible near-miss is what makes the item discriminate |
| At least one distractor should be a **known BD confusion** where one exists (`l1_error_patterns`) | e.g. for *doubt*, offer *question*; for *passed out*, offer *graduated* |
| No distractor may be a valid answer in any sense of the prompt | Checked against all senses — the most common generator bug |
| Option order shuffled per learner per attempt (seeded by `userId + itemId`) | Prevents position memorisation, keeps it reproducible for support |
| No "all of the above" / "none of the above" | Tests test-taking, not English |

### 5.2 Spot-check policy

| Generator | Human spot-check rate |
|---|---|
| `mcq_text`, `match_pairs`, `mcq_audio`, `dictation` | 5% |
| `fill_blank`, `word_form`, `collocation_pick` | 10% |
| `error_correct`, `sentence_transform` | **100%** (answer keys are subtle) |
| Anything destined for an exam pool | **100%** |

Items with `correct_rate < 0.35` after 50 attempts are auto-pulled to the review queue regardless of
spot-check status — the learners find the broken items for us.

---

## 6. AI usage policy

### 6.1 Where AI is allowed

| Use | Model class | Human gate |
|---|---|---|
| Draft word records (definitions, glosses, examples) | mid | ✅ mandatory review |
| Draft 3 candidate mnemonics per sense | strong (this needs real wordplay ability) | ✅ mandatory review |
| Draft grammar explanations | strong | ✅ mandatory review, by a teacher |
| Draft reading passages and listening scripts | strong | ✅ mandatory review + originality check |
| Draft exam items | strong | ✅ 100% review |
| Suggest BD-context pack word lists | mid | ✅ review |
| Writing-feedback rubric scoring (runtime) | strong | 5% spot-check + 100% for exams |
| Adda Mode conversation (runtime) | mid, scenario-bounded | guardrails + logging |
| Enrich user-captured unknown words (runtime) | mid | labelled "AI draft", queued for review |
| Translate UI strings | mid | ✅ review by a native speaker |

### 6.2 Where AI is forbidden

- Generating an answer key that no human verifies.
- Runtime generation of mnemonics (unreliable, embarrassing, uncacheable, and unreviewable).
- Runtime generation of grammar explanations (latency, cost, inconsistency across sessions).
- Scoring a certificate-bearing exam section without a human spot-check.
- Writing anything that goes live without a `content_reviewer` approval (invariant I6).
- Producing audio of a real person's voice.

### 6.3 Prompt discipline

Prompts live in `packages/content-kit/src/prompts/*.ts`, are **versioned**, and every generated artefact
records `prompt_version` + `model` + `tokens`. When a prompt changes:

1. Run it against the **40-item golden set** (hand-scored exemplars across bands).
2. A reviewer compares old vs new output side by side in the Mnemonic/Word workbench.
3. For the writing-rubric prompt, re-run the **80-script calibration set**; a drift of > 0.5 band in the
   mean score **fails the change** (`07 §7.2`).
4. Record the outcome in `docs/10-ROADMAP.md` changelog.

### 6.4 Adda Mode guardrails (runtime conversation)

| Guard | Implementation |
|---|---|
| Scenario boundary | System prompt defines the role, setting and goal. Off-topic user turns get an in-character redirect, not a refusal. |
| Turn cap | 12 turns per session; then a wrap-up summary with 3 phrases the learner should remember |
| Level control | Partner's vocabulary capped at learner band + 1; sentence length capped |
| Safety | Standard refusals + an additional BD-context filter (no political, religious, or communal topics); any flagged turn ends the session gracefully and logs it |
| Cost | Short rolling context (last 6 turns + scenario), cheap model, hard token cap per session |
| Minor safety | For `is_minor` accounts: a reduced scenario set (no dating/nightlife/alcohol scenarios), stricter filter |
| Logging | Full transcript retained 30 days for abuse review, then deleted; learner can view and delete their own |

---

## 7. Audio production

### 7.1 TTS strategy

| Asset | Voice | Tiers | Notes |
|---|---|---|---|
| Word (en-GB) | Azure Neural, one consistent female GB voice | low/standard/high | **One voice for all words** — consistency matters more than variety |
| Word (en-US) | one consistent US voice | low/standard/high | Learner-selectable variety (`03 §14`) |
| Example sentences | same voices as the word | low/standard/high | |
| Story lines | **2–4 distinct voices per story**, cast per character | standard/high | Variety is the point here |
| Listening tracks | rotate GB/US/AU/NZ/IN voices by track | standard/high | Multi-accent is a pathway requirement (`02 §3.2`) |
| IELTS listening | 2–4 voices, correct accent per part | high | **Human recording from v1.5** — this is the highest-stakes audio |
| Bangla instructions (P4 persona) | Azure/Google bn-BD voice | standard | v1.5 |

**Costs are one-time.** Generate at authoring time, store on R2 forever, dedupe by
`(voice, tier, md5(text))`. The marginal runtime cost of audio is effectively zero — which is exactly why
audio is cheap and speech *scoring* is expensive (`05 §9.3`).

### 7.2 Quality tiers and sizes

| Tier | Codec | Target | Used when |
|---|---|---|---|
| low | AAC 24 kbps mono | ~3 KB/s | data-saver on, or metered connection |
| standard | AAC 48 kbps mono | ~6 KB/s | default |
| high | AAC 96 kbps mono | ~12 KB/s | Wi-Fi, high audio-quality setting, IELTS |

Lesson audio budget: **≤ 1.2 MB per lesson at standard** (`04 §7.1`).

### 7.3 Human recording (v1.5+)

Priority order when budget allows: **IELTS listening** → **stories** → **example sentences for the top 1,000
words** → everything else. Record 48 kHz WAV, one speaker per file, normalised to −16 LUFS, with a
pronunciation sheet so speakers match our IPA.

---

## 8. Content versioning and publishing

| Rule | Detail |
|---|---|
| Lessons publish as **immutable `lesson_versions`** | A learner's completion references the version they saw. Editing content never invalidates history (`06 §4.1`). |
| Words/senses/mnemonics are **mutable with audit** | A corrected gloss should reach everyone immediately. `audit_log` holds the before/after. |
| Publishing a lesson version **invalidates the lesson pack** | Clients fetch `v(n+1)` via a delta manifest (`05 §8.4`). Old packs keep working until replaced. |
| Content cache keys include a **content version** | `tr:{type}:{id}:{locale}:{contentVersion}` — a publish bumps it and the CDN/Redis caches drop cleanly. |
| Rollback | Re-publish a previous `lesson_versions` payload as a new version. Never mutate a published version. |
| Staged rollout | A new unit can be flagged to 10% of learners via PostHog before full release — catches difficulty miscalibration before everyone sees it. |

---

## 9. Licensing compliance checklist (invariant I5)

Run this before launch and re-run quarterly. Record the date and the reviewer.

- [ ] **NGSL attribution** — "Browne, C., Culligan, B. & Phillips, J. (2013). The New General Service List"
      appears in the in-app credits and in `docs/ATTRIBUTIONS.md`; licence CC BY-SA 4.0 noted.
- [ ] **NGSL ShareAlike handled** — our *derived level-tagged word list* is published in a public
      `data/wordlists/` directory under CC BY-SA 4.0. Our definitions, examples, mnemonics and exercises are
      separate original works and are **not** covered by the ShareAlike obligation. ⚠️ **Confirm this
      separation with a lawyer** (`02 §11` CQ1) — it is the one licensing question with real consequences.
- [ ] **CEFR-J citation** — "CEFR-J Wordlist Version 1.5. Compiled by Yukio Tono, Tokyo University of
      Foreign Studies" in credits; noted as free for commercial use with citation; © Tono Laboratory.
- [ ] **Octanove C1/C2** — credited, CC BY-SA 4.0.
- [ ] **CEFR-J Grammar Profile** — cited.
- [ ] **WordNet** — Princeton WordNet copyright notice included where sense/synonym data is used.
- [ ] **CMUdict** — credited.
- [ ] **Oxford 3000/5000** — used only as a private internal coverage cross-check. **Not shipped, not
      stored in the product database, not referenced in the UI.** Verify no OUP text exists anywhere in the
      content tables.
- [ ] **Every `reading_passages` and `listening_tracks` row** has a valid `source_kind`; every non-original
      row has `source_ref` and (where applicable) `source_license`.
- [ ] **CC BY-SA adapted passages** carry visible in-app attribution and the adapted text is itself
      shareable under CC BY-SA.
- [ ] **VOA / US-government material** verified as public domain per item, with the source URL recorded.
- [ ] **Project Gutenberg texts** verified public domain in the relevant jurisdictions; PG's own trademark
      terms respected (we use the text, not the PG branding).
- [ ] **No song lyrics, poems, or book passages** anywhere in content. Automated scan: check every passage
      > 40 words against a copyrighted-text detector and manually review any hit.
- [ ] **No IELTS past papers or Cambridge/BC/IDP material.** All IELTS-format items are original.
- [ ] **"IELTS" trademark** — no logo, no claimed affiliation or accreditation, "IELTS-format practice"
      phrasing only, score output always labelled as our own estimate. Legal review of marketing copy done.
- [ ] **Fonts** — all OFL (Inter, Baloo 2, Baloo Da 2, Hind Siliguri, Noto Serif Bengali, Source Serif 4,
      Charis SIL, JetBrains Mono). OFL copies included in the repo.
- [ ] **No public-figure photographs** in any content or marketing asset.
- [ ] **Mascot and badge artwork** — work-for-hire agreements signed with full IP assignment; the
      rickshaw-artist commission agreement is explicit about commercial use and derivatives.
- [ ] **Audio voices** — TTS licence permits commercial app use; human voice talent has signed releases.
- [ ] **Open-source dependencies** — licence scan in CI; no GPL/AGPL in shipped client or server code.
- [ ] **`docs/ATTRIBUTIONS.md` is current** and rendered in the app under Settings → About → Credits.

---

## 10. The content team

| Role | When | FTE | Responsibilities |
|---|---|---|---|
| **Content lead** (founder initially) | Phase 0 | 0.3 | Curriculum plan, priorities, final quality call |
| **Bangla–English editor** ⭐ | **Phase 1** — the single most important non-engineering hire | 0.5–1.0 | Word records, glosses, mnemonics, review queue. **This is the bottleneck role.** |
| English teacher / reviewer | Phase 2 | 0.3 | Grammar explanations, exam items, rubric calibration, IELTS content |
| Illustrator | Phase 1–2 | 0.25 | Mascot expressions, tree sprites, badges, UI illustration |
| Rickshaw artist (commission) | Phase 2 | project | 12 badge originals |
| Voice talent | Phase 3+ | project | Stories, IELTS listening |

**If only one content hire is possible, it is the Bangla–English editor.** A brilliant app with 300 words
is a demo; a decent app with 6,000 well-glossed words with good mnemonics is a product.

### 10.1 Editor onboarding kit (build this in Phase 1)

- The mnemonic style guide (`13 §4.2`) with 40 worked good/bad examples
- The Bangla gloss style guide (register, দাড়ি, loanword policy, numerals)
- The example-sentence rules (level-appropriate, BD-contextual, natural, no politics/religion)
- A 2-hour video walkthrough of the Word editor and Mnemonic workbench
- A 50-word calibration exercise, reviewed together, before they work unsupervised

---

## 11. Open questions

| # | Question |
|---|---|
| NQ1 | Can we find one editor who is strong in both Bangla and English pedagogy, or do we need two part-timers (a Bangla writer + an English teacher)? Leaning: two part-timers is easier to hire and gives natural two-reviewer separation. |
| NQ2 | Should the derived NGSL-based wordlist be published publicly (satisfying ShareAlike cleanly and generating goodwill with the ELT community) or kept internal with a narrower reading of the licence? **Recommendation: publish it. It is good PR, it removes the legal question, and the list is not the moat — the Bangla content is.** |
| NQ3 | Budget for the rickshaw-art badge commission — 12 originals at a fair local rate. Worth getting a quote now; it is a marketing asset as much as a product one. |
| NQ4 | Do we build a lightweight contributor portal in v2 so trusted teachers can submit mnemonics for review? High leverage on the bottleneck, but adds moderation cost. |
| NQ5 | **Two gates the word editor (T-071) does not enforce.** (1) `§4.3`'s **two-reviewer rule** for the 500 highest-frequency words' mnemonics: approve makes a word live on one approval. (2) `§4.1`'s **definition of live** (≥ 2 glosses, ≥ 2 examples, IPA, audio, CEFR + band, a pack): approve checks none of them; v0.1 leaves that to the pipeline's blocking `08-validate` (`21 §9`). Should approve refuse a word that fails `§4.1` — and which items, given audio does not exist yet — and should the top 500 need a second approval in v0.1, when the founder is the only reviewer? Raised 2026-12-04. ✅ **Decided 2026-12-05 by the founder** (Claude's recommendation): approve checks `§4.1`'s definition of live (≥ 2 glosses, ≥ 2 examples, IPA, audio, CEFR + band, a pack) and refuses with the missing items; the two-reviewer rule waits until there is a second reviewer. Until audio exists (T-015), approve will therefore refuse every word. **As built (`24 §5` P136):** the engine's `wordLiveGaps` (`WORD_LIVE` in `07 §14`) reads the items as `21 §9` does for the MVP — ≥ 1 sense; per sense ≥ 2 Bangla glosses and ≥ 2 examples, each example with its Bangla text and audio; US IPA; word audio (either accent); CEFR and band; ≥ 1 pack — and approve refuses with `WORD_NOT_READY` (422), one `{ path, code }` per gap. `PATCH /v1/admin/content/word/{id}/status` → `live` applies the same rule. Implementation: PR #249. **Since DBQ12 (d) (PR #250, `24 §5` P138)** the rule counts a sense's `gloss` and `gloss_2`, so glosses are no longer an automatic refusal; missing audio (T-015) still is. |
| NQ6 | **`§5.1`'s "at least one distractor must be semantically close (same WordNet hypernym or high cosine similarity)" cannot be checked in v0.1.** No WordNet hypernyms or embeddings exist in the pipeline (`21 §2` lists neither as a source). `07-generate-ex` (T-016) applies every other `§5.1` rule, prefers a known BD confusion and then a word from one of the answer's BD packs (the nearest thing to a semantic neighbour the data has), and counts each affected item as `semanticCloseUnchecked` in its report. Options: (a) accept pack-sharing as the v0.1 proxy; (b) add Open English WordNet (CC BY 4.0) hypernyms as a source; (c) embeddings (a paid vendor or a local model). Claude's recommendation: (a) for v0.1, (b) when distractor quality is measured (`§5.2`'s `correct_rate`). Raised 2026-12-04. ✅ **Decided 2026-12-05 by the founder**: confirmed as built — pack-sharing is the v0.1 proxy, option (a). |
| NQ7 | **What `07-generate-ex` decided where the docs are silent (T-016), for the founder to confirm.** (1) The **instruction line** of every item, bn + en, follows the one precedent (`packages/db/src/seed/mvp.ts`): e.g. `"দাম"-এর ইংরেজি কোনটি?` / `Which English word means "দাম"?` (`tools/content/src/prompts.ts`). (2) **Spot-check rates for `tap_build`, `type_translate_en` and `mnemonic_recall`**, which `§5.2` does not list: 100% until set. (3) **`tap_build` has no distractor tiles** (the schema says tiles "include distractors", no doc says which). (4) **`fill_blank` is answered by chip** (answer + three `§5.1` distractors), not typed, because a typed blank with no hint has many right answers. (5) `mcq_text` shows the Bangla gloss and offers English words (as the seed item does); `mcq_audio` plays the word and offers Bangla glosses. Raised 2026-12-04. ✅ **Decided 2026-12-05 by the founder**: confirmed as built — (1) to (5) stand. |
