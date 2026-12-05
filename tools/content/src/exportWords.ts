import type { ApprovedWordRow } from '@boro/db';
import type { SelectedWord } from './schema.js';
import { compareLemmas } from './text.js';
import { wordRecordSchema, type WordRecord } from './word.js';

/**
 * Stage 5b (`21 §3`, `21 §13` CSQ10, decided 2026-12-05): the approved words in Postgres
 * become word records again, so `07-generate-ex` and `08-validate` read what a human
 * reviewed (I6), not the AI draft. Pure: the rows `listApprovedWords` returns and the
 * selection go in; records and a report come out.
 *
 * Postgres is the truth for everything it stores — the reviewer may have edited any of
 * it. Only `source` and `needsDefinition`, which no table holds, come from
 * `mvp-words.jsonl`, so a word must be in the selection to be exported; an approved word
 * outside it (a dev seed, a word dropped from the selection) is counted, not written.
 *
 * Each sense's Bangla glosses are its `gloss` and `gloss_2` rows, in that order, and its
 * BD-error note its `bd_error_note` row (`06` DBQ12 (c), (d); `24 §5` P138); a missing
 * one is left out, not invented, so `08-validate` reports the "two glosses" rule
 * truthfully. A record that does not parse as a word record is listed with its issues
 * and not written.
 */

export interface ExportReport {
  /** Approved, live words in Postgres. */
  readonly approved: number;
  readonly exported: number;
  /** Approved but not in `mvp-words.jsonl`, sorted. */
  readonly notSelected: readonly string[];
  /** Approved and selected, but not a valid word record. */
  readonly invalid: readonly { readonly lemma: string; readonly issues: readonly string[] }[];
  /** Selected words with no approved record yet (unreviewed, rejected, or never loaded). */
  readonly selectedNotApproved: number;
}

type Sense = ApprovedWordRow['senses'][number];

/** The technique of the picked candidate, else of the first — one per sense in a record. */
function techniqueOf(sense: Sense): string {
  return (sense.mnemonics.find((m) => m.live) ?? sense.mnemonics[0])?.technique ?? '';
}

/** One approved row as a word record — unvalidated; `approvedToRecords` parses it. */
export function approvedToRecord(row: ApprovedWordRow, selected: SelectedWord): unknown {
  const first = row.senses[0];
  return {
    lemma: row.lemma,
    pos: row.pos.filter((p) => p.length > 0),
    frequencyRank: row.frequencyRank,
    ngslRank: row.ngslRank,
    cefrjLevel: row.cefrjLevel,
    defSimpleEn: first?.defSimpleEn ?? null,
    ipaUs: row.ipaUs,
    stressPattern: row.stressPattern,
    syllabification: row.syllabification,
    source: selected.source,
    packs: [...row.packs],
    needsDefinition: selected.needsDefinition,
    senses: row.senses.map((s) => {
      const technique = techniqueOf(s);
      return {
        pos: s.pos,
        glossBn: [s.glossBn, s.glossBn2].filter((g): g is string => g !== null),
        examples: s.examples.map((e) => ({ en: e.textEn, bn: e.textBn ?? '' })),
        collocations: s.collocations.filter((c) => c.length > 0),
        mnemonic: {
          needed: technique !== 'direct_map',
          technique,
          candidates: s.mnemonics.map((m) => m.body),
        },
        bdErrorNote: s.bdErrorNote,
      };
    }),
    // `words.word_family` defaults to an empty array; a blank entry is never a form.
    wordFamily: row.wordFamily.filter((f) => f.length > 0),
    review: {
      reviewedAt: new Date(row.reviewedAt).toISOString(),
      mnemonicPicks: row.senses.map((s) => {
        const i = s.mnemonics.findIndex((m) => m.live);
        return i === -1 ? null : i;
      }),
    },
  };
}

export function approvedToRecords(
  rows: readonly ApprovedWordRow[],
  selection: readonly SelectedWord[],
): { records: WordRecord[]; report: ExportReport } {
  const selectedBy = new Map(selection.map((w) => [w.lemma, w]));
  const records: WordRecord[] = [];
  const notSelected: string[] = [];
  const invalid: { lemma: string; issues: string[] }[] = [];
  for (const row of rows) {
    const selected = selectedBy.get(row.lemma);
    if (selected === undefined) {
      notSelected.push(row.lemma);
      continue;
    }
    const parsed = wordRecordSchema.safeParse(approvedToRecord(row, selected));
    if (parsed.success) records.push(parsed.data);
    else {
      invalid.push({
        lemma: row.lemma,
        issues: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`),
      });
    }
  }
  records.sort((a, b) => compareLemmas(a.lemma, b.lemma));
  const exported = new Set(records.map((r) => r.lemma));
  return {
    records,
    report: {
      approved: rows.length,
      exported: records.length,
      notSelected: notSelected.sort(compareLemmas),
      invalid: invalid.sort((a, b) => compareLemmas(a.lemma, b.lemma)),
      selectedNotApproved: selection.filter((w) => !exported.has(w.lemma)).length,
    },
  };
}
