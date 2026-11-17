import {
  NGSL_CEFRJ_UNMATCHED_THRESHOLD,
  NGSL_CEFRJ_UNMATCHED_WARNING,
  UNMATCHED_SAMPLE_LIMIT,
} from './constants.js';
import { mergeCefrjEntries } from './normalise/cefrj.js';
import {
  canonicalLexiconRow,
  lexiconRowSchema,
  type CefrjRow,
  type CmudictRow,
  type LexiconRow,
  type NgslDefRow,
  type NgslRow,
  type NgslSuppRow,
} from './schema.js';
import { compareLemmas } from './text.js';

export interface JoinInput {
  ngsl: readonly NgslRow[];
  ngslSupp: readonly NgslSuppRow[];
  ngslDefs: readonly NgslDefRow[];
  cefrj: readonly CefrjRow[];
  cmudict: readonly CmudictRow[];
}

/**
 * Pairwise lemma overlap. Self is omitted. Key order is fixed so the report
 * file does not change between runs.
 */
export interface MatchCounts {
  ngsl: { 'ngsl-supp': number; 'ngsl-defs': number; cefrj: number; cmudict: number };
  'ngsl-supp': { ngsl: number; 'ngsl-defs': number; cefrj: number; cmudict: number };
  'ngsl-defs': { ngsl: number; 'ngsl-supp': number; cefrj: number; cmudict: number };
  cefrj: { ngsl: number; 'ngsl-supp': number; 'ngsl-defs': number; cmudict: number };
  cmudict: { ngsl: number; 'ngsl-supp': number; 'ngsl-defs': number; cefrj: number };
}

export interface LemmaSample {
  count: number;
  samples: string[];
}

export interface JoinReport {
  total: number;
  matches: MatchCounts;
  /**
   * NGSL here is the main 1.2 stats list, not the 52-item supplementary list.
   * CSQ1/CSQ3 are about that list; supplementary overlap is in `matches`.
   */
  ngslToCefrj: {
    total: number;
    unmatched: number;
    rate: number;
    threshold: number;
    samples: string[];
  };
  /** Null when the unmatched rate is not over 15%. */
  warning: string | null;
  ngslWithoutPronunciation: LemmaSample;
  ngslWithoutDefinition: LemmaSample;
}

/**
 * Universe = NGSL main ∪ NGSL supplementary ∪ CEFR-J, keyed on the lowercased
 * lemma. Definitions and CMUdict are lookups, not members: a pronunciation with
 * no list row is not a lexicon entry. Output order is `ngslRank` ascending,
 * nulls last, then lemma.
 */
