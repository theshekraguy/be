import { z } from 'zod';
import { Band, Cefr, CursorQuery, IsoDateTime, Uuid } from '../common/primitives.js';
import { AdminContentStatus } from './content.js';
import { MnemonicTechnique, VocabPackType } from '../content/vocab.js';

/**
 * The word editor — `20 §5.3` screen 1, `21 §7`, `09 §2.2`, T-071, AQ33. One word per
 * screen: read it whole, fix its fields, pick one of its mnemonic candidates, then
 * approve (in_review → live) or reject (in_review → draft). Skipping is the client's
 * alone: it changes nothing, so it sends nothing.
 *
 * Bangla text lives in `translations` (`word_sense` / `gloss`, `word_example` / `text`,
 * locale `bn-BD`), never in a words column (`06 §4.3`, CLAUDE.md §7).
 */

export const ADMIN_WORDS_DEFAULT_LIMIT = 20;
export const ADMIN_WORDS_MAX_LIMIT = 100;

/** Field limits. Generous for real content, tight enough that a paste accident is a 422. */
export const ADMIN_WORD_LIMITS = {
  ipa: 100,
  definition: 500,
  gloss: 200,
  bdErrorNote: 300,
  example: 300,
  collocation: 80,
  collocations: 20,
  familyForm: 80,
  family: 20,
  note: 1000,
} as const;

/**
 * `GET /v1/admin/words?status=&cursor=&limit=` — the review queue. One status at a
 * time (default `in_review`), most frequent word first (`frequency_rank`, unranked
 * last, then id), keyset. `total` is how many words have that status now, for the
 * screen's progress counter.
 */
export const AdminWordQueueQuery = CursorQuery.extend({
  status: AdminContentStatus.default('in_review'),
  limit: z.coerce
    .number()
    .int()
    .min(1)
    .max(ADMIN_WORDS_MAX_LIMIT)
    .default(ADMIN_WORDS_DEFAULT_LIMIT),
});
export type AdminWordQueueQuery = z.infer<typeof AdminWordQueueQuery>;

export const AdminWordQueueItem = z.object({
  id: Uuid,
  lemma: z.string(),
  pos: z.array(z.string()),
  cefr: Cefr.nullable(),
  band: Band.nullable(),
  frequencyRank: z.number().int().nullable(),
  status: AdminContentStatus,
});
export type AdminWordQueueItem = z.infer<typeof AdminWordQueueItem>;

export const AdminWordQueueResponse = z.object({
  data: z.array(AdminWordQueueItem),
  nextCursor: z.string().nullable(),
  total: z.number().int().min(0),
});
export type AdminWordQueueResponse = z.infer<typeof AdminWordQueueResponse>;

/** A `bn-BD` mnemonic of a sense that is not archived: a candidate, or the live one. */
export const AdminWordMnemonic = z.object({
  id: Uuid,
  technique: MnemonicTechnique,
  body: z.string(),
  bridge: z.string().nullable(),
  status: AdminContentStatus,
  reviewedBy: Uuid.nullable(),
  reviewedAt: IsoDateTime.nullable(),
});
export type AdminWordMnemonic = z.infer<typeof AdminWordMnemonic>;

export const AdminWordExample = z.object({
  id: Uuid,
  ordinal: z.number().int(),
  textEn: z.string(),
  /** `translations` (`word_example`, `bn-BD`, `text`), any status; null when none. */
  textBn: z.string().nullable(),
  /** A `media_assets` id. v0.1 has no way to turn it into a playable URL (AQ33). */
  audioId: Uuid.nullable(),
  status: AdminContentStatus,
});
export type AdminWordExample = z.infer<typeof AdminWordExample>;

export const AdminWordSense = z.object({
  id: Uuid,
  ordinal: z.number().int(),
  pos: z.string(),
  defSimpleEn: z.string(),
  /** `translations` (`word_sense`, `bn-BD`, `gloss`), any status; null when none. */
  glossBn: z.string().nullable(),
  /** The second Bangla gloss: `field = 'gloss_2'` (`06` DBQ12 (d)); null when none. */
  glossBn2: z.string().nullable(),
  /**
   * The BD-error note (`21 §6` `bdErrorNote`): `field = 'bd_error_note'` (DBQ12 (c)),
   * one Bangla line on the mistake Bangladeshi learners make with this sense; null when none.
   */
  bdErrorNote: z.string().nullable(),
  register: z.string().nullable(),
  collocations: z.array(z.string()),
  synonyms: z.array(z.string()),
  antonyms: z.array(z.string()),
  status: AdminContentStatus,
  examples: z.array(AdminWordExample),
  /** Oldest first, so `1/2/3` always name the same candidates. */
  mnemonics: z.array(AdminWordMnemonic),
});
export type AdminWordSense = z.infer<typeof AdminWordSense>;

export const AdminWordPack = z.object({
  id: Uuid,
  slug: z.string(),
  packType: VocabPackType,
  status: AdminContentStatus,
});
export type AdminWordPack = z.infer<typeof AdminWordPack>;

export const AdminWordDecision = z.enum(['approve', 'reject']);
export type AdminWordDecision = z.infer<typeof AdminWordDecision>;

/**
 * The newest approve or reject of this word, read from its `audit_log` row (P101) —
 * the only record of the DECISION. `words.reviewed_by` / `reviewed_at` /
 * `reviewer_note` (DBQ12 (a), `0015`) hold the same who, when and note from then on.
 */
export const AdminWordReview = z.object({
  decision: AdminWordDecision,
  at: IsoDateTime,
  by: Uuid.nullable(),
  note: z.string().nullable(),
});
export type AdminWordReview = z.infer<typeof AdminWordReview>;

