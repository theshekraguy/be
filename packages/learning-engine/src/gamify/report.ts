/**
 * The weekly / monthly report — `03 AS-6`, `AS-7`, AQ27.
 *
 * Pure: the same rows produce the same report on the server and on the device.
 * The database only fetches. The window, the minute cap, maturity and which skill
 * to focus on are decided here.
 *
 * XP is attributed by the local day stored on the ledger row. A past XP day is
 * never recomputed from today's offset (CLAUDE.md §5). A session is placed with
 * the offset recorded on that session, and with the offset on this request only
 * when that column is null. Reviews store no offset, so they use the request offset.
 */
import { REPORT, REPORT_SKILL_KEYS, type ReportSkillKey } from '../constants.js';
import { MATURITY_INTERVAL_DAYS } from '../srs/maturity.js';
import { RATINGS } from '../srs/types.js';
import { addDays, daysBetween, localDate, type LocalDate } from '../timing/localDay.js';
import { EMPTY_STREAK, liveStreakLength } from './streak.js';

export type ReportPeriod = 'week' | 'month';

export interface ReportXp {
  /** The day recorded on the XP row, not a day derived from today's offset. */
  readonly localDate: LocalDate;
  readonly amount: number;
}

export interface ReportSession {
  readonly startedAtMs: number;
  readonly completedAtMs: number;
  /** Recorded on the session. Null falls back to the offset on this request. */
  readonly tzOffsetMinutes: number | null;
}

/** One word-sense card. Skill, phoneme and collocation cards are not words. */
export interface ReportWordSenseCard {
  readonly wordSenseId: string;
  readonly scheduledDays: number | null;
}

export interface ReportReview {
  readonly reviewedAtMs: number;
  readonly rating: number;
}

export interface ReportAbility {
  readonly skillKey: string;
  readonly theta: number;
  readonly observations: number;
}

/** The stored streak. The length to show is `liveStreakLength` (P55). */
export interface ReportStreak {
  readonly currentLength: number;
  readonly lastActiveDate: LocalDate | null;
  readonly freezesHeld: number;
}

export interface ReportInput {
  readonly period: ReportPeriod;
  readonly today: LocalDate;
  readonly tzOffsetMinutes: number;
  readonly xp: readonly ReportXp[];
  readonly sessions: readonly ReportSession[];
  readonly reviews: readonly ReportReview[];
  /**
   * One timestamp per word sense: the earliest review across every direction.
   * Reviews store no offset, so the request offset places the day.
   */
  readonly wordSenseFirstReviews: readonly { readonly reviewedAtMs: number }[];
  /** Word-sense cards only. A sense is mature if any of its cards has reached the interval. */
  readonly wordSenseCards: readonly ReportWordSenseCard[];
  readonly abilities: readonly ReportAbility[];
  readonly streak: ReportStreak | null;
}

export interface ReportDay {
  readonly date: LocalDate;
  readonly xp: number;
}

export interface ReportSkill {
  readonly key: ReportSkillKey;
  readonly theta: number;
  readonly observations: number;
}

export interface Report {
  readonly period: ReportPeriod;
  readonly from: LocalDate;
  readonly to: LocalDate;
  readonly xpTotal: number;
  readonly daysActive: number;
  readonly lessonsCompleted: number;
  readonly minutesStudied: number;
  readonly reviews: number;
  readonly accuracy: number | null;
  readonly wordsLearned: number;
  readonly wordsMature: number;
  readonly streak: number;
  readonly days: readonly ReportDay[];
  readonly skills: readonly ReportSkill[];
  readonly focusNext: ReportSkillKey | null;
}

/** The inclusive local-day window. Today counts, so a week starts six days back. */
export function reportBounds(
  period: ReportPeriod,
  today: LocalDate,
): { readonly from: LocalDate; readonly to: LocalDate } {
  const n = period === 'week' ? REPORT.weekDays : REPORT.monthDays;
  return { from: addDays(today, 1 - n), to: today };
}

const MINUTE_MS = 60_000;

function inWindow(utcMs: number, from: LocalDate, to: LocalDate, tzOffsetMinutes: number): boolean {
  const day = localDate(utcMs, tzOffsetMinutes);
  return day >= from && day <= to;
}