export function joinLexicon(input: JoinInput): { rows: LexiconRow[]; report: JoinReport } {
  const ngsl = indexFirst(input.ngsl);
  const supp = indexFirst(input.ngslSupp);
  const defs = indexFirst(input.ngslDefs);
  const cefrj = indexCefrj(input.cefrj);
  const cmudict = indexFirst(input.cmudict);

  const universe = new Set<string>([...ngsl.keys(), ...supp.keys(), ...cefrj.keys()]);
  const rows: LexiconRow[] = [];
  for (const lemma of universe) {
    const fromNgsl = ngsl.get(lemma);
    const fromCefrj = cefrj.get(lemma);
    const fromDef = defs.get(lemma);
    const fromPron = cmudict.get(lemma);
    const rank = fromNgsl?.sfiRank ?? null;
    rows.push(
      canonicalLexiconRow(
        lexiconRowSchema.parse({
          lemma,
          pos: fromCefrj?.pos ?? [],
          frequencyRank: rank,
          ngslRank: rank,
          cefrjLevel: fromCefrj?.cefrjLevel ?? null,
          defSimpleEn: fromDef?.defSimpleEn ?? null,
          ipaUs: fromPron?.ipaUs ?? null,
          stressPattern: fromPron?.stressPattern ?? null,
          syllabification: null,
        }),
      ),
    );
  }
  rows.sort(compareLexiconRows);

  const ngslRows = [...ngsl.values()];
  const missingCefr = ngslRows.filter((row) => !cefrj.has(row.lemma));
  const missingPron = ngslRows.filter((row) => !cmudict.has(row.lemma));
  const missingDef = ngslRows.filter((row) => !defs.has(row.lemma));

  const ngslTotal = ngsl.size;
  const warning = isAboveUnmatchedThreshold(missingCefr.length, ngslTotal)
    ? NGSL_CEFRJ_UNMATCHED_WARNING
    : null;

  const ngslSet = new Set(ngsl.keys());
  const suppSet = new Set(supp.keys());
  const defSet = new Set(defs.keys());
  const cefrSet = new Set(cefrj.keys());
  const cmuSet = new Set(cmudict.keys());

  return {
    rows,
    report: {
      total: rows.length,
      matches: {
        ngsl: {
          'ngsl-supp': overlap(ngslSet, suppSet),
          'ngsl-defs': overlap(ngslSet, defSet),
          cefrj: overlap(ngslSet, cefrSet),
          cmudict: overlap(ngslSet, cmuSet),
        },
        'ngsl-supp': {
          ngsl: overlap(suppSet, ngslSet),
          'ngsl-defs': overlap(suppSet, defSet),
          cefrj: overlap(suppSet, cefrSet),
          cmudict: overlap(suppSet, cmuSet),
        },
        'ngsl-defs': {
          ngsl: overlap(defSet, ngslSet),
          'ngsl-supp': overlap(defSet, suppSet),
          cefrj: overlap(defSet, cefrSet),
          cmudict: overlap(defSet, cmuSet),
        },
        cefrj: {
          ngsl: overlap(cefrSet, ngslSet),
          'ngsl-supp': overlap(cefrSet, suppSet),
          'ngsl-defs': overlap(cefrSet, defSet),
          cmudict: overlap(cefrSet, cmuSet),
        },
        cmudict: {
          ngsl: overlap(cmuSet, ngslSet),
          'ngsl-supp': overlap(cmuSet, suppSet),
          'ngsl-defs': overlap(cmuSet, defSet),
          cefrj: overlap(cmuSet, cefrSet),
        },
      },
      ngslToCefrj: {
        total: ngslTotal,
        unmatched: missingCefr.length,
        rate: displayRate(missingCefr.length, ngslTotal),
        threshold: NGSL_CEFRJ_UNMATCHED_THRESHOLD,
        samples: sampleRows(missingCefr),
      },
      warning,
      ngslWithoutPronunciation: {
        count: missingPron.length,
        samples: sampleRows(missingPron),
      },
      ngslWithoutDefinition: {
        count: missingDef.length,
        samples: sampleRows(missingDef),
      },
    },
  };
}

export function compareLexiconRows(left: LexiconRow, right: LexiconRow): number {
  if (left.ngslRank === null && right.ngslRank !== null) return 1;
  if (left.ngslRank !== null && right.ngslRank === null) return -1;
  if (left.ngslRank !== null && right.ngslRank !== null && left.ngslRank !== right.ngslRank) {
    return left.ngslRank - right.ngslRank;
  }
  return compareLemmas(left.lemma, right.lemma);
}

/** `unmatched/total > 0.15` in integers, so 15% exactly does not warn. */
export function isAboveUnmatchedThreshold(unmatched: number, total: number): boolean {
  if (total <= 0) return false;
  return unmatched * 20 > total * 3;
}

function displayRate(unmatched: number, total: number): number {
  if (total <= 0) return 0;
  return Number((unmatched / total).toFixed(6));
}

function sampleRows(rows: readonly NgslRow[]): string[] {
  return [...rows]
    .sort((left, right) => {
      if (left.sfiRank !== right.sfiRank) return left.sfiRank - right.sfiRank;
      return compareLemmas(left.lemma, right.lemma);
    })
    .slice(0, UNMATCHED_SAMPLE_LIMIT)
    .map((row) => row.lemma);
}

function indexFirst<T extends { lemma: string }>(rows: readonly T[]): Map<string, T> {
  const map = new Map<string, T>();
  for (const row of rows) {
    if (!map.has(row.lemma)) map.set(row.lemma, row);
  }
  return map;
}

function indexCefrj(rows: readonly CefrjRow[]): Map<string, CefrjRow> {
  const grouped = new Map<string, CefrjRow[]>();
  for (const row of rows) {
    const list = grouped.get(row.lemma);
    if (list === undefined) grouped.set(row.lemma, [row]);
    else list.push(row);
  }
  const merged = new Map<string, CefrjRow>();
  for (const [lemma, list] of grouped) {
    const one = mergeCefrjEntries(list);
    if (one !== null) merged.set(lemma, one);
  }
  return merged;
}

function overlap(left: ReadonlySet<string>, right: ReadonlySet<string>): number {
  let count = 0;
  const [small, large] = left.size <= right.size ? [left, right] : [right, left];
  for (const lemma of small) {
    if (large.has(lemma)) count += 1;
  }
  return count;
}
