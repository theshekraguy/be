import { C, type Species } from '../constants.js';
import { treeVisual } from '../forest/tree.js';
import { hashSeed } from '../rng.js';
import { addDays, localDate, type LocalDate } from '../timing/localDay.js';

/**
 * Push notifications — what to send, to whom, and whether it may go out now.
 * `03 NT-1`–`NT-5`, `NT-11`, `NT-12`; `05 §12`'s decision pipeline; `07 §10`, `07 §14`.
 *
 * PURE. Ring 2 (the API's dispatcher) loads each learner's state, asks
 * `slotCandidates` / `stageUpCandidates` what is due, runs each one through `gatePush`
 * under the learner's lock, records the decision and only then calls the vendor.
 *
 * Every rule here is about a CURRENT instant in the learner's zone — "is it 20:30 there
 * now", "is today's goal done" — so the offset passed in is the device's current one.
 * Nothing here recomputes a past day (CLAUDE.md §5).
 */

/** `06 §12` `notification_preferences.category`, minus `billing` — the learner's toggles (`03 §14`). */
export const NOTIFY_CATEGORIES = [
  'practice',
  'streak',
  'reviews',
  'tree',
  'league',
  'social',
  'report',
  'product',
] as const;
export type NotifyCategory = (typeof NOTIFY_CATEGORIES)[number];

/** `05 §12`: transactional messages bypass preferences, quiet hours and caps — never suppressible. */
export type SendCategory = NotifyCategory | 'billing';

export function isTransactional(category: SendCategory): boolean {
  return category === 'billing';
}

/** `03 §14`: "all on except social". A category with no stored row takes this. */
export const DEFAULT_PUSH_PREFS: Readonly<Record<NotifyCategory, boolean>> = {
  practice: true,
  streak: true,
  reviews: true,
  tree: true,
  league: true,
  social: false,
  report: true,
  product: true,
};

/** The stored toggles over the defaults. Unknown stored categories are ignored. */
export function pushPrefsWithDefaults(
  stored: ReadonlyMap<string, boolean>,
): Record<NotifyCategory, boolean> {
  const out = { ...DEFAULT_PUSH_PREFS };
  for (const c of NOTIFY_CATEGORIES) {
    const v = stored.get(c);
    if (v !== undefined) out[c] = v;
  }
  return out;
}

/**
 * Quiet hours, in whole local hours: `[startHour, endHour)`. `startHour > endHour` wraps
 * past midnight (`{ 23, 7 }` is 23:00–07:00). Equal hours is an empty window.
 */
export interface QuietHours {
  readonly startHour: number;
  readonly endHour: number;
}

/** `07 §10`: never 00:00–06:00 local. Always applies, on top of the learner's own (P117). */
export const HARD_QUIET_HOURS: QuietHours = {
  startHour: C.notify.quietStart,
  endHour: C.notify.quietEnd,
};

const MINUTES_PER_DAY = 1440;
const MS_PER_MINUTE = 60_000;
const MS_PER_DAY = 86_400_000;

/** Minutes past local midnight, 0..1439, at `nowMs` in a zone `tzOffsetMinutes` from UTC. */
export function minuteOfDay(nowMs: number, tzOffsetMinutes: number): number {
  const m = Math.floor((nowMs + tzOffsetMinutes * MS_PER_MINUTE) / MS_PER_MINUTE);
  return ((m % MINUTES_PER_DAY) + MINUTES_PER_DAY) % MINUTES_PER_DAY;
}

function inHours(minute: number, q: QuietHours): boolean {
  const s = q.startHour * 60;
  const e = q.endHour * 60;
  if (s === e) return false;
  return s < e ? minute >= s && minute < e : minute >= s || minute < e;
}

/** Inside the hard window or the learner's own quiet hours. */
export function isQuietTime(minute: number, learner: QuietHours | null): boolean {
  return inHours(minute, HARD_QUIET_HOURS) || (learner !== null && inHours(minute, learner));
}

/** `06 §12` `notification_sends.suppress_reason`. `dedupe` never reaches here (see `gatePush`). */
export type SuppressReason = 'preference' | 'quiet_hours' | 'cap';

