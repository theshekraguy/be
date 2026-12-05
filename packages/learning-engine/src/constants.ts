/**
 * Every numeric constant in the product — `07 §14`.
 *
 * CLAUDE.md R5: this file and `packages/tokens` are the only places a number lives.
 * A threshold inlined in a feature is a threshold nobody can tune and nobody can find.
 *
 * Changing any of these requires a founder-visible note in `10-ROADMAP.md`.
 * `07 §15` lists which are reasoned defaults awaiting an A/B test rather than tuned
 * values — which is all of them, as of v0.1.
 */
export const C = {
  srs: {
    /** `07 §2.4`: a card matures the first time it is scheduled this far out. */
    maturityDays: 21,
    requestRetention: 0.9,
    maxInterval: 365,
    /** `07 §2.6`: auto-suspend and re-teach rather than keep flogging the card. */
    leechLapses: 8,
    maxReviewsPerSession: 40,
    personaliseAfterReviews: 400,
  },
  ability: {
    thetaMin: -3.5,
    thetaMax: 3.5,
    damp: 0.85,
    maxSessionDelta: 0.35,
    placementSeStop: 0.35,
    placementMaxItems: 25,
    placementCeilingBand: 'medium',
    placementCeilingSub: 3,
    /**
     * AQ19: an unfinished placement can be resumed for this long, then a new one
     * starts. A day covers "closed the app mid-test, came back after dinner".
     */
    placementAttemptTtlMs: 86_400_000,
    /** `02 §8.1`: a placement may be retaken 30 days after the last one was scored. */
    placementRetakeMs: 2_592_000_000,
  },
  selection: {
    /** `07 §5.1`: high enough to feel competent, low enough to produce real learning. */
    targetSuccess: 0.85,
    successBandLow: 0.8,
    successBandHigh: 0.88,
    minItems: 12,
    maxItems: 18,
    maxSameTypeRun: 2,
  },
  speech: {
    freeDailyQuota: 20,
    superDailyQuota: 200,
    minObsForDisplay: 4,
    ewmaAlpha: 0.25,
    weakThreshold: 65,
    strongThreshold: 80,
  },
  writing: { freeDailyQuota: 2, superDailyQuota: 20, maxFixesShown: 3, humanSpotCheckRate: 0.05 },
  xp: { perCorrect: 2, completion: 10, perfect: 10, comboStart: 5, comboMax: 1.5, firstToday: 5 },
  goals: { casual: 25, regular: 50, serious: 110, intense: 170 },
  /** The minutes each goal is named for (`03 ON-3`, `07 §9.1`'s table) — display only. */
  goalMinutes: { casual: 5, regular: 10, serious: 20, intense: 30 },
  hearts: {
    max: 5,
    /** 2.5 hours per heart — softer than Duolingo's 5 h (`02 §5.4`). */
    refillMs: 9_000_000,
    /** A heart is lost only on the SECOND wrong attempt: first mistakes are learning. */
    loseOnAttemptNo: 2,
    newUserGraceDays: 3,
  },
  streak: {
    repairWindowHours: 48,
    freeRepairEveryDays: 30,
    repairCostPearls: 100,
    atRiskHourLocal: 20.5,
    maxVacationDaysPerYear: 14,
    /**
     * `03 GM-3`, free tier: one freeze is earned on every 10th day of a streak, and at
     * most 2 are held. Super's "2/month, hold 4" waits for Super (`20 §3.4`: no IAP).
     */
    freezeEarnEveryDays: 10,
    freezeMaxHeld: 2,
  },
  gp: { dailyCap: 110, subCaps: { review: 30, speaking: 5, writing: 2 } },
  forest: {
    /** Six stages. At a realistic 55–65 GP/day a tree completes in ~44 days. */
    stageThresholds: [0, 60, 200, 600, 1400, 2600],
    /** I4: vigour never goes below this. The tree wilts; it never dies. */
    vigourFloor: 40,
    recoverPerDay: 10,
    /**
     * How far back the wilt job replays a learner's days (`vigourFromHistory`). Long
     * enough that the state at the window's start no longer matters: the floor is reached
     * after 15 missed days and full recovery takes six active days.
     */
    wiltLookbackDays: 60,
    /**
     * At or above this a tree reads as "thriving", below as "resting" — a WORD on the
     * forest screen, never a number or a loss (I4). 80 is `07 §13.3`'s 2–3-day step.
     */
    vigourThrivingAt: 80,
    /** `07 §13.2` continuous growth: sprite scale = base + stage·perStage + within·perWithin. */
    growthScale: { base: 0.22, perStage: 0.15, perWithin: 0.14 },
  },
  league: { divisionSize: 30, promote: 7, demote: 5, tiers: 8, minDivisionSize: 10 },
  tournament: {
    targetSuccess: 0.75,
    sharedReviewRatio: 0.6,
    recentExposureHours: 48,
    liveMinPlayers: 2,
    liveMaxPlayers: 10,
    windowMinPlayers: 2,
    windowMaxPlayers: 30,
    itemCounts: [10, 15, 20, 30],
    defaultItemCount: 15,
    durationsS: [120, 180, 300],
    lobbyExpiryMin: 15,
    maxWindowHours: 24,
    countdownRevealLeadS: 10,
    correctBase: 100,
    maxSpeedBonus: 50,
    streakEvery: 5,
    streakBonus: 50,
    handicapMultiplier: 1.25,
    nearBuzzerFraction: 0.7,
    hostWindowDays: 7,
    freeHostPerWindow: 3,
    maxAdGrantsPerWindow: 3,
    poolHeadroom: 3,
    defaultTopic: 'mixed',
    pearls: { first: 25, second: 15, third: 10, finish: 5, host: 5 },
    maxInvitesPerTournament: 30,
    streakQualifyingItems: 10,
    elapsedDivergenceRatio: 0.75,
    groupMissThreshold: 0.5,
  },
  notify: {
    /** `03 NT-12`: non-transactional pushes per learner per LOCAL day, all categories together. */
    maxPushPerDay: 2,
    maxEmailPerWeek: 4,
    /** `07 §10`: the reminder hour until a send-time model is trusted (none is in v0.1). */
    defaultHourLocal: 19,
    sendTimeMinSessions: 20,
    /** `07 §10`: never 00:00–06:00 local, whatever the learner's own quiet hours (P117). */
    quietStart: 0,
    quietEnd: 6,
    /** `03 NT-2`, `07 §10`: streak at risk is pinned to 20:30 local, in minutes past midnight. */
    streakRiskMinuteLocal: 1230,
    /** `03 NT-2`: only a streak at least this long is "at risk". */
    streakRiskMinLength: 3,
    /** `03 NT-4`: reviews due needs this many due cards… */
    reviewsDueMin: 20,
    /** …no review for this many days… */
    reviewsIdleDays: 2,
    /** …and at most this many reviews-due pushes in `reviewsWindowDays` ("max 2/week"). */
    reviewsMaxPerWindow: 2,
    reviewsWindowDays: 7,
    /**
     * P118: a scheduled push may go out up to this long after its slot, so a dispatcher
     * tick that is late or skipped (a restart) still delivers it, once. TODO(spec).
     */
    slotWindowMinutes: 60,
    /** P118: how far back the dispatcher looks for a tree stage-up — eight ticks' overlap. */
    stageUpLookbackMinutes: 120,
    /** `03 NT-1` asks for ≥ 25 rotating Bangla variants; v0.1 drafts this many. TODO(copy). */
    practiceVariants: 3,
    /**
     * P118: a token's device with no recorded offset is taken to be in Dhaka (`20 §1`: the
     * one market). Registering a token always records one, so this is a backstop.
     */
    fallbackTzOffsetMinutes: 360,
  },
  integrity: {
    voidAtSeverity: 8,
    reviewAtSeverity: 4,
    fastResponsePctl: 0.15,
    similarityThreshold: 0.95,
  },
  quests: {
    /** `07 §15` GQ9: ×2 on the skill-slot quest that matches the learner's weakest skill. */
    weakestSkillWeightMultiplier: 2,
  },
  scoring: {
    /**
     * `07 §15.1` AQ4. A target of at most this many code points, after the
     * matcher's normalisation, accepts exactly one edit. Longer targets keep
     * the English 0.85 and Bangla 0.82 similarity thresholds.
     */
    shortAnswerMaxChars: 4,
    /**
     * `07 §15` GQ14. Below this length one edit is a different word (`a`/`I`,
     * `in`/`on`), so 1- and 2-code-point targets must match exactly.
     */
    shortAnswerMinChars: 3,
    /**
     * `07 §3.2` `error_correct`: the tapped span must overlap the mistake's span by at
     * least this much — measured as intersection over union (GQ24), so tapping the
     * whole sentence does not "find" a one-word mistake.
     */
    errorSpanMinOverlap: 0.6,
  },
  offline: {
    /**
     * `03 PA-6`: a downloaded unit pack not opened for this many days is pruned
     * from the device. Counted from the last time it was opened, falling back to
     * its download (`24 §5` P97), so a unit still in use stays. No pinning (P109).
     */
    packPruneAfterDays: 30,
  },
  myWords: {
    /**
     * `02 §6.6` My Words capture (T-046, P121). Text of more words than this is a
     * pasted sentence, not one word or phrase: the app offers its words one by one.
     */
    maxPhraseWords: 4,
    /**
     * The lemma guesser never strips an ending to leave a stem shorter than this, so
     * "uses" can reach "use" but "bed" is never read as "b" + "-ed".
     */
    minStemChars: 3,
  },
  time: {
    /**
     * `05 §16` AQ30 (founder, 2026-12-05), `24 §5` P131. A client time more than this
     * many days before the server receives it is clamped to that bound, so a phone
     * clock set back cannot mint, move or backdate a streak day or any earned day.
     * The upper bound is the server's now.
     */
    maxClientLagDays: 7,
  },
  sync: {
    /** `05 §8.2`: the device sends at most this many outbox entries per batch. */
    batchSize: 50,
    /** `05 §8.2`: backoff after a failed send — 1 s, 2 s, 4 s … */
    backoffBaseMs: 1_000,
    /** … capped at 5 minutes, with jitter. */
    backoffMaxMs: 300_000,
    /** `05 §8.2`: the sync loop also runs on this timer, besides foreground and reconnect. */
    intervalMs: 60_000,
  },
  notebook: {
    /**
     * `03 RV-7` Notebook (T-047b, `24 §5` P126). The editor saves this long after the
     * learner stops typing, and again on leaving the note, so a pause is one outbox
     * entry rather than one per keystroke.
     */
    autosaveDebounceMs: 1_500,
    /** The search box waits this long after the last keystroke before it searches. */
    searchDebounceMs: 300,
    /** Notes asked for per page when the device catches up with the server. */
    pullPageSize: 100,
    /**
     * Pages read per catch-up. A notebook larger than `pullPageSize × pullMaxPages`
     * catches up over several visits, and nothing is removed from the device on an
     * incomplete read.
     */
    pullMaxPages: 20,
    /**
     * Whole notes (with their rich body) fetched per catch-up, for notes changed on
     * another device. The rest are fetched when opened online.
     */
    bodyFetchMax: 30,
  },
} as const;

