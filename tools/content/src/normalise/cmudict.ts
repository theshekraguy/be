import { arpabetToIpa } from '../arpabet.js';
import { canonicalCmudictRow, cmudictRowSchema, type CmudictRow } from '../schema.js';
import { buildReport, type Normalised } from '../report.js';
import { compareLemmas, stripBom } from '../text.js';

/**
 * Letters, ASCII apostrophe, hyphen, dot. Digits and other punctuation are
 * rejected and counted (`invalid-key`), per the brief. Unicode letters count
 * as letters; CMUdict itself is ASCII, but "letters" is not "a-z".
 */
const KEY = /^[\p{L}.'-]+$/u;
const ALTERNATE = /^[^\s()]+\(\d+\)$/;

/**
 * First pronunciation only: the line whose key has no `(2)` suffix.
 * `#` comments are stripped (CMUdict's own header comments use `;;;` and are
 * skipped the same way). Alternate pronunciations are input rows we refuse, so
 * they show up in `rejectReasons` rather than disappearing.
 */
export function normaliseCmudict(text: string): Normalised<CmudictRow> {
  const reasons: string[] = [];
  const byLemma = new Map<string, CmudictRow>();
  let input = 0;

  for (const line of stripBom(text).split(/\r?\n/)) {
    const body = stripHashComment(line).trim();
    if (body.length === 0 || body.startsWith(';;;')) continue;
    input += 1;
    const classified = classifyLine(body);
    if (classified.kind === 'reject') {
      reasons.push(classified.reason);
      continue;
    }
    if (byLemma.has(classified.row.lemma)) {
      reasons.push('duplicate');
      continue;
    }
    byLemma.set(classified.row.lemma, classified.row);
  }

  const rows = [...byLemma.values()].sort((left, right) => compareLemmas(left.lemma, right.lemma));
  return { rows, report: buildReport(input, rows.length, reasons) };
}

function stripHashComment(line: string): string {
  const hash = line.indexOf('#');
  return hash === -1 ? line : line.slice(0, hash);
}

type Classified =
  | { kind: 'keep'; row: CmudictRow }
  | { kind: 'reject'; reason: 'alternate-pronunciation' | 'invalid-key' | 'malformed' };

function classifyLine(body: string): Classified {
  const parts = body.split(/\s+/);
  const key = parts[0] ?? '';
  if (key.length === 0) return { kind: 'reject', reason: 'malformed' };
  if (ALTERNATE.test(key)) return { kind: 'reject', reason: 'alternate-pronunciation' };
  const lemma = key.toLowerCase();
  if (!KEY.test(lemma)) return { kind: 'reject', reason: 'invalid-key' };
  const phones = parts.slice(1);
  if (phones.length === 0) return { kind: 'reject', reason: 'malformed' };
  const { ipa, stress } = arpabetToIpa(phones);
  return {
    kind: 'keep',
    row: canonicalCmudictRow(cmudictRowSchema.parse({ lemma, ipaUs: ipa, stressPattern: stress })),
  };
}