export interface GateInput {
  readonly category: SendCategory;
  /** The learner's toggle for this category (`pushPrefsWithDefaults`). */
  readonly enabled: boolean;
  /** Local minute of day now (`minuteOfDay`). */
  readonly minute: number;
  readonly quietHours: QuietHours | null;
  /** Non-transactional pushes already counted for this learner's local today. */
  readonly pushesToday: number;
  /** Pushes of THIS category inside its window (`categoryWindowDays`); 0 when uncapped. */
  readonly categoryRecent: number;
}

export type GateDecision =
  { readonly send: true } | { readonly send: false; readonly reason: SuppressReason };

/** A category's own cap, beyond the central one: `03 NT-4` reviews due, "max 2/week". */
export function categoryCap(
  category: SendCategory,
): { readonly max: number; readonly windowDays: number } | null {
  return category === 'reviews'
    ? { max: C.notify.reviewsMaxPerWindow, windowDays: C.notify.reviewsWindowDays }
    : null;
}

/**
 * `05 §12` steps 1–3, in its order: preference, quiet hours, frequency cap. Step 4
 * (dedupe) is a no-op rather than a suppression — ring 2 checks the dedupe key first and
 * writes nothing for a repeat, so a re-run of a slot neither sends nor logs twice.
 * Transactional categories bypass all three (still logged by the caller).
 */
export function gatePush(g: GateInput): GateDecision {
  if (isTransactional(g.category)) return { send: true };
  if (!g.enabled) return { send: false, reason: 'preference' };
  if (isQuietTime(g.minute, g.quietHours)) return { send: false, reason: 'quiet_hours' };
  if (g.pushesToday >= C.notify.maxPushPerDay) return { send: false, reason: 'cap' };
  const own = categoryCap(g.category);
  if (own !== null && g.categoryRecent >= own.max) return { send: false, reason: 'cap' };
  return { send: true };
}

/** `06 §12` `notification_sends.template_key`. The copy lives in `packages/i18n` (`notify.*`). */
export type PushTemplate = 'practice' | 'streak_risk' | 'reviews_due' | 'tree_stage';

export interface PushCandidate {
  readonly category: NotifyCategory;
  readonly template: PushTemplate;
  /** One send per key, ever (`05 §12` step 4). */
  readonly dedupeKey: string;
  /** The copy variant, 1-based; null when the template has one. */
  readonly variant: number | null;
  /** Interpolation values for the copy. A species is its key, translated by ring 2. */
  readonly values: Readonly<Record<string, string | number>>;
  /** `05 §12`: every push carries a deep link — an Expo Router path in the app (P117). */
  readonly link: string;
}

export interface SlotState {
  readonly userId: string;
  readonly nowMs: number;
  /** The device's CURRENT offset — this is about now, not a past day. */
  readonly tzOffsetMinutes: number;
  /** `user_settings.reminder_time` as minutes past midnight; null = "smart" (`07 §10`). */
  readonly reminderMinute: number | null;
  /** `streaks.last_active_date` — the learner's latest local active day. */
  readonly lastActiveDate: LocalDate | null;
  readonly streakLength: number;
  readonly dueCount: number;
  readonly lastReviewAtMs: number | null;
  readonly prefs: Readonly<Record<NotifyCategory, boolean>>;
  /** Reviews-due pushes counted in the last `reviewsWindowDays`. */
  readonly reviewsRecent: number;
}

/**
 * The local day a slot starting at `startMinute` belongs to, if `now` is inside its
 * window; otherwise null. A window that crosses midnight still belongs to the day it
 * started on, so a 23:30 reminder seen at 00:15 is yesterday's — and is not sent again.
 */
export function slotDay(
  nowMs: number,
  tzOffsetMinutes: number,
  startMinute: number,
): LocalDate | null {
  const minute = minuteOfDay(nowMs, tzOffsetMinutes);
  const since = (minute - startMinute + MINUTES_PER_DAY) % MINUTES_PER_DAY;
  if (since >= C.notify.slotWindowMinutes) return null;
  const today = localDate(nowMs, tzOffsetMinutes);
  return minute < startMinute ? addDays(today, -1) : today;
}

