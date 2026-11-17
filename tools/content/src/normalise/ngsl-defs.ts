import { canonicalNgslDefRow, ngslDefRowSchema, type NgslDefRow } from '../schema.js';
import { buildReport, type Normalised } from '../report.js';
import { compareLemmas, lemmaKey } from '../text.js';

/**
 * NGSL "definitions in easy English" workbook.
 * The header is not guaranteed to be row 1 — scan for it. The published file
 * spells the column `Definitons`, so match the `definit` prefix rather than the
 * correct English spelling.
 * Excel stores the lemmas TRUE and FALSE as booleans; keep them as words.
 */
export function normaliseNgslDefs(sheet: readonly unknown[]): Normalised<NgslDefRow> {
  const header = findHeader(sheet);
  if (header === null) throw new Error('ngsl-defs: header row not found');

  const reasons: string[] = [];
  const seen = new Set<string>();
  const rows: NgslDefRow[] = [];
  let input = 0;

  for (const raw of sheet.slice(header.index + 1)) {
    if (!Array.isArray(raw)) {
      input += 1;
      reasons.push('malformed');
      continue;
    }
    if (raw.every((cell) => textCell(cell).length === 0)) continue;
    input += 1;
    const lemma = lemmaKey(textCell(raw[header.wordCol]));
    const defSimpleEn = textCell(raw[header.defCol]);
    if (lemma.length === 0) {
      reasons.push('empty-lemma');
      continue;
    }
    if (defSimpleEn.length === 0) {
      reasons.push('empty-definition');
      continue;
    }
    if (seen.has(lemma)) {
      reasons.push('duplicate');
      continue;
    }
    seen.add(lemma);
    rows.push(canonicalNgslDefRow(ngslDefRowSchema.parse({ lemma, defSimpleEn })));
  }

  rows.sort((left, right) => compareLemmas(left.lemma, right.lemma));
  return { rows, report: buildReport(input, rows.length, reasons) };
}

interface HeaderHit {
  index: number;
  wordCol: number;
  defCol: number;
}

function findHeader(sheet: readonly unknown[]): HeaderHit | null {
  for (let index = 0; index < sheet.length; index += 1) {
    const raw = sheet[index];
    if (!Array.isArray(raw)) continue;
    let wordCol = -1;
    let defCol = -1;
    for (let column = 0; column < raw.length; column += 1) {
      const text = textCell(raw[column]).toLowerCase();
      if (text === 'word') wordCol = column;
      if (text.startsWith('definit')) defCol = column;
    }
    if (wordCol >= 0 && defCol >= 0) return { index, wordCol, defCol };
  }
  return null;
}

function textCell(value: unknown): string {
  if (typeof value === 'string') return value.trim();
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  return '';
}