/** `GET /v1/admin/words/{id}`. */
export const AdminWordDetail = z.object({
  id: Uuid,
  lemma: z.string(),
  pos: z.array(z.string()),
  cefr: Cefr.nullable(),
  band: Band.nullable(),
  frequencyRank: z.number().int().nullable(),
  ipaGb: z.string().nullable(),
  ipaUs: z.string().nullable(),
  syllabification: z.string().nullable(),
  audioGbId: Uuid.nullable(),
  audioUsId: Uuid.nullable(),
  /**
   * Other forms of the word, each `form (pos)` (`02 §6.3`, `21 §6` CSQ11). AI-drafted by
   * the pipeline, so a reviewer sees and can correct it before approving (CSQ15, I6).
   */
  wordFamily: z.array(z.string()),
  status: AdminContentStatus,
  /** The version the editor saw: every change below sends it back (stale → 409). */
  updatedAt: IsoDateTime,
  senses: z.array(AdminWordSense),
  packs: z.array(AdminWordPack),
  lastReview: AdminWordReview.nullable(),
});
export type AdminWordDetail = z.infer<typeof AdminWordDetail>;

const Ipa = z.string().trim().min(1).max(ADMIN_WORD_LIMITS.ipa);

/**
 * `PATCH /v1/admin/words/{id}` — only the fields that changed. A sense, example or
 * field left out is untouched; an id that is not this word's is a 422. A Bangla text
 * cannot be blanked here, only replaced.
 */
export const UpdateAdminWordRequest = z
  .object({
    expectedUpdatedAt: IsoDateTime,
    cefr: Cefr.nullable().optional(),
    band: Band.nullable().optional(),
    ipaGb: Ipa.nullable().optional(),
    ipaUs: Ipa.nullable().optional(),
    /** The whole list, replacing the old one; `[]` empties it. */
    wordFamily: z
      .array(z.string().trim().min(1).max(ADMIN_WORD_LIMITS.familyForm))
      .max(ADMIN_WORD_LIMITS.family)
      .optional(),
    senses: z
      .array(
        z.object({
          id: Uuid,
          defSimpleEn: z.string().trim().min(1).max(ADMIN_WORD_LIMITS.definition).optional(),
          glossBn: z.string().trim().min(1).max(ADMIN_WORD_LIMITS.gloss).optional(),
          glossBn2: z.string().trim().min(1).max(ADMIN_WORD_LIMITS.gloss).optional(),
          bdErrorNote: z.string().trim().min(1).max(ADMIN_WORD_LIMITS.bdErrorNote).optional(),
          collocations: z
            .array(z.string().trim().min(1).max(ADMIN_WORD_LIMITS.collocation))
            .max(ADMIN_WORD_LIMITS.collocations)
            .optional(),
        }),
      )
      .max(20)
      .optional(),
    examples: z
      .array(
        z.object({
          id: Uuid,
          textEn: z.string().trim().min(1).max(ADMIN_WORD_LIMITS.example).optional(),
          textBn: z.string().trim().min(1).max(ADMIN_WORD_LIMITS.example).optional(),
        }),
      )
      .max(60)
      .optional(),
  })
  .refine(
    (r) =>
      r.cefr !== undefined ||
      r.band !== undefined ||
      r.ipaGb !== undefined ||
      r.ipaUs !== undefined ||
      r.wordFamily !== undefined ||
      (r.senses !== undefined && r.senses.length > 0) ||
      (r.examples !== undefined && r.examples.length > 0),
    { message: 'nothing to change' },
  );
export type UpdateAdminWordRequest = z.infer<typeof UpdateAdminWordRequest>;

const Note = z.string().trim().min(1).max(ADMIN_WORD_LIMITS.note);

/**
 * `POST /v1/admin/words/{id}/approve` — in_review → live (I6: reviewer, admin or
 * owner). `mnemonicIds` are the picks, at most one per sense; each becomes the sense's
 * live mnemonic and any other live one goes back to draft. A sense with no pick keeps
 * what it has. A word that fails `09 §4.1`'s definition of live is refused with
 * `WORD_NOT_READY` (422) and its `AdminWordLiveGap`s (NQ5); approve and reject both
 * record the reviewer, time and note on the word (DBQ12 (a)).
 */
export const ApproveAdminWordRequest = z.object({
  expectedUpdatedAt: IsoDateTime,
  mnemonicIds: z.array(Uuid).max(20).default([]),
  note: Note.optional(),
});
export type ApproveAdminWordRequest = z.infer<typeof ApproveAdminWordRequest>;

/** `POST /v1/admin/words/{id}/reject` — in_review → draft, with a reason (`09 §2.2`). */
export const RejectAdminWordRequest = z.object({
  expectedUpdatedAt: IsoDateTime,
  note: Note,
});
export type RejectAdminWordRequest = z.infer<typeof RejectAdminWordRequest>;

/**
 * What keeps a word from going live (`09 §4.1`, NQ5) — the `code` of each `fields`
 * entry of a `WORD_NOT_READY` problem. The engine's `WORD_LIVE_GAP_CODES`, as the
 * contract.
 */
export const AdminWordLiveGap = z.enum([
  'no_sense',
  'too_few_glosses',
  'too_few_examples',
  'example_bn_missing',
  'example_audio_missing',
  'ipa_missing',
  'word_audio_missing',
  'cefr_missing',
  'band_missing',
  'no_pack',
]);
export type AdminWordLiveGap = z.infer<typeof AdminWordLiveGap>;

export const AdminWordReviewResponse = z.object({
  id: Uuid,
  status: AdminContentStatus,
  updatedAt: IsoDateTime,
  review: AdminWordReview,
});
export type AdminWordReviewResponse = z.infer<typeof AdminWordReviewResponse>;
