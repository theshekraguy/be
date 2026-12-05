# 03 — Feature Catalogue

← back to [`PLAN.md`](../PLAN.md)

Every feature has: an ID, a priority, a one-line description, acceptance criteria, and the docs it depends
on. **Agents: implement against the acceptance criteria, not against your own idea of the feature.**

**Priority key** — `P0` = v1 launch blocker · `P1` = v1 if time, else v1.5 · `P2` = v2 · `P3` = backlog

---

## 1. Onboarding & accounts

| ID | Feature | Pri | Acceptance criteria |
|---|---|---|---|
| `ON-1` | **Zero-friction first lesson** — a real lesson before any signup | P0 | Cold install → first exercise in ≤ 3 taps and ≤ 20 s. Progress is held locally and merged on signup. No signup wall before lesson 1 ends. |
| `ON-2` | **Goal selection** — why are you learning? | P0 | 5 options (exam, job, IELTS, travel/abroad, general). Choice sets the recommended Journey and the home screen copy. Changeable later in Settings. |
| `ON-3` | **Daily goal picker** | P0 | 4 options: Casual 5 min / Regular 10 / Serious 20 / Intense 30. Maps to an XP target. Adjustable; app suggests a change if the learner over/under-shoots for 7 days. |
| `ON-4` | **Adaptive placement test** | P0 | Per `02 §8.1`. Skippable. Produces band+sub-level+θ. Shown as a friendly "তোমার শুরু এখান থেকে" result card. |
| `ON-5` | **Phone-first auth** | P0 | Phone + OTP primary; email+password, Google, Apple secondary. OTP via BD SMS gateway with a fallback provider. Rate-limited (`05 §7.3`). |
| `ON-6` | **Guest → account merge** | P0 | Local progress (lessons, XP, SRS cards) merges server-side without duplication. Idempotent on `device_install_id`. |
| `ON-7` | Notification permission, asked at the right moment | P0 | Never on first launch. Asked after the first lesson completion, framed as "কাল একই সময়ে মনে করিয়ে দিই?" with a time picker. |
| `ON-8` | Profile: name, avatar (hilsha customiser), country, native language | P0 | Avatar is a mascot customiser, not a photo upload (safer, cheaper, on-brand). Photo upload optional, moderated. The avatar is **identity, not progress** — it never changes with level; progression lives on the rank insignia (`GM-17`). |
| `ON-9` | Multi-device sync | P0 | Same account on phone + web shows the same streak, XP, SRS state within 5 s of a sync. |
| `ON-10` | Account deletion & data export | P0 | Self-serve, store-policy compliant. Export = JSON of progress + notes + word journal. |

---

## 2. The Path

| ID | Feature | Pri | Acceptance criteria |
|---|---|---|---|
| `PA-1` | **Unit map** — vertical river path with the hilsha swimming up | P0 | Scrollable, shows locked/current/complete nodes, section headers per unit, jump-to-current FAB. 60 fps scroll on floor device. |
| `PA-2` | **Lesson player** | P0 | Per `02 §5.1`. Progress bar, hearts, pause/quit with "progress saved" guarantee. Works fully offline for downloaded units. |
| `PA-3` | **Checkpoint quiz** | P0 | 15 items, 70% to pass, repair-set offer on fail, never a hard block. |
| `PA-4` | **Legendary / perfect-lesson re-run** | P1 | A completed lesson can be re-run at higher difficulty for bonus XP and a gold ring on the node. |
| `PA-5` | **Jump-ahead test** | P1 | "I already know this unit" → 10-item test, pass = unit marked complete without grinding. |
| `PA-6` | **Offline lesson packs** | P0 | Download a whole unit (lessons + audio) over Wi-Fi. Size shown before download. Auto-prune packs not opened for 30 days. The learner can remove a downloaded unit to free space; there is no pin (founder, 2026-12-04, `24` P109). **Downloading is a Super feature** (founder, 2026-12-05, `05 §16` AQ32, `08 §6`); a unit already downloaded keeps working whatever the plan. |
| `PA-7` | Section completion celebration | P0 | One screen with: unit badge, words learned, tree growth delta, share card offer. ≤ 3 s, skippable. |

---

## 3. Skill Labs

| ID | Feature | Pri | Acceptance criteria |
|---|---|---|---|
| `LB-1` | **Grammar Lab** | P0 | 52 topics (`02 §7.2`), each with Bangla explanation + 3 difficulty tiers + diagnostic. Topic list filterable by band and by "your weak topics". |
| `LB-2` | **Error-targeted grammar drills** ⭐ | P0 | Reads the learner's Mistake Ledger, clusters errors by grammar topic, generates a 10-item drill for the top cluster. Must name the pattern in Bangla ("তুমি article নিয়ে বেশি ভুল করছো"). |
| `LB-3` | **Vocabulary Lab** | P0 | Packs browser (frequency / function / BD-context / exam), deck study, mnemonic view, word-family tree, collocation drills. |
| `LB-4` | **Listening Lab** | P0 | Graded tracks; speed control 0.75/1.0/1.25; transcript reveal after first attempt only; dictation mode; multi-accent tagging visible. |
| `LB-5` | **Shadowing mode** | P1 | Play line → learner repeats over it → waveform overlay comparison + timing score. |
| `LB-6` | **Speaking Lab** | P0 | Minimal pairs → words → sentences → read-aloud → picture description → monologue. Every attempt scored and stored. |
| `LB-7` | **Pronunciation Clinic (শুদ্ধ উচ্চারণ)** ⭐ | P0 | 18-phoneme heat-strip per `02 §7.1`; tap a phoneme → explanation in Bangla of the mouth position + minimal-pair drill; progress per phoneme over time. |
| `LB-8` | **Adda Mode (আড্ডা)** — scenario AI conversation | P1 | 20 bounded scenarios. Learner speaks or types; partner replies in-scenario. **Bangla lifeline** button gives the Bangla of the partner's last line. Session capped (free: 2/day, Super: 20/day). Hard scope guard: the partner refuses off-topic drift and returns to scenario. |
| `LB-9` | **Reading Lab** | P0 | Graded passages 60–900 words; tap-to-gloss any word (adds to My Words); reading speed (wpm) + comprehension tracked; skim/scan timed drills. |
| `LB-10` | **Writing Lab** | P0 | Sentence → paragraph → email → essay ladder. Rubric-scored feedback with an error heat-map over the learner's own text, model-answer diff, and a "rewrite it" loop. |
| `LB-11` | Lab levels 1–10 with coral/shell icons | P0 | Independent of band sub-level; visible per lab; lab exam at 10. |

---

## 4. Review & memory

| ID | Feature | Pri | Acceptance criteria |
|---|---|---|---|
| `RV-1` | **Unified SRS review** | P0 | FSRS-5 scheduled (`07 §2`). Due-count badge. Mixed exercise types per card state (`02 §6.4`). Works offline; syncs on reconnect. |
| `RV-2` | **Mistake Ledger (ভুল খাতা)** ⭐ | P0 | Auto-collects every wrong answer with context (the item, your answer, the right answer, why in Bangla). Grouped by pattern. An item leaves the ledger after 2 consecutive corrects at ≥ 1-day spacing. |
| `RV-3` | **Weak-phoneme queue** | P0 | Phonemes below 65 surface here with drill items. |
| `RV-4` | **My Words (নিজের শব্দ)** ⭐ | P0 | All six capture routes per `02 §6.6`. Enrichment ≤ 60 s for known words, ≤ 10 min for AI-drafted. Clear "AI draft" badge. Captured words enter SRS immediately. |
| `RV-5` | **Share-sheet capture** | P1 | iOS Share Extension + Android send-intent. Capturing a word from Chrome/Facebook/WhatsApp takes ≤ 2 taps and does not open the app. |
| `RV-6` | **Camera word capture (Word Hunt)** | P1 | On-device OCR; tap detected words to capture. Also a gamified mode: "আজ ৫টা নতুন জিনিসের নাম খুঁজে বের করো" quest. |
| `RV-7` | **Notebook (খাতা)** ⭐ | P0 | Personal notes: rich text (bold/italic/list/highlight), offline-first, full-text searchable, foldered, linkable to a word/lesson/skill. Auto-note option: "save this explanation to my notebook". Export to PDF/Markdown. |
| `RV-8` | Word of the day + **home-screen widget** | P1 | Push + in-app card + a home-screen widget on **iOS and Android** (`expo-widgets`, Android supported from Expo SDK 58). Word comes from the learner's next-up band, not random. |
| `RV-9` | Review heat-map calendar | P1 | GitHub-style grid of active days, 12 months, tappable to see that day's stats. |

