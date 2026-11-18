import type { Band } from '../ability/types.js';
import { C, QUEST_METRICS } from '../constants.js';
import { mulberry32, type Rng } from '../rng.js';
import type { LocalDate } from '../timing/localDay.js';

/**
 * Daily quest draw — `07 §9.6`, MVP `GM-8` (3 a day from a pool of ~15).
 *
 * One quest from each slot, without replacement: volume, then skill, then a
 * shared quality/social slot. An empty slot is backfilled from the volume
 * quests still left (`07 §15` GQ9), never from another category. The skill
 * slot is biased toward the learner's weakest skill. It runs on the server
 * and again on the device from the same seed, so a learner who draws offline
 * already holds the quests the server would have assigned (CLAUDE.md §3.2).
 *
 * The caller loads the pool (`scope = 'daily'`, `status = 'live'`) and the ids
 * failed twice in the last 7 days. This function only decides.
 */

type MetricEntry = (typeof QUEST_METRICS)[keyof typeof QUEST_METRICS];

/** Skill a skill-slot quest trains. Derived from `QUEST_METRICS`, so the two cannot drift. */
export type QuestSkill = Extract<MetricEntry, { readonly skill: string }>['skill'];

/**
 * The three slots, filled in this order. Quality and social share the third:
 * `07 §9.6` asks for one quest from that pair, not one of each.
 */
const SLOT_ORDER = ['volume', 'skill', 'quality_social'] as const;
export type QuestSlot = (typeof SLOT_ORDER)[number];

/** A live daily quest, already loaded. `minBand === null` means any band. */
export interface QuestCandidate {
  readonly id: string;
  readonly slug: string;
  readonly metric: string;
  readonly weight: number;
  readonly minBand: Band | null;
}

export interface DrawDailyQuestsInput {
  readonly pool: readonly QuestCandidate[];
  /** The learner's band. A quest is eligible at or above its `minBand`. */
  readonly band: Band;
  readonly weakestSkill: QuestSkill | null;
  readonly followCount: number;
  /** Quest ids the learner failed twice in the last 7 days. The caller computes this. */
  readonly failedTwiceIds: readonly string[];
  /** From `dailyQuestSeed`, so both runtimes start the generator in the same place. */
  readonly seed: string;
}

export interface DrawnDailyQuest {
  readonly slot: QuestSlot;
  readonly quest: QuestCandidate;
  /**
   * Set when `slot`'s own category had no eligible quest and this one was
   * drawn from volume instead (`07 §15` GQ9). `slot` is the slot it fills.
   */
  readonly backfilledFrom?: 'volume';
}

export interface DailyQuestDraw {
  /**
   * Drawn quests in slot order, one per filled slot. A slot volume could not
   * fill is omitted, so this can be shorter than 3.
   */
  readonly quests: readonly DrawnDailyQuest[];
  /** Slots left empty, in slot order, so the caller can log them. */
  readonly emptySlots: readonly QuestSlot[];
}

/**
 * The seed for one learner on one local day. Both runtimes must build it the
 * same way: the date is the learner's local date, never a UTC instant.
 */
export function dailyQuestSeed(userId: string, localDate: LocalDate): string {
  return `${userId}:${localDate}`;
}

/** `beginner < medium < advanced`. Ordinal, not a tunable — the order is the rule. */
const BAND_RANK: Record<Band, number> = {
  beginner: 0,
  medium: 1,
  advanced: 2,
};

interface Classified {
  readonly quest: QuestCandidate;
  readonly entry: MetricEntry;
  readonly slot: QuestSlot;
}

function lookup(metric: string): MetricEntry | undefined {
  if (!Object.hasOwn(QUEST_METRICS, metric)) return undefined;
  return QUEST_METRICS[metric as keyof typeof QUEST_METRICS];
}

function slotFor(category: MetricEntry['category']): QuestSlot {
  if (category === 'quality' || category === 'social') return 'quality_social';
  return category;
}

function bandAllows(learner: Band, minBand: Band | null): boolean {
  if (minBand === null) return true;
  return BAND_RANK[learner] >= BAND_RANK[minBand];
}

/**
 * Eligible means: known metric, a usable weight, band high enough, not failed
 * twice lately, and — for a social quest — someone to compete with.
 */
function classify(
  quest: QuestCandidate,
  input: DrawDailyQuestsInput,
  failed: ReadonlySet<string>,
): Classified | undefined {
  if (!Number.isFinite(quest.weight) || quest.weight <= 0) return undefined;
  if (failed.has(quest.id)) return undefined;
  const entry = lookup(quest.metric);
  if (entry === undefined) return undefined;
  // `07 §9.6`: social quests are skipped entirely at 0 follows. A negative
  // count is not a follow either, so it skips too.
  if (entry.category === 'social' && !(input.followCount > 0)) return undefined;
  if (!bandAllows(input.band, quest.minBand)) return undefined;
  return { quest, entry, slot: slotFor(entry.category) };
}

