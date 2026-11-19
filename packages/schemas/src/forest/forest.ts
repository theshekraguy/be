import { z } from 'zod';
import { CardState, IsoDateTime, Uuid } from '../common/primitives.js';
import { paginated } from '../common/primitives.js';

/** The Underwater Forest — `05 §4.4`, `07 §13`, `03 §7`. Ships FULL in v0.1. */

/** `07 §13.2`: hijol -> koroch -> sundari -> bot. v0.1 authors hijol only (`20 §3.3`). */
export const TreeSpecies = z.enum(['hijol', 'koroch', 'sundari', 'bot']);
export type TreeSpecies = z.infer<typeof TreeSpecies>;

/** Six stages, 0..5. Stage 5 is complete (`07 §13.2`). */
export const TreeStage = z.number().int().min(0).max(5);

export const Tree = z.object({
  id: Uuid,
  species: TreeSpecies,
  /** Position in the learner's forest, 1-based. */
  ordinal: z.number().int().min(1),
  /** I4: GP only ever goes up. Never decremented, for any reason. */
  gp: z.number().int().min(0),
  stage: TreeStage,
  /** Progress through the current stage, 0..1 — drives continuous growth. */
  within: z.number().min(0).max(1),
  /**
   * `07 §13.3`: a purely VISUAL property, floored at 40. Absence reduces vigour and
   * nothing else — not GP, not stage, not the journal. The tree never dies.
   */
  vigour: z.number().int().min(40).max(100),
  startedAt: IsoDateTime,
  completedAt: IsoDateTime.nullable(),
  /** A sealed tree is finished and immutable; it counts toward the forest score. */
  sealed: z.boolean(),
  wordCount: z.number().int().min(0),
});
export type Tree = z.infer<typeof Tree>;

export const ForestResponse = z.object({
  /** `07 §13.4`. Cannot be bought, skipped or accelerated with money (D11). */
  forestScore: z.number().int().min(0),
  trees: z.array(Tree),
  activeTreeId: Uuid.nullable(),
  totalMaturedWords: z.number().int().min(0),
});
export type ForestResponse = z.infer<typeof ForestResponse>;

/**
 * A word journal entry — `03 §7.5`. One row per word per user, forever: `11 §8.2`
 * makes "a word appears in at most one tree journal" a required property test.
 */
export const JournalEntry = z.object({
  wordId: Uuid,
  lemma: z.string(),
  glossBn: z.string(),
  maturedAt: IsoDateTime,
  /** The card's state now — this is how "words I've forgotten" is built. */
  currentState: CardState,
  /** True when the word has since lapsed, for the journal filter. */
  forgotten: z.boolean(),
});
export type JournalEntry = z.infer<typeof JournalEntry>;

export const JournalResponse = paginated(JournalEntry);
export type JournalResponse = z.infer<typeof JournalResponse>;

/** GP event kinds and their weights live in the engine; this is the wire shape. */
export const GpEventKind = z.enum([
  'lesson',
  'perfect_lesson',
  'review',
  'word_matured',
  'speaking',
  'writing',
  'daily_goal',
  'all_quests',
  'streak',
  'milestone_exam',
  'checkpoint',
  /** A correcting row. Append-only ledgers are never UPDATEd (CLAUDE.md §5). */
  'correction',
]);
export type GpEventKind = z.infer<typeof GpEventKind>;