---

## 5. Assessment

| ID | Feature | Pri | Acceptance criteria |
|---|---|---|---|
| `AS-1` | Lesson checks, unit checkpoints, lab quizzes | P0 | Per `02 §8.2`. |
| `AS-2` | **Milestone exams** | P0 | Per `02 §8.3`. Separate item bank, timed, hints off, async speaking/writing scoring, anti-cheat signals logged. |
| `AS-3` | **IELTS Lab** | P0 | Per `02 §8.4`. All four sections. Band estimate trend chart with honesty disclaimer. |
| `AS-4` | **IELTS full mock** | P0 | Single-sitting 4-skill mock with correct timings; composite band; section-by-section breakdown; "what to fix" list in Bangla. |
| `AS-5` | **Certificates** | P0 | Per `02 §9`. PNG + PDF + public verification page + Open Badges 3.0 assertion. |
| `AS-6` | **User reports** | P0 | Weekly + monthly: time studied, lessons, words learned/mature, accuracy by skill, θ trend, streak, phoneme improvements, "focus next on X". Delivered in-app and by email. |
| `AS-7` | Progress radar (6-skill θ chart) | P0 | On Me tab. Animated on change. Shareable. |
| `AS-8` | Band estimate for IELTS over time | P1 | Line chart with confidence band. |
| `AS-9` | Exam review mode | P1 | After an exam, walk through every item with the correct answer and Bangla explanation. Unlocks 24 h after the attempt (so it can't be used as an answer key for an immediate re-sit). |

---

## 6. Gamification core (Duolingo-class)

| ID | Feature | Pri | Acceptance criteria |
|---|---|---|---|
| `GM-1` | **XP** | P0 | Formula in `07 §9.1`. Awarded server-side. Visible per-action. |
| `GM-2` | **Streak (স্ট্রিক)** | P0 | Day boundary is the learner's local midnight (`07 §9.3`). Qualifying action = hit the daily goal OR complete ≥ 1 lesson OR ≥ 5 SRS reviews. Flame counter + milestone celebrations at 3/7/14/30/50/100/150/200/365. |
| `GM-3` | **Streak freeze** | P0 | Free: earn 1 per 10 days of streak, max 2 held. Super: 2/month granted + max 4 held. Auto-consumed on a missed day. |
| `GM-4` | **Streak repair by effort** ⭐ | P0 | If a streak breaks, a one-tap "Repair" offers a 15-item lesson. Completing it within 48 h restores the streak. **Free, once per 30 days.** (Our fairness answer to Duolingo's paid repair — invariant I4.) |
| `GM-5` | **Daily goal ring** | P0 | Circular progress on home; fills as XP accrues; celebratory beat on completion. |
| `GM-6` | **Hearts** | P0 | Per `02 §5.4`. Gentle rules. "Practice to heal" promoted over ads. |
| `GM-7` | **Gems/Pearls (মুক্তো)** | P0 | Soft currency. Earned: lesson completion, quests, league finish, streak milestones. Spent: heart refills, streak freezes, cosmetics, double-or-nothing wagers. **Never buyable with money in a way that converts to learning progress** — cosmetics and convenience only. |
| `GM-8` | **Daily quests** | P0 | 3 per day, rotating from a pool of ~25. Mix of volume ("3 lessons"), skill ("1 speaking exercise"), accuracy ("90% in a lesson"), and social ("beat a friend's XP today"). Completing all 3 = chest with pearls + GP. |
| `GM-9` | **Weekly quest / long quest** | P1 | One 7-day goal with a bigger reward. Progress bar on home. |
| `GM-10` | **Achievements with rickshaw-art badges** ⭐ | P0 | ~45 achievements across learning, streak, social, forest, exam categories. Art style: Bangladeshi rickshaw-painting (bold outlines, saturated colour, floral borders) — distinctive, culturally ours, extremely shareable. Tiered (bronze/silver/gold) where sensible. |
| `GM-11` | **Riverside Leagues (নদীর লীগ)** | P0 | Weekly, 7-day seasons. 30 learners per division, matched by recent activity level (`07 §9.5`). Tiers named after BD rivers: **Buriganga → Turag → Padma → Jamuna → Meghna → Karnaphuli → Shangu → Bay of Bengal (Diamond)**. Top 7 promote, bottom 5 demote. Pearls + GP for top 10. |
| `GM-12` | **Double-or-nothing wager** | P1 | Wager pearls on keeping a 7-day streak. |
| `GM-13` | **Combo / accuracy multiplier** | P0 | In-lesson: 5 correct in a row = XP multiplier ramps 1.0→1.5; one wrong resets it. Visual: the hilsha swims faster, bubbles trail. |
| `GM-14` | **Perfect lesson bonus** | P0 | 0 mistakes = bonus XP + GP + a small celebration. |
| `GM-15` | **Timed challenge mode** | P1 | 60/90/120-second rapid-fire from your SRS pool. High-score tracked. Great for the "one more go" impulse. |
| `GM-17` | **⭐ Hilsha rank insignia** | P0 | A small hilsha **silhouette badge** that grows with the band: জাটকা → কিশোর ইলিশ → পূর্ণ ইলিশ → **বড় ইলিশ**, with sub-level pips. Derived from `band` + `sub_level`, never stored (`04 §1.2.2`, `07 §4.7`). Appears beside the XP total, inside `BandRing` on the Me tab, in every leaderboard row, beside each boat in a tournament lobby, on share cards and on certificates. Transforms inside the band-promotion celebration. **Never goes down.** Tracks band (ability-gated), **not XP** (grindable). |
| `GM-18` | **Mascot consistency** | P0 | **Ilu is a fixed character and never grows** — same size and proportions for every learner, forever, so it works as an app icon, a notification glyph and a marketing asset (`04 §1.2.1`). The three concepts stay separate: Ilu = mascot, the avatar = identity, the rank insignia = progress. An agent must not make any of them do another's job. |
| `GM-16` | **Chests & surprise rewards** | P1 | Variable-ratio reward: occasional chest on lesson completion. Keep the variance mild — this is a learning app, not a slot machine. Document the drop table publicly in-app (ethical gamification). |

#### `GM-10` — the v0.1 list (approved by the founder 2026-11-17)

`20` scopes v0.1 to **20 achievements with generic badge art**; this is that list. Only features that exist
in v0.1 earn one — no social, exam, league or tournament achievements until those ship. Every title needs
a native-speaker read at content QA (I6) before launch.

Pearls: tier 1 = 10, tier 2 = 25, tier 3 = 50. **0** where a `PEARLS` reward (`07 §9.2`) already pays for
the same event, so nothing is paid twice. `criteria` is `06`'s `{metric, threshold, window?}`; the metric
names are fixed when `T-039` is built.

| # | slug | category | tier | pearls | en | bn | unlocks when |
|---|---|---|---|---|---|---|---|
| 1 | `first-catch` | learning | 1 | 10 | First Catch | প্রথম ধরা | first lesson completed |
| 2 | `net-full` | learning | 1 | 10 | Net Full | জাল ভরা | 10 lessons completed |
| 3 | `river-runner` | learning | 2 | 25 | River Runner | নদীর মাঝি | 50 lessons completed |
| 4 | `words-100` | learning | 1 | 10 | 100 Words | ১০০ শব্দ | 100 words introduced |
| 5 | `words-500` | learning | 2 | 25 | 500 Words | ৫০০ শব্দ | 500 words introduced |
| 6 | `words-1000` | learning | 3 | 50 | 1,000 Words | ১,০০০ শব্দ | 1,000 words introduced |
| 7 | `flawless` | learning | 1 | 10 | Flawless | নিখুঁত | one perfect lesson (0 mistakes) |
| 8 | `sharp-eye` | learning | 2 | 25 | Sharp Eye | তীক্ষ্ণ চোখ | 10 perfect lessons |
| 9 | `unit-complete` | learning | 1 | 10 | Unit Complete | ইউনিট শেষ | first unit completed |
| 10 | `memory-keeper` | learning | 2 | 25 | Memory Keeper | স্মৃতির রক্ষক | 500 SRS reviews |
| 11 | `streak-7` | streak | 1 | 0 | One Week | এক সপ্তাহ | 7-day streak (`PEARLS.streakMilestone` pays) |
| 12 | `streak-30` | streak | 2 | 0 | One Month | এক মাস | 30-day streak (same) |
| 13 | `streak-100` | streak | 3 | 0 | Hundred Days | একশো দিন | 100-day streak (same) |
| 14 | `goal-getter` | streak | 1 | 10 | Goal Getter | লক্ষ্য পূরণ | daily goal met on 7 days (any 7) |
| 15 | `first-sprout` | forest | 1 | 10 | First Sprout | প্রথম অঙ্কুর | first word enters a tree's journal |
| 16 | `growing-tall` | forest | 2 | 0 | Growing Tall | বেড়ে ওঠা | a tree reaches stage 3 of 0–5 (`stageThresholds[3]`; `PEARLS.treeStageUp` pays) |
| 17 | `first-tree` | forest | 3 | 0 | First Tree | প্রথম গাছ | a tree completed (`PEARLS.treeCompleted` pays) |
| 18 | `second-chance` | exploration | 1 | 10 | Second Chance | দ্বিতীয় সুযোগ | 10 items exit the Mistake Ledger |
| 19 | `bookworm` | exploration | 1 | 10 | Bookworm | বইপোকা | 5 reading passages finished |
| 20 | `grammar-explorer` | exploration | 2 | 25 | Grammar Explorer | ব্যাকরণ অভিযাত্রী | 10 grammar topics practised |

---

## 7. ⭐ The Underwater Forest (signature feature)

The long-horizon retention mechanic. Everything else operates on a daily/weekly rhythm; this operates on a
30–120 day rhythm and gives a returning learner something that *visibly accumulated while they were gone*.

### 7.1 The fiction

Beneath the Padma, a hilsha named **Ilu** plants a seed in the riverbed. Learning is water and light. The seed
becomes a **Hijol** tree — a real tree that grows in Bangladesh's haors and floodplains, standing in water.
Grow one tree to full and you plant the next. Enough trees and you have a **forest** — and in that forest,
every tree remembers the words you learned while it grew.

> *"তোমার গাছ তোমার শেখা মনে রাখে।"* — Your tree remembers what you learned.

### 7.2 Tree species, tied to band

| Tree | Bangla | Real species | Unlocked by | Visual identity |
|---|---|---|---|---|
| 1 | **হিজল** (Hijol) | *Barringtonia acutangula* — grows in BD haors, flowers in red tassels | Account creation (Beginner) | Soft green, red pendant flowers, small fish shoals |
| 2 | **করচ** (Koroch) | *Pongamia pinnata* — wetland tree, dense canopy | Beginner tree matured **or** promotion to Medium | Deeper green, broad canopy, silver bubbles |
| 3 | **সুন্দরী** (Sundari) | *Heritiera fomes* — the Sundarbans mangrove the forest is named after | Koroch matured **or** promotion to Advanced | Tall, stilted roots, bioluminescent accents, prestige |
| 4 | **বট** (Bot / banyan) — *legendary* | *Ficus benghalensis* | All three matured + Advanced Assessment passed | Enormous, aerial roots, golden light shafts. One per account, ever. |

**Species rule:** the learner actively grows **one tree at a time**, always the species matching their
current band. Finished trees stay in the forest, browsable forever. After all species are matured, further
trees are **variants** (seasonal colourways: Monsoon, Winter Fog, Boishakh Bloom) and the forest grows
horizontally.

### 7.3 Growth currency: GP (Growth Points / বৃদ্ধি পয়েন্ট)

GP is **separate from XP** on purpose. XP measures volume (and drives leagues, which are competitive and
short-cycle). GP measures *learning quality and consistency* and drives the tree, which is personal and
long-cycle. A learner who grinds easy lessons gets XP; a learner who actually learns gets GP.

```
Daily GP =
      lessons_completed            ×  8
    + perfect_lessons              ×  4   (bonus on top)
    + srs_reviews_completed        ×  1   (capped at 30 reviews/day → max 30)
    + words_reaching_mature        × 12   ← the heaviest weight: real retention
    + speaking_attempts_scored_70plus × 3 (capped at 5/day)
    + writing_submissions_scored   ×  6   (capped at 2/day)
    + daily_goal_met               ×  6   (once)
    + all_daily_quests_complete    ×  5   (once)
    + streak_active_today          ×  4   (once)
    + milestone_exam_passed        × 60   (once per exam, ever)
    + unit_checkpoint_passed       × 15   (once per unit, ever)

DAILY CAP = 110 GP        ← anti-grind; a very strong day hits the cap
SOFT FLOOR = 0            ← GP is never negative, never removed (invariant I4)
```

**Why `words_reaching_mature` is weighted highest:** it is the only term that cannot be gamed by volume. A
word reaches `mature` only by surviving a ≥ 21-day interval. It is the cleanest proxy for durable learning
we have, and tying the tree to it means **the tree is an honest signal** — which is precisely what makes it
worth flexing.

### 7.4 Tree stages and thresholds

| Stage | Bangla | Cumulative GP on this tree | Visual | Typical calendar at 60 GP/day |
|---|---|---|---|---|
| 0 Seed | বীজ | 0–59 | A seed in the silt, faint glow | day 1 |
| 1 Sprout | অঙ্কুর | 60–199 | Single stalk, two leaves | days 1–3 |
| 2 Sapling | চারা | 200–599 | Thin trunk, small canopy, 1 fish visitor | days 4–10 |
| 3 Young | কিশোর | 600–1,399 | Real trunk, branches, 3 fish, first flowers | days 10–23 |
| 4 Mature | পূর্ণ | 1,400–2,599 | Full canopy, shoal of fish, light shafts | days 24–43 |
| 5 Ancient | প্রাচীন | 2,600+ | Maximum size, particle bloom, species signature effect | ~day 44 |

Reaching **Ancient** completes the tree: a celebration, an achievement badge, the Word Journal is sealed, and
the next seed is offered. Average tree ≈ **6–7 weeks** of consistent study — deliberately long enough to be
meaningful, short enough to be reachable.

**Within-stage growth is continuous**, not stepped: the rendered tree scale interpolates across the stage
range, so *every day visibly changes the tree*. This is the whole point — a daily visible delta on a
long-horizon object.

```ts
// packages/learning-engine/src/forest.ts
const STAGE_THRESHOLDS = [0, 60, 200, 600, 1400, 2600] as const;

export function treeVisual(gp: number) {
  const stage = STAGE_THRESHOLDS.filter(t => gp >= t).length - 1;
  const lo = STAGE_THRESHOLDS[stage];
  const hi = STAGE_THRESHOLDS[stage + 1] ?? lo + 1400;
  const within = Math.min(1, (gp - lo) / (hi - lo));   // 0..1 inside the stage
  return {
    stage,                                    // 0..5
    within,                                   // drives scale/leaf-count lerp
    scale: 0.22 + stage * 0.15 + within * 0.14,
    leafCount: Math.round(6 + stage * 22 + within * 20),
    fishCount: Math.min(9, Math.floor(stage * 1.6 + within * 2)),
  };
}
```

### 7.5 The Word Journal (what makes the forest more than decoration) ⭐

Each tree owns a **sealed record of the words that reached `mature` state during that tree's growth window**.

| Property | Spec |
|---|---|
| Membership rule | A word joins tree *T*'s journal at the moment its SRS card first transitions to `mature`, if *T* was the active tree then. One word, one tree, forever. |
| Immutability | Once a tree completes, its journal is sealed. Words are never removed (invariant I4), even if the learner later forgets them (forgetting is tracked separately in the SRS). |
| Browsing | Tap a tree in the forest → journal opens. Words shown as leaves/fruit on the tree; tap a leaf → the word card (gloss, example, mnemonic, audio, "when you learned it"). |
| Filtering | By part of speech, topic pack, band, and "words I've since forgotten" (card back in `relearning`) — which doubles as a recovery queue. |
| Stats per tree | Words count, date range, days active, lessons done, mean accuracy, favourite topic, top mnemonic. |
| Narrative | Each completed tree gets a one-line auto-generated Bangla summary: *"এই গাছটা বেড়েছে ২২ মার্চ–৫ মে, ২১৪টা শব্দ নিয়ে — বেশিরভাগই 'অফিস ও কাজ' প্যাক থেকে।"* |

This is the feature the user described as *"navigate those forest trees to see which vocabulary words they
learned during that tree growing"* — and it is the thing that makes the forest emotionally load-bearing.
A tree is a **memory of a period of your life spent learning**.

### 7.6 Wilt, not death (invariant I4)

| Days inactive | Effect | Recovery |
|---|---|---|
| 0 | Vigour 100%. Leaves bright, fish active, gentle sway | — |
| 1 | Vigour 95%. Sparkle dims slightly. **No GP lost.** | instant on return |
| 2–3 | Vigour 80%. Leaves desaturate ~15%, fish drift away, sway slows | +10 pp per active day |
| 4–7 | Vigour 60%. Visible droop, fish gone, water slightly murky | +10 pp per active day |
| 8–14 | Vigour 45% | +10 pp per active day |
| 15+ | **Vigour floors at 40%.** Never lower. Tree never dies, never shrinks, never loses GP or journal words. | +10 pp per active day |

A returning learner sees: *"তোমার গাছ তোমার জন্য অপেক্ষা করছিল।"* (Your tree was waiting for you.) and
one lesson restores visible life. **Streak freeze and Super vacation mode suspend wilt entirely.**

Rationale: loss-aversion mechanics (tree dies, progress resets) reliably produce uninstalls rather than
returns, especially in markets where a 4-day data outage is normal. Wilt creates *mild* tension with a
*costless* recovery — the correct shape.

### 7.7 Forest map & navigation

| Element | Spec |
|---|---|
| Layout | **The forest fills the বন tab, and every tree fits on screen** (founder direction 2026-11-26, `24 §5` P82). Trees stand in up to three rows; the growing tree is front and centre under a shaft of light, the newest finished trees beside it, older ones further back and smaller. Static far-silt / mid-rock / near-plant layers behind them. |
| Navigation | **Swim** (founder 2026-12-03, `24 §5` P94): it opens on the whole forest. Drag to move: sideways the riverbed never ends, up and down stop at the surface and the bed; a flick glides on and slows (not with reduced motion). Pinch to go up to 3× closer, around the fingers; never further out than the whole forest. Double-tap glides back to the whole forest. The riverbed's far silt, mid rocks and near plants move at different speeds (parallax); light rays and bubbles stay fixed to the screen. The trees themselves stand still. |
| Rendering | React Native Skia for the mobile forest (one canvas, declarative, 60 fps budget). Web uses the same scene description rendered to Canvas2D/WebGL via a shared `forest-scene` package. |
| Perf budget | ≤ 350 draw calls, ≤ 60 particles in `lite` mode (vs 220 full), tree meshes are pre-baked sprite atlases per stage not procedural geometry. See `04 §7`. |
| Interactions | Tap tree → a sheet with what it learned: species, stage, dates, its newest words, and "see all words" → the full Journal. Tap fish → a random learned word pops up (delightful, cheap). Tap the seed → "plant next tree" when available. |
| Ambience | Slow and soothing, around the trees, never on them: light rays from the surface that breathe (~10 s), a few slow rising bubbles. Off with reduced motion; lite keeps the bubbles only. Optional soft water loop (off by default; respects silent mode). Subtle caustics shader, **disabled in lite mode**. |
| Empty state | A single seed with the mascot: *"আজ পড়া শুরু করলেই বীজ ফুটবে।"* |

### 7.8 Forest score & social flex

```
Forest Score = Σ over completed trees ( stageWeight × speciesWeight )
             + activeTreeGP / 100
             + maturedWordCount / 10

stageWeight   = [0, 1, 3, 8, 18, 30][stage]
speciesWeight = { hijol: 1.0, koroch: 1.4, sundari: 1.9, bot: 3.0 }
```

| Rule | Why |
|---|---|
| Forest Score appears on the profile and as an optional leaderboard sort | The flex the user asked for |
| **Trees cannot be bought, skipped, or accelerated with money** | The signal must stay honest (`PLAN.md` D11) |
| Purchasable cosmetics only: pots, coral, fish species, lanterns, seasonal colourways | Monetises the pride without corrupting the signal |
| Journals are **private by default**; the learner may share a tree's stats card | Privacy (invariant I10) |
| Friends see: forest score, tree count, species, stages — not journal contents unless shared | |
| Share card renders the actual forest silhouette | Unique per user → genuinely shareable |

### 7.9 Forest data model

See `06 §8` for DDL. Core shape:

```
user_forests      (user_id, forest_score, tree_count, created_at)
trees             (id, user_id, species, ordinal, gp, stage, vigour,
                   started_at, completed_at, sealed, cosmetics jsonb)
tree_word_journal (tree_id, word_id, sense_id, matured_at)   -- append only
gp_events         (id, user_id, tree_id, source, amount, day, created_at,
                   idempotency_key)                           -- append only, audit trail
```

`gp_events` being an append-only ledger means the tree's GP is always re-derivable, which matters for
dispute handling and for recomputation if the formula is ever retuned.

---

## 8. ⭐ Tournaments — Nouka Baich (নৌকা বাইচ)

Friend-group competitions with a real learning payload. The second signature feature, and the strongest
organic-acquisition surface in the product: a tournament is an invitation, and an invitation is a download.

> **The name:** নৌকা বাইচ is the traditional Bangladeshi boat race held on the rivers during monsoon —
> the country's iconic competitive event. Each player is a নৌকা (boat); the leaderboard is boats advancing
> across the water. It sits visually *on the surface* while the Forest grows *below* it, which gives the
> brand a coherent vertical world.

### 8.1 Why this shape (the design argument)

Three ways to build a multiplayer quiz, and why we picked the third:

| Model | How it works | Why not |
|---|---|---|
| **Lockstep real-time** (Kahoot-style) | Everyone sees the same question at the same instant; server advances the whole room | Requires held-open connections and tight latency. On Bangladeshi mobile networks one player's 4-second stall freezes the room, and a dropped connection means elimination. This is the model `PLAN.md §5` deferred to v2 — correctly. |
| **Pure async** (play anytime in 48 h) | Everyone plays alone, results compared later | This is just the existing Duel with more people. No tension, no event, no reason to tell your friends. |
| **⭐ Lobby-synced, locally-paced race** | Players gather in a lobby → host starts → synchronised countdown → **everyone races the same item set at their own pace** → live standings → podium | Gives the *feeling* of a live race with the *robustness* of async. Nobody waits on anybody, so one player's bad connection costs only that player. Reuses the offline outbox and idempotency machinery already specified in `05 §8`. |

**The consequence that makes it cheap:** because each player is on a *different item* at any given moment,
nobody is blocked on anyone else, so a **2-second-stale leaderboard is imperceptible**. That removes the
need for real-time transport entirely — see `PLAN.md` D13 and `05 §15`.

**It also absorbs an existing feature.** A Duel (`SO-4` in the previous plan) is now simply a 2-player
Open Window tournament, shipped as a preset. One engine instead of two.

### 8.2 Modes, formats and topics

| Mode | Bangla | Shape | Players | Use |
|---|---|---|---|---|
| **Live Race** ⭐ *default* | লাইভ বাইচ | Lobby → countdown → simultaneous race → podium | **2–10** | Friends together, same evening. The main event. |
| **Open Window** | খোলা বাইচ | Host sets a 6 / 12 / 24 h window; players play whenever; standings fill in | **2–30** | Diaspora and split families — a brother in Malaysia and a sister in Rajshahi cannot be online together (`01 P4`). Also the 1v1 Duel preset. |

| Format | Options | Default |
|---|---|---|
| **Fixed items** ⭐ *default* | 10 / **15** / 20 / 30 items | **15 items ≈ 2.5–3.5 min** |
| **Timed** | 2 / 3 / 5 minutes, answer as many as you can from a long queue | — |

**Per-item time budget** applies in both formats: 12 s for tap/recognition types, 20 s for typed types,
30 s for `dictation`. Timer expiry = marked wrong, elapsed recorded as the full budget. Without this, a
player could stall indefinitely and the time tie-break would be meaningless.

#### 8.2.1 Topic — what the race is *about* ⭐

The host picks a topic. Every topic is a **filter over the existing curriculum graph**, so none of them
needs new content — which is the whole reason the feature is affordable (`PLAN.md §4`).

| Topic | Bangla | Draws from | Item types | Notes |
|---|---|---|---|---|
| **Mixed** ⭐ *default* | মিশ্র | everything eligible | all race-safe | Most forgiving and the most review-like. Best default. |
| **Vocabulary** | শব্দভাণ্ডার | `word_senses` + examples + collocations | `mcq_text`, `mcq_image`, `match_pairs`, `type_translate_en`, `mnemonic_recall` | The most-requested topic; also the easiest to draw fairly |
| **Grammar** | ব্যাকরণ | `skills` (the 62 topics), weighted by `l1_priority` | `fill_blank`, `word_form`, `tap_build`, `sentence_transform`, `error_correct` | Articles, he/she, do-support — the BD pain points |
| **Spot the mistake** ⭐ | ভুল ধরো | **`l1_error_patterns`** — the ~250-entry BD-English error corpus (`13 §5`) | `error_correct`, `mcq_text` | **The most distinctive topic in the product.** "I am agree" vs "I agree". Short, punchy, instantly recognisable, and funny in a group. Strong candidate for the second default once we see the data. |
| **Listening** | শোনা | `listening_tracks` (short clips only) + word audio | `mcq_audio`, `dictation` | ⚠️ Warn the host: everyone needs audio. Offer a headphones nudge in the lobby. |
| **Spelling & forms** | বানান ও রূপ | `words.word_family`, typed items | `word_form`, `fill_blank`, `dictation` | Typing-heavy, so budgets are 20–30 s |
| **Word pairs** | শব্দজোড় | `collocations`, top-150 phrasal verbs | `collocation_pick`, `fill_blank` | |
| **BD life** | দেশি প্যাক | the 18 BD-context packs (`13 §3`) | all race-safe | Bazaar, CNG, bank, interview, Eid… culturally ours |
| **IELTS words** | আইইএলটিএস শব্দ | NAWL/academic set | `mcq_text`, `collocation_pick`, `fill_blank` | Offered only when the median band is Medium+ |
| **A specific pack or unit** | নির্দিষ্ট প্যাক | one `word_pack` or one `unit` | all race-safe | For study groups: "race on Unit 4" or "race on the Bank pack". Also the hook for the future classroom persona (`01 P5`). |

**Not offered as topics, and why:** Speaking and Writing. Both need asynchronous scoring, so they cannot
settle a live race, and long-form Reading blows the per-item budget (`07 §12.1.1`). An async-scored
*speaking* race is a genuinely interesting v2 idea — it just isn't this feature.

**Pool-health check at creation.** A narrow topic plus a narrow band plus the 48-hour exposure exclusion can
starve the draw. The create screen calls the pool-health endpoint and, if the chosen topic cannot yield
`itemCount × 3` eligible items for this group, it says so plainly and offers Mixed. The fallback ladder is
in `07 §12.1.2` — and it **never** relaxes the exposure exclusion, because that is the anti-cheat guarantee.

### 8.3 Feature list

| ID | Feature | Pri | Acceptance criteria |
|---|---|---|---|
| `TN-1` | **Create a tournament** | P0 | Host picks mode, format, item count/duration, **topic** (`§8.2.1`) and optional handicap. ≤ 4 taps from the Social tab with all defaults accepted (Mixed · Live Race · 15 items). Consumes a host slot only when the tournament actually **starts**, never at creation (`TN-18`). |
| `TN-2` | **Join by code** | P0 | 6-character human-friendly code (Crockford base32, no ambiguous characters, profanity-filtered). Enter code → preview (host, mode, format, who's in) → join. Codes expire with the lobby. |
| `TN-3` | **Join by link / share sheet** | P0 | `boroeilish.com/b/{code}` deep-links into the lobby; if the app isn't installed it lands on an OG preview page with install buttons. **This is the acquisition loop** — the page must be fast and CDN-cached (`05 §9.1`). |
| `TN-4` | **Direct invite** | P0 | Invite from the follow list; sends a push + an in-app invite card. Invitees who are not followers can be invited by code/link only (anti-spam). Max 30 invites per tournament, rate-limited per host per day. |
| `TN-5` | **Lobby** | P0 | Live roster (polled, `05 §15`), each player shown as a boat with their Ilu avatar and band. Host sees Start (enabled at ≥ 2 players) and Kick. Mixed-level warning if band spread ≥ 2 (`TN-9`). Lobby auto-expires after **15 min** idle. |
| `TN-6` | **Countdown & fair reveal** | P0 | At T−10 s the encrypted item payload is delivered to every client; the decryption key is released at T−0. So the bytes arrive before the start (a network blip at T−0 cannot ruin the match) but nobody can read items early. Key is a few bytes, so it lands even on a bad connection. |
| `TN-7` | **The race** | P0 | Identical item set, same order, per-item timer, no hearts, no hints, no explanations. A connection drop does **not** eject you: answers queue in the outbox and sync on reconnect (`05 §8.2`). Rejoining mid-match resumes at the next unanswered item. |
| `TN-8` | **Live standings** | P0 | Boats advance across the water, ordered by live score; updates ≤ 2 s stale. Shows your position and the gap to the boat ahead. **Cosmetic only** — the authoritative result is computed server-side at settle (`07 §12`). |
| `TN-9` | **Handicap mode** (optional, host toggle, default off) | P1 | Lower-banded players get **+25% per-item time budget**. Items stay identical for everyone, so scores remain comparable — we level the clock, not the content. Score multipliers were rejected: they feel patronising and corrupt the number. |
| `TN-10` | **Settlement & podium** | P0 | Server computes final ranks by the chain in `07 §12.3`. Podium screen: top 3 boats, your rank, score, accuracy, avg time. ≤ 3 s, skippable. |
| `TN-11` | **⭐ Post-match learning report** | P0 | Per player: rank, score, accuracy, avg time · **every item you got wrong** with the correct answer and the Bangla explanation · a **group line** per item ("৮ জনের মধ্যে ৬ জন এই শব্দটা ভুল করেছে") · your weakest skill this match · **one primary CTA: "এই ৭টা শব্দ অনুশীলন করো"** which opens a practice session built from your missed items. That CTA is the whole pedagogical payoff — it must be the most prominent element on the screen. |
| `TN-12` | **⭐ Return Race (ফিরতি বাইচ)** | P0 | One-tap rematch built from the items **the group collectively missed**. Spaced repetition disguised as a grudge match. **Does not consume a host slot** — we never paywall the learning half of the feature. |
| `TN-13` | **SRS integration** | P0 | Every tournament answer writes to the one memory engine (invariant I3) with speed-adjusted rating derivation, and every miss enters the Mistake Ledger. Full rules in `07 §12.5`. |
| `TN-14` | **History & head-to-head** | P1 | Past tournaments with results. Per-friend record ("তোমার বিরুদ্ধে ৪–২"). Drives rematches. |
| `TN-15` | **Share card** | P0 | Boat-race finish card with the real finishing order and scores, Facebook-first sizes (`04 §9`). Winner gets a distinct card; everyone can share. |
| `TN-16` | **Spectate** | P2 | Players who joined but did not start can watch the standings. Low value, cheap to add later. |
| `TN-17` | **Rewards** | P0 | Pearls: winner 25 · 2nd 15 · 3rd 10 · finishing 5 · hosting +5. XP per correct item as normal, **but tournament XP does not count toward league XP** (`07 §9.5`) — otherwise tournaments become a league exploit. GP accrues normally, capped (`07 §13.1`). |
| `TN-18` | **Host quota & ad-funded hosting** | P0 | **Joining is always free and unlimited — never gated, never ad-gated.** Only *hosting* is metered. Free tier: **3 ad-free hosts per rolling 7 days**, then **unlimited further hosting funded by a rewarded ad** (opt-in, one ad per extra race, capped at **+3 per week** to prevent farming). Super: unlimited, no ads. Quota consumes at start, refunds if the race voids with < 2 finishers. See `08 §2.1` and `08 §3.4`. |
| `TN-21` | **Topic picker** ⭐ | P0 | Ten topics per `§8.2.1`, defaulting to Mixed. Shows a pool-health warning before the host commits. Topic is displayed in the lobby so joiners know what they are racing. |
| `TN-22` | **Pack / unit race** | P1 | Host can scope a race to one `word_pack` or one `unit`. The study-group feature. |
| `TN-23` | **Ads in tournaments** | P0 | Exactly two placements for free users: (a) the **opt-in rewarded ad** that funds hosting beyond the free allowance, and (b) **one interstitial after the learner leaves the report screen**, counting toward the existing 6/day cap. **No ad anywhere in the join path, the lobby, the countdown, the race, the podium, or before the report.** Super sees none. Full reasoning in `08 §3.4`. |
| `TN-19` | **Integrity** | P0 | Items revealed only at T−0 · monotonic-clock elapsed with server cross-check · per-item and total elapsed capped · items answered in the last 48 h excluded from the draw · same-device multi-account tournaments earn no rewards and are flagged. Full spec `07 §12.6`. |
| `TN-20` | **Minor safety** | P0 | Under-18 accounts can host and join tournaments with **followers only** — no public code join, no random matchmaking. Consistent with `SO-10`. |

### 8.4 The flow

```
HOST                                    INVITEES
  │                                        │
  ├─ Create: Live Race · 15 items          │
  │  (no quota consumed yet)               │
  ├─ Gets code  B4K7QM  + link ────────────┤  Facebook / Messenger / WhatsApp / in-app
  │                                        ├─ Tap link → lobby (or OG page → install)
  ├──────────────── LOBBY (polled, 5 s) ───┤  boats gather, bands shown
  │  ≥2 players → Start enabled            │
  ├─ Start  ──► quota consumed ────────────┤
  │                                        │
  │     T−10 s  encrypted items delivered to every client
  │     T−0     key released · "৩…২…১… বাইচ শুরু!"
  │                                        │
  ├════════════ THE RACE (own pace) ═══════┤  identical items, per-item timer,
  │   live standings ≤2 s stale            │  offline-tolerant
  │                                        │
  ├──────────── SETTLE (server) ───────────┤  rank chain 07 §12.3
  ├─ Podium ───────────────────────────────┤
  ├─ ⭐ Report: what you missed,            │
  │   what the GROUP missed,               │
  │   "এই ৭টা শব্দ অনুশীলন করো"  ──────────┼──► practice session (SRS)
  ├─ ফিরতি বাইচ (free, group's misses) ────┤
  └─ Share boat-race card                  │
```

### 8.5 What this is deliberately **not**

| Not | Why |
|---|---|
| Lockstep real-time | `§8.1`. One player's network stall must never freeze the room. |
| Public global matchmaking | Moderation surface, and the whole value is playing *your friends*. Open Window with a public code is as far as v1 goes. |
| Elimination brackets | Multi-round brackets need everyone available across days. High drop-off, large build. A single race is the unit; `TN-14` head-to-head gives the rivalry. Reconsider in v2 if `TN-14` shows demand. |
| Wagering pearls | Turns a learning feature into gambling, and `GM-16` already caps variance deliberately. |
| Paywalled participation | Joining is always free (`TN-18`). Metering joins would kill the acquisition loop that justifies the feature. |
| **Ad-gated entry** | A mandatory ad before joining would stagger entry into a synchronised lobby, lock out anyone whose ad fails to fill, and make a brand-new invitee's first-ever interaction an advertisement. It is also the "rewarded-ad coercion" the plan already forbids (`08 §3.3`). Ads sit *around* the race, never in its entry path (`08 §3.4`). |
| Score multipliers for weaker players | Corrupts the one number everyone looks at. Handicap the clock instead (`TN-9`). |

### 8.6 Team mode (v1.5, designed now so the schema fits)

নৌকা বাইচ is really a *team* sport — real boats carry a crew. In v1.5, a tournament may have 2–4 **crews**
of 2–5 players; crew score = sum of member scores, and a crew needs ≥ 60% of its members to finish for the
result to stand. Classroom and family use follows naturally (`01 P5`). The schema carries a nullable
`crew_id` on participants from day one (`06 §8.3`) so this is additive.

---

## 9. Social

| ID | Feature | Pri | Acceptance criteria |
|---|---|---|---|
| `SO-1` | **Follow / followers** | P0 | Asymmetric follow (not mutual-friend). Follow by username, phone-contact match (opt-in), or share link. Blocking + reporting. |
| `SO-2` | **Friends leaderboard** | P0 | All-time XP, this week's XP, streak, forest score — switchable sort. |
| `SO-3` | **Riverside Leagues** | P0 | Per `GM-11`. |
| `SO-4` | **Duels — now a tournament preset** | P1 | **Superseded by §8.** A duel is a 2-player Open Window tournament with a 10-item fixed format, shipped as a one-tap "১v১ চ্যালেঞ্জ" preset. One engine, not two — see `§8.1`. Random-opponent matching stays out of v1 (moderation surface); friend-only. |
| `SO-5` | **Study Buddy (শিক্ষা সঙ্গী)** ⭐ | P1 | Opt-in weekly pairing with a learner at a similar level and timezone. Shared weekly goal; **both** get a bonus only if **both** hit it. Chat is limited to a fixed set of ~20 encouragement stickers (no free text → no moderation cost, no abuse surface). Culturally natural accountability in BD, and a strong retention lever. |
| `SO-6` | **Achievement sharing** | P0 | Per `SO-9`. |
| `SO-7` | Family / group plan | P1 | One payer, up to 5 members (`08 §2.4`). Members see each other's streaks. |
| `SO-8` | Referral | P1 | Invite link → both get 7 days of Super when the invitee completes 5 lessons (not on install — prevents fraud). |
| `SO-9` | **Fun photo cards** ⭐ | P0 | See §10 below. |
| `SO-10` | Under-18 safety | P0 | Accounts flagged under-18: no random-opponent duels, no contact matching, no profile photo, display name only, no follower requests from unknown adults. |

---

## 10. Sharing & virality

### 10.1 Share card generator

Server-rendered images (crisp, consistent, no client font problems), via `satori` + `resvg` in a worker.

| Card type | Trigger | Sizes |
|---|---|---|
| **Streak milestone** | 7/30/100/365 days | 1080×1080, 1080×1920 (story), 1200×630 (OG) |
| **Forest card** ⭐ | Tree completion, or on demand | 1080×1350 (FB feed — the BD-dominant surface), 1080×1920 |
| **Race-result card** ⭐ | Tournament settled — offered to **every** finisher, not just the winner | 1080×1350 (FB feed), 1080×1920 (story), 1200×630 (OG, carries the join code) |
| **Level up / band promotion** | Promotion | 1080×1080, 1200×630 |
| **Certificate card** | Certificate issued | 1200×630 + the full certificate PNG/PDF |
| **Weekly report card** | Weekly report email/push | 1080×1350 |
| **Word of the day** | Daily | 1080×1080 |
| **League win** | Promotion to a new river tier | 1080×1080 |
| **IELTS band estimate** | Mock completed | 1080×1350 |

**Card design rules** (details in `04 §9`): the learner's chosen hilsha avatar, their real numbers, the
mascot, a Bangla headline, an English subline, the wordmark, and a short link. No empty bragging — every card
carries a *fact* ("২১৪টা শব্দ", "৬৭ দিন"). Facebook-first aspect ratios because Facebook is where 64M
Bangladeshis are.

### 10.2 Platform targets

| Platform | Method |
|---|---|
| Facebook feed / story | Native share sheet with image + text + link; FB app handles it |
| Messenger | Share sheet (huge in BD) |
| WhatsApp / Imo | Share sheet |
| TikTok / Reels | "Save to gallery" + a pre-rendered 9:16 card; v1.5: a 6-second animated MP4 of the tree growing ⭐ |
| X / LinkedIn | OG-tagged link + image (LinkedIn matters for the certificate) |
| Copy link | Always available |

### 10.3 Open Graph

Every shareable has a public, no-auth OG page (`/s/{shortcode}`) with image, title, description, and a
single CTA. This is the viral loop's landing surface — it must be fast (static-generated, CDN-cached) and
must deep-link into the app if installed.

---

## 11. Notifications & lifecycle messaging

Push + email, with a shared decisioning layer. Full copy matrix and timing in `05 §12`.

| ID | Feature | Pri | Acceptance criteria |
|---|---|---|---|
| `NT-1` | **Daily practice reminder** | P0 | At the learner's chosen time, adjusted by send-time optimisation (`07 §10`) after 14 days of data. Copy rotates from a pool of ≥ 25 Bangla variants. Never more than 1 per day. |
| `NT-2` | **Streak at risk** | P0 | Sent at 20:30 local if the goal isn't met and a streak ≥ 3 exists. Max 1. Never shaming — "৫ মিনিট পেলে স্ট্রিক বাঁচে" not "You're about to lose everything". |
| `NT-3` | **Streak saved / freeze used** | P0 | Informational, next morning. |
| `NT-4` | **Reviews due** | P0 | When ≥ 20 cards are due and the learner hasn't reviewed in 2 days. Max 2/week. |
| `NT-5` | **Tree state** ⭐ | P0 | "তোমার হিজল গাছ 'চারা' হয়ে গেছে!" on stage-up. On wilt: gentle, once per wilt tier, never repeated. |
| `NT-6` | **League** | P1 | Promotion zone entry/exit, 2 h before season end if in demotion zone, results. Max 3/week. |
| `NT-7` | **Social** | P1 | Someone followed you, your buddy hit their goal. Max 2/day. |
| `NT-7b` | **Tournament** ⭐ | P0 | Four templates only: *invited* (transactional-ish, not capped) · *starting in 2 minutes* · *your result + report ready* · *someone beat your score in an Open Window race*. The 2-minute warning is the one that makes Live Race work — without it, half the lobby misses the start. Max 3/day across all tournament templates, and **none** for a tournament the learner declined. |
| `NT-8` | **Weekly report** | P0 | Email + push, Sunday evening local. The single best retention email in the product — make it good. |
| `NT-9` | **Win-back series** | P0 | Day 3, 7, 14, 30 of inactivity. Each a *different* angle: tree waiting → words you'll forget → a specific new lesson → "start fresh, keep your forest". Then stop. |
| `NT-10` | **Billing** | P0 | Trial ending, payment failed, renewal, refund. Transactional, never suppressible. |
| `NT-11` | **Granular preferences** | P0 | Per-category toggles + quiet hours + a global "fewer notifications" mode. Honour them absolutely. |
| `NT-12` | Frequency cap | P0 | Hard cap: 2 pushes/day, 4 emails/week, excluding transactional. Enforced centrally in the notification service, not per-feature. |

---

## 12. Monetisation surfaces

See `08` for the economics. Features here:

| ID | Feature | Pri | Acceptance criteria |
|---|---|---|---|
| `MN-1` | **Boro Super subscription** | P0 | Monthly / quarterly / annual. Entitlements server-computed. See `08 §2`. |
| `MN-2` | **Paywall screens** | P0 | 3 variants A/B-tested: feature-grid, social-proof, and "you're 3 days from your certificate". Never interrupts a lesson mid-flow. |
| `MN-3` | **Free trial** | P0 | 7 days, payment method required for card/IAP, not required for bKash-first flow (we take the risk; conversion is better). One trial per account lifetime. |
| `MN-4` | **Ads: rewarded** | P0 | Heart refill, pearl bonus, extra Adda session, extra speaking attempt, **extra tournament host slot** (`TN-18`). Always opt-in, always with the reward stated before the ad, always server-verified (SSV) before granting. |
| `MN-5` | **Ads: interstitial** | P0 | Between sessions only. Never mid-lesson, never mid-exam, never during speaking, **never inside a tournament's entry path or before its report** (`TN-23`). Max 1 per 2 completed lessons, max 6/day, none in the first 3 days of a new account, none for Super. |
| `MN-6` | **Ads: native in-feed** | P1 | One slot in the Vocabulary pack browser and one on the post-session screen. |
| `MN-7` | **Shop (ইলিশ বাজার)** | P1 | Pearls → cosmetics (fish skins, tree pots, coral, lanterns, seasonal tree colourways, profile frames). Pearls purchasable with money; cosmetics never affect learning or Forest Score. |
| `MN-7b` | **Tournament host quota** ⭐ | P0 | Free: 3 started tournaments per rolling 7 days; Super: unlimited. Joining is always unlimited and free. Rewarded ad → +1 slot (max +2/week). Quota exhaustion is a top-3 conversion trigger (`08 §2.5`). |
| `MN-8` | **Family plan** | P1 | 5 seats, one payer. |
| `MN-9` | **Student discount** | P1 | Verified via student email or a .edu.bd domain / institution code. 40% off. |
| `MN-10` | **Gifting** | P2 | Buy Super for someone via a code. Common in BD family dynamics. |

---

## 13. Admin dashboard

Full spec in `09 §2`. Feature summary:

| ID | Area | Pri | Must do |
|---|---|---|---|
| `AD-1` | **Content CMS** | P0 | CRUD + versioning + draft/review/live states for units, lessons, exercises, words, senses, mnemonics, stories, passages, tracks, prompts, exam items. Bulk import (CSV/JSON). Preview-as-learner. |
| `AD-2` | **Review queue** | P0 | Everything AI-drafted or user-flagged lands here with an approve/edit/reject flow and a reviewer audit trail. |
| `AD-3` | **Audio manager** | P0 | Generate TTS per item, listen, re-generate with a different voice, upload human audio, bulk regenerate. |
| `AD-4` | **Learner admin** | P0 | Search, view progress, grant comp Super, reset a stuck state, issue a refund, handle a deletion request, view exam flags. |
| `AD-5` | **Analytics** | P0 | Funnels (install→activation→D7→paid), retention cohorts, per-lesson difficulty (error rate, abandon rate), per-item quality, revenue by rail. |
| `AD-6` | **Content quality dashboard** ⭐ | P0 | Items with error rate > 60% or < 10% (miscalibrated), mnemonics with > 10% "didn't help", exercises with high abandon-at-item rate, most-captured unknown words (→ content priority). |
| `AD-7` | **Moderation** | P1 | Reported users/profiles, exam-cheat flags, abuse of referral/promo. |
| `AD-8` | **Experiments** | P1 | Create/assign/read experiments and feature flags. |
| `AD-9` | **Notification composer** | P1 | Send a campaign to a segment, with preview, frequency-cap respect, and a dry-run count. |
| `AD-10` | **RBAC** | P0 | Roles: `owner`, `admin`, `content_editor`, `content_reviewer`, `support`, `analyst`, `readonly`. Every mutation audit-logged. |

---

## 14. Settings & controls

| Setting | Options | Default |
|---|---|---|
| App language | বাংলা / English | বাংলা |
| English variety for audio | en-GB / en-US | en-GB *(closer to BD education norms)* |
| Numerals | ০১২৩ / 0123 | 0123 |
| Daily goal | 5 / 10 / 20 / 30 min | 10 |
| Reminder time | picker + "smart" | smart |
| Notification categories | 8 toggles + quiet hours | all on except social |
| **Data saver** | Off / On / Wi-Fi only downloads | **On** |
| Audio quality | Low (24 kbps) / Standard (48) / High (96) | Standard; Low when data saver is on |
| **Lite mode** (reduced animation) | Auto / On / Off | **Auto** (see `04 §7.3`) |
| Sound effects | on/off | on |
| Haptics | on/off | on |
| Reduce motion | follows OS, overridable | OS |
| Font size | follows OS dynamic type | OS |
| Microphone | permission + "ask every time" | ask once |
| Privacy | profile visibility (public/friends/private), contact matching, leaderboard participation | friends / off / on |
| Account | change phone, email, password, delete, export | — |
| Vacation mode (Super) | pause streak & wilt up to 14 days/year | off |

---

## 15. Feature dependency graph (build order)

```
ON-5 auth ──► ON-6 merge ──► ON-1 first lesson ──► PA-2 lesson player
                                    │
                                    ├──► RV-1 SRS ──► RV-2 mistakes ──► RV-4 my words
                                    ├──► GM-1 XP ──► GM-2 streak ──► GM-5 goal ring
                                    │                      └──► GM-11 leagues
                                    ├──► GM-7 pearls ──► GM-6 hearts ──► MN-4 rewarded ads
                                    └──► GP ledger ──► 7.x FOREST ──► SO-9 share cards
SO-1 follows ──► TN-1..TN-10 TOURNAMENTS ──► TN-11 report ──► TN-12 return race
                      │                           └──► RV-2 mistake ledger (shared)
                      └──► TN-15 share card ──► acquisition loop (TN-3 OG page)
PA-1 unit map ──► PA-3 checkpoint ──► AS-2 milestone exam ──► AS-5 certificates
LB-1..11 labs ──► LB-7 pronunciation clinic (needs speech API)
                └► LB-10 writing lab (needs AI feedback)
AS-3 IELTS lab (needs labs + speech + writing feedback)
MN-1 subscription ──► MN-2 paywall ──► MN-3 trial
AD-1 CMS ──► everything content-dependent    ← BUILD THIS EARLY (see 10 §2)
```

**The one sequencing mistake to avoid:** building the learner app before the CMS. Content authoring is the
critical path (`PLAN.md §7`), so `AD-1` must be usable by a human editor by the end of Phase 1.

---

## 16. Open questions

| # | Question |
|---|---|
| FQ1 | Study Buddy (`SO-5`): is sticker-only chat enough, or will learners demand free text? Proposal: start sticker-only, measure demand, add moderated text in v2 only if demanded. |
| FQ2 | Should Forest Score be a league sort option at launch, or does that make leagues feel unwinnable for new users? Proposal: separate "Forest" leaderboard tab, not mixed into XP leagues. |
| FQ3 | Chests (`GM-16`): include at launch or is variable-ratio reward inappropriate for a learning product aimed partly at teenagers? Proposal: include, mild variance, public drop table, no purchasable chests. |
| FQ4 | Adda Mode cost per session at launch pricing — need a measured estimate before committing to 20/day for Super. |
| FQ5 | Animated MP4 tree-growth export for TikTok: v1.5 or v2? High virality potential, moderate build cost. |
| FQ9 | Which topic becomes the second default once data arrives? **Spot the mistake** is the bet — it is the most distinctive and the funniest in a group — but Vocabulary is the safer, more expected choice. Measure topic selection and repeat-rate per topic. |
| FQ10 | Should the rewarded-ad host grant be capped at +3/week at all? Uncapped would mean more races, more invites and more learning, at the cost of possible pearl farming (already blunted by `rewards_eligible` and the GP cap). Leaning: launch capped at +3, raise it if no farming appears. |
| FQ6 | Tournaments (`§8`): is **3 ad-free hosted races per 7 days** the right free allowance? Too low and the acquisition loop stalls; too high and there is no conversion pressure. Instrument `tournament.host_quota_blocked` from day one and tune. Proposal: launch at 3, review at 5,000 MAU. |
| FQ7 | Should Live Race allow more than 10 players? The lobby and standings UI degrade past ~10 on a phone, and the fair-draw gets harder with a wide band spread. Proposal: hold at 10, push larger groups to Open Window (30) and to crews in v1.5 (`§8.6`). |
| FQ8 | Elimination brackets (`§8.5`) — genuinely wanted, or a feature-request mirage? Wait for `TN-14` head-to-head data before building. |
| FQ11 | `NT-11`'s global **"fewer notifications" mode** is not specified: what it does (one push a day instead of two? only streak and tree? no reminder?) and where it is stored (`06` has no column for it). T-055a did **not** build it — `PATCH /v1/me/notifications` refuses unknown fields — rather than invent a behaviour (R1). Found 2026-12-04. ✅ **Decided 2026-12-05 by the founder** (Claude's recommendation): not in v0.1; the setting is hidden. |
| FQ12 | **Should a word the learner captures in My Words share the daily new-word allowance with lessons?** (`RV-4`, `07 §2.3`, P123, P146.) Today a captured word is served only within `maxNewCardsPerDay` (5 at the casual goal), counted over every card made that day — so after one lesson a word the learner just added waits until tomorrow, and Practise does not appear (the list now says why). Founder phone pass 2026-12-05 expected Practise. Options: (a) keep one shared allowance (`07 §2.3`: the throttle is what stops beginners being buried; the load is the same whoever chose the word); (b) captured words skip the allowance; (c) captures get a small allowance of their own. Recommendation: (a), because it needs no new rule; (c) if the founder wants Practise to appear the same day. Founder call — it changes how much a learner is asked to absorb in a day. |
| FQ14 | `AS-7`'s skill chart says nothing about a learner with little or no practice. Founder's phone pass 2026-12-05: six grey names around a point read as broken. Built conservatively (`24 §5` P160): a caption under the chart saying how it fills and what grey means, dashed spokes for skills not started, no shape until one is practised. Should a new learner see the chart at all, or a "practise to unlock" card instead until, say, two skills have observations? And should a skill's point move with practice volume rather than θ alone, so early practice is visible? `TODO(spec)` in `apps/mobile/src/report/view.ts`. |