/** GP weights — `07 §13.1`. `word_matured` is the heaviest term on purpose. */
export const GP_WEIGHTS = {
  lesson: 8,
  perfect_lesson: 4,
  review: 1,
  word_matured: 12,
  speaking: 3,
  writing: 6,
  daily_goal: 6,
  all_quests: 5,
  streak: 4,
  milestone_exam: 60,
  checkpoint: 15,
} as const;

/** Pearl sources — `07 §9.2`. */
export const PEARLS = {
  lessonComplete: 2,
  perfectLessonBonus: 2,
  dailyGoalMet: 5,
  allThreeQuests: 15,
  weeklyQuest: 40,
  leagueTop3: 60,
  league4to7: 35,
  league8to10: 20,
  streakMilestone: { 7: 25, 30: 75, 100: 200, 365: 500 },
  rewardedAd: 8,
  treeStageUp: 20,
  treeCompleted: 150,
} as const;

/** Pearl sinks — `07 §9.2`. Economy is tuned by the cosmetic price band, not by
 *  nerfing earnings. */
export const PEARL_COSTS = {
  heartRefill: 45,
  streakFreeze: 100,
  cosmeticMin: 120,
  cosmeticMax: 600,
  seasonalColourway: 800,
  wagerStake: 50,
} as const;

