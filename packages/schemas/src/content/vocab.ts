import { z } from 'zod';
import { Band, Cefr, IsoDateTime, LocalisedText, Uuid } from '../common/primitives.js';
import { SrsCard } from '../learn/review.js';
import { Exercise } from './exercise.js';

/**
 * Vocabulary Lab packs — `03 LB-3`, AQ29. Read-only browser shapes.
 *
 * `VocabPackType.options` is the display order for `GET /v1/vocab/packs` (frequency →
 * phrasal). Callers sort by that constant; do not duplicate the order as a SQL CASE.
 */

export const VocabPackType = z.enum([
  'frequency',
  'function',
  'bd_context',
  'exam',
  'collocation',
  'phrasal',
]);
export type VocabPackType = z.infer<typeof VocabPackType>;

/** Fixed pack-type order for the pack browser (`02 §6.2` layers, AQ29). */
export const VOCAB_PACK_TYPE_ORDER = VocabPackType.options;

/** Keyset page size for `GET /v1/vocab/packs/{slug}/words` (AQ29). */
export const VOCAB_PACK_WORDS_DEFAULT_LIMIT = 30;
export const VOCAB_PACK_WORDS_MAX_LIMIT = 50;

export const VocabPackWordsQuery = z.object({
  cursor: z.string().min(1).optional(),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(VOCAB_PACK_WORDS_MAX_LIMIT)
    .default(VOCAB_PACK_WORDS_DEFAULT_LIMIT),
});
export type VocabPackWordsQuery = z.infer<typeof VocabPackWordsQuery>;

/** Engine `packWordStatus` — product rule, not the FSRS card state. */
export const PackWordStatus = z.enum(['new', 'learning', 'mature']);
export type PackWordStatus = z.infer<typeof PackWordStatus>;

export const VocabPack = z.object({
  slug: z.string().min(1),
  packType: VocabPackType,
  band: Band.nullable(),
  icon: z.string().nullable(),
  /** From `translations` (`word_pack` / `title`); null when either locale is missing. */
  title: LocalisedText.nullable(),
  /** Live words that have at least one live sense. */
  wordCount: z.number().int().min(0),
  /** Words whose status is not `new`. */
  startedCount: z.number().int().min(0),
  /** Words whose status is `mature`. */
  matureCount: z.number().int().min(0),
  /** Pack display order inside its type — used for the untitled fallback. */
  ordinal: z.number().int(),
});
export type VocabPack = z.infer<typeof VocabPack>;

export const VocabPacksResponse = z.object({
  data: z.array(VocabPack),
});
export type VocabPacksResponse = z.infer<typeof VocabPacksResponse>;

export const MnemonicTechnique = z.enum([
  'sound_alike',
  'story',
  'image',
  'etymology',
  'word_family',
  'direct_map',
  'contrast',
]);
export type MnemonicTechnique = z.infer<typeof MnemonicTechnique>;

export const VocabPackWordMnemonic = z.object({
  body: z.string().min(1),
  technique: MnemonicTechnique,
});
export type VocabPackWordMnemonic = z.infer<typeof VocabPackWordMnemonic>;

export const VocabPackWord = z.object({
  wordId: Uuid,
  lemma: z.string().min(1),
  pos: z.array(z.string()),
  cefr: Cefr.nullable(),
  ipaGb: z.string().nullable(),
  senseId: Uuid,
  definitionEn: z.string().min(1),
  glossBn: z.string().nullable(),
  /**
   * The sense's second Bangla gloss (`translations` `gloss_2`, P138), when authored.
   * Optional on the wire so an older server's words still parse (P158).
   */
  glossBn2: z.string().nullable().optional(),
  example: z.string().nullable(),
  /** `example` in Bangla (`translations('word_example', …, 'text')`), when authored. */
  exampleBn: z.string().nullable().optional(),
  mnemonic: VocabPackWordMnemonic.nullable(),
  status: PackWordStatus,
});
export type VocabPackWord = z.infer<typeof VocabPackWord>;

export const VocabPackWordsResponse = z.object({
  pack: VocabPack,
  data: z.array(VocabPackWord),
  nextCursor: z.string().nullable(),
});
export type VocabPackWordsResponse = z.infer<typeof VocabPackWordsResponse>;

/**
 * `GET /v1/vocab/packs/{slug}/deck` — the pack studied as a deck (`03 LB-3`, P114).
 *
 * `review` items are the learner's due cards for this pack's senses, graded through
 * `POST /v1/review/cards/{id}/grade`. `new` items are unstarted words, shown once as
 * `word` and then as `exercise`, graded through `POST /v1/review/senses/{senseId}/grade`,
 * which creates the card (I3). Due first, then new, in the order served.
 */
export const VocabDeckReviewItem = z.object({
  kind: z.literal('review'),
  card: SrsCard,
  exercise: Exercise,
  itemId: z.string().min(1),
});
export type VocabDeckReviewItem = z.infer<typeof VocabDeckReviewItem>;

export const VocabDeckNewItem = z.object({
  kind: z.literal('new'),
  /** The pack word list's own row, `status: 'new'`: what the intro step shows. */
  word: VocabPackWord,
  exercise: Exercise,
  itemId: z.string().min(1),
});
export type VocabDeckNewItem = z.infer<typeof VocabDeckNewItem>;

export const VocabDeckItem = z.discriminatedUnion('kind', [VocabDeckReviewItem, VocabDeckNewItem]);
export type VocabDeckItem = z.infer<typeof VocabDeckItem>;

export const VocabDeckResponse = z.object({
  pack: VocabPack,
  items: z.array(VocabDeckItem),
  /** Due cards in this pack that can be shown, before the session cap. */
  dueTotal: z.number().int().min(0),
  /** Unstarted words in this pack that have an intro exercise, before the throttle. */
  newAvailable: z.number().int().min(0),
  /** `07 §2.3`: what is left of today's new-card allowance, across the whole app. */
  newCardsAllowedToday: z.number().int().min(0),
  /**
   * When the next card on these words falls due, if none is due now (P130): what a
   * deck with nothing to study tells the learner. Null when no card is waiting.
   */
  nextDueAt: IsoDateTime.nullable(),
});
export type VocabDeckResponse = z.infer<typeof VocabDeckResponse>;
