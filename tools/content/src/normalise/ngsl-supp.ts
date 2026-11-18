import { canonicalNgslSuppRow, ngslSuppRowSchema, type NgslSuppRow } from '../schema.js';
import { buildReport, type Normalised } from '../report.js';
import { compareLemmas, lemmaKey } from '../text.js';
import { cellAt, parseCsv } from './csv.js';

/**
 * NGSL supplementary list: 52 items (days, months, numbers), no header row, and a
 * UTF-8 BOM. Column 0 is the lemma. Later columns are inflected forms of that same
 * item (`March,Marchs,marched,…`), not extra lemmas — `21 §2` counts items, and
 * the file has one row per item.
 */
export function normaliseNgslSupp(text: string): Normalised<NgslSuppRow> {
  const table = parseCsv(text);
  const reasons: string[] = [];
  const seen = new Set<string>();
  const rows: NgslSuppRow[] = [];

  for (const record of table) {
    const lemma = lemmaKey(cellAt(record, 0));
    if (lemma.length === 0) {
      reasons.push('empty-lemma');
      continue;
    }
    if (seen.has(lemma)) {
      reasons.push('duplicate');
      continue;
    }
    seen.add(lemma);
    rows.push(canonicalNgslSuppRow(ngslSuppRowSchema.parse({ lemma })));
  }

  rows.sort((left, right) => compareLemmas(left.lemma, right.lemma));
  return { rows, report: buildReport(table.length, rows.length, reasons) };
}