/**
 * What the pearl shop sells (`20 MN-7`, `03 §7.8`). Coral, profile frames and the
 * water tint (`03 MN-7`, `06 §8.2`) are not on sale in v0.1: `07 §9.2` prices only
 * these four kinds.
 */
export const COSMETIC_KINDS = ['fish_skin', 'pot', 'lantern', 'colourway'] as const;
export type CosmeticKind = (typeof COSMETIC_KINDS)[number];

/**
 * The pearl shop's catalogue — `20 MN-7`: "pearls → 8 cosmetic items".
 *
 * TODO(spec): the docs fix the count (8), the kinds and the price bands (`07 §9.2`:
 * fish skin / pot / lantern 120–600, seasonal tree colourway 800). They do not name
 * the eight items or price each one. This list is the recommended default recorded
 * as `07 §15` GQ27 and `24 §5` P104 — the founder may rename or reprice; the prices
 * are the economy's one lever (`07 §9.2`).
 *
 * `key` is permanent once a learner owns the item: ownership is the wallet-ledger
 * row keyed `cosmetic:<key>` (P104), and the client localises `shop.item.<key>` (I1).
 * Retire an item by removing it from sale, never by renaming its key.
 */
export const SHOP_CATALOGUE = [
  { key: 'pot_terracotta', kind: 'pot', pricePearls: PEARL_COSTS.cosmeticMin },
  { key: 'lantern_paper', kind: 'lantern', pricePearls: 150 },
  { key: 'fish_skin_moonlight', kind: 'fish_skin', pricePearls: 250 },
  { key: 'pot_nakshi', kind: 'pot', pricePearls: 300 },
  { key: 'lantern_hurricane', kind: 'lantern', pricePearls: 400 },
  { key: 'fish_skin_golden', kind: 'fish_skin', pricePearls: PEARL_COSTS.cosmeticMax },
  { key: 'colourway_monsoon', kind: 'colourway', pricePearls: PEARL_COSTS.seasonalColourway },
  {
    key: 'colourway_boishakh_bloom',
    kind: 'colourway',
    pricePearls: PEARL_COSTS.seasonalColourway,
  },
] as const satisfies readonly {
  readonly key: string;
  readonly kind: CosmeticKind;
  readonly pricePearls: number;
}[];

