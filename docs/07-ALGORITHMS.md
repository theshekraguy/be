# 07 — Algorithms & Learning Engine

← back to [`PLAN.md`](../PLAN.md) · tables in [`06-DATABASE.md`](06-DATABASE.md)

Everything in this document lives in `packages/learning-engine` as **pure functions**: no I/O, no
`Date.now()` (inject a clock), no framework imports. Server and offline client run the *same* code, which
is how offline results reconcile (`05 §8.3`). Target: **≥ 95% test coverage, with property-based tests.**

---

## 1. Module map

```
packages/learning-engine/src/
├── srs/            fsrs.ts, schedule.ts, maturity.ts
├── ability/         irt.ts, placement.ts, theta.ts
├── selection/       itemSelector.ts, difficultyTarget.ts, interleave.ts
├── scoring/         answerCheck.ts, fuzzy.ts, banglaInput.ts, rubric.ts
├── speech/          phonemeMastery.ts, aggregate.ts
├── gamify/          xp.ts, streak.ts, hearts.ts, pearls.ts, quests.ts, league.ts
├── forest/          gp.ts, tree.ts, forestScore.ts, wilt.ts
├── tournament/      draw.ts, score.ts, rank.ts, srs.ts, quota.ts, integrity.ts
├── progression/     band.ts, pathway.ts, certificate.ts
├── integrity/       anticheat.ts
├── timing/          sendTime.ts, localDay.ts
└── clock.ts         Clock interface — the ONLY source of "now"
```

```ts
// clock.ts — inject this everywhere. Tests use a FixedClock.
export interface Clock { now(): Date; }
export const systemClock: Clock = { now: () => new Date() };
```

---

## 2. Spaced repetition: FSRS-5

### 2.1 Why FSRS

FSRS (Free Spaced Repetition Scheduler) models memory with two latent variables — **stability** `S` (days
until recall probability falls to the target) and **difficulty** `D` — fitted to real review logs. It
outperforms SM-2 on the retention-per-review trade-off and, unlike Duolingo's Half-Life Regression, it works
well from a cold start with published default weights and can be personalised later from a user's own log.

**Implementation: the `ts-fsrs` package** (`open-spaced-repetition/ts-fsrs`), wrapped in our own adapter so the
library is replaceable. ⚠️ **Verified 2026-11-04: `ts-fsrs` is at `6.0.0` (MIT).** The code below is written
against the FSRS-5 parameter shape; the library's major has moved since, and FSRS itself has newer algorithm
revisions. **Read the installed version's README and type definitions before writing the adapter** — the
`generatorParameters` keys and the `w` vector length are the parts most likely to have changed. The adapter
boundary (`scheduleCard`) is deliberately narrow so this is a one-file change.

```ts
// srs/fsrs.ts
import { fsrs, generatorParameters, Rating, State } from 'ts-fsrs';

export const RATINGS = { AGAIN: 1, HARD: 2, GOOD: 3, EASY: 4 } as const;

export interface SrsConfig {
  requestRetention: number;   // 0.90 default
  maximumInterval: number;    // 365
  weights?: number[];         // personalised FSRS-5 w vector, else library defaults
  enableFuzz: boolean;        // true — spreads due dates, prevents review pile-ups
}

export const DEFAULT_SRS: SrsConfig = {
  requestRetention: 0.90,
  maximumInterval: 365,
  enableFuzz: true,
};

export function scheduleCard(card: CardState, rating: 1|2|3|4, reviewedAt: Date, cfg = DEFAULT_SRS) {
  const f = fsrs(generatorParameters({
    request_retention: cfg.requestRetention,
    maximum_interval: cfg.maximumInterval,
    enable_fuzz: cfg.enableFuzz,
    w: cfg.weights,
  }));
  const result = f.next(toLibCard(card), reviewedAt, rating as Rating);
  return fromLibCard(result.card, result.log);
}
```

### 2.2 Mapping exercise outcomes to FSRS ratings

The learner never sees "Again / Hard / Good / Easy". We derive the rating from what actually happened —
this mapping is the most important product decision in the SRS layer.

```ts
// srs/schedule.ts
export function deriveRating(o: Outcome): 1|2|3|4 {
  if (!o.correct)                       return RATINGS.AGAIN;   // 1
  if (o.attemptNo > 1)                  return RATINGS.HARD;    // 2 — got it on retry
  if (o.usedHint || o.usedExplain)      return RATINGS.HARD;    // 2 — needed scaffolding
  if (o.elapsedMs > o.slowThresholdMs)  return RATINGS.HARD;    // 2 — slow recall
  if (o.elapsedMs < o.fastThresholdMs && o.productionType) return RATINGS.EASY; // 4
  return RATINGS.GOOD;                                          // 3
}

// Thresholds are PER EXERCISE, derived from the item's own response-time distribution
// (exercises.median_elapsed_ms, refreshed nightly). Never global constants —
// a typing exercise is legitimately slower than a tap.
export function thresholds(ex: ExerciseStats) {
  const m = ex.medianElapsedMs ?? defaultMedian(ex.type);
  return { fastThresholdMs: m * 0.55, slowThresholdMs: m * 2.2 };
}
```

**Rule:** `EASY` is only awarded on *production* item types (typing, speaking, writing) — getting a
3-option multiple choice right quickly is not evidence of strong memory, and treating it as such inflates
intervals and wrecks retention.

### 2.3 Card creation and direction

A word sense gets up to four cards, introduced progressively — not all at once:

| Direction | Introduced when | Exercise types |
|---|---|---|
| `recognition` (EN→meaning) | first encounter | `mcq_text`, `mcq_image`, `match_pairs` |
| `listening` (audio→meaning) | after `recognition` reaches `review` | `mcq_audio`, `dictation` |
| `production` (meaning→EN) | after `recognition` reaches `review` | `type_translate_en`, `fill_blank` |
| `speaking` | after `production` reaches `review`, and only for words in a speaking pack | `speak_repeat`, `speak_answer` |

Introducing all four at once quadruples the daily load and is the classic way Anki-style systems bury
beginners. **New-card throttle:** `maxNewCardsPerDay = clamp(round(dailyGoalXp / 5), 5, 25)` — a 10-minute
learner gets ~10 new cards/day, not 60.

### 2.4 Maturity (feeds GP and the Word Journal)

```ts
// srs/maturity.ts
export const MATURITY_INTERVAL_DAYS = 21;

/** A card matures the FIRST time it is scheduled ≥ 21 days out from a non-lapse review. */
export function checkMaturity(before: CardState, after: CardState): boolean {
  if (before.maturedAt) return false;                       // once only, ever
  if (after.state !== 'review') return false;
  return after.scheduledDays >= MATURITY_INTERVAL_DAYS;
}
```

When a card matures:
1. `srs_cards.matured_at = now`
2. emit a `word_matured` GP event (**12 GP** — the heaviest term in the GP formula)
3. insert a `tree_word_journal` row for the **currently active tree** (once per word per user, forever)
4. the word's L1 scaffolding is withdrawn (`02 §6.4`)

### 2.5 Personalised weights

Once a user has **≥ 400 reviews**, a weekly job runs the FSRS optimiser over their `srs_reviews` log and
stores the fitted `w` vector in `srs_parameters`. Guardrails:

- Reject the fit if the optimiser's log-loss is not at least 3% better than the defaults.
- Clamp every weight to ±40% of the default, to prevent a pathological fit from producing 5-year intervals.
- Re-run at most weekly; record `review_count_at_optimise` so we can audit drift.
- If a user's `requestRetention` is personalised (Super feature: "I want to remember harder"), clamp to
  `[0.85, 0.95]`.

### 2.6 Review-load management

| Problem | Mitigation |
|---|---|
| Due-card pile-up after a break | Cap a review session at `min(dueCount, 40)`, ordered by **most-overdue-relative-to-interval** first (`(now - due) / scheduledDays` descending). Never show "487 due" — show "আজকের ৩০টা" with a calm note. |
| Interval clustering | FSRS fuzz enabled. |
| Leeches (repeatedly lapsing cards) | After **8 lapses**, auto-suspend the card, surface it in the Mistake Ledger with an alternative teaching approach (different exercise type, mnemonic re-roll), and re-introduce from `learning` on the learner's action. Never silently keep flogging it. |
| Overdue decay | FSRS handles overdue natively via `elapsed_days`; do not hand-adjust. |

---

## 3. Answer checking

### 3.1 Normalisation pipeline (English)

```ts
// scoring/answerCheck.ts
export function normalizeEn(s: string): string {
  return s
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[‘’‛]/g, "'")      // smart → straight quotes
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, '-')
    .replace(/[.,!?;:"""]/g, '')                 // strip terminal punctuation
    .replace(/\s+/g, ' ')
    .trim();
}
```

### 3.2 Matching strategy, per type

| Type | Strategy |
|---|---|
| `mcq_*`, `match_pairs`, `label_image`, `collocation_pick` | exact id match |
| `tap_build` | exact token sequence; `answer_key.alternates` may list up to 3 valid orders |
| `fill_blank`, `word_form` | normalised exact against `correct` ∪ `alternates` |
| `type_translate_en`, `dictation` | fuzzy (§3.3) |
| `type_translate_bn` | fuzzy with Bangla tolerance (§3.4) |
| `error_correct` | span overlap ≥ 60% **and** corrected text fuzzy-matches |
| `sentence_transform` | normalised exact against `alternates`, plus an optional rule check (e.g. passive voice detected) |
| `order_paragraph` | exact sequence, with partial credit = longest common subsequence / n |
| `write_*`, `speak_*` | rubric / API (§6, §7) |

### 3.3 Fuzzy matching

```ts
export function fuzzyMatch(given: string, targets: string[]): MatchResult {
  const g = normalizeEn(given);
  for (const t of targets) {
    const n = normalizeEn(t);
    if (g === n) return { ok: true, kind: 'exact' };
  }
  for (const t of targets) {
    const n = normalizeEn(t);
    const sim = 1 - levenshtein(g, n) / Math.max(g.length, n.length);
    if (sim >= 0.85) {
      // Accepted, but flagged so the UI can say "প্রায় ঠিক — বানান দেখো"
      return { ok: true, kind: 'typo', similarity: sim, corrected: t };
    }
  }
  return { ok: false, kind: 'wrong' };
}
```

**A `typo` match is correct but maps to FSRS `HARD`, never `EASY`.** It also does **not** cost a heart.

### 3.4 Bangla input tolerance (`02 §7.4`)

Learners type Bangla two ways. Both must work.

```ts
// scoring/banglaInput.ts
const EQUIV_CLASSES: string[][] = [
  ['ি','ী'],            // i-kar length
  ['ু','ূ'],            // u-kar length
  ['ন','ণ'],            // na/murdhanya-na
  ['শ','ষ','স'],        // the three sibilants
  ['জ','য'],            // ja/ya
  ['র','ড়','ঢ়'],
  ['ঙ','ং'],
  // + the hasanta (U+09CD) is optional: শবদ ≡ শব্দ (AQ1, ratified 2026-11-17)
];

export function normalizeBn(s: string): string {
  let out = s.normalize('NFC')
    .replace(/[‌‍]/g, '')   // strip stray ZWNJ/ZWJ
    .replace(/[।\.,!?]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  return out;
}

/** Collapse equivalence classes to a canonical member for LENIENT comparison. */
export function canonicalizeBn(s: string): string {
  let out = normalizeBn(s);
  for (const cls of EQUIV_CLASSES) {
    const canon = cls[0];
    for (const v of cls.slice(1)) out = out.split(v).join(canon);
  }
  return out;
}

export function checkBnAnswer(given: string, targets: string[]): MatchResult {
  const gExact = normalizeBn(given);
  if (targets.some(t => normalizeBn(t) === gExact)) return { ok: true, kind: 'exact' };

  const gCanon = canonicalizeBn(given);
  if (targets.some(t => canonicalizeBn(t) === gCanon))
    return { ok: true, kind: 'spelling' };     // correct; gently note the spelling

  // Romanised (Avro-style phonetic) input → transliterate, then compare
  if (/^[a-zA-Z\s'`\-]+$/.test(given)) {
    const translit = avroToUnicode(given);     // packages/learning-engine/src/scoring/avro.ts
    if (targets.some(t => canonicalizeBn(t) === canonicalizeBn(translit)))
      return { ok: true, kind: 'transliterated' };
  }

  const gc = gCanon;
  for (const t of targets) {
    const tc = canonicalizeBn(t);
    if (1 - levenshtein(gc, tc) / Math.max(gc.length, tc.length) >= 0.82)
      return { ok: true, kind: 'typo' };
  }
  return { ok: false, kind: 'wrong' };
}
```

**Invariant:** when the skill being assessed is English comprehension, a Bangla *spelling* slip is never
marked wrong. Test vectors live in `packages/learning-engine/src/scoring/__tests__/bangla.fixtures.ts` and
must include: ই-kar/ঈ-kar swaps, শ/স/ষ swaps, missing hasanta, romanised input ("ami bhat khai"), and
conjunct decomposition.

---

## 4. Ability estimation (IRT)

### 4.1 Model

**2-parameter logistic (2PL).** Probability that learner with ability `θ` answers item `i` correctly:

```
P(correct | θ, a_i, b_i) = 1 / (1 + exp(-a_i · (θ - b_i)))

