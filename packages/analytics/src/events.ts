import { z } from 'zod';

/**
 * The event registry — `05 §11.1`, and the enforcement mechanism for `01 §8.4`.
 *
 * `01 §8.4`: "Agents **must not** invent ad-hoc event names." That is enforced here
 * rather than asked for: `emit()` is typed against this object, so an unregistered
 * name is a compile error and a registered name with the wrong props is too.
 *
 * Naming is `domain.object_action`, snake_case, past tense (`05 §11.1`). Past tense
 * matters: an event records something that HAPPENED. `lesson_completing` is a state,
 * and a funnel built on states rather than facts cannot be reasoned about.
 *
 * Adding an event means adding a row here with its Zod schema. There is no escape
 * hatch, deliberately — the taxonomy is only worth having if it is complete.
 */

/** Props every event carries, filled by the emitter rather than by each call site. */
export const EnvelopeProps = z.object({
  /** `01 §8.4`. Null for a guest before they register. */
  userId: z.uuid().nullable(),
  sessionId: z.uuid().nullable(),
  platform: z.enum(['android', 'ios', 'web', 'server']),
  appVersion: z.string().min(1),
  locale: z.enum(['bn', 'en']),
  tsClient: z.iso.datetime({ offset: false }),
  /** `01 §8.4`: assignments travel with every event, or an experiment cannot be read. */
  experimentAssignments: z.array(z.string()).default([]),
});
export type EnvelopeProps = z.infer<typeof EnvelopeProps>;

const Uuid = z.uuid();

/**
 * Every event in the product, with the props it carries.
 *
 * Kept narrow on purpose: an event with twenty optional props is an event nobody can
 * query. Where a figure is needed for analysis it is explicit and required.
 */