/** `07 §13.4`. Species weights are what make a late tree worth more than an early one. */
export const FOREST_SCORE = {
  stageWeight: [0, 1, 3, 8, 18, 30],
  speciesWeight: { hijol: 1.0, koroch: 1.4, sundari: 1.9, bot: 3.0 },
} as const;

/** `07 §13.2`. v0.1 authors hijol only (`20 §3.3`). */
export const SPECIES_ORDER = ['hijol', 'koroch', 'sundari', 'bot'] as const;
export type Species = (typeof SPECIES_ORDER)[number];

/**
 * Which draw category a quest metric belongs to (`07 §9.6`).
 *
 * The three slots are volume, skill, and one shared quality/social slot. Skill
 * metrics also name the skill they train, so the weakest-skill bias knows what
 * to multiply. A metric absent from this map is never drawn.
 *
 * GQ10 (`07 §15`): the keys are exactly `QuestMetric` in `packages/schemas` and the
 * `quests_metric_check` CHECK (migration 0007). Change all three together;
 * `apps/api`'s quest-metric parity test fails if they drift.
 */
export const QUEST_METRICS = {
  lessons: { category: 'volume' },
  xp: { category: 'volume' },
  minutes: { category: 'volume' },
  speaking_attempts: { category: 'skill', skill: 'speaking' },
  listening_attempts: { category: 'skill', skill: 'listening' },
  writing_attempts: { category: 'skill', skill: 'writing' },
  reviews: { category: 'skill', skill: 'review' },
  accuracy: { category: 'quality' },
  perfect_lesson: { category: 'quality' },
  mistake_ledger_clear: { category: 'quality' },
  friend_beat: { category: 'social' },
} as const;

export type QuestMetric = keyof typeof QUEST_METRICS;

/**
 * Exercise types a review may show, in rotation order — `02 §6.4` (CQ6).
 *
 * The order is the product rule, not a sort key someone picked later: successive
 * reviews walk it with `reps % n`. R5: the lists live here, not inline at the call.
 *
 * `learning` / `relearning` use `REVIEW_TYPES_LEARNING`. A `review` card younger
 * than `C.srs.maturityDays` adds `REVIEW_TYPES_YOUNG_EXTRA`. A mature card uses
 * `REVIEW_TYPES_MATURE` and nothing from the earlier rows — the gloss is gone.
 */