θ   : learner ability on a logit scale, roughly -3 (absolute beginner) .. +3 (C2)
b_i : item difficulty, same scale
a_i : item discrimination, typically 0.5 .. 2.5 (default 1.0 before calibration)
```

CEFR anchoring (set by expert judgement at seed time, then validated against exam outcomes):

| θ | CEFR | Band |
|---|---|---|
| ≤ −2.0 | pre-A1 | Beginner 1 |
| −2.0 … −1.2 | A1 | Beginner 1–3 |
| −1.2 … −0.3 | A2 | Beginner 4–5 |
| −0.3 … +0.6 | B1 | Medium 1–3 |
| +0.6 … +1.5 | B2 | Medium 4–5 |
| +1.5 … +2.4 | C1 | Advanced 1–4 |
| > +2.4 | C2 | Advanced 5 |

### 4.2 Online θ update (after every scored item)

Maximum-likelihood with a Bayesian prior, updated incrementally (Newton–Raphson step, damped):

```ts
// ability/theta.ts
export function updateTheta(
  prior: { theta: number; se: number },
  item:  { a: number; b: number },
  correct: boolean,
): { theta: number; se: number } {
  const { theta, se } = prior;
  const p = 1 / (1 + Math.exp(-item.a * (theta - item.b)));
  const info = item.a * item.a * p * (1 - p);              // Fisher information
  const priorPrecision = 1 / (se * se);
  const score = item.a * ((correct ? 1 : 0) - p);          // gradient of log-likelihood
  const newPrecision = priorPrecision + info;
  const step = score / newPrecision;
  const DAMP = 0.85;                                        // stability against streaks of luck
  const next = theta + DAMP * step;
  return {
    theta: clamp(next, -3.5, 3.5),
    se: Math.sqrt(1 / newPrecision),
  };
}
```

**Guardrails**
- Items with `irt_discrimination` null are treated as `a = 1.0` and contribute at **half weight** until calibrated.
- An item the learner has seen in the last 14 days does not update θ (memorisation, not ability).
- θ is clamped to move at most **±0.35 per session** — ability does not jump; apparent jumps are usually
  cheating, guessing, or a mis-calibrated item.
- Items answered after a hint do not update θ.

### 4.3 Adaptive placement test (`02 §8.1`)

```
1. Start θ = −1.0, SE = 1.2  (or, if the learner self-reported a level, start at that band's centre)
2. Select the item maximising Fisher information at current θ, subject to:
     - skill-coverage quotas (vocab 6–8, grammar 6–8, listening 4–5, reading 3–4)
     - no item seen before
     - exposure control: randomly pick from the top 5 most-informative candidates
       (Sympson–Hetter style, prevents everyone seeing the same test)
3. Administer, score, update θ via updateTheta()
4. Stop when SE < 0.35  OR  25 items  OR  8 minutes elapsed
5. Map final θ → band + sub-level; seed per-skill θ from that skill's observed items,
   backing off to the overall θ where a skill had < 3 items
6. Speaking and Writing θ start at the band baseline (placement does not test them — too slow)
```

**Floor rule:** never place a learner above **Medium 3** from placement alone. A placement test cannot
certify productive skill; the learner earns Advanced through the pathway. This prevents the
"placed into Advanced, drowned, uninstalled" failure.

### 4.4 Item calibration (weekly job)

```
For each exercise with ≥ 200 responses from ≥ 100 distinct users:
  - Fix the current θ estimates of the respondents (they are the "known" side)
  - Fit (a, b) by maximum likelihood over the response matrix
  - Reject the fit if a < 0.3 (item doesn't discriminate → flag for rewrite)
    or if the 95% CI on b spans more than 1.5 logits (too noisy)
  - Write to exercises.irt_difficulty / irt_discrimination
  - Flag to content_review_queue when:
      correct_rate > 0.95  → too easy, wasted item
      correct_rate < 0.35  → too hard OR broken OR ambiguous answer key  ← check these first
      a < 0.3              → not measuring anything
```

This is the mechanism by which the item bank gets better without anyone guessing. It directly feeds the
content-quality dashboard (`03 AD-6`).

### 4.5 Overall θ

```ts
export const SKILL_WEIGHTS = {
  grammar: 0.20, vocabulary: 0.22, listening: 0.18,
  reading: 0.16, speaking: 0.14, writing: 0.10,
} as const;

export function thetaOverall(per: Record<SkillKey, {theta:number; se:number}>): number {
  // Precision-weighted within each skill, then product-weighted across skills.
  let num = 0, den = 0;
  for (const [k, w] of Object.entries(SKILL_WEIGHTS)) {
    const s = per[k as SkillKey];
    const prec = 1 / Math.max(0.09, s.se * s.se);   // low-confidence skills count less
    num += w * prec * s.theta;
    den += w * prec;
  }
  return num / den;
}
```

Vocabulary is weighted highest because it is the strongest single predictor of comprehension; writing is
weighted lowest because we have the fewest observations of it.

### 4.6 "How long until I unlock?" estimate (`02 §3.3`)

```ts
export function estimateDaysToTarget(
  current: number, target: number, history: DailyRate[],
): { days: number; confidence: 'low'|'medium'|'high' } {
  const recent = history.slice(-21).filter(d => d.active);
  if (recent.length < 5) return { days: Infinity, confidence: 'low' };
  const perActiveDay = mean(recent.map(d => d.delta));
  const activeDaysPerWeek = (recent.length / 21) * 7;
  if (perActiveDay <= 0) return { days: Infinity, confidence: 'low' };
  const activeDaysNeeded = (target - current) / perActiveDay;
  const days = Math.ceil(activeDaysNeeded * (7 / Math.max(1, activeDaysPerWeek)));
  return {
    days,
    confidence: recent.length >= 14 ? 'high' : 'medium',
  };
}
```

Shown as *"এই গতিতে চললে ~১৮ দিনে আনলক হবে"*. **Never show an estimate at `low` confidence** — a wrong
estimate destroys trust in every other number in the app.

### 4.7 The hilsha rank insignia

Derived, never stored (`04 §1.2.2`), so the badge can never drift out of sync with the band.
**Note it tracks `band`, not XP:** XP is grindable, band is ability-gated, and the whole value of
"বড় ইলিশ" is that it cannot be farmed.

```ts
// packages/learning-engine/src/ability/level.ts
export type HilshaRank = 1 | 2 | 3 | 4;   // jatka · kishor · purno · boro

export interface RankBadge {
  rank: HilshaRank;
  nameKey: string;      // 'rank.jatka' | 'rank.kishor' | 'rank.purno' | 'rank.boro'
  pips: number;         // 1..5 — the sub-level, so the badge moves 15 times, not 4
  pipsOf: 5;
}

export function hilshaRank(band: Band, subLevel: number, highestReached?: HilshaRank): HilshaRank {
  const current: HilshaRank =
    band === 'advanced' ? 4
    : band === 'medium' ? 3
    : subLevel >= 3     ? 2     // Beginner 3–5
    : 1;                        // pre-placement, Beginner 1–2
  // The rank never goes down (invariant I4): hold the highest stage ever reached.
  return Math.max(current, highestReached ?? 1) as HilshaRank;
}

export function rankBadge(band: Band, subLevel: number, highestReached?: HilshaRank): RankBadge {
  const rank = hilshaRank(band, subLevel, highestReached);
  const nameKey = (['rank.jatka','rank.kishor','rank.purno','rank.boro'] as const)[rank - 1];
  return { rank, nameKey, pips: subLevel, pipsOf: 5 };
}
```

`highestReached` is recomputed from the band-promotion history rather than cached, for the same no-drift
reason. The only case it matters in is a band moving down, which the current design does not allow.
---

## 5. Adaptive item selection (the Birdbrain-equivalent)

### 5.1 The target

Aim for **85% expected success** (band 80–88%). High enough to feel competent and keep going, low enough to
produce retrieval difficulty and real learning. Too easy and the learner is bored *and* learns little; too
hard and they quit.

```ts
// selection/difficultyTarget.ts
export const TARGET_SUCCESS = 0.85;

/** Invert the 2PL: what item difficulty yields TARGET_SUCCESS for this learner? */
export function targetDifficulty(theta: number, a = 1.0, target = TARGET_SUCCESS): number {
  return theta - Math.log(target / (1 - target)) / a;   // b* = θ − logit(target)/a
}
```

### 5.2 Building a lesson's item queue

```ts
// selection/itemSelector.ts
export function buildQueue(ctx: SelectionContext): QueueItem[] {
  const { lesson, learner, dueCards, clock } = ctx;
  const n = lesson.exerciseCount;                       // 12–18
  const newCount    = Math.round(n * lesson.newItemRatio);
  const reviewCount = n - newCount;

  // 1. NEW material, ordered by the fixed teaching template (02 §5.1):
  //    recognition → pattern → production → consolidation → challenge
  const newItems = lesson.exercises
    .filter(e => e.status === 'live')
    .sort(byTeachingTemplate);

  // 2. REVIEW material: most-overdue first, then skill-diversified
  const reviewItems = pickReviews(dueCards, reviewCount, {
    prioritise: ['overdue_ratio', 'skill_diversity', 'weak_skill'],
    maxPerSkill: Math.ceil(reviewCount / 3),            // never 6 article items in a row
  });

  // 3. DIFFICULTY-TARGETED substitution: where a lesson offers tiered variants,
  //    pick the tier closest to b* for this learner's θ in that skill
  const b = (skill: SkillKey) => targetDifficulty(learner.theta[skill] ?? learner.thetaOverall);
  const tuned = newItems.map(e => pickTier(e, b(e.skillKey)));

  // 4. The last item is always one step ABOVE target (desirable difficulty),
  //    and the first is always one step BELOW (momentum).
  const queue = interleave(tuned, reviewItems, lesson.template);
  queue[0]       = easier(queue[0]);
  queue[n - 1]   = harder(queue[n - 1]);

  // 5. Inject at most ONE weak-phoneme speaking item if any priority phoneme < 65
  const weakPhoneme = learner.weakPriorityPhonemes[0];
  if (weakPhoneme && lesson.allowsSpeaking) {
    queue.splice(Math.floor(n * 0.6), 0, phonemeDrill(weakPhoneme));
  }
  return queue.slice(0, n);
}
```

### 5.3 Interleaving rules

| Rule | Reason |
|---|---|
| Never 3 consecutive items of the same `type` | Type monotony is the #1 abandonment cause mid-lesson |
| Never 2 consecutive items on the same `skill_id` for review items | Blocked practice inflates in-session accuracy and depresses retention |
| At least 1 audio item per 6 items | Listening must not be optional |
| At least 1 production item per 5 items | Recognition-only is the Duolingo criticism |
| Speaking items never first or last | Mic permission friction at the start; fatigue at the end |
| In `lite`/data-saver, audio items use the cached low-quality variant, never skipped | Never silently remove a skill |

### 5.4 Within-session adaptation

```
Track rolling accuracy over the last 5 answered items:
  acc > 0.95  → shift subsequent tier selection +1 (harder), cap +2 from baseline
  acc < 0.60  → shift −1 (easier), cap −2; AND auto-show the tier-2 (simpler) explanation
  2 wrong in a row on the same skill → inject an easier item on that skill
                                       and surface the explanation sheet
  3 wrong in a row overall → end the "challenge" escalation for this session;
                             finish on items the learner can get right
```

**The last item of a session should be one the learner gets right.** Ending a session on failure measurably
reduces next-day return.

---

## 6. Pronunciation scoring

### 6.1 Provider

**Azure AI Speech — Pronunciation Assessment**, which returns accuracy, fluency, completeness and prosody
scores plus **per-word and per-phoneme** scores against a reference text. Phoneme-level output is what makes
the Pronunciation Clinic possible; a plain ASR transcript is not enough.

```ts
// speech/aggregate.ts
export interface PronunciationResult {
  overall: number;        // 0..100
  accuracy: number;       // phoneme-level correctness
  fluency: number;        // pausing, rate, hesitation
  completeness: number;   // proportion of reference words actually said
  prosody: number;        // stress, intonation naturalness
  words: Array<{
    word: string; score: number;
    errorType: 'none'|'mispronunciation'|'omission'|'insertion'|'unexpected_break'|'missing_break';
    phonemes: Array<{ ipa: string; score: number }>;
  }>;
}
```

### 6.2 Cost control (this is the expensive API — `05 §9.3`)

| Control | Spec |
|---|---|
| Client pre-filter | On-device VAD + duration check. Reject before upload: < 400 ms of speech, > 95% silence, clipping, or RMS below a floor. Show *"আরেকটু জোরে বলো"* — no API call, no cost. |
| Daily quota | Free: **20** scored attempts/day. Super: **200**/day. Soft-degrade past quota: the attempt is accepted and stored but scored with the on-device fallback, clearly labelled. |
| Dedupe | Identical `(reference_text, user_id)` within 60 s → return the previous score (prevents double-tap billing). |
| Batch where possible | A minimal-pair drill of 8 words submits as one multi-word reference, not 8 calls. |
| Cost metering | `speech_attempts.cost_seconds` summed per day per user; alarm at the budget threshold (`05 §11`). |
| Degradation | API failure → attempt stored `unscored`, user told the score is coming, worker retries ×3, then marked `failed`. **Never costs a heart, never blocks progress** (`05 §13`). |

### 6.3 Phoneme mastery (the accent map)

```ts
// speech/phonemeMastery.ts
const ALPHA = 0.25;      // EWMA weight on the newest observation
const MIN_OBS_FOR_DISPLAY = 4;

export function updatePhonemeMastery(
  prev: { score: number; attempts: number },
  observations: number[],         // all scores for this phoneme in one attempt
): { score: number; attempts: number } {
  if (observations.length === 0) return prev;
  // Within one utterance, average; across utterances, EWMA.
  const utteranceScore = mean(observations);
  const attempts = prev.attempts + observations.length;
  const score = prev.attempts === 0
    ? utteranceScore
    : prev.score * (1 - ALPHA) + utteranceScore * ALPHA;
  return { score: clamp(score, 0, 100), attempts };
}

export const PHONEME_BANDS = {
  needsWork: (s: number) => s < 65,
  developing: (s: number) => s >= 65 && s < 80,
  strong:    (s: number) => s >= 80,
} as const;
```

**Weak-phoneme queue** = priority phonemes (from `l1_phoneme_interference`, `06 §4.7`) with
`score < 65 && attempts >= MIN_OBS_FOR_DISPLAY`, ordered by `priority ASC, score ASC`. The top two drive the
Clinic's suggested 3-minute drill.

**Display rule:** never show a phoneme score with fewer than 4 observations — show "এখনো যাচাই হয়নি"
instead. A single bad recording must not label someone's accent.

### 6.4 Self-hosted migration path (at ~50 k DAU)

When speech spend becomes material, migrate to in-house **GOP (Goodness of Pronunciation)** scoring:

1. **Forced alignment** with the Montreal Forced Aligner (or a CTC-based aligner) to get phone boundaries.
2. **Phone posteriors** from a wav2vec2/CTC phoneme model; GOP = log posterior of the canonical phone minus
   the max over competing phones, computed over the aligned segment.
3. **Calibration:** collect ~2,000 utterances scored by *both* Azure and the local model, fit a mapping so
   local scores land on the same 0–100 scale. **Do not ship a scale change** — learners track these numbers
   over time and a silent recalibration looks like regression.
4. Fluency from pause/rate statistics; prosody is the hardest piece — keep Azure for IELTS speaking (low
   volume, high stakes) and use local scoring for high-volume drills. This hybrid is the recommended end state.

Open-licensed data for this: **Mozilla Common Voice** (CC0) for general English, plus our own accumulated
recordings where learners have opted in.

---

## 7. Writing feedback & rubric scoring

### 7.1 Two-pass design (cheap first, expensive second)

```
PASS 1 — DETERMINISTIC (free, instant, runs always)
  · l1_error_patterns regex/phrase matching (06 §4.7) → the BD-specific errors
  · article/agreement/preposition heuristics
  · spelling (hunspell en_GB + en_US)
  · word count, sentence length distribution, type-token ratio,
    academic-word coverage (NAWL), repetition detection
  · readability (Flesch-Kincaid)
  → produces annotations with exact spans + Bangla explanations from our own content

PASS 2 — LLM RUBRIC (metered, async, 1 call per submission)
  · prompt carries: the task, the rubric with ANCHOR EXAMPLES at bands 4/6/8,
    the learner's text, pass-1 findings, and the learner's band history
  · returns: per-criterion score, 2 strengths, 3 prioritised fixes,
    and 1 rewritten model sentence drawn from the learner's own text
  · temperature 0.2; structured output validated by Zod; retry once on schema failure
```

Pass 1 alone is a usable product if the LLM is unavailable — that is deliberate (`05 §13`).

### 7.2 Rubric scoring rules

| Rule | Why |
|---|---|
| Scores come from **anchored** rubrics (`rubrics.criteria[].anchors`), never from a bare "score this 0–9" | Unanchored LLM scoring drifts badly across sessions |
| The LLM never sees its own previous score for the learner | Prevents anchoring/inflation over time |
| Each criterion is scored independently in one structured response | Halo effect reduction |
| Final band = IELTS convention: mean of four criteria, rounded to the nearest 0.5 | Matches what candidates expect |
| **Calibration set:** 80 human-scored scripts across bands 4–8, re-run after any prompt change; drift > 0.5 band mean fails the change | This is the only defence against silent scoring drift |
| Every score carries a confidence; low confidence routes the submission to human spot-check | |
| Human spot-check rate | 5% random + 100% of exam/certificate submissions |

### 7.3 Feedback copy rules

- Maximum **3 prioritised fixes** per submission. A wall of red kills motivation and teaches nothing.
- Order fixes by *impact on band score*, not by position in the text.
- Every fix: what's wrong (Bangla) → why (Bangla) → a corrected version of **the learner's own sentence**.
- Always open with a genuine strength. Not flattery — a specific one.
- Never rewrite the whole text. The learner must do the rewriting; offer a "rewrite and resubmit" loop,
  and show the band delta between versions. That delta is the most motivating number in the Writing Lab.

---

## 8. Integrity & anti-cheat (`02 §9.4`)

```ts
// integrity/anticheat.ts
export function scoreAttemptIntegrity(a: AttemptSignals): Flag[] {
  const flags: Flag[] = [];

  if (a.backgroundEvents.filter(e => e.durationMs > 10_000).length >= 3)
    flags.push({ signal: 'backgrounded', severity: 3 });

  if (a.pasteEvents > 0 && a.hasTypedSections)
    flags.push({ signal: 'paste', severity: 4 });

  // Compare each response time against that ITEM's own distribution, not a global constant
  const tooFast = a.items.filter(i => i.elapsedMs < i.itemP15ElapsedMs).length;
  if (tooFast / a.items.length > 0.30)
    flags.push({ signal: 'fast_responses', severity: 4, detail: { tooFast } });

  if (a.maxAnswerPatternSimilarity > 0.95)
    flags.push({ signal: 'answer_similarity', severity: 5,
                 detail: { otherAttemptId: a.mostSimilarAttemptId } });

  if (a.audioFingerprintMatch) flags.push({ signal: 'audio_fingerprint_match', severity: 5 });
  if (a.textExactMatch)        flags.push({ signal: 'text_match', severity: 5 });

  // Score far above the learner's own practice trend
  if (a.scoreZVsOwnTrend > 2.5)
    flags.push({ signal: 'score_anomaly', severity: 2 });

  if (a.deviceAccountCount30d >= 4)
    flags.push({ signal: 'device_multi_account', severity: 3 });

  return flags;
}
```

**Policy, not just detection**

| Total severity | Action |
|---|---|
| 0–3 | Nothing. Log only. |
| 4–7 | Attempt flagged for review. Certificate issuance held, learner told "যাচাই চলছে, ২৪ ঘণ্টার মধ্যে জানাব". |
| 8+ | Attempt auto-voided (not the account). Learner may re-sit after the normal cooldown. |
| Repeat 8+ across 3 attempts | Human review of the account. |

**Never auto-ban. Never auto-revoke a certificate.** Every consequential action is a human decision with an
appeal path (`02 §9.4`). The false-positive cost here — accusing an honest learner of cheating — is far
higher than the cost of one undeserved certificate.

---

## 9. Gamification maths

### 9.1 XP

```ts
// gamify/xp.ts
export function sessionXp(s: SessionSummary): number {
  const base = s.itemsCorrect * 2;                           // 2 XP per correct item
  const completion = s.completed ? 10 : 0;
  const perfect = s.completed && s.mistakes === 0 ? 10 : 0;
  const comboBonus = Math.round(base * (s.comboMultiplierAvg - 1)); // up to +50%
  const speedBonus = s.mode === 'timed' ? Math.min(15, s.itemsCorrect) : 0;
  const legendary = s.mode === 'legendary' ? Math.round(base * 0.5) : 0;
  const firstToday = s.isFirstSessionToday ? 5 : 0;
  return base + completion + perfect + comboBonus + speedBonus + legendary + firstToday;
}

/** Combo: 5 correct in a row ramps 1.0 → 1.5; one wrong resets to 1.0. */
export function comboMultiplier(streakInSession: number): number {
  if (streakInSession < 5) return 1.0;
  return Math.min(1.5, 1.0 + (streakInSession - 4) * 0.05);
}
```

Typical values: a 15-item lesson at 87% accuracy ≈ **38–48 XP**. The default daily goal of 50 XP is
therefore "a bit more than one lesson" — deliberately, so hitting the goal usually requires a review session
too, which is where the learning actually consolidates.

| Daily goal | XP | ≈ minutes |
|---|---|---|
| Casual | 25 | 5 |
| Regular (default) | 50 | 10 |
| Serious | 110 | 20 |
| Intense | 170 | 30 |

### 9.2 Pearls

| Source | Pearls |
|---|---|
| Lesson complete | 2 |
| Perfect lesson | +2 |
| Daily goal met | 5 |
| All 3 daily quests | 15 |
| Weekly quest | 40 |
| League top 3 / 4–7 / 8–10 | 60 / 35 / 20 |
| Streak milestone (7/30/100/365) | 25 / 75 / 200 / 500 |
| Rewarded ad | 8 |
| Tree stage up | 20 |
| Tree completed | 150 |

| Sink | Pearls |
|---|---|
| Heart refill (×5) | 45 |
| Streak freeze | 100 |
| Cosmetic (fish skin / pot / lantern) | 120–600 |
| Seasonal tree colourway | 800 |
| Double-or-nothing wager | 50 (stake) |

Target: a consistent free learner accumulates faster than they can spend on *convenience*, but cosmetics
remain a genuine long-term goal. Economy is tuned by one lever — the cosmetic price band — not by nerfing
earnings.

### 9.3 Streak and the local-day problem

```ts
// timing/localDay.ts
/** The learner's local calendar date for an event. tzOffset is captured PER EVENT
 *  from the device, so travelling or changing the clock cannot mint or destroy days. */
export function localDate(utc: Date, tzOffsetMinutes: number): string {
  const shifted = new Date(utc.getTime() + tzOffsetMinutes * 60_000);
  return shifted.toISOString().slice(0, 10);   // 'YYYY-MM-DD'
}

// gamify/streak.ts
export function resolveStreak(prev: StreakState, todayLocal: string, qualified: boolean): StreakState {
  if (!qualified) return prev;
  if (prev.lastActiveDate === todayLocal) return prev;            // already counted today

  const gap = daysBetween(prev.lastActiveDate, todayLocal);
  if (gap === 1) return extend(prev, todayLocal);

  if (gap === 2 && prev.freezesHeld > 0)                          // one freeze covers one day
    return { ...extend(prev, todayLocal), freezesHeld: prev.freezesHeld - 1, frozeYesterday: true };

  if (gap >= 2) return {                                          // broken, repair window opens
    ...prev,
    currentLength: 1,
    lastActiveDate: todayLocal,
    brokenAt: nowFrom(todayLocal),
    repairAvailableUntil: plusHours(nowFrom(todayLocal), 48),
    previousLengthForRepair: prev.currentLength,
  };
  return prev;
}
```

**Qualifying action:** hit the daily XP goal **OR** complete ≥ 1 lesson **OR** complete ≥ 5 SRS reviews.
Three paths so a busy learner on a bad day can still keep the streak honestly — but the floor (5 real
reviews) is high enough that it is still learning, not a tap.

**Anti-abuse:** `tz_offset_minutes` is recorded on every XP event. A learner cannot gain a day by changing
the device clock, because the server recomputes the local date from the event's own recorded offset and
rejects offsets that jump more than ±6 h between events less than 2 h apart (logged, not punished — it's
usually real travel).

**A clock set back or forward (AQ30, `24 §5` P131):** an event's client time is clamped to
`[max(serverNow − C.time.maxClientLagDays, floor), serverNow]` before its local day is taken (`boundClientTime`,
`timing/clientTime.ts`). The floor is a moment the server recorded that the event cannot precede: a lesson completion's
session start — for an online session, when the server received it; for one played offline from a pack, the later of the
learner's first download of that unit's pack and the played version's publication (`offlinePlayFloor`). A future time
earns nothing early; an earlier one is kept, never refused, but lands on the oldest moment the bounds allow, so a clock
set back cannot fill a missed streak day.

**Repair (`03 GM-4`):** within 48 h of a break, completing a 15-item repair session restores
`previousLengthForRepair + 1`. Free once per rolling 30 days; after that it costs 100 pearls. **Never money.**

**Vacation mode (Super):** sets `user_settings.vacation_until`; days in that window neither extend nor break
the streak, and the tree does not wilt. Max 14 days/year.

### 9.4 Hearts

```ts
export const HEART_REFILL_MS = 2.5 * 60 * 60 * 1000;   // 2.5 hours per heart
export function currentHearts(st: HeartsState, now: Date): number {
  if (st.unlimitedUntil && st.unlimitedUntil > now) return Infinity;
  const elapsed = now.getTime() - st.lastRefillAt.getTime();
  return Math.min(5, st.hearts + Math.floor(elapsed / HEART_REFILL_MS));
}
```
A heart is lost only on the **second** wrong attempt at the same item. Hearts are disabled: in Review,
Reading, Writing and Speaking labs; in exams; and for the first 3 days of a new account (`02 §5.4`).

### 9.5 League matching

```
Weekly, Monday 00:00 Asia/Dhaka:

1. Eligible = users with week_xp > 0 AND leaderboard_opt_in AND NOT is_minor-restricted
2. Group by tier_id (from user_league_state)
3. Within a tier, sort by an ACTIVITY ESTIMATE (median of last 3 weeks' XP),
   then fill divisions of 30 by snaking through the sorted list:
     div1: ranks 1,60,61,120,…  div2: ranks 2,59,62,…
   → every division gets a similar spread of activity levels, so nobody faces
     a division of only grinders or only lurkers
4. Guarantee: a user is never alone; divisions below 10 members are merged
5. New users spend their first week in Buriganga (tier 1) regardless of XP
6. Season end: top 7 promote, bottom 5 demote, rest stay.
   Tier 8 (Bay of Bengal) has no promotion; tier 1 has no demotion.
7. Snapshot Redis ZSET → league_members, then reset user_xp_totals.week_xp
```

**Fairness rules:** XP from rewarded ads does not count toward league XP (otherwise money buys rank). Exam
XP does not count (otherwise exam timing games the league). Only learning XP counts.

### 9.6 Daily quest selection

```
Each local morning, draw 3 quests without replacement:
  - exactly 1 from {volume: lessons, xp, minutes}
  - exactly 1 from {skill: speaking, listening, writing, review}  ← biased toward the learner's WEAKEST skill
  - exactly 1 from {quality/social: accuracy, perfect lesson, beat a friend, mistake-ledger clear}
Weighted by quests.weight, filtered by min_band, and excluding any quest the learner
failed twice in the last 7 days (don't repeatedly dangle an unreachable goal).
Social quests are skipped entirely for users with 0 follows.
```

---

## 10. Send-time optimisation

```ts
// timing/sendTime.ts
/** Learn the learner's best notification hour from when they actually study. */
export function updateSendTimeModel(
  sessions: Array<{ localHour: number; xp: number }>,
  opens: Array<{ localHour: number; opened: boolean }>,
): SendTimeModel {
  const w = new Array(24).fill(0);

  // Study sessions are the strongest signal: when do they ACTUALLY learn?
  for (const s of sessions) {
    w[s.localHour] += 1.0;
    w[(s.localHour + 23) % 24] += 0.4;    // the hour before is a good nudge window
  }
  // Notification opens are a weaker, biased signal (we only sent at some hours)
  for (const o of opens) if (o.opened) w[o.localHour] += 0.5;

  // Hard exclusions for Bangladesh: never 00:00–06:00; avoid 13:00–14:30 (lunch/prayer window)
  for (let h = 0; h < 6; h++) w[h] = 0;
  w[13] *= 0.5;

  const total = w.reduce((a, b) => a + b, 0);
  if (total === 0) return { hourWeights: w, bestHour: 19, confidence: 0 };  // default 7 pm
  const norm = w.map(x => x / total);
  const bestHour = norm.indexOf(Math.max(...norm));
  return {
    hourWeights: norm,
    bestHour,
    confidence: Math.min(1, sessions.length / 20),   // needs ~20 sessions to be trusted
  };
}
```

Until `confidence ≥ 0.5`, use the learner's chosen reminder time, defaulting to **19:00** local. The
streak-at-risk notification is pinned to **20:30** local regardless of the model — it is time-critical, not
preference-driven.

---

## 11. Band promotion & certificate eligibility

```ts
// progression/pathway.ts
export interface PathwayCheck { key: string; met: boolean; current: number; target: number; }

export function beginnerToMedium(s: LearnerSnapshot): PathwayCheck[] {
  return [
    { key: 'units_complete',   met: s.beginnerUnitsComplete >= s.beginnerUnitsTotal,
      current: s.beginnerUnitsComplete, target: s.beginnerUnitsTotal },
    { key: 'vocab_review',     met: s.wordsReviewPlus >= 2400, current: s.wordsReviewPlus, target: 2400 },
    { key: 'vocab_mature',     met: s.wordsMature     >= 1200, current: s.wordsMature,     target: 1200 },
    { key: 'grammar_mastery',  met: s.a1a2SkillMastery >= 0.85, current: s.a1a2SkillMastery, target: 0.85 },
    { key: 'listening_theta',  met: s.theta.listening >= 0.0,  current: s.theta.listening, target: 0.0 },
    { key: 'speaking_attempts',met: s.speakingScored  >= 20,   current: s.speakingScored,  target: 20 },
    { key: 'speaking_mean',    met: s.speakingMean    >= 70,   current: s.speakingMean,    target: 70 },
    { key: 'priority_phonemes',met: s.minPriorityPhoneme >= 65, current: s.minPriorityPhoneme, target: 65 },
    { key: 'writing_quality',  met: s.writingAtOrAbove3 >= 5,  current: s.writingAtOrAbove3, target: 5 },
    { key: 'account_age_days', met: s.accountAgeDays  >= 21,   current: s.accountAgeDays,  target: 21 },
    { key: 'active_days',      met: s.activeDays      >= 15,   current: s.activeDays,      target: 15 },
    { key: 'exit_exam',        met: s.beginnerExitPassed,      current: s.beginnerExitBest, target: 0.70 },
  ];
}

export function certificateEligible(checks: PathwayCheck[], flags: Flag[]): Eligibility {
  const unmet = checks.filter(c => !c.met);
  const severity = flags.reduce((a, f) => a + f.severity, 0);
  if (unmet.length > 0) return { ok: false, reason: 'requirements', unmet };
  if (severity >= 4)    return { ok: false, reason: 'integrity_review_pending' };
  return { ok: true };
}
```

**Ordering rule for the UI:** show the learner the **two nearest unmet requirements**, never all twelve.
Twelve requirements reads as impossible; two reads as a plan (`02 §3.3`).

**Anti-rush rationale:** `account_age_days` and `active_days` exist because a certificate that can be earned
in three days of cramming is worth nothing to an employer, which makes it worth nothing to the learner.

---

## 12. Tournament maths (Nouka Baich)

Feature spec: [`03 §8`](03-FEATURES.md). Schema: [`06 §8.3`](06-DATABASE.md).

### 12.1 The fair draw

The hardest design problem in the feature: an item set must be **comparable** (or the competition is
meaningless) *and* **learnable** (or it is trivia). Three candidate approaches, and why we chose the third:

| Approach | Verdict |
|---|---|
| Each player draws from their own SRS queue | Best pedagogy, **but scores are not comparable.** Non-starter for a competition. |
| Identical items at a fixed global difficulty | Comparable, but brutal for a Beginner racing an Advanced friend. |
| ⭐ **Identical items, drawn at the group's median ability, biased toward shared curriculum** | Comparable *and* pedagogically sound: the race becomes a **shared review**. |

```ts
// packages/learning-engine/src/tournament/draw.ts
export const TOURNAMENT_TARGET_SUCCESS = 0.75;   // vs 0.85 solo — a race needs spread
export const SHARED_REVIEW_RATIO       = 0.60;   // 60% seen by ≥half the players, 40% stretch
export const RECENT_EXPOSURE_HOURS     = 48;     // items anyone answered recently are excluded

export function drawItems(ctx: DrawContext): TournamentItem[] {
  const { participants, count, seed, pool, clock } = ctx;   // ctx.topic, ctx.packId, ctx.unitId

  // 1. Basis is the MEDIAN of joined players, never the host's level —
  //    otherwise a strong host can quietly stack the deck.
  const thetas = participants.map(p => p.thetaOverall).sort((a, b) => a - b);
  const thetaBasis = median(thetas);
  const bandBasis  = medianBand(participants.map(p => p.band));

  // 2. Target difficulty for ~75% expected success for the median player
  const bStar = targetDifficulty(thetaBasis, 1.0, TOURNAMENT_TARGET_SUCCESS);

  // 3. Eligibility
  const cutoff = new Date(clock.now().getTime() - RECENT_EXPOSURE_HOURS * 3600_000);
  const topic = TOPICS[ctx.topic];                        // see 12.1.2
  const eligible = pool.filter(x =>
    x.status === 'live' &&
    !x.isExamOnly &&
    x.band === bandBasis &&
    !SPEED_UNSAFE_TYPES.has(x.type) &&                    // see 12.1.1
    topic.matches(x, ctx) &&                              // ← the host's chosen topic
    !participants.some(p => p.answeredSince(x.id, cutoff)) // nobody got a fresh look
  );

  // 4. Two buckets. "shared_review" = the word/skill is at `review`+ for ≥half the players.
  const half = Math.ceil(participants.length / 2);
  const isShared = (x: Exercise) =>
    participants.filter(p => p.knows(x.wordId ?? x.skillId)).length >= half;

  const sharedWanted  = Math.round(count * SHARED_REVIEW_RATIO);
  const stretchWanted = count - sharedWanted;

  const rng = seededRng(seed);   // same seed ⇒ same draw, forever reproducible
  const shared  = pickNearest(eligible.filter(isShared),  bStar, sharedWanted,  rng);
  const stretch = pickNearest(eligible.filter(x => !isShared(x)), bStar, stretchWanted, rng);

  // 5. Interleave so the race does not open with three stretch items in a row,
  //    and apply the same no-3-same-type rule as a lesson (05 §5.3)
  return interleaveTypes([...shared, ...stretch], rng)
    .slice(0, count)
    .map((x, i) => ({ ordinal: i, exerciseId: x.id,
                      timeBudgetMs: timeBudget(x.type),
                      drawBucket: isShared(x) ? 'shared_review' : 'stretch' }));
}
```

**Backfill rule:** if a bucket cannot be filled (a small pool at that band), borrow from the other bucket,
then relax the band by ±1, then relax `bStar` tolerance. **Never** relax the recent-exposure exclusion —
that is the anti-cheat guarantee. If fewer than `count` items can be drawn, reduce the tournament to the
available count and tell the host before the start.

#### 12.1.2 Topics and the pool-starvation fallback

Each topic (`03 §8.2.1`) is a predicate over the existing item pool. No topic needs new content.

```ts
// packages/learning-engine/src/tournament/topics.ts
export type TopicKey =
  | 'mixed' | 'vocabulary' | 'grammar' | 'spot_the_mistake' | 'listening'
  | 'spelling_forms' | 'word_pairs' | 'bd_life' | 'ielts_words' | 'pack' | 'unit';

export const TOPICS: Record<TopicKey, Topic> = {
  mixed:            { matches: () => true },
  vocabulary:       { matches: x => !!x.wordId &&
                        ['mcq_text','mcq_image','match_pairs','type_translate_en','mnemonic_recall']
                          .includes(x.type) },
  grammar:          { matches: x => !!x.skillId &&
                        ['fill_blank','word_form','tap_build','sentence_transform','error_correct']
                          .includes(x.type),
                      // bias the draw toward the BD pain points (02 §7.2)
                      weight: x => x.skillL1Priority ? (20 - x.skillL1Priority) : 1 },
  spot_the_mistake: { matches: x => !!x.errorPatternId },        // l1_error_patterns-derived
  listening:        { matches: x => ['mcq_audio','dictation'].includes(x.type),
                      hostWarning: 'audio_required' },
  spelling_forms:   { matches: x => ['word_form','fill_blank','dictation'].includes(x.type) },
  word_pairs:       { matches: x => ['collocation_pick'].includes(x.type) || x.isPhrasal },
  bd_life:          { matches: x => x.packTypes.includes('bd_context') },
  ielts_words:      { matches: x => x.packs.includes('ielts-academic'),
                      minMedianBand: 'medium' },
  pack:             { matches: (x, c) => x.packs.includes(c.packId!) },
  unit:             { matches: (x, c) => x.unitId === c.unitId },
};
```

**Pool health.** `POOL_HEADROOM = 3`: a topic is offered only if it can yield `count × 3` eligible items for
this specific group, so the seeded draw has real choice rather than being forced into whatever is left.

```ts
export const POOL_HEADROOM = 3;

/** Relax, in this order, until the pool is big enough. NEVER relax exposure. */
export const FALLBACK_LADDER = [
  'borrow_across_buckets',   // 1. take from the other draw bucket (shared ↔ stretch)
  'widen_difficulty',        // 2. loosen the bStar tolerance
  'widen_band',              // 3. allow band ±1
  'widen_item_types',        // 4. allow any race-safe type within the topic
  'reduce_count',            // 5. shorten the race, and TELL THE HOST before start
  'offer_mixed',             // 6. suggest Mixed instead
] as const;
// 'recent_exposure' is absent from this list on purpose: it is the anti-cheat
// guarantee (12.6), so a thin pool shortens the race rather than reusing a
// just-studied item.
```

The create screen surfaces this honestly: *"এই টপিকে এখন ১২টা প্রশ্ন আছে — ১৫টার বদলে ১২টা দিয়ে শুরু করবে,
নাকি 'মিশ্র' নেবে?"* Silently serving a degraded race is worse than asking.

#### 12.1.1 Types excluded from tournaments

```ts
export const SPEED_UNSAFE_TYPES = new Set([
  'speak_repeat','speak_minimal_pair','speak_answer','speak_describe','speak_monologue','shadow','adda_turn',
  'write_sentence','write_paragraph','write_essay',
  'read_passage_q','listen_track_q','story_tap','order_paragraph','fill_blank_multi',
]);
```
Speaking and writing need async scoring, so they cannot settle a live race. Long-form reading and listening
blow the per-item time budget. That leaves the fast recognition and short-production types — which is the
right shape for a race anyway.

### 12.2 Scoring

```ts
// packages/learning-engine/src/tournament/score.ts
export const TIME_BUDGETS_MS: Record<string, number> = {
  mcq_text: 12_000, mcq_image: 12_000, mcq_audio: 14_000, match_pairs: 20_000,
  tap_build: 18_000, fill_blank: 15_000, word_form: 15_000, collocation_pick: 12_000,
  mnemonic_recall: 15_000, error_correct: 20_000, sentence_transform: 20_000,
  type_translate_en: 20_000, type_translate_bn: 20_000, dictation: 30_000, label_image: 15_000,
};
export const timeBudget = (type: string) => TIME_BUDGETS_MS[type] ?? 15_000;

export const CORRECT_BASE   = 100;
export const MAX_SPEED_BONUS = 50;
export const STREAK_EVERY    = 5;
export const STREAK_BONUS    = 50;

export function itemScore(a: AnswerFacts): number {
  if (!a.correct) return 0;                        // speed can never rescue a wrong answer
  const budget = a.timeBudgetMs * a.budgetMultiplier;
  const speedFraction = Math.max(0, 1 - a.elapsedMs / budget);
  return CORRECT_BASE + Math.round(MAX_SPEED_BONUS * speedFraction);  // 100..150
}

export function settleScore(answers: AnswerFacts[]): ScoreBreakdown {
  let base = 0, run = 0, streakBonus = 0, correct = 0, elapsed = 0, maxRun = 0;
  for (const a of answers) {
    base += itemScore(a);
    elapsed += Math.min(a.elapsedMs, a.timeBudgetMs * a.budgetMultiplier);  // capped (12.6)
    if (a.correct) {
      correct++; run++; maxRun = Math.max(maxRun, run);
      if (run % STREAK_EVERY === 0) streakBonus += STREAK_BONUS;
    } else run = 0;
  }
  return { score: base + streakBonus, correct, totalElapsedMs: elapsed, maxStreak: maxRun };
}
```

**Why accuracy dominates:** a correct answer is worth 100–150 and a wrong one 0, so no amount of speed
compensates for not knowing. Speed is only the differentiator *among* the accurate — which is the right
incentive, because fast-and-correct is fluency, and fluency is a learning goal.

**Why the target success is 0.75 and not 0.85:** at 0.85 on 15 items, most players score 13–15 and the race
is decided by typing speed. At 0.75 scores spread naturally across roughly 9–14 correct, so knowledge
decides the race and the tie-break rarely fires.

### 12.3 Ranking and tie-breaks

The chain the founder specified (score, then fastest) with deterministic fallbacks so there is never an
unresolved tie:

```ts
export function rankParticipants(ps: SettledParticipant[]): SettledParticipant[] {
  const finishers    = ps.filter(p => p.state === 'finished');
  const nonFinishers = ps.filter(p => p.state === 'dnf');      // started, did not complete
  // 'dns' (never started) is UNRANKED and excluded entirely.

  const cmp = (a: SettledParticipant, b: SettledParticipant) =>
    b.score - a.score                       // 1. highest score            ← primary
    || b.correct - a.correct                 // 2. most correct (accuracy beats speed-points)
    || a.totalElapsedMs - b.totalElapsedMs   // 3. fastest total            ← the stated tie-break
    || (+a.finishedAt) - (+b.finishedAt)     // 4. earliest server receipt
    || a.hintsUsed - b.hintsUsed             // 5. fewest hints (always 0 in v1 — hints are off)
    || (+a.joinedAt) - (+b.joinedAt);        // 6. joined first — fully deterministic

  // A finisher ALWAYS outranks a non-finisher, whatever the score.
  return [...finishers.sort(cmp), ...nonFinishers.sort(cmp)]
    .map((p, i) => ({ ...p, finalRank: i + 1 }));
}
```

**Why accuracy is inserted at step 2:** `score` already contains a speed component, so two players could tie
on points with different accuracy. Ranking the more accurate player higher keeps the feature honest about
what it rewards.

**Void conditions.** A tournament settles as `voided` (and the host's quota slot is **refunded**) when fewer
than 2 participants finish. Nobody is punished for friends who didn't show up.

### 12.4 Live standings

```
Redis, per tournament:
  ZSET  tn:{id}:board        member=userId   score = (score * 1e7) - totalElapsedMs
                             → one sorted read gives the correct order including the time tie-break
  HASH  tn:{id}:meta         status, startedAt, answeredCounts, version
  STR   tn:{id}:etag         bumped on any change → the HTTP ETag

GET /v1/tournaments/{id}/standings
  · reads the ZSET + meta (sub-millisecond)
  · returns 304 if If-None-Match matches the etag   ← most polls on a quiet board cost no body
  · Cache-Control: no-store (it is per-tournament live data, never CDN-cached)
```

Encoding both axes into one ZSET score keeps the live order identical to the final ranking for the first
three tie-break levels, so the leaderboard never visibly reshuffles at settle. `score * 1e7` leaves room for
up to ~10,000 s of elapsed time without collision.

**The standings are cosmetic.** Final results come from `settleScore` + `rankParticipants` over
`tournament_answers` at settle time (`06 §8.3`). If Redis is flushed mid-match, the race continues and the
result is unaffected — only the live board goes briefly stale.

### 12.5 ⭐ Learning integration (what makes this not trivia)

Invariant I3: every tournament answer writes to the one memory engine. But **tournament conditions are not
review conditions**, so the rating derivation differs from `§2.2`:

```ts
// packages/learning-engine/src/tournament/srs.ts
export function tournamentRating(a: AnswerFacts): 1|2|3|4 {
  const budget = a.timeBudgetMs * a.budgetMultiplier;
  if (!a.correct || a.timedOut) return RATINGS.HARD;        // 2 — NOT 'again'. See below.
  if (a.elapsedMs > budget * 0.70) return RATINGS.HARD;     // 2 — correct but near the buzzer
  return RATINGS.GOOD;                                       // 3 — never EASY under time pressure
}
```

**Why a tournament miss grades `HARD` and not `AGAIN`.** A miss under a 12-second clock, with a friend's boat
pulling ahead on screen, is much weaker evidence of forgetting than a miss in calm review. Grading `AGAIN`
would let one stressful race collapse a learner's whole schedule into relearning — the kind of bug that
quietly destroys trust in the SRS. So:

- the card is graded `HARD` (interval shortens, state preserved),
- **and** the item goes to the Mistake Ledger,
- **and** if the learner then misses it again in the calm post-match practice session, *that* answer grades
  `AGAIN` normally.

`EASY` is never awarded in a tournament for the same reason it is restricted in `§2.2`: speed under pressure
is not evidence of calm mastery.

**Post-match report assembly:**

```ts
export function buildReport(t: Tournament, me: Participant, all: Participant[]): Report {
  const mine = t.answers.filter(a => a.userId === me.userId);
  const finishers = all.filter(p => p.state === 'finished').length;

  return {
    rank: me.finalRank, score: me.score,
    accuracy: me.correct / me.answeredCount,
    avgMs: me.totalElapsedMs / Math.max(1, me.answeredCount),
    // every miss, with the correct answer and the Bangla explanation
    missed: mine.filter(a => !a.correct).map(a => ({
      ordinal: a.ordinal, exerciseId: a.exerciseId,
      wordId: a.wordId, skillId: a.skillId,
      explanationId: a.skillId ? explanationFor(a.skillId, 1) : null,
      // ⭐ the social-learning line: normalises mistakes and is what people screenshot
      groupMissed: t.itemStats[a.ordinal].correctCount,
      groupTotal: finishers,
    })),
    weakestSkill: argmin(skillAccuracy(mine)),
    // the primary CTA — the whole pedagogical payoff of the feature
    practiceCta: { wordIds: missedWordIds(mine), skillIds: missedSkillIds(mine) },
    // Return Race seed: items ≥50% of FINISHERS got wrong
    returnRaceOrdinals: t.itemStats
      .filter(s => s.correctCount < finishers / 2)
      .map(s => s.ordinal),
  };
}
```

The **Return Race** (`03 TN-12`) re-races only the group's collective misses. That is spaced repetition
wearing a grudge match's clothes, and it is why the feature is free of a host-quota charge: we never meter
the learning half.

### 12.6 Integrity

Tournaments have a leaderboard, so they attract manipulation. Each control below closes a specific attack:

| Attack | Control |
|---|---|
| **Pre-studying the items** | Item payload is delivered encrypted at T−10 s; the key is released at T−0 (`03 TN-6`). The DB enforces that `reveal_key` cannot exist before `started_at` (`06 §8.3`). |
| **Host stacks the deck** by studying a pack then hosting | The draw excludes anything **any** participant answered in the last 48 h, and the basis is the group's **median** θ, not the host's. |
| **Clock manipulation** to win the time tie-break | `elapsed_ms` comes from a **monotonic** clock (`performance.now()`-class), never wall time. The server caps each item at its budget and the total at the match duration, stores the pre-cap value in `elapsed_ms_raw`, and cross-checks claimed elapsed against its own receipt timestamps when the player is online. |
| **Implausibly fast answers** (automation, shoulder-surfing a second device) | Reuse `§8`'s per-item response-time percentile check against that item's own distribution. |
| **Multi-accounting** to farm pearls | Tournaments where ≥ 2 participants share a device `install_id` set `rewards_eligible = false`: the race still runs and still teaches, but no pearls or XP. Logged, not banned. |
| **League laundering** | Tournament XP does **not** count toward league XP (`§9.5`), consistent with the rule that rewarded-ad XP doesn't. |
| **Spam invitations** | Max 30 invites per tournament; per-host daily invite cap; non-followers can only be reached by code/link, never by push. |

```ts
export function capElapsed(raw: number, budgetMs: number, multiplier: number): number {
  return Math.min(Math.max(0, raw), Math.round(budgetMs * multiplier));
}
export function elapsedDivergenceFlag(claimedTotalMs: number, serverSpanMs: number): boolean {
  if (serverSpanMs <= 0) return false;              // fully offline run — nothing to compare
  return claimedTotalMs < serverSpanMs * 0.75;      // claims to have been much faster than observed
}
```

As everywhere else (`§8`), integrity signals **flag for human review**; they never auto-ban. The worst case
for an honest learner wrongly accused is far more costly than one undeserved win in a friends' race.

### 12.7 Host quota

```ts
// packages/learning-engine/src/tournament/quota.ts
export const HOST_WINDOW_DAYS = 7;

export const MAX_AD_GRANTS_PER_WINDOW = 3;

export function hostQuotaState(
  startedTimestamps: Date[],   // quota-consuming starts, newest first
  adFreeLimit: number,         // entitlement: free 3, super 9999
  adGrantsUsed: number,        // rewarded-ad-funded hosts already used this window
  clock: Clock,
): QuotaState {
  const cutoff = new Date(clock.now().getTime() - HOST_WINDOW_DAYS * 86_400_000);
  const inWindow = startedTimestamps.filter(d => d > cutoff);
  const used = inWindow.length;
  const adGrantsLeft = Math.max(0, MAX_AD_GRANTS_PER_WINDOW - adGrantsUsed);
  const oldest = inWindow.at(-1);

  const adFreeRemaining = Math.max(0, adFreeLimit - used);
  return {
    used,
    adFreeRemaining,
    adGrantsLeft,
    // can the learner host RIGHT NOW, and on what terms?
    canHostFree: adFreeRemaining > 0,
    canHostWithAd: adFreeRemaining === 0 && adGrantsLeft > 0,
    // a ROLLING window: a slot returns 7 days after the race that used it,
    // never a hard monthly cliff with a dead week at the end
    nextFreeSlotAt: adFreeRemaining === 0 && oldest
      ? new Date(oldest.getTime() + HOST_WINDOW_DAYS * 86_400_000)
      : null,
  };
}
```

**Quota rules**
- Three states, and the UI must show whichever applies: **host free** (allowance left) · **host by watching
  an ad** (allowance used, ad grants left) · **wait or subscribe** (both used, with a concrete
  `nextFreeSlotAt` date). Never a bare "upgrade to continue".
- A rewarded-ad host slot is granted only after **server-side verification** of the ad (`08 §3.1`), and the
  grant is recorded so the per-window cap is enforced server-side.
- If the ad fails to load or fill, **the host is not punished**: show the wait/subscribe state with the real
  date, never a dead end. Ad availability in Bangladesh is not guaranteed (`08 §3.4`).
- Consumed at **start**, not at creation — an abandoned lobby costs nothing.
- **Refunded** if the tournament voids with fewer than 2 finishers.
- A **Return Race never consumes a slot** (`03 TN-12`).
- **Joining is never metered** (`PLAN.md` D15).
- The UI always shows `remaining` and, when exhausted, `nextSlotAt` as a concrete date — never a bare
  "upgrade to continue".

### 12.8 Rewards

```ts
export const TOURNAMENT_PEARLS = { 1: 25, 2: 15, 3: 10 } as const;
export const PEARLS_FINISH = 5;
export const PEARLS_HOST   = 5;

export function tournamentRewards(p: SettledParticipant, t: Tournament) {
  if (!t.rewardsEligible || p.state === 'dns') return { pearls: 0, xp: 0, gp: 0 };
  const pearls = (TOURNAMENT_PEARLS[p.finalRank as 1|2|3] ?? 0)
               + (p.state === 'finished' ? PEARLS_FINISH : 0)
               + (p.isHost ? PEARLS_HOST : 0);
  return {
    pearls,
    xp: p.correct * C.xp.perCorrect + (p.finalRank === 1 ? 15 : 0),  // excluded from league XP
    gp: 0,   // GP arrives via the normal per-answer path, under the daily cap (12.9)
  };
}
```

### 12.9 Interaction with the rest of the engine

| System | Interaction |
|---|---|
| **SRS** | Every answer grades a card per `§12.5`. Misses enter the Mistake Ledger. |
| **GP / Forest** | Tournament answers count as `review` events toward GP, under the existing 30/day sub-cap and 110/day total cap (`§13.1`). A tournament cannot be used to sprint a tree. |
| **θ / ability** | Tournament answers **do not update θ** (`§4.2`). Time pressure makes them a poor ability signal, and a competitive context invites deliberate sandbagging. |
| **Streak** | A completed tournament counts toward the streak only if it is ≥ 10 items — enough to be real learning, consistent with the 5-review floor in `§9.3`. |
| **Leagues** | Tournament XP is excluded (`§9.5`). |
| **Quests** | A `tournament_played` daily quest exists; a `tournament_won` one does not — winning depends on opponents, and an unreachable quest is demotivating (`§9.6`). |
| **Hearts** | Disabled in tournaments, like exams. |
| **Topics** | A topic is only a filter over the same pool (`§12.1.2`); it changes nothing about scoring, ranking or SRS integration. Topic selection is recorded on the tournament so repeat-rate per topic can be measured (`03 FQ9`). |
| **Ads** | A rewarded ad can grant a host slot (`§12.7`); an interstitial may follow the report screen. Neither ever appears in the join path, lobby, countdown, race, podium, or before the report (`08 §3.4`). |
| **Entitlements** | `tournament_host_per_week` (`08 §6`). |

---

## 13. Forest maths

### 13.1 GP accrual with caps

```ts
// forest/gp.ts
export const GP_WEIGHTS = {
  lesson: 8, perfect_lesson: 4, review: 1, word_matured: 12,
  speaking: 3, writing: 6, daily_goal: 6, all_quests: 5,
  streak: 4, milestone_exam: 60, checkpoint: 15,
} as const;

export const GP_SUB_CAPS = {
  review: 30,     // max 30 reviews counted per day
  speaking: 5,    // max 5 scored speaking attempts per day
  writing: 2,
} as const;

export const GP_DAILY_CAP = 110;

export function computeDailyGp(e: DayEvents, alreadyAwardedToday: number) {
  let raw = 0;
  raw += e.lessons              * GP_WEIGHTS.lesson;
  raw += e.perfectLessons       * GP_WEIGHTS.perfect_lesson;
  raw += Math.min(e.reviews,  GP_SUB_CAPS.review)   * GP_WEIGHTS.review;
  raw += e.wordsMatured         * GP_WEIGHTS.word_matured;
  raw += Math.min(e.speakingScored70Plus, GP_SUB_CAPS.speaking) * GP_WEIGHTS.speaking;
  raw += Math.min(e.writingScored, GP_SUB_CAPS.writing)         * GP_WEIGHTS.writing;
  if (e.dailyGoalMet)   raw += GP_WEIGHTS.daily_goal;
  if (e.allQuestsDone)  raw += GP_WEIGHTS.all_quests;
  if (e.streakActive)   raw += GP_WEIGHTS.streak;
  raw += e.milestoneExamsPassed * GP_WEIGHTS.milestone_exam;
  raw += e.checkpointsPassed    * GP_WEIGHTS.checkpoint;

  const headroom = Math.max(0, GP_DAILY_CAP - alreadyAwardedToday);
  return { awarded: Math.min(raw, headroom), raw, capped: raw > headroom };
}
```

**Invariants (property-tested):** GP is never negative · daily total never exceeds 110 · `gp_events` sum
always equals `trees.gp` for that tree · a `word_matured` event fires at most once per word per user, ever.

### 13.2 Stage thresholds and continuous growth

```ts
// forest/tree.ts
export const STAGE_THRESHOLDS = [0, 60, 200, 600, 1400, 2600] as const;  // 6 stages (03 §7.4)
export const SPECIES_ORDER = ['hijol', 'koroch', 'sundari', 'bot'] as const;

export function treeVisual(gp: number) {
  const stage = STAGE_THRESHOLDS.filter(t => gp >= t).length - 1;
  const lo = STAGE_THRESHOLDS[stage];
  const hi = STAGE_THRESHOLDS[stage + 1] ?? lo + 1400;
  const within = Math.min(1, (gp - lo) / (hi - lo));
  return {
    stage, within,
    scale:     0.22 + stage * 0.15 + within * 0.14,
    leafCount: Math.round(6 + stage * 22 + within * 20),
    fishCount: Math.min(9, Math.floor(stage * 1.6 + within * 2)),
    complete:  stage >= 5,
  };
}
```

At the cap of 110 GP/day a tree completes in ~24 days; at a realistic 55–65 GP/day, **~44 days**. That is
the intended rhythm: roughly one tree per six weeks.

### 13.3 Wilt (invariant I4)

```ts
// forest/wilt.ts
export const VIGOUR_FLOOR = 40;

export function wiltVigour(daysInactive: number, onVacation: boolean, frozen: boolean): number {
  if (onVacation || frozen) return 100;
  if (daysInactive <= 0)  return 100;
  if (daysInactive === 1) return 95;
  if (daysInactive <= 3)  return 80;
  if (daysInactive <= 7)  return 60;
  if (daysInactive <= 14) return 45;
  return VIGOUR_FLOOR;                   // never below 40 — the tree never dies
}

export function recoverVigour(current: number): number {
  return Math.min(100, current + 10);    // +10 pp per active day
}
```

**GP, stage, word count and the journal are never reduced.** Only `vigour` — a purely visual property —
responds to absence.

**How the two combine** (`24 §5` P92): the `tree-wilt` job replays the learner's last
`C.forest.wiltLookbackDays` days. A missed day sets `vigour = min(vigour, wiltVigour(missedSoFar))`; an
active day sets `vigour = recoverVigour(vigour)`. A day covered by a streak freeze or vacation is not
missed. Today counts only once it is active. Every tree in the forest takes the same value.

### 13.4 Forest score

```ts
// forest/forestScore.ts
const STAGE_WEIGHT   = [0, 1, 3, 8, 18, 30] as const;
const SPECIES_WEIGHT = { hijol: 1.0, koroch: 1.4, sundari: 1.9, bot: 3.0 } as const;

export function forestScore(f: Forest): number {
  const completed = f.trees
    .filter(t => t.sealed)
    .reduce((sum, t) => sum + STAGE_WEIGHT[t.stage] * SPECIES_WEIGHT[t.species], 0);
  const active = (f.activeTree?.gp ?? 0) / 100;
  const words  = f.totalMaturedWords / 10;
  return Math.round(completed + active + words);
}
```

Trees cannot be bought, skipped, or accelerated with money (`PLAN.md` D11). That is what makes the number
mean something — and therefore what makes it worth sharing.

---

## 14. Numeric constants, in one place

```ts
// packages/learning-engine/src/constants.ts — the ONLY place these live.
// Changing any of these requires a founder-visible note in 10-ROADMAP.md.
export const C = {
  srs: { maturityDays: 21, requestRetention: 0.90, maxInterval: 365,
         leechLapses: 8, maxReviewsPerSession: 40, personaliseAfterReviews: 400 },
  ability: { thetaMin: -3.5, thetaMax: 3.5, damp: 0.85, maxSessionDelta: 0.35,
             placementSeStop: 0.35, placementMaxItems: 25, placementCeilingBand: 'medium', placementCeilingSub: 3,
             placementAttemptTtlMs: 86_400_000, placementRetakeMs: 2_592_000_000 },  // AQ19
  selection: { targetSuccess: 0.85, successBandLow: 0.80, successBandHigh: 0.88,
               minItems: 12, maxItems: 18, maxSameTypeRun: 2 },
  scoring: { shortAnswerMaxChars: 4, shortAnswerMinChars: 3, errorSpanMinOverlap: 0.6 },
  speech: { freeDailyQuota: 20, superDailyQuota: 200, minObsForDisplay: 4,
            ewmaAlpha: 0.25, weakThreshold: 65, strongThreshold: 80 },
  writing: { freeDailyQuota: 2, superDailyQuota: 20, maxFixesShown: 3, humanSpotCheckRate: 0.05 },
  xp: { perCorrect: 2, completion: 10, perfect: 10, comboStart: 5, comboMax: 1.5, firstToday: 5 },
  goals: { casual: 25, regular: 50, serious: 110, intense: 170 },
  goalMinutes: { casual: 5, regular: 10, serious: 20, intense: 30 },
  hearts: { max: 5, refillMs: 9_000_000, loseOnAttemptNo: 2, newUserGraceDays: 3 },
  streak: { repairWindowHours: 48, freeRepairEveryDays: 30, repairCostPearls: 100,
            atRiskHourLocal: 20.5, maxVacationDaysPerYear: 14,
            freezeEarnEveryDays: 10, freezeMaxHeld: 2 },            // GM-3, GQ26
  gp: { dailyCap: 110, subCaps: { review: 30, speaking: 5, writing: 2 } },
  checkpoint: { passRatio: 0.7, repairLessons: 3 },  // GQ25 — CHECKPOINT in code
  offline: { packPruneAfterDays: 30 },               // 03 PA-6, 24 §5 P97 — idle days
  myWords: { maxPhraseWords: 4, minStemChars: 3 },   // 02 §6.6, 24 §5 P121 — phrase vs sentence; lemma guess
  time: { maxClientLagDays: 7 },                     // 05 §16 AQ30, 24 §5 P131 — client times clamped to [now − 7 d, now]
  sync: { batchSize: 50, backoffBaseMs: 1_000, backoffMaxMs: 300_000, intervalMs: 60_000 }, // 05 §8.2 — outbox batch, backoff, loop timer
  notebook: { autosaveDebounceMs: 1_500, searchDebounceMs: 300, pullPageSize: 100,
              pullMaxPages: 20, bodyFetchMax: 30 },  // 03 RV-7, 24 §5 P126 — editor autosave, search, catch-up
  forest: { stageThresholds: [0, 60, 200, 600, 1400, 2600], vigourFloor: 40, recoverPerDay: 10,
            vigourThrivingAt: 80,    // display word only: thriving / resting (I4)
            wiltLookbackDays: 60 },  // days the wilt job replays (§13.3)
  league: { divisionSize: 30, promote: 7, demote: 5, tiers: 8, minDivisionSize: 10 },
  tournament: {
    targetSuccess: 0.75, sharedReviewRatio: 0.60, recentExposureHours: 48,
    liveMinPlayers: 2, liveMaxPlayers: 10, windowMinPlayers: 2, windowMaxPlayers: 30,
    itemCounts: [10, 15, 20, 30], defaultItemCount: 15,
    durationsS: [120, 180, 300],
    lobbyExpiryMin: 15, maxWindowHours: 24, countdownRevealLeadS: 10,
    correctBase: 100, maxSpeedBonus: 50, streakEvery: 5, streakBonus: 50,
    handicapMultiplier: 1.25, nearBuzzerFraction: 0.70,
    hostWindowDays: 7, freeHostPerWindow: 3, maxAdGrantsPerWindow: 3,
    poolHeadroom: 3, defaultTopic: 'mixed',
    pearls: { first: 25, second: 15, third: 10, finish: 5, host: 5 },
    maxInvitesPerTournament: 30, streakQualifyingItems: 10,
    elapsedDivergenceRatio: 0.75, groupMissThreshold: 0.5,
  },
  notify: { maxPushPerDay: 2, maxEmailPerWeek: 4, defaultHourLocal: 19,
            sendTimeMinSessions: 20, quietStart: 0, quietEnd: 6,
            // T-055a (24 §5 P118): NT-2 at 20:30 local for a streak ≥ 3; NT-4 at ≥ 20 due,
            // 2 idle days, max 2 per 7 days; a slot may send up to 60 min late, once;
            // stage-ups are looked for 120 min back; 3 drafted practice variants.
            streakRiskMinuteLocal: 1230, streakRiskMinLength: 3,
            reviewsDueMin: 20, reviewsIdleDays: 2, reviewsMaxPerWindow: 2, reviewsWindowDays: 7,
            slotWindowMinutes: 60, stageUpLookbackMinutes: 120, practiceVariants: 3,
            fallbackTzOffsetMinutes: 360 },
  integrity: { voidAtSeverity: 8, reviewAtSeverity: 4, fastResponsePctl: 0.15,
               similarityThreshold: 0.95 },
} as const;

/** `09 §5.2`: content-quality dashboard. Nothing is flagged under minAttempts. */
export const CONTENT_QUALITY = {
  minAttempts: 50, tooEasyAbove: 0.95, tooHardBelow: 0.35, minDiscrimination: 0.3,
} as const;

/** `09 §4.1` / `21 §9`, NQ5: what every sense needs before the word editor approves. */
export const WORD_LIVE = {
  minGlossesPerSense: 2, minExamplesPerSense: 2,
} as const;

/** `03 AS-6` / `AS-7`, AQ27. Report window, the per-session minute cap, and the
 *  fetch margin. `skillPriorTheta` is `ability_estimates.theta`'s default when a
 *  skill has no row. `fetchMarginHours` is the span from UTC−12 to UTC+14, so a
 *  session's recorded offset is never cut off before the engine places its day. */
export const REPORT = {
  weekDays: 7, monthDays: 30, sessionMinutesCap: 60, skillPriorTheta: -1.5,
  fetchMarginHours: 26,
} as const;
```

---

## 15. Open questions

| # | Question |
|---|---|
| GQ1 | `requestRetention = 0.90` is the FSRS default. For a gamified app with a daily-goal cap, 0.87 reduces daily review load ~15% at a small retention cost. Worth an A/B test once there are 10 k users. |
| GQ2 | Is `TARGET_SUCCESS = 0.85` right for this market? Test 0.82 vs 0.85 vs 0.88 on D7 retention. |
| GQ3 | GP daily cap of 110 means a ~44-day tree. Test 36 vs 44 vs 56 days on D30 retention — this is the single highest-leverage tuning parameter in the product. |
| GQ4 | Should league XP exclude *review* XP as well as ad XP, to stop pure-review grinding for rank? Leaning no (reviews are the best behaviour), but watch for abuse. |
| GQ6 | Tournament `targetSuccess = 0.75` — is that the right spread? Too low and beginners feel battered; too high and the race is a typing contest. A/B 0.70 / 0.75 / 0.80 on tournament repeat-rate, not on win-rate. |
| GQ7 | Does grading a tournament miss as `HARD` rather than `AGAIN` (`§12.5`) actually preserve retention? Compare 30-day retention of words first missed in a tournament against words first missed in calm review. If tournament-missed words retain worse, tighten toward `AGAIN`. |
| GQ8 | Should tournament answers update θ after all (`§12.9`)? They are a biased signal, but excluding them means a heavy tournament user's θ goes stale. Possible middle path: update θ at **half weight** with no session cap. Needs data. |
| GQ5 | Self-hosted GOP migration: confirm the Azure→local score mapping holds across Bangla-accented speech specifically, using our own opted-in recordings, before switching anything learner-visible. |
| GQ9 | `§9.6` says the skill quest is "biased toward the learner's WEAKEST skill" with no magnitude, and does not say what happens when a category has no eligible quest. T-038a implements a ×2 weight on the weakest skill's quests (`C.quests.weakestSkillWeightMultiplier`) and leaves an empty category's slot empty (fewer than 3 quests, never two from one category). Both `TODO(spec)`. Confirm or replace. ✅ **Decided 2026-11-17 (founder):** keep **×2**; a category with no eligible quest is **backfilled from the volume category**, so a learner always gets 3 quests. **Done (FU-1):** `drawDailyQuests` marks a backfilled quest `backfilledFrom: 'volume'`. |
| GQ10 | `quests.metric` (`06`) lists its values only in a comment (`lessons`, `xp`, `reviews`, `speaking_attempts`, `accuracy`, `friend_beat`), and `§9.6` names categories with metrics the comment lacks (minutes, listening, writing, perfect lesson, mistake-ledger clear). T-038a maps: volume ← `lessons`, `xp`, `minutes`; skill ← `speaking_attempts`, `listening_attempts`, `writing_attempts`, `reviews`; quality ← `accuracy`, `perfect_lesson`, `mistake_ledger_clear`; social ← `friend_beat`. Should `quests.metric` get a CHECK constraint with this vocabulary? ✅ **Decided 2026-11-17 (founder):** **yes** — a CHECK on `quests.metric` with these 11 values, moved together with a Zod enum and `QUEST_METRICS` (the same three-way rule as exercise types). **Done (FU-5):** `migrations/0007_quest_metric_check.sql`, `QuestMetric` in `packages/schemas`; parity tests in `packages/db` and `apps/api`. |
| GQ11 | `§2.6`'s per-skill diversity cap in the review queue needs a skill for every card, but a `word_sense`, `phoneme` or `collocation` card has none. T-030a groups a word-sense card by its own sense id (so the cap never binds on vocabulary) and a skill card by the skill's slug. Should vocabulary be grouped — by unit, by topic, by CEFR band — so one session cannot be 30 words from the same lesson? `TODO(spec)` in `review.service.ts` `skillKeyFor`. ✅ **Decided 2026-11-17 (founder):** a word-sense card is grouped by the **earliest unit** that introduces it (via `lesson_words`). Phoneme and collocation cards keep their own key. **Done (FU-2):** `listEarliestUnitsForSenses` (live lessons in live units, `role = 'teaches'`, matched on the sense or on its word when `sense_id` is null; lowest `units.ordinal`, then id); key `unit:<id>`, falling back to `word_sense:<id>`. |
| GQ12 | A due card with **no live exercise** (all its items archived, or a phoneme/collocation card, which has no exercise target at all) — T-030a leaves it out of `cards` but counts it in `dueTotal`, so the badge can say 5 while the session shows 4. Should such a card be hidden from the badge, pushed back a day, or flagged to the content-quality dashboard? `TODO(spec)` in `review.service.ts`. ✅ **Decided 2026-11-17 — delegated by the founder to Claude, industry practice (Anki/Duolingo):** `dueTotal` counts only cards the session can serve. A due card with no live exercise is left out of the badge and listed on the content-quality dashboard (`T-072`); it is never rescheduled without a review. **Done (FU-2):** unservable cards are dropped before `buildReviewQueue`, so they take no slot and are not in `dueTotal`; the dashboard listing is `T-072`. |
| GQ13 | `GradeCardResponse.xpAwarded` exists, but `§9.1` defines XP only per lesson session. How much XP does one graded review card earn? ✅ **Decided 2026-11-18 (founder):** **2 XP per correct review card** — `§9.1`'s base rate, with no completion, perfect, combo or first-today bonus; 0 for a wrong one. Reviews therefore count toward the daily goal, as `§9.1` intends. GP stays as `§13.1` says (1 per review, sub-capped at 30/day; 12 on maturity). **Done (T-030b):** `reviewReward` in `gamify/reviewReward.ts`. |
| GQ14 | AQ4 ("≤ 4 characters accept exactly one edit") also covers **1- and 2-letter answers**, where one edit is a different word: `I` is accepted for `a`, `in` for `on`, `at` for `it`. Should the one-edit rule start at 3 characters (1–2-letter answers exact only)? Raised by the supervisor while landing FU-1. | ✅ **Decided 2026-11-18 — delegated to Claude (recommended default):** the one-edit rule applies to targets of **3–4** code points; **1–2-letter targets are exact-only** (`C.scoring.shortAnswerMinChars = 3`), because one edit there is another word. |
| GQ15 | `complete` returns `nextSuggestion` (`05 §4.4`) with no rule for choosing it. ✅ **Decided 2026-11-18 (founder):** due review cards → `review`; otherwise daily goal not met → `lesson` (the next lesson on the path); otherwise `rest`. `mistake_ledger` is unused until T-045. **Done:** `completeLesson` in `gamify/completion.ts`. | |
| GQ16 | A tree at stage 5 (2,600 GP) is complete, and `03 §7` has the learner tap a seed to plant the next. Where does GP go in between? ✅ **Decided 2026-11-18 (founder):** it **stays on the full tree** — recorded in the ledger (I4), no visual change, no further stage pearls; the UI nudges the learner to plant. **Done:** `completeLesson`. | |
| GQ17 | `§9.2` pays streak-milestone pearls (7/30/100/365) but does not say whether a learner who breaks and regrows a streak earns the same milestone again. Not built in T-026: a break-and-regrow loop would farm 25 pearls per week. Raised by the supervisor, 2026-11-18. | ✅ **Decided 2026-11-18 — delegated to Claude (recommended default):** each milestone pays **once per learner, ever** — when `longestLength` first crosses 7 / 30 / 100 / 365. A regrown streak earns none again; achievements can still celebrate it. Built in `completeLesson` (`streak_milestone` pearls). |
| GQ20 | How does a daily quest's progress get counted, and which of the 11 metrics can v0.1 count at all? | ✅ **Decided 2026-11-18 — delegated to Claude (recommended default):** progress is **derived on read** from the day's ledgers (`user_xp_daily` lessons / xp / reviews, `xp_events` `perfect` rows), so it is right however late the quest was assigned and can never disagree with the ledgers. Only `lessons`, `xp`, `reviews`, `perfect_lesson` are drawn (`TRACKED_QUEST_METRICS`); the rest have no source yet (no session timer, no speaking/listening/writing graders, T-045, no friends in v0.1, accuracy not stored per session) and `§9.6` forbids an unreachable quest. |
| GQ21 | `03 GM-8` has a chest for all three quests but no API, no per-quest reward rule and no title source. | ✅ **Decided 2026-11-18 — delegated to Claude (recommended default):** `GET /v1/quests/today` assigns on first read; `POST /v1/quests/chest/claim` (Idempotency-Key) pays the chest once — **15 pearls** (`§9.2`) + the **5 GP** `all_quests` term (capped). No per-quest reward in v0.1 (the `reward_*` columns stay 0). Titles come from `translations` (`entity_type = 'quest'`, `field = 'title'`, bn + en); a quest without both is never drawn (I1). A claim before every quest is done is `QUEST_NOT_COMPLETE` (422, new code with bn/en copy). |
| GQ22 | `03 GM-10` approves 20 achievements but leaves the metric names to T-039, and the `Achievement` DTO carried server-side titles. | ✅ **Decided 2026-11-18 — delegated to Claude (recommended default):** the 20 are reference data (`0010_achievements_v01.sql`); `criteria.metric` ∈ `ACHIEVEMENT_METRICS` (lessons_completed, words_introduced = word senses past `new`, perfect_lessons, srs_reviews, longest_streak, goal_days, journal_words, max_tree_stage, trees_completed; units_completed, mistake_ledger_exits, reading_passages, grammar_topics read 0 until their features exist). Unlocks are **derived** after every reward and recorded once (PK); pearls paid once (`achievement:<id>` on the wallet ledger). The DTO is key-only — the client localises `achievement.<slug>.title` / `.desc` (I1); bn descriptions await the I6 read. |
| GQ23 | The lesson screen's walk through the queue is not specified: what happens to a missed item, and when a lesson ends, given that `complete` needs every queued item answered correctly once (`24 §5` P37). | ✅ **Decided 2026-11-18 — delegated to Claude (recommended default):** items are shown in `create`'s order; a miss shows the feedback (and the correct answer), then the item goes to the **end** of the remaining queue with `attemptNo + 1`; a correct answer removes it. The lesson ends when nothing remains, then the client calls `complete`. **Done (T-027b):** `apps/mobile/src/lesson/queue.ts`. |
| GQ25 | `02 §8.2`'s unit checkpoint (15 items, 70%) "unlocks next unit" yet is "never a hard block", and offers "a targeted 3-lesson repair set" without saying what the 70% is measured on, how the set is chosen, or how often its GP (`GP_WEIGHTS.checkpoint`, 15) is paid. ✅ **Decided 2026-11-19 — delegated to Claude (recommended default):** (1) the score is the share of the checkpoint's items right on their **first** attempt — a GQ23 retry that comes right later is learning, not prior knowledge; pass at `CHECKPOINT.passRatio` 0.7, whole percent rounded down. (2) **Never a hard block:** a checkpoint completes like any lesson and the path moves on whatever the score (P60); pass/fail decides only the GP and the repair offer. (3) The checkpoint GP is paid on the **first pass of that checkpoint, ever**, under the daily cap; "paid before" is read from the GP ledger — a `checkpoint` row whose `ref_type = 'lesson_session'` points at any session of that checkpoint lesson — so a replay cannot pay twice. (4) On a fail, the repair set is up to `CHECKPOINT.repairLessons` (3) lessons of the same unit that teach the missed items' words or skills, most misses first, then teaching order, then id; a lesson covering no miss is never offered. **Done:** engine `checkpointOutcome`, `repairLessons`, `checkpointGpDue`, `completeLesson`'s `checkpointPassedFirstTime`; `complete` returns `checkpoint: { scorePercent, passed, repairLessonIds }` (null for any other lesson). A repair lesson covers an item when it teaches the item's **word** — skills are not matched in v0.1. |
| GQ24 | `§3.2` grades `error_correct` by "span overlap ≥ 60% **and** corrected text fuzzy-matches", but does not say what overlap is measured against, nor what "corrected text" is. Measured against the key's span alone, tapping the whole sentence always "finds" the mistake. | ✅ **Decided 2026-11-19 — delegated to Claude (recommended default):** overlap is **intersection over union** of the tapped span and `answer_key.span` (half-open character ranges), so a tap more than twice the mistake's length fails; `C.scoring.errorSpanMinOverlap = 0.6`. The corrected text is the learner's **replacement for the span**, fuzzy-matched (`§3.3`, incl. AQ4/GQ14) against `correct` ∪ `alternates`; a typo there is a correct `typo`. Both conditions must hold. The answer is `{ kind: 'span_and_text', span, text }` (already in `SubmittedAnswer`) and counts as production. **Done:** engine `gradeAnswer` + `spanOverlap` with property tests. |
| GQ18 | `§5.2` builds a lesson queue of `n` items with `newItemRatio` of them new, but v0.1 has no tiers and lessons are authored at 12–18 items. How are due cards mixed in? | ✅ **Decided 2026-11-18 — delegated to Claude (recommended default):** every live lesson item is kept, in authored order; due cards are added on top — `round(L × (1 − r) / r)`, clamped so the queue stays within `C.selection.maxItems` — chosen exactly as the review queue chooses (servable, overdue-first, per-skill cap, `mcq_text` only until T-027/T-028); spread through the gaps, never first or last; type runs repaired. `r = 0` is a review-only lesson; a lesson under 2 items appends its reviews. Tier substitution, first-easier/last-harder, phoneme drills and `§5.4` within-session adaptation wait for tiered content. The queue is stored at create (DBQ9). **Done (T-026a):** `buildLessonQueue`, `reviewSlotCount`. |
| GQ19 | How do hearts persist across a lesson? | ✅ **Decided 2026-11-18 — delegated to Claude (recommended default):** in `hearts_state`; the engine decides (`heartsEnabled` with the real account age in whole 24 h days, `applyWrongAttempt`, `spendHeart`); a lesson's own `hearts_enabled` also gates; the heart is spent only after the review row is written, so a replay cannot spend it twice; at 0 hearts `answers` refuses with `OUT_OF_HEARTS` before writing. **Done (T-026a).** |
| GQ26 | `03 GM-3` gives free learners "1 freeze per 10 days of streak, max 2 held", and `§9.3` spends them, but nothing said when one is earned. Found 2026-12-03: freezes were spent but never granted, so `streaks.freezes_held` stayed 0 for everyone. | ✅ **Decided 2026-12-03 — delegated to Claude (recommended default):** one freeze when the streak **reaches** a multiple of `streak.freezeEarnEveryDays` (10) — on an ordinary extension, on a freeze-covered day, or on a repair that restores to such a length — while fewer than `streak.freezeMaxHeld` (2) are held. A freeze-covered day spends first, then earns, so a learner at the cap who lands on a 10th day keeps 2. Replaying a day earns nothing (`resolveStreak` returns early). A broken-and-regrown streak earns again at its own 10th day, which is still one per 10 days of streak. No ledger row: `streak_events.kind` has no earned kind, and the count lives on `streaks.freezes_held` as before. Super's "2/month, hold 4" waits for Super. Built in `gamify/streak.ts` (`withEarnedFreeze`). |
| GQ27 | `20 MN-7` sells "8 cosmetic items" and `§9.2` prices the kinds (fish skin / pot / lantern 120–600, seasonal tree colourway 800), but no doc names the eight or prices each. Found building T-037a, 2026-12-04. | ✅ **Decided 2026-12-04 — delegated to Claude (recommended default; founder may rename or reprice — the price band is the economy's one lever):** `SHOP_CATALOGUE` in `constants.ts`, cheapest first — `pot_terracotta` 120 · `lantern_paper` 150 · `fish_skin_moonlight` 250 · `pot_nakshi` 300 · `lantern_hurricane` 400 · `fish_skin_golden` 600 · `colourway_monsoon` 800 · `colourway_boishakh_bloom` 800 (two of `03 §7`'s three colourways). Coral, profile frames and the water tint (`03 MN-7`, `06 §8.2`) are not sold: `§9.2` prices none of them. Keys are permanent once owned (P104); names are client i18n (`shop.item.<key>`), not yet written. Marked `TODO(spec)` in code. |
| GQ28 | What does **owning** a cosmetic do? `06 §8.2` has `user_forests.cosmetics` `{waterTint, lanterns[], fishSkins[]}` and `trees.cosmetics` `{pot, coral[], lantern}`, but no doc says how an item is equipped, on which tree, whether a pot or lantern moves with the active tree, or whether a seasonal colourway (the `trees.variant` comment says "for post-Bot trees") can be applied to a Hijol at all — and v0.1 authors Hijol only (`20 §3.3`). | ✅ **Decided 2026-12-05 by the founder** (Claude's recommendation): forest-wide items (water tint, lanterns, fish skins) apply to the whole forest; a pot or tree lantern belongs to the tree it is put on and stays with that tree. Items are equipped from a "Decorate" sheet. Not covered by this decision: coral, and whether a seasonal colourway (`trees.variant`) applies to a Hijol. Implementation: not started. |

### 15.1 Raised while implementing the engine (2026-11-10)

| # | Question | Status |
|---|---|---|
| **AQ1** | **`canonicalizeBn` treats the hasanta (U+09CD) as optional**, which goes beyond the seven equivalence classes `§3.4` lists. A decomposed conjunct is the same word with its binder missing — শবদ for শব্দ, কষমা for ক্ষমা — and a Bangla keyboard drops it easily; `§3.4` requires "missing hasanta" among the test vectors and states the invariant that a Bangla spelling slip must never be marked wrong when the skill under assessment is English comprehension. No pair of distinct Bangla words differs only by a hasanta, so nothing is conflated. **Confirm, and add it to the `§3.4` class list if so.** | ✅ **Decided 2026-11-17 (founder):** ratified — "missing hasanta" is a `§3.4` equivalence class |
| **AQ2** | **Romanised input is genuinely ambiguous, so the transliterator returns a candidate SET** (`avroCandidates`) and an answer is accepted if any reading matches. Three ambiguities are handled: `ch` as চ or ছ ("mach"/"machh" for মাছ), a trailing `o` as the inherent vowel or ো ("bhalo" for ভাল or ভালো), and `oi` after a consonant as the ৈ kar or consonant + independent ই ("boi" for বৈ or বই). Avro's `'` separator is honoured. **13 of 14 hand-checked romanised words now resolve**; the miss is `school` → স্চুল, an English loanword a learner would type `skul`. Is accepting every reading the right trade, or should the stricter Avro reading win and the rest fall to the fuzzy pass? | ✅ **Decided 2026-11-17 (founder):** ratified — accept any reading |
| **AQ3** | `§3.4`'s sketch compares the raw input against the target in its fuzzy pass. That comparison is meaningless for romanised input — ASCII `mach` against মাছ scores ~0 similarity. The implementation fuzzy-matches the **transliterated** forms as well. Worth correcting in `§3.4`'s code block. | implemented |
| **AQ4** | `§3.3` and `§3.4` set the fuzzy thresholds at 0.85 (English) and 0.82 (Bangla) of normalised Levenshtein similarity. **Short words are penalised hard by that metric**: a single-character slip in a 3-character word scores 0.67 and is rejected, while the same slip in a 10-character word scores 0.90 and is accepted. Much of the v0.1 vocabulary is short. Consider a length-aware rule — for example, allowing one edit outright up to 4 characters — and tune it against real answers once there are some. | ✅ **Decided 2026-11-17 (founder):** words of **≤ 4 characters accept exactly one edit**; longer words keep 0.85 / 0.82. **Done (FU-1):** `C.scoring.shortAnswerMaxChars`; length in code points of the normalised (English) / canonical (Bangla) target — see GQ14 |
| **AQ5** ⚠️ | **`clientTs` alone is not a total order, so "replay reproduces the card" does not hold as written.** `11 §8.2` requires that replaying a review log in `clientTs` order always reproduces the same card state. A property test falsified it on the first run with two reviews at the same millisecond: `Array.prototype.sort` is stable, so a batch that arrives reversed replays in a different order and produces a different card. Two answers submitted offline in the same millisecond is an ordinary occurrence, not a contrived one. **Fixed in the engine** — `ReplayEntry` now carries a `sequence` tiebreaker and `compareReplayEntries` is a genuine total order; ring 2 passes `srs_reviews.id`, which is a UUIDv7 and therefore already time-ordered and unique (`06 §0`). **`11 §8.2`'s wording should be corrected to "in (clientTs, id) order".** | ✅ fixed, doc wording to update |
| **AQ6** | **`ts-fsrs@6` does not honour `maximum_interval` on the `fsrs().next()` path.** With `maximum_interval: 365`, an `EASY` on a card reviewed 388 days late returns `scheduled_days: 375`. The v6 clamp lives in `schedulerMaximumIntervalMiddleware`, which the `fsrs()` entry point does not wire in. `§2.1` sets the limit to 365 and `06 §7.1` stores it per learner, so the library's answer violates stated policy. The adapter now clamps both `scheduledDays` and `due` — absorbing exactly this kind of library behaviour is what the adapter boundary is for. | ✅ fixed in the adapter |
| **AQ7** ⚠️ | **`ts-fsrs@6` is FSRS-6, not the FSRS-5 that `PLAN.md` D6 names**, and its `w` vector is **21** parameters rather than FSRS-5's 19. `srs_parameters.weights` is `real[]` with no length constraint so it stores either, but `§2.5`'s optimiser output and its ±40% clamp are now over 21 weights. Separately, **`fsrs().next()` is marked deprecated** in favour of `DefaultScheduler(params).review({...})`. The adapter deliberately stays on `next()`, and moving is a founder call: the new entry point is **async** (the engine is pure synchronous maths, and `11 §8.2`'s property tests replay thousands of logs), it returns a **different card shape** (`dueAt`, `learningStep`, `stabilityFast`, `cardId`, and **fractional** `scheduledDays`) that does not match `06 §7.1`'s columns, and the two **schedule differently out of the box** — on a first `GOOD`, `next()` keeps the card in `learning` at 10 minutes while the new scheduler graduates it to `review` at ~4.8 days. That is learner-visible scheduling, not an implementation detail. | ✅ **Decided 2026-11-17 (founder):** **stay on `fsrs().next()`** (FSRS-6, synchronous). `PLAN.md` D6 amended to FSRS-6. Revisit at the next `ts-fsrs` major |
| **AQ8** | `§4.2`'s `updateTheta` divides the gradient by `priorPrecision + info`, **not by Fisher information alone**. Worth keeping that prominent: a first implementation here dropped the prior term, and the result was that a single 50/50 item moved θ by 1.7 and saturated the ±0.35 session cap on the **first** item of every session — so θ ratcheted by exactly ±0.35 per session regardless of how many items were answered or how informative they were, and the estimate carried no information at all. With the prior included the update is self-regulating: wide SE moves fast, tight SE barely moves. A unit test now asserts the distinction directly. | ✅ implemented as documented |