export const EVENTS = {
  // ── onboarding ──────────────────────────────────────────────────────────────
  'onboarding.flow_started': z.object({}),
  'onboarding.reason_selected': z.object({
    reason: z.enum(['exam', 'job', 'ielts', 'travel', 'general']),
  }),
  'onboarding.goal_selected': z.object({
    goal: z.enum(['casual', 'regular', 'serious', 'intense']),
  }),
  'onboarding.flow_completed': z.object({ elapsedMs: z.number().int().nonnegative() }),
  'onboarding.placement_completed': z.object({
    band: z.enum(['beginner', 'medium', 'advanced']),
    subLevel: z.number().int().min(1).max(5),
    itemsAnswered: z.number().int().min(0),
    /** `20 §6.2`: tells us how many learners the Beginner-only content under-serves. */
    hitCeiling: z.boolean(),
  }),

  // ── the lesson loop ─────────────────────────────────────────────────────────
  'learn.lesson_started': z.object({
    lessonId: Uuid,
    mode: z.enum(['normal', 'practice', 'legendary', 'timed', 'review', 'repair', 'checkpoint']),
    itemCount: z.number().int().positive(),
    srsInjected: z.number().int().min(0),
  }),
  'learn.item_answered': z.object({
    exerciseId: Uuid,
    exerciseType: z.string().min(1),
    correct: z.boolean(),
    /** `07 §3.3`: `typo` is correct. Separating them is how the fuzzy thresholds get
     *  tuned, and AQ4 in `07 §15.1` is waiting on exactly this data. */
    matchKind: z.enum([
      'exact',
      'typo',
      'spelling',
      'transliterated',
      'partial',
      'wrong',
      'unscored',
    ]),
    attemptNo: z.number().int().min(1),
    elapsedMs: z.number().int().min(0),
    usedHint: z.boolean(),
    usedExplain: z.boolean(),
  }),
  'learn.lesson_completed': z.object({
    lessonId: Uuid,
    xpEarned: z.number().int().min(0),
    mistakes: z.number().int().min(0),
    elapsedMs: z.number().int().nonnegative(),
    perfect: z.boolean(),
  }),
  /** The abandonment signal. `09 §2.2` reads abandon-at-item rate from this. */
  'learn.lesson_abandoned': z.object({
    lessonId: Uuid,
    atItemIndex: z.number().int().min(0),
    itemCount: z.number().int().positive(),
    reason: z.enum(['closed', 'out_of_hearts', 'backgrounded', 'error']),
  }),
  'learn.explanation_opened': z.object({
    skillId: Uuid,
    tier: z.union([z.literal(1), z.literal(2)]),
    /** `02 §5.3`: auto-opened after a second error, or tapped. The difference matters. */
    auto: z.boolean(),
  }),
  'learn.hearts_exhausted': z.object({ lessonId: Uuid, atItemIndex: z.number().int().min(0) }),
  'learn.heart_refilled': z.object({
    method: z.enum(['wait', 'rewarded_ad', 'practice', 'pearls', 'super']),
  }),

  // ── review ──────────────────────────────────────────────────────────────────
  'review.session_started': z.object({
    cardCount: z.number().int().min(0),
    /** The real backlog, separate from what was served. `07 §2.6`: the cap is the
     *  point, and this is how we see whether it is working. */
    dueTotal: z.number().int().min(0),
  }),
  'review.card_graded': z.object({
    cardId: Uuid,
    rating: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
    direction: z.enum(['recognition', 'listening', 'production', 'speaking']),
    intervalDaysBefore: z.number().nonnegative(),
    intervalDaysAfter: z.number().nonnegative(),
  }),
  'review.card_matured': z.object({ cardId: Uuid, wordSenseId: Uuid.nullable() }),
  /** `07 §2.6`: 8 lapses auto-suspends. A spike here is a content problem. */
  'review.card_suspended': z.object({ cardId: Uuid, lapses: z.number().int().min(0) }),
  'review.session_completed': z.object({
    cardsReviewed: z.number().int().min(0),
    accuracy: z.number().min(0).max(1),
  }),

  // ── the forest ──────────────────────────────────────────────────────────────
  'forest.screen_viewed': z.object({
    treeCount: z.number().int().min(0),
    forestScore: z.number().int().min(0),
  }),
  'forest.gp_awarded': z.object({
    treeId: Uuid,
    amount: z.number().int().min(0),
    /** `07 §13.1`: how often the cap binds is the signal GQ3 needs. */
    capped: z.boolean(),
  }),
  'forest.tree_stage_reached': z.object({
    treeId: Uuid,
    stage: z.number().int().min(0).max(5),
    daysSinceStarted: z.number().int().min(0),
  }),
  'forest.tree_completed': z.object({
    treeId: Uuid,
    species: z.enum(['hijol', 'koroch', 'sundari', 'bot']),
    /** `07 §15` GQ3 calls the time-to-complete the highest-leverage tuning parameter
     *  in the product. This is the measurement. */
    daysToComplete: z.number().int().min(0),
    wordCount: z.number().int().min(0),
  }),
  'forest.journal_opened': z.object({ wordCount: z.number().int().min(0) }),
  /** Preview sheet opened from the বন tab (`03 §7.8`, `04 §9`). */
  'forest.share_card_opened': z.object({ trees: z.number().int().min(0) }),
  /**
   * Share sheet closed after a capture (`20` SO-9). On Android,
   * `Sharing.shareAsync` resolves the same way for a real share and a dismiss,
   * so this counts sheet close — not a confirmed post (P78).
   */
  'forest.share_card_shared': z.object({
    trees: z.number().int().min(0),
    language: z.enum(['bn', 'en']),
  }),

  // ── vocabulary lab (`03 LB-3`, AQ29) ─────────────────────────────────────────
  'vocab.pack_opened': z.object({
    slug: z.string().min(1),
    packType: z.enum(['frequency', 'function', 'bd_context', 'exam', 'collocation', 'phrasal']),
  }),
  'vocab.mnemonic_viewed': z.object({ wordId: Uuid }),
  /** Deck study (P114): what the server served, before any answer. */
  'vocab.deck_started': z.object({
    slug: z.string().min(1),
    dueCount: z.number().int().min(0),
    newCount: z.number().int().min(0),
  }),
  /** The learner reached the end of the deck. Words met = new cards created (I3). */
  'vocab.deck_completed': z.object({
    slug: z.string().min(1),
    answered: z.number().int().min(0),
    correct: z.number().int().min(0),
    newWords: z.number().int().min(0),
  }),

  // ── gamification ────────────────────────────────────────────────────────────
  'gamify.streak_extended': z.object({ length: z.number().int().min(1), usedFreeze: z.boolean() }),
  'gamify.streak_broken': z.object({ previousLength: z.number().int().min(0) }),
  'gamify.streak_repaired': z.object({
    restoredLength: z.number().int().min(0),
    wasFree: z.boolean(),
  }),
  'gamify.daily_goal_met': z.object({
    targetXp: z.number().int().positive(),
    earnedXp: z.number().int().min(0),
  }),
  'gamify.quest_claimed': z.object({ questId: Uuid, rewardPearls: z.number().int().min(0) }),
  'gamify.achievement_unlocked': z.object({ achievementKey: z.string().min(1) }),
  /** T-037: a pearl-shop purchase the server accepted (`03 MN-7`). Never money in v0.1. */
  'gamify.cosmetic_purchased': z.object({
    itemKey: z.string().min(1),
    pricePearls: z.number().int().positive(),
  }),
  'gamify.rank_changed': z.object({
    rank: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
    pips: z.number().int().min(1).max(5),
  }),

  // ── content capture ─────────────────────────────────────────────────────────
  /** `09 §2.2` / `03 AD-6`: the most-captured unknown words drive what gets authored. */
  'content.word_captured': z.object({
    source: z.enum(['typed', 'pasted', 'tap_gloss', 'reading_passage']),
    hadGloss: z.boolean(),
  }),
  'content.mnemonic_voted': z.object({ mnemonicId: Uuid, helpful: z.boolean() }),

  // ── My Words (`02 §6.6`, T-046) ─────────────────────────────────────────────
  /** The My Words deck (P123): what the server served, before any answer. */
  'vocab.my_words_deck_started': z.object({
    dueCount: z.number().int().min(0),
    newCount: z.number().int().min(0),
  }),
  /** The learner reached the end of the My Words deck. */
  'vocab.my_words_deck_completed': z.object({
    answered: z.number().int().min(0),
    correct: z.number().int().min(0),
    newWords: z.number().int().min(0),
  }),

  // ── Notebook (`03 RV-7`, T-047b) ───────────────────────────────────────────
  // Nothing a learner wrote travels in an event: no title, no text, no query (I10).
  /** A new note's first save, on the device (it reaches the server at the next sync). */
  'notebook.note_created': z.object({ inFolder: z.boolean() }),
  'notebook.note_deleted': z.object({}),
  'notebook.folder_created': z.object({}),
  /** A search ran: how many notes it found, and whether the server's search was in it. */
  'notebook.search_completed': z.object({
    resultCount: z.number().int().min(0),
    source: z.enum(['server', 'device']),
  }),

  // ── monetisation (`20 §2`: ads only at launch) ──────────────────────────────
  'ads.rewarded_offered': z.object({ placement: z.enum(['hearts', 'pearls', 'tournament_host']) }),
  'ads.rewarded_completed': z.object({
    placement: z.enum(['hearts', 'pearls', 'tournament_host']),
    /** I8: the client never grants itself the reward; this records the server's say. */
    serverVerified: z.boolean(),
  }),
  'ads.rewarded_dismissed': z.object({
    placement: z.enum(['hearts', 'pearls', 'tournament_host']),
  }),

  // ── offline sync (I2) ───────────────────────────────────────────────────────
  /** `05 §8.4`, P96: a unit pack verified and stored on the device. */
  'offline.pack_downloaded': z.object({
    sizeBytes: z.number().int().positive(),
    version: z.number().int().min(1),
    replaced: z.boolean(),
  }),
  /** A pack that was never stored or served: a hash mismatch on download, a body that
   *  is not the pack the manifest named, or a stored pack that no longer verifies. */
  'offline.pack_rejected': z.object({ reason: z.enum(['checksum', 'contract', 'corrupt']) }),
  /** `03 PA-6`, P97: idle packs removed from the device. */
  'offline.pack_pruned': z.object({ count: z.number().int().positive() }),
  /** `03 PA-6`, P109: the learner removed a downloaded unit to free space. */
  'offline.pack_removed': z.object({ sizeBytes: z.number().int().positive() }),
  'sync.batch_sent': z.object({
    entryCount: z.number().int().positive(),
    offlineMs: z.number().int().min(0),
  }),
  'sync.batch_rejected': z.object({ entryCount: z.number().int().min(0), code: z.string().min(1) }),
  /** The reconciliation signal. A non-zero delta means the device and the server
   *  disagreed, which is the failure CLAUDE.md §3.2 exists to prevent. */
  'sync.batch_reconciled': z.object({ xpDelta: z.number().int(), gpDelta: z.number().int() }),

  // ── app lifecycle ───────────────────────────────────────────────────────────
  'app.session_started': z.object({ coldStart: z.boolean(), startupMs: z.number().int().min(0) }),
  /** `04 §7.3`: auto-detected on a low-end device. How often tells us the real
   *  hardware mix, which I7's 2 GB Android 10 budget is aimed at. */
  'app.lite_mode_enabled': z.object({ automatic: z.boolean() }),
  'app.notification_opened': z.object({
    templateKey: z.string().min(1),
    analyticsId: z.string().min(1),
  }),
} as const;

export type EventName = keyof typeof EVENTS;

/** The props a given event requires, inferred from its schema. */
export type EventProps<N extends EventName> = z.infer<(typeof EVENTS)[N]>;

export const EVENT_NAMES = Object.keys(EVENTS) as EventName[];

/** `05 §11.1`: `domain.object_action`, snake_case, past tense. */
export const EVENT_NAME_PATTERN = /^[a-z]+\.[a-z0-9]+(_[a-z0-9]+)+$/;