export const REVIEW_TYPES_LEARNING = [
  'mcq_image',
  'match_pairs',
  'mcq_audio',
  'type_translate_en',
  'fill_blank',
  'mcq_text',
  'tap_build',
  'mnemonic_recall',
] as const;

/** Added on top of the learning set once the card is in `review` but not yet mature. */
export const REVIEW_TYPES_YOUNG_EXTRA = [
  'dictation',
  'collocation_pick',
  'speak_repeat',
  'word_form',
] as const;

/**
 * `07 §2.3`: a word sense's first card is `recognition` (EN→meaning), introduced on
 * first encounter with these types, in this order. A first sight outside a lesson
 * (the Vocabulary Lab deck, P114) shows only these — never a production item on a
 * word the learner has not met.
 */
export const INTRO_TYPES_RECOGNITION = ['mcq_text', 'mcq_image', 'match_pairs'] as const;

/** English-only. `fill_blank` is repeated from the learning set on purpose (`02 §6.4`). */
export const REVIEW_TYPES_MATURE = [
  'fill_blank',
  'error_correct',
  'write_sentence',
  'speak_answer',
] as const;

/**
 * `03 RV-2`: an item leaves the Mistake Ledger after 2 consecutive corrects at
 * ≥ 1-day spacing. Spacing is in the learner's local days (`24 §5` P58).
 */
export const MISTAKE_LEDGER = {
  resolveAfterCorrects: 2,
  minDaysBetween: 1,
  /** `02 §8.2`: a user-initiated retry quiz is 10 of the learner's own errors. */
  retryQuizSize: 10,
} as const;

/**
 * `02 §8.2` unit checkpoint, `07 §15` GQ25. Passing is 70% of the checkpoint's
 * items right on the FIRST attempt; failing never blocks the path, it offers a repair
 * set of at most this many lessons from the same unit.
 */
export const CHECKPOINT = {
  passRatio: 0.7,
  repairLessons: 3,
} as const;

/**
 * `09 §5.2` / `03 AD-6`: the content-quality dashboard. An exercise is not judged
 * until it has been attempted `minAttempts` times. The rate cuts are strict, so a
 * value sitting on the threshold is not flagged.
 */
export const CONTENT_QUALITY = {
  minAttempts: 50,
  tooEasyAbove: 0.95,
  tooHardBelow: 0.35,
  minDiscrimination: 0.3,
} as const;

/**
 * `09 §4.1` / `21 §9`: the least each sense of a word must carry to go live (NQ5,
 * decided 2026-12-05). The word editor's approve refuses below them (`wordLiveGaps`).
 */
export const WORD_LIVE = {
  minGlossesPerSense: 2,
  minExamplesPerSense: 2,
} as const;

/**
 * `03 AS-6` / `AS-7`, AQ27. The in-app report window and the per-session minute cap.
 *
 * `skillPriorTheta` is the `ability_estimates.theta` column default (`06`) shown when
 * a skill has no row. It is not the IRT update prior (`PRIOR` in `ability/irt.ts`).
 */
export const REPORT = {
  weekDays: 7,
  monthDays: 30,
  /** Whole minutes. A longer session still counts as one lesson; the minutes stop here. */
  sessionMinutesCap: 60,
  skillPriorTheta: -1.5,
  /**
   * Hours the fetch widens the UTC window on both sides (AQ27). A session recorded at
   * UTC−12 can sit on a local day that a UTC+14 request would place outside the exact
   * window, and the reverse: 840 − (−720) minutes is 26 hours. The largest single
   * offset is 14 h, which is not enough. The engine then cuts to the exact local day.
   * The same margin bounds how far back a sense's first review is read.
   */
  fetchMarginHours: 26,
} as const;

/**
 * Radar order, and the tie-break for `focusNext`: the lowest θ wins, and an equal θ
 * keeps the skill earlier in this list (AQ27).
 */
export const REPORT_SKILL_KEYS = [
  'grammar',
  'vocabulary',
  'listening',
  'speaking',
  'reading',
  'writing',
] as const;

export type ReportSkillKey = (typeof REPORT_SKILL_KEYS)[number];
