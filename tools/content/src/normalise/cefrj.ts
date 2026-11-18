import {
  canonicalCefrjRow,
  cefrjLevelSchema,
  cefrjRowSchema,
  type CefrjLevel,
  type CefrjRow,
} from '../schema.js';
import { buildReport, type Normalised } from '../report.js';
import { compareLemmas, lemmaKey } from '../text.js';
import { cellAt, columnIndex, parseCsv } from './csv.js';

/**
 * A1 < A2 < B1 < B2. "Lowest" is the easiest level: A1 wins over B2.
 * Ranks are a total map so a corrupted level fails loudly instead of sorting as NaN.
 */
const LEVEL_RANK: Record<CefrjLevel, number> = { A1: 0, A2: 1, B1: 2, B2: 3 };

export function levelRank(level: CefrjLevel): number {
  const rank = LEVEL_RANK[level];
  if (rank === undefined) throw new Error(`unknown CEFR-J level: ${level}`);
  return rank;
}

/**
 * One lemma, several POS or levels: keep the lowest level and the union of POS
 * in first-seen order. Shared by the normaliser and the join, so a join that is
 * handed un-merged rows still applies the rule.
 */
export function mergeCefrjEntries(rows: readonly CefrjRow[]): CefrjRow | null {
  const first = rows[0];
  if (first === undefined) return null;
  let level = first.cefrjLevel;
  const pos: string[] = [];
  for (const row of rows) {
    if (levelRank(row.cefrjLevel) < levelRank(level)) level = row.cefrjLevel;
    for (const tag of row.pos) {
      if (!pos.includes(tag)) pos.push(tag);
    }
  }
  return canonicalCefrjRow(cefrjRowSchema.parse({ lemma: first.lemma, pos, cefrjLevel: level }));
}

/**
 * CEFR-J Vocabulary Profile 1.5.
 * A headword may hold variants separated by `/` (`a.m./A.M./am/AM`). Each
 * lowercased variant is keyed to that row, then rows for the same lemma merge.
 */
export function normaliseCefrj(text: string): Normalised<CefrjRow> {
  const table = parseCsv(text);
  const header = table[0];
  if (header === undefined) throw new Error('cefrj: header row not found');
  const headCol = columnIndex(header, 'headword');
  const posCol = columnIndex(header, 'pos');
  const levelCol = columnIndex(header, 'cefr');
  if (headCol < 0 || posCol < 0 || levelCol < 0) {
    throw new Error('cefrj: header row not found');
  }

  const reasons: string[] = [];
  const grouped = new Map<string, CefrjRow[]>();
  let input = 0;

  for (const record of table.slice(1)) {
    input += 1;
    const parsed = parseCefrjRecord(record, headCol, posCol, levelCol);
    if (!parsed.ok) {
      reasons.push(parsed.reason);
      continue;
    }
    for (const entry of parsed.entries) {
      const list = grouped.get(entry.lemma);
      if (list === undefined) grouped.set(entry.lemma, [entry]);
      else list.push(entry);
    }
  }

  const rows: CefrjRow[] = [];
  for (const list of grouped.values()) {
    const merged = mergeCefrjEntries(list);
    if (merged !== null) rows.push(merged);
  }
  rows.sort((left, right) => compareLemmas(left.lemma, right.lemma));
  return { rows, report: buildReport(input, rows.length, reasons) };
}

type ParsedRecord =
  | { ok: true; entries: CefrjRow[] }
  | { ok: false; reason: 'empty-lemma' | 'empty-pos' | 'unknown-level' };

function parseCefrjRecord(
  record: readonly string[],
  headCol: number,
  posCol: number,
  levelCol: number,
): ParsedRecord {
  const variants = uniqueVariants(cellAt(record, headCol));
  if (variants.length === 0) return { ok: false, reason: 'empty-lemma' };
  const pos = cellAt(record, posCol);
  if (pos.length === 0) return { ok: false, reason: 'empty-pos' };
  const levelParsed = cefrjLevelSchema.safeParse(cellAt(record, levelCol));
  if (!levelParsed.success) return { ok: false, reason: 'unknown-level' };
  const entries = variants.map((lemma) =>
    canonicalCefrjRow(cefrjRowSchema.parse({ lemma, pos: [pos], cefrjLevel: levelParsed.data })),
  );
  return { ok: true, entries };
}

function uniqueVariants(headword: string): string[] {
  const seen = new Set<string>();
  const variants: string[] = [];
  for (const part of headword.split('/')) {
    const lemma = lemmaKey(part);
    if (lemma.length === 0 || seen.has(lemma)) continue;
    seen.add(lemma);
    variants.push(lemma);
  }
  return variants;
}
