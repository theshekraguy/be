import { canonicalNgslRow, ngslRowSchema, type NgslRow } from '../schema.js';
import { buildReport, type Normalised } from '../report.js';
import { compareLemmas, lemmaKey } from '../text.js';
import { cellAt, columnIndex, parseCsv } from './csv.js';

/**
 * NGSL 1.2 stats. Header is `Lemma,SFI Rank,SFI,Adjusted Frequency per Million (U)`.
 * Only the lemma and the SFI rank are kept; both lexicon rank fields come from it.
 */
export function normaliseNgslStats(text: string): Normalised<NgslRow> {
  const table = parseCsv(text);
  const header = table[0];
  if (header === undefined) throw new Error('ngsl-stats: header row not found');
  const lemmaCol = columnIndex(header, 'lemma');
  const rankCol = columnIndex(header, 'sfi rank');
  if (lemmaCol < 0 || rankCol < 0) throw new Error('ngsl-stats: header row not found');

  const reasons: string[] = [];
  const seen = new Set<string>();
  const rows: NgslRow[] = [];
  let input = 0;

  for (const record of table.slice(1)) {
    input += 1;
    const lemma = lemmaKey(cellAt(record, lemmaCol));
    const rank = parseRank(cellAt(record, rankCol));
    if (lemma.length === 0 || rank === null) {
      reasons.push(lemma.length === 0 ? 'empty-lemma' : 'bad-rank');
      continue;
    }
    if (seen.has(lemma)) {
      reasons.push('duplicate');
      continue;
    }
    seen.add(lemma);
    rows.push(canonicalNgslRow(ngslRowSchema.parse({ lemma, sfiRank: rank })));
  }

  rows.sort((left, right) => compareLemmas(left.lemma, right.lemma));
  return { rows, report: buildReport(input, rows.length, reasons) };
}

/** SFI ranks are positive integers. Floats and blanks are rejected, not coerced. */
function parseRank(raw: string): number | null {
  if (!/^[0-9]+$/.test(raw)) return null;
  const rank = Number(raw);
  if (!Number.isSafeInteger(rank) || rank < 1) return null;
  return rank;
}
