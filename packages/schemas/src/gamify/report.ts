import { z } from 'zod';
import { LocalDate, SkillKey, Theta, TzOffsetMinutes } from '../common/primitives.js';

/**
 * `GET /v1/me/report` — the weekly or monthly report (`03 AS-6`, `AS-7`, AQ27).
 * Read-only. The server returns numbers and skill keys; the client localises (I1).
 */

export const ReportPeriod = z.enum(['week', 'month']);
export type ReportPeriod = z.infer<typeof ReportPeriod>;

export const ReportQuery = z.object({
  period: ReportPeriod,
  tzOffsetMinutes: z.coerce.number().pipe(TzOffsetMinutes),
});
export type ReportQuery = z.infer<typeof ReportQuery>;

const ReportDay = z.object({
  date: LocalDate,
  xp: z.number().int().min(0),
});

/**
 * Always these six, in this order. A missing `ability_estimates` row is the column
 * default (theta −1.5, 0 observations), filled by the engine before this parses.
 */
const ReportSkill = z.object({
  key: SkillKey,
  theta: Theta,
  observations: z.number().int().min(0),
});

export const ReportResponse = z
  .object({
    period: ReportPeriod,
    from: LocalDate,
    to: LocalDate,
    xpTotal: z.number().int().min(0),
    /** Days in the window that have any XP row, including a zero-amount row. */
    daysActive: z.number().int().min(0),
    lessonsCompleted: z.number().int().min(0),
    /** Whole minutes, each session floored and capped (`REPORT.sessionMinutesCap`). */
    minutesStudied: z.number().int().min(0),
    reviews: z.number().int().min(0),
    /** Share of reviews rated above AGAIN (1). Null when `reviews` is 0. */
    accuracy: z.number().min(0).max(1).nullable(),
    /** Distinct word senses whose first review falls in the period. */
    wordsLearned: z.number().int().min(0),
    /** Distinct word senses with a card at or past the maturity interval. */
    wordsMature: z.number().int().min(0),
    /** Live streak length today (P55), not the stored length. */
    streak: z.number().int().min(0),
    /** One entry per local day in the period, zeros included, oldest first. */
    days: z.array(ReportDay),
    skills: z.tuple([
      ReportSkill.extend({ key: z.literal('grammar') }),
      ReportSkill.extend({ key: z.literal('vocabulary') }),
      ReportSkill.extend({ key: z.literal('listening') }),
      ReportSkill.extend({ key: z.literal('speaking') }),
      ReportSkill.extend({ key: z.literal('reading') }),
      ReportSkill.extend({ key: z.literal('writing') }),
    ]),
    /** Lowest θ among skills with observations > 0; ties keep the order above. */
    focusNext: SkillKey.nullable(),
  })
  .refine((r) => (r.reviews === 0 ? r.accuracy === null : r.accuracy !== null), {
    path: ['accuracy'],
    message: 'accuracy is null exactly when there are no reviews',
  });
export type ReportResponse = z.infer<typeof ReportResponse>;
