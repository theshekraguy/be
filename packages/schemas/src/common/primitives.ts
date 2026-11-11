import { z } from 'zod';

/**
 * Primitives shared by every DTO. `packages/schemas` is THE contract (CLAUDE.md §3.5):
 * a change here is a breaking change and bumps the API version.
 */

/** UUIDv7 in canonical form. Validated as a UUID, not as v7 specifically — a v4 id
 *  from the PG 16 shim (`06 §0`) must still parse. */
export const Uuid = z.uuid();

/** ISO 8601 UTC. `05 §4.3`: dates are always UTC in payloads. */
export const IsoDateTime = z.iso.datetime({ offset: false });

/** A learner's local calendar date, `YYYY-MM-DD`. Computed from the tz offset
 *  recorded on the event, never from the device's current zone (CLAUDE.md §5). */
export const LocalDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'expected YYYY-MM-DD');

/**
 * Minutes east of UTC, captured per event. The range is the real one: UTC-12:00 to
 * UTC+14:00, in 15-minute steps. Bangladesh is +360.
 */
export const TzOffsetMinutes = z
  .number()
  .int()
  .min(-720)
  .max(840)
  .refine((n) => n % 15 === 0, 'timezone offsets are whole quarter-hours');

/** Money is integer minor units plus a currency. Never a float (CLAUDE.md §5). */
export const Money = z.object({
  amount: z.number().int(),
  currency: z.string().length(3).toUpperCase(),
});

/** Cursor pagination. Never offset for a user-facing list (`05 §4.3`). */
export const CursorQuery = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

export function paginated<T extends z.ZodTypeAny>(item: T) {
  return z.object({ data: z.array(item), nextCursor: z.string().nullable() });
}

/**
 * An idempotency key. `05 §4.3`: required on every endpoint that awards XP, GP,
 * pearls, a streak day, an achievement or money, and replayed for 48 h.
 */
export const IdempotencyKey = z.string().min(8).max(255);

/** The three user-facing level bands (D10). CEFR stays internal. */
export const Band = z.enum(['beginner', 'medium', 'advanced']);
export const Cefr = z.enum(['A1', 'A2', 'B1', 'B2', 'C1', 'C2']);

/** Sub-level inside a band, 1..5 — what the rank pips show (`04 §1.2.2`). */
export const SubLevel = z.number().int().min(1).max(5);

/** The six Skill Labs (`02 §4.2`). */
export const SkillKey = z.enum([
  'grammar',
  'vocabulary',
  'listening',
  'speaking',
  'reading',
  'writing',
]);

/** Ability estimate, clamped to the engine's range (`07 §14` ability.thetaMin/Max). */
export const Theta = z.number().min(-3.5).max(3.5);

/** Supported UI locales. `bn` is the default — English-only UI is never the default (I1). */
export const Locale = z.enum(['bn', 'en']);

/** A learner-visible string. I1: it must exist in BOTH languages, so neither is optional. */
export const LocalisedText = z.object({ bn: z.string().min(1), en: z.string().min(1) });

export type Uuid = z.infer<typeof Uuid>;
export type IsoDateTime = z.infer<typeof IsoDateTime>;
export type LocalDate = z.infer<typeof LocalDate>;
export type Money = z.infer<typeof Money>;
export type Band = z.infer<typeof Band>;
export type Cefr = z.infer<typeof Cefr>;
export type SkillKey = z.infer<typeof SkillKey>;
export type Locale = z.infer<typeof Locale>;
export type LocalisedText = z.infer<typeof LocalisedText>;
export type CursorQuery = z.infer<typeof CursorQuery>;

/**
 * The five values `srs_state` accepts (`06 §7.1`). `suspended` belongs here: `07 §2.6`
 * auto-suspends a card at 8 lapses and sends it to the Mistake Ledger, so a submit or
 * a grade response can legitimately report it. One of the three-sources-of-truth sets
 * `CLAUDE.md §3.5` governs — the DB enum, this enum and the doc move together.
 *
 * It lives in primitives rather than in `learn/review.ts` because `learn/session.ts`,
 * `learn/review.ts` and `forest/forest.ts` all need it, and importing it between them
 * builds an import cycle that throws at runtime (TDZ) while still typechecking.
 */
export const CardState = z.enum(['new', 'learning', 'review', 'relearning', 'suspended']);
export type CardState = z.infer<typeof CardState>;