/**
 * Whole minutes of one completed session, floored, never negative, never past the cap.
 * A clock that completes before it starts counts as a lesson and zero minutes.
 */
function sessionMinutes(startedAtMs: number, completedAtMs: number): number {
  const whole = Math.floor((completedAtMs - startedAtMs) / MINUTE_MS);
  if (whole <= 0) return 0;
  return Math.min(whole, REPORT.sessionMinutesCap);
}

function focusOf(skills: readonly ReportSkill[]): ReportSkillKey | null {
  let best: ReportSkillKey | null = null;
  let bestTheta = 0;
  for (const skill of skills) {
    if (skill.observations <= 0) continue;
    // Strict `<` so an equal θ keeps the earlier skill in `REPORT_SKILL_KEYS`.
    if (best === null || skill.theta < bestTheta) {
      best = skill.key;
      bestTheta = skill.theta;
    }
  }
  return best;
}

export function buildReport(input: ReportInput): Report {
  const { from, to } = reportBounds(input.period, input.today);
  const span = daysBetween(from, to) + 1;
  const xpByDay = new Map<LocalDate, number>();
  const active = new Set<LocalDate>();
  let xpTotal = 0;
  for (const row of input.xp) {
    if (row.localDate < from || row.localDate > to) continue;
    xpByDay.set(row.localDate, (xpByDay.get(row.localDate) ?? 0) + row.amount);
    active.add(row.localDate);
    xpTotal += row.amount;
  }
  const days: ReportDay[] = [];
  for (let i = 0; i < span; i += 1) {
    const date = addDays(from, i);
    days.push({ date, xp: xpByDay.get(date) ?? 0 });
  }

  let lessonsCompleted = 0;
  let minutesStudied = 0;
  for (const session of input.sessions) {
    const tz = session.tzOffsetMinutes ?? input.tzOffsetMinutes;
    if (!inWindow(session.completedAtMs, from, to, tz)) continue;
    lessonsCompleted += 1;
    minutesStudied += sessionMinutes(session.startedAtMs, session.completedAtMs);
  }

  let reviews = 0;
  let passed = 0;
  for (const review of input.reviews) {
    if (!inWindow(review.reviewedAtMs, from, to, input.tzOffsetMinutes)) continue;
    reviews += 1;
    // AGAIN is 1. HARD and better are a hit — the same cut the quality job uses.
    if (review.rating > RATINGS.AGAIN) passed += 1;
  }

  let wordsLearned = 0;
  for (const first of input.wordSenseFirstReviews) {
    if (inWindow(first.reviewedAtMs, from, to, input.tzOffsetMinutes)) wordsLearned += 1;
  }

  const matureSenses = new Set<string>();
  for (const card of input.wordSenseCards) {
    if (card.scheduledDays !== null && card.scheduledDays >= MATURITY_INTERVAL_DAYS) {
      matureSenses.add(card.wordSenseId);
    }
  }
  const wordsMature = matureSenses.size;

  const bySkill = new Map<string, ReportAbility>();
  for (const row of input.abilities) bySkill.set(row.skillKey, row);
  const skills: ReportSkill[] = REPORT_SKILL_KEYS.map((key) => {
    const row = bySkill.get(key);
    return {
      key,
      theta: row?.theta ?? REPORT.skillPriorTheta,
      observations: row?.observations ?? 0,
    };
  });

  const streak =
    input.streak === null
      ? 0
      : liveStreakLength(
          {
            ...EMPTY_STREAK,
            currentLength: input.streak.currentLength,
            lastActiveDate: input.streak.lastActiveDate,
            freezesHeld: input.streak.freezesHeld,
          },
          input.today,
        );

  return {
    period: input.period,
    from,
    to,
    xpTotal,
    daysActive: active.size,
    lessonsCompleted,
    minutesStudied,
    reviews,
    accuracy: reviews === 0 ? null : passed / reviews,
    wordsLearned,
    wordsMature,
    streak,
    days,
    skills,
    focusNext: focusOf(skills),
  };
}