/** `03 NT-4`: ≥ 20 due and no review for 2 days. Never reviewed counts as idle. */
export function reviewsDue(s: Pick<SlotState, 'dueCount' | 'lastReviewAtMs' | 'nowMs'>): boolean {
  return (
    s.dueCount >= C.notify.reviewsDueMin &&
    (s.lastReviewAtMs === null ||
      s.nowMs - s.lastReviewAtMs >= C.notify.reviewsIdleDays * MS_PER_DAY)
  );
}

/**
 * The scheduled pushes due for one learner at `nowMs`, most time-critical first.
 *
 * - **Streak at risk** (`NT-2`): 20:30 local, a live streak of ≥ 3 (last active
 *   yesterday) and nothing done today.
 * - **The reminder slot** (`NT-1`/`NT-4`): at the learner's reminder time, else 19:00
 *   (`07 §10`: no send-time model is trusted in v0.1). Skipped once the learner has been
 *   active that day (P118, TODO(spec)). One push per day from this slot: reviews due when
 *   `NT-4` holds and its weekly cap and toggle allow, else the practice reminder — both
 *   share the slot's dedupe key, so neither can follow the other the same day.
 */
export function slotCandidates(s: SlotState): PushCandidate[] {
  const out: PushCandidate[] = [];

  const riskDay = slotDay(s.nowMs, s.tzOffsetMinutes, C.notify.streakRiskMinuteLocal);
  if (
    riskDay !== null &&
    s.lastActiveDate === addDays(riskDay, -1) &&
    s.streakLength >= C.notify.streakRiskMinLength
  ) {
    out.push({
      category: 'streak',
      template: 'streak_risk',
      dedupeKey: `streak_risk:${riskDay}`,
      variant: null,
      values: { count: s.streakLength },
      link: '/',
    });
  }

  const reminderStart = s.reminderMinute ?? C.notify.defaultHourLocal * 60;
  const reminderDay = slotDay(s.nowMs, s.tzOffsetMinutes, reminderStart);
  if (reminderDay !== null && s.lastActiveDate !== reminderDay) {
    const dedupeKey = `reminder:${reminderDay}`;
    if (reviewsDue(s) && s.prefs.reviews && s.reviewsRecent < C.notify.reviewsMaxPerWindow) {
      out.push({
        category: 'reviews',
        template: 'reviews_due',
        dedupeKey,
        variant: null,
        values: { count: s.dueCount },
        link: '/review',
      });
    } else {
      out.push({
        category: 'practice',
        template: 'practice',
        dedupeKey,
        variant: (hashSeed(`${s.userId}:${reminderDay}`) % C.notify.practiceVariants) + 1,
        values: {},
        link: '/',
      });
    }
  }
  return out;
}

export interface TreeGrowth {
  readonly treeId: string;
  readonly species: Species;
  /** `trees.gp` now. */
  readonly gp: number;
  /** GP the tree received inside the lookback window (`stageUpLookbackMinutes`). */
  readonly gpInWindow: number;
}

/**
 * `03 NT-5`: a tree that reached a new stage inside the window. Several stages at once
 * announce only the last. The key is per tree and stage, so a stage is announced once
 * however many windows see it. GP only grows (I4), so a stage is never reached twice.
 */
export function stageUpCandidates(trees: readonly TreeGrowth[]): PushCandidate[] {
  const out: PushCandidate[] = [];
  for (const t of trees) {
    const before = treeVisual(t.gp - Math.max(0, t.gpInWindow)).stage;
    const after = treeVisual(t.gp).stage;
    if (after <= before) continue;
    out.push({
      category: 'tree',
      template: 'tree_stage',
      dedupeKey: `tree_stage:${t.treeId}:${after}`,
      variant: null,
      values: { species: t.species, stage: after },
      link: `/forest/${t.treeId}`,
    });
  }
  return out;
}
