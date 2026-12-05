/**
 * What the report screen shows. Pure: the screen renders the strings and the chart.
 *
 * Counts go out through the translator the caller passes, so numerals follow the
 * learner's setting rather than the locale (AQ26, P48). Nothing here is negative
 * (I4): a bad number is drawn as zero, never as a loss.
 *
 * θ becomes a radius over the engine's bounds. `packages/ui` does not import the
 * engine (no new dependency — same as `RankInsignia`), so the chart receives the
 * 0–1 radius this module already computed. Raw θ is not a learner-facing string.
 */
import { formatNumber, type BnKey, type Translator } from '@boro/i18n';
import {
  C,
  REPORT,
  REPORT_SKILL_KEYS,
  dailyGoalXp,
  type ReportSkillKey,
} from '@boro/learning-engine';
import type { DailyGoal } from '@boro/schemas';
import { dataviz } from '@boro/tokens';
import { learnerCopy, learnerDate } from '../copy';

/** The same key home uses (`['me', 'progress', tz]`), so the daily goal is one cache entry. */
export function progressQueryKey(tzOffsetMinutes: number): readonly ['me', 'progress', number] {
  return ['me', 'progress', tzOffsetMinutes];
}

export function reportQueryKey(
  period: 'week' | 'month',
  tzOffsetMinutes: number,
): readonly ['me', 'report', 'week' | 'month', number] {
  return ['me', 'report', period, tzOffsetMinutes];
}

/**
 * Under this share of the daily goal a day with some XP is heat level 1.
 * Under the whole goal it is level 2. At or past the goal it is level 3.
 * Zero XP is empty, even though zero is also under the half-goal cut.
 */
export const HEAT_LEVEL_ONE_SHARE = 0.5;

/** Whole percent. The same 0–100 a goal ring already speaks. */
const PERCENT = 100;

export type HeatLevel = 0 | 1 | 2 | 3;

const SKILL_LABEL = {
  grammar: 'report.skill.grammar',
  vocabulary: 'report.skill.vocabulary',
  listening: 'report.skill.listening',
  speaking: 'report.skill.speaking',
  reading: 'report.skill.reading',
  writing: 'report.skill.writing',
} as const satisfies Record<ReportSkillKey, BnKey>;

/**
 * Heat colours. Empty is a surface, so a day with no XP is not the lightest
 * teal (that step sits on the page and disappears). The three active steps are
 * the brand sequential ramp (`04 §3.2`), skipping teal.800 — on the dark page
 * that step is the same darkness as the ground.
 */
const HEAT_RAMP = [dataviz.sequential[1], dataviz.sequential[2], dataviz.sequential[3]] as const;

export type HeatFill =
  | { readonly kind: 'token'; readonly token: 'bg/surface' }
  | { readonly kind: 'ramp'; readonly color: string };

function atLeastZero(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0;
  return Math.trunc(value);
}

/** A missing or unusable goal is the engine's regular goal — the profile default. */
function usableGoal(goal: number): number {
  if (!Number.isFinite(goal) || goal <= 0) return C.goals.regular;
  return goal;
}

function isDailyGoal(value: DailyGoal | null | undefined): value is DailyGoal {
  return value === 'casual' || value === 'regular' || value === 'serious' || value === 'intense';
}

/**
 * Progress `goalXp` is the target the day was scored against, including one the
 * settings enum cannot name (AQ26). Settings are the fallback. Neither loaded:
 * `C.goals.regular`.
 */
export function resolveDailyGoalXp(
  progressGoalXp: number | null | undefined,
  settingsGoal: DailyGoal | null | undefined,
): number {
  if (typeof progressGoalXp === 'number' && Number.isFinite(progressGoalXp) && progressGoalXp > 0) {
    return progressGoalXp;
  }
  if (isDailyGoal(settingsGoal)) return dailyGoalXp(settingsGoal);
  return C.goals.regular;
}

/** 0 empty, 1 under half the goal, 2 under the goal, 3 at or past it. */
export function heatMapLevel(xp: number, dailyGoalXpValue: number): HeatLevel {
  const earned = atLeastZero(xp);
  if (earned === 0) return 0;
  const goal = usableGoal(dailyGoalXpValue);
  if (earned < goal * HEAT_LEVEL_ONE_SHARE) return 1;
  if (earned < goal) return 2;
  return 3;
}

export function heatFill(level: HeatLevel): HeatFill {
  if (level === 0) return { kind: 'token', token: 'bg/surface' };
  const color = HEAT_RAMP[level - 1] ?? dataviz.sequential[1];
  return { kind: 'ramp', color };
}

function digits(value: number, copy: Translator): string {
  return formatNumber(atLeastZero(value), {
    locale: copy.locale,
    banglaNumerals: copy.banglaNumerals,
  });
}

export interface ReportTotalsInput {
  readonly xpTotal: number;
  readonly daysActive: number;
  readonly lessonsCompleted: number;
  readonly minutesStudied: number;
  readonly reviews: number;
  readonly accuracy: number | null;
  readonly wordsLearned: number;
  readonly wordsMature: number;
  readonly streak: number;
}

export type TotalId =
  | 'xp'
  | 'daysActive'
  | 'lessons'
  | 'minutes'
  | 'reviews'
  | 'accuracy'
  | 'wordsLearned'
  | 'wordsMature'
  | 'streak';

export interface TotalLine {
  readonly id: TotalId;
  readonly label: string;
  readonly value: string;
}

/** Null when there is no accuracy to show. Otherwise a whole percent, 0–100. */
export function accuracyPercent(accuracy: number | null): number | null {
  if (accuracy === null) return null;
  if (!Number.isFinite(accuracy) || accuracy <= 0) return 0;
  const share = accuracy >= 1 ? 1 : accuracy;
  return Math.round(share * PERCENT);
}