function drawWeight(row: Classified, weakestSkill: QuestSkill | null): number {
  if (row.entry.category === 'skill' && weakestSkill !== null && row.entry.skill === weakestSkill) {
    return row.quest.weight * C.quests.weakestSkillWeightMultiplier;
  }
  return row.quest.weight;
}

/**
 * UTF-16 code-unit order, not `localeCompare`. `localeCompare` follows the
 * runtime's locale data, which differs between the server and the device.
 * The two runs have to build the same cumulative intervals.
 */
function compareId(a: string, b: string): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

/**
 * Eligible quests for one slot that have not been drawn yet, in id order.
 * Id order, not load order: the draw is a function of the set (`07 §9.6`).
 */
function candidatesFor(
  eligible: readonly Classified[],
  slot: QuestSlot,
  picked: ReadonlySet<string>,
): Classified[] {
  return eligible
    .filter((row) => row.slot === slot && !picked.has(row.quest.id))
    .sort((a, b) => compareId(a.quest.id, b.quest.id));
}

/**
 * Walk a cumulative weight with one uniform draw. `items` is non-empty and
 * every weight is positive, so the walk lands on exactly one of them.
 * Probability is proportional to `weightOf`.
 */
function pickWeighted<T>(items: readonly T[], weightOf: (item: T) => number, rng: Rng): T {
  let total = 0;
  for (const item of items) total += weightOf(item);

  let remaining = rng.next() * total;
  const lastIndex = items.length - 1;
  for (let i = 0; i < lastIndex; i++) {
    const item = items[i] as T;
    remaining -= weightOf(item);
    if (remaining < 0) return item;
  }
  return items[lastIndex] as T;
}

export function drawDailyQuests(input: DrawDailyQuestsInput): DailyQuestDraw {
  const failed = new Set(input.failedTwiceIds);
  const eligible: Classified[] = [];
  for (const quest of input.pool) {
    const row = classify(quest, input, failed);
    if (row !== undefined) eligible.push(row);
  }

  // One generator, consumed in slot order, and only when a slot actually
  // draws. A backfilled slot draws with the same weighted pick, so both
  // runtimes consume the seed on the same steps.
  const rng = mulberry32(input.seed);
  const quests: DrawnDailyQuest[] = [];
  const emptySlots: QuestSlot[] = [];
  const picked = new Set<string>();

  for (const slot of SLOT_ORDER) {
    const own = candidatesFor(eligible, slot, picked);
    // `07 §15` GQ9: an empty category is filled from the volume quests still
    // left. Never from any other category. Volume cannot backfill itself, and
    // a slot stays empty when volume has nothing left either.
    const fromVolume = own.length === 0 && slot !== 'volume';
    const candidates = fromVolume ? candidatesFor(eligible, 'volume', picked) : own;

    if (candidates.length === 0) {
      emptySlots.push(slot);
      continue;
    }

    const chosen = pickWeighted(candidates, (row) => drawWeight(row, input.weakestSkill), rng);
    picked.add(chosen.quest.id);
    quests.push(
      fromVolume
        ? { slot, quest: chosen.quest, backfilledFrom: 'volume' }
        : { slot, quest: chosen.quest },
    );
  }

  return { quests, emptySlots };
}

/**
 * Metrics the server can count today — `07 §15` GQ20 (delegated to Claude,
 * 2026-11-18). A quest on any other metric could never progress, and `07 §9.6`
 * forbids dangling an unreachable goal, so it is left out of the pool until its
 * source exists: minutes (no session timer), speaking / listening / writing
 * attempts (no graders yet), the Mistake Ledger (T-045), friends (v0.2), and
 * per-lesson accuracy (not stored per session).
 */
export const TRACKED_QUEST_METRICS = ['lessons', 'xp', 'reviews', 'perfect_lesson'] as const;
export type TrackedQuestMetric = (typeof TRACKED_QUEST_METRICS)[number];

export function isTrackedQuestMetric(metric: string): metric is TrackedQuestMetric {
  return (TRACKED_QUEST_METRICS as readonly string[]).includes(metric);
}

/** The learner's local day, from the ledgers and rollups. */
export interface QuestDay {
  readonly lessons: number;
  readonly xp: number;
  readonly reviews: number;
  readonly perfectLessons: number;
}

/**
 * A daily quest's progress, DERIVED from the day rather than counted alongside it
 * (GQ20): it is right however late in the day the quest was assigned, and it can
 * never disagree with the ledgers. Capped at the target; never negative.
 */
export function questProgress(metric: TrackedQuestMetric, target: number, day: QuestDay): number {
  const raw =
    metric === 'lessons'
      ? day.lessons
      : metric === 'xp'
        ? day.xp
        : metric === 'reviews'
          ? day.reviews
          : day.perfectLessons;
  return Math.max(0, Math.min(target, Math.floor(raw)));
}

/** The chest opens when every assigned quest is complete (`03 GM-8`), and only once. */
export function chestClaimable(
  quests: readonly { readonly progress: number; readonly target: number }[],
  claimed: boolean,
): boolean {
  return !claimed && quests.length > 0 && quests.every((q) => q.progress >= q.target);
}
