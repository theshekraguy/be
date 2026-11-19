import { z } from 'zod';

/**
 * Canonical lexicon row — `21 §4`. `syllabification` stays null in this task:
 * none of the fetched sources provide it. POS is CEFR-J only, so it is `[]`
 * when that source has no row.
 *
 * `frequencyRank` and `ngslRank` are both NGSL's SFI Rank here (`06 §4.3` keeps
 * the columns apart so a later stage can derive frequency without losing provenance).
 */
export const cefrjLevelSchema = z.enum(['A1', 'A2', 'B1', 'B2']);
export type CefrjLevel = z.infer<typeof cefrjLevelSchema>;

export const lexiconRowSchema = z.object({
  lemma: z.string().min(1),
  pos: z.array(z.string().min(1)),
  frequencyRank: z.number().int().nullable(),
  ngslRank: z.number().int().nullable(),
  cefrjLevel: cefrjLevelSchema.nullable(),
  defSimpleEn: z.string().min(1).nullable(),
  ipaUs: z.string().nullable(),
  stressPattern: z.string().nullable(),
  syllabification: z.string().nullable(),
});
export type LexiconRow = z.infer<typeof lexiconRowSchema>;

/**
 * One word of the v0.1 set — `21 §5`. The lexicon row as joined (a BD-pack lemma
 * outside the lexicon has nulls and `pos: []`), plus where it came from.
 * `needsDefinition`: no `defSimpleEn`, so `04-enrich-ai` must supply one.
 */
export const selectedWordSchema = lexiconRowSchema.extend({
  source: z.enum(['spine', 'bd']),
  /** Every BD pack (`13 §3`) that lists this lemma, spine words included. */
  packs: z.array(z.string().min(1)),
  needsDefinition: z.boolean(),
});
export type SelectedWord = z.infer<typeof selectedWordSchema>;

export const ngslRowSchema = z.object({
  lemma: z.string().min(1),
  sfiRank: z.number().int().positive(),
});
export type NgslRow = z.infer<typeof ngslRowSchema>;

export const ngslSuppRowSchema = z.object({
  lemma: z.string().min(1),
});
export type NgslSuppRow = z.infer<typeof ngslSuppRowSchema>;

export const ngslDefRowSchema = z.object({
  lemma: z.string().min(1),
  defSimpleEn: z.string().min(1),
});
export type NgslDefRow = z.infer<typeof ngslDefRowSchema>;

export const cefrjRowSchema = z.object({
  lemma: z.string().min(1),
  pos: z.array(z.string().min(1)).min(1),
  cefrjLevel: cefrjLevelSchema,
});
export type CefrjRow = z.infer<typeof cefrjRowSchema>;

export const cmudictRowSchema = z.object({
  lemma: z.string().min(1),
  ipaUs: z.string(),
  stressPattern: z.string(),
});
export type CmudictRow = z.infer<typeof cmudictRowSchema>;

/** Rebuild after parse so JSON key order does not depend on Zod's output order. */
export function canonicalLexiconRow(row: LexiconRow): LexiconRow {
  return {
    lemma: row.lemma,
    pos: row.pos,
    frequencyRank: row.frequencyRank,
    ngslRank: row.ngslRank,
    cefrjLevel: row.cefrjLevel,
    defSimpleEn: row.defSimpleEn,
    ipaUs: row.ipaUs,
    stressPattern: row.stressPattern,
    syllabification: row.syllabification,
  };
}

export function canonicalNgslRow(row: NgslRow): NgslRow {
  return { lemma: row.lemma, sfiRank: row.sfiRank };
}

export function canonicalNgslSuppRow(row: NgslSuppRow): NgslSuppRow {
  return { lemma: row.lemma };
}

export function canonicalNgslDefRow(row: NgslDefRow): NgslDefRow {
  return { lemma: row.lemma, defSimpleEn: row.defSimpleEn };
}

export function canonicalCefrjRow(row: CefrjRow): CefrjRow {
  return { lemma: row.lemma, pos: row.pos, cefrjLevel: row.cefrjLevel };
}

export function canonicalCmudictRow(row: CmudictRow): CmudictRow {
  return { lemma: row.lemma, ipaUs: row.ipaUs, stressPattern: row.stressPattern };
}

export function canonicalSelectedWord(word: SelectedWord): SelectedWord {
  return {
    ...canonicalLexiconRow(word),
    source: word.source,
    packs: word.packs,
    needsDefinition: word.needsDefinition,
  };
}