function countLine(
  id: Exclude<TotalId, 'accuracy'>,
  key: BnKey,
  value: number,
  copy: Translator,
): TotalLine {
  return { id, label: learnerCopy(copy, key), value: digits(value, copy) };
}

/**
 * Label + number, in the brief's order. Accuracy sits after reviews and is
 * omitted when the server sent null (no reviews).
 */
export function reportTotals(input: ReportTotalsInput, copy: Translator): readonly TotalLine[] {
  const lines: TotalLine[] = [
    countLine('xp', 'report.xp', input.xpTotal, copy),
    countLine('daysActive', 'report.daysActive', input.daysActive, copy),
    countLine('lessons', 'report.lessons', input.lessonsCompleted, copy),
    countLine('minutes', 'report.minutes', input.minutesStudied, copy),
    countLine('reviews', 'report.reviews', input.reviews, copy),
  ];
  const percent = accuracyPercent(input.accuracy);
  if (percent !== null) {
    lines.push({
      id: 'accuracy',
      label: learnerCopy(copy, 'report.accuracy'),
      value: `${digits(percent, copy)}%`,
    });
  }
  lines.push(
    countLine('wordsLearned', 'report.wordsLearned', input.wordsLearned, copy),
    countLine('wordsMature', 'report.wordsMature', input.wordsMature, copy),
    countLine('streak', 'report.streak', input.streak, copy),
  );
  return lines;
}

export type HeatSlot =
  | {
      readonly kind: 'day';
      readonly date: string;
      readonly level: HeatLevel;
      readonly label: string;
    }
  | { readonly kind: 'pad' };

export interface HeatRowModel {
  /** Always `REPORT.weekDays` slots, so a short last row does not stretch. */
  readonly slots: readonly HeatSlot[];
}

export interface ReportDayInput {
  readonly date: string;
  readonly xp: number;
}

/** Oldest first, as the server sends them. Rows of seven. No reordering. */
export function heatMapRows(
  days: readonly ReportDayInput[],
  dailyGoalXpValue: number,
  copy: Translator,
): readonly HeatRowModel[] {
  const width = REPORT.weekDays;
  const rows: HeatRowModel[] = [];
  for (let index = 0; index < days.length; index += width) {
    const slice = days.slice(index, index + width);
    const slots: HeatSlot[] = slice.map((day) => {
      const xp = atLeastZero(day.xp);
      return {
        kind: 'day',
        date: day.date,
        level: heatMapLevel(xp, dailyGoalXpValue),
        label: learnerCopy(copy, 'report.day', { date: learnerDate(copy, day.date), xp }),
      };
    });
    while (slots.length < width) slots.push({ kind: 'pad' });
    rows.push({ slots });
  }
  return rows;
}

export interface RadarAxisModel {
  readonly id: ReportSkillKey;
  readonly label: string;
  /** 0 at the centre, 1 at the rim. */
  readonly radius: number;
  readonly muted: boolean;
  readonly accessibilityLabel: string;
}

function hasObservations(observations: number): boolean {
  return Number.isFinite(observations) && observations > 0;
}

/**
 * 0 when the skill has no observations (drawn at the centre), otherwise θ
 * normalised over `[thetaMin, thetaMax]`. A θ outside the bounds clamps.
 */
export function skillRadius(theta: number, observations: number): number {
  if (!hasObservations(observations)) return 0;
  if (!Number.isFinite(theta)) return 0;
  const min = C.ability.thetaMin;
  const max = C.ability.thetaMax;
  const span = max - min;
  if (!(span > 0)) return 0;
  const clamped = Math.min(max, Math.max(min, theta));
  return (clamped - min) / span;
}

export interface SkillInput {
  readonly key: ReportSkillKey;
  readonly theta: number;
  readonly observations: number;
}

/**
 * Always six, in `REPORT_SKILL_KEYS` order. A missing key is "not started":
 * centre, muted label, and an accessible state that does not read a θ.
 */
export function radarAxes(
  skills: readonly SkillInput[],
  copy: Translator,
): readonly RadarAxisModel[] {
  return REPORT_SKILL_KEYS.map((key) => {
    const skill = skills.find((item) => item.key === key);
    const label = learnerCopy(copy, SKILL_LABEL[key]);
    const muted = !hasObservations(skill?.observations ?? 0);
    return {
      id: key,
      label,
      radius: skillRadius(skill?.theta ?? C.ability.thetaMin, skill?.observations ?? 0),
      muted,
      accessibilityLabel: muted ? learnerCopy(copy, 'report.notStarted', { skill: label }) : label,
    };
  });
}

/** Null when the server has no skill to point at. The line is omitted. */
export function focusLine(focusNext: ReportSkillKey | null, copy: Translator): string | null {
  if (focusNext === null) return null;
  return learnerCopy(copy, 'report.focusNext', {
    skill: learnerCopy(copy, SKILL_LABEL[focusNext]),
  });
}

/**
 * The line under the skill chart (founder's phone pass, 2026-12-05, P160). A new
 * learner's chart is all centre and grey names, which read as broken; the caption says
 * what the chart is and how it fills, and, while some skill has no practice, what the
 * grey names mean.
 *
 * TODO(spec): `03 AS-7` is silent on an empty chart — FQ14 asks whether a new learner
 * should see it at all.
 */
export function radarCaption(
  axes: readonly Pick<RadarAxisModel, 'muted'>[],
  copy: Translator,
): string {
  if (axes.every((axis) => axis.muted)) return learnerCopy(copy, 'report.radarEmpty');
  const hint = learnerCopy(copy, 'report.radarHint');
  if (!axes.some((axis) => axis.muted)) return hint;
  return `${hint} ${learnerCopy(copy, 'report.radarNotStarted')}`;
}
