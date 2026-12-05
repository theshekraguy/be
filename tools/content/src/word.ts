import { z } from 'zod';
import {
  PROMPT_VERSION,
  enrichedSenseSchema,
  wordFamilySchema,
  type EnrichedRow,
} from './enrich.js';
import { selectedWordSchema, type SelectedWord } from './schema.js';
import { compareLemmas } from './text.js';

/**
 * The word record stages 7 and 8 read: a selected word (`03-select`) with its enriched
 * senses (`04-enrich-ai`) and, once a human has reviewed it (`21 §7`), the review.
 *
 * `review` is null for a record built from the draft files (`buildWordRecords`). The
 * review is written to Postgres by the word editor (T-071); `05b-export` writes the
 * approved words back as `data/final/words.jsonl` with `review` set (`21 §13` CSQ10).
 * Generation still runs on unreviewed records (every row it writes is a `draft`);
 * `08-validate` refuses to pass them.
 */
export const wordReviewSchema = z.object({
  reviewedAt: z.iso.datetime(),
  /** Per sense: the index of the mnemonic candidate the reviewer picked, or null. */
  mnemonicPicks: z.array(z.number().int().min(0).nullable()),
});
export type WordReview = z.infer<typeof wordReviewSchema>;

export const wordRecordSchema = selectedWordSchema
  .extend({
    senses: z.array(enrichedSenseSchema).min(1),
    /** CSQ11: the other forms of the word, `"form (pos)"` (`06 §4.3` `words.word_family`). */
    wordFamily: wordFamilySchema,
    review: wordReviewSchema.nullable(),
  })
  .superRefine((word, ctx) => {
    if (word.review === null) return;
    const picks = word.review.mnemonicPicks;
    if (picks.length !== word.senses.length) {
      ctx.addIssue({ code: 'custom', path: ['review', 'mnemonicPicks'], message: 'one per sense' });
      return;
    }
    picks.forEach((pick, i) => {
      const candidates = word.senses[i]?.mnemonic.candidates.length ?? 0;
      if (pick !== null && pick >= candidates) {
        ctx.addIssue({ code: 'custom', path: ['review', 'mnemonicPicks', i], message: 'no such' });
      }
    });
  });
export type WordRecord = z.infer<typeof wordRecordSchema>;
export type WordSense = WordRecord['senses'][number];

export interface BuildRecordsReport {
  readonly selected: number;
  readonly records: number;
  /** Selected but not enriched at the current prompt version (held, failed or not run). */
  readonly notEnriched: number;
  /** Enriched at an older `PROMPT_VERSION`; ignored. */
  readonly stalePromptVersion: number;
  /** Enriched but no longer selected; ignored. */
  readonly enrichedNotSelected: number;
}

/**
 * Selected words joined to their enrichment by lemma, sorted by lemma so the output never
 * depends on input order. Only rows at the current `PROMPT_VERSION` count — the same rule
 * `planEnrichment` resumes by.
 */
export function buildWordRecords(
  selected: readonly SelectedWord[],
  enriched: readonly EnrichedRow[],
): { records: WordRecord[]; report: BuildRecordsReport } {
  const byLemma = new Map<string, EnrichedRow>();
  let stale = 0;
  for (const row of enriched) {
    if (row.promptVersion !== PROMPT_VERSION) stale += 1;
    else byLemma.set(row.lemma, row);
  }
  const selectedLemmas = new Set(selected.map((w) => w.lemma));
  const records: WordRecord[] = [];
  let notEnriched = 0;
  for (const word of selected) {
    const row = byLemma.get(word.lemma);
    if (row === undefined) {
      notEnriched += 1;
      continue;
    }
    records.push({ ...word, senses: row.senses, wordFamily: row.wordFamily, review: null });
  }
  records.sort((a, b) => compareLemmas(a.lemma, b.lemma));
  return {
    records,
    report: {
      selected: selected.length,
      records: records.length,
      notEnriched,
      stalePromptVersion: stale,
      enrichedNotSelected: [...byLemma.keys()].filter((l) => !selectedLemmas.has(l)).length,
    },
  };
}

/**
 * The same report for records read from the reviewed export (`05b-export`, CSQ10):
 * `notEnriched` counts selected words with no reviewed record; nothing is stale.
 */
export function reviewedRecordsReport(
  selected: readonly SelectedWord[],
  records: readonly WordRecord[],
): BuildRecordsReport {
  const have = new Set(records.map((r) => r.lemma));
  const selectedLemmas = new Set(selected.map((w) => w.lemma));
  return {
    selected: selected.length,
    records: records.length,
    notEnriched: selected.filter((w) => !have.has(w.lemma)).length,
    stalePromptVersion: 0,
    enrichedNotSelected: records.filter((r) => !selectedLemmas.has(r.lemma)).length,
  };
}

/** `02 §2.1`: A1–A2 Beginner, B1–B2 Medium, C1–C2 Advanced. No level, no band. */
export function bandOf(level: string | null): 'beginner' | 'medium' | 'advanced' | null {
  if (level === 'A1' || level === 'A2') return 'beginner';
  if (level === 'B1' || level === 'B2') return 'medium';
  if (level === 'C1' || level === 'C2') return 'advanced';
  return null;
}

/** Gloss identity: NFC, trimmed. Two glosses that differ only in normalisation are one. */
export function glossKey(gloss: string): string {
  return gloss.normalize('NFC').trim();
}

/** Every Bangla gloss of every sense — what "valid in any sense" is checked against. */
export function allGlosses(word: Pick<WordRecord, 'senses'>): Set<string> {
  return new Set(word.senses.flatMap((s) => s.glossBn.map(glossKey)));
}
