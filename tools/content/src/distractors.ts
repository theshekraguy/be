import { DISTRACTOR_FREQUENCY_TOLERANCE } from './constants.js';
import { confusionPairs, type ErrorPattern } from './patterns.js';
import { shuffled, type Rng } from './seeded.js';
import { isBandPack } from './select.js';
import { compareLemmas } from './text.js';
import { allGlosses, bandOf, glossKey, type WordRecord, type WordSense } from './word.js';

/** Lookups over the whole word set, built once per run. */
export interface WordIndex {
  /** Sorted by lemma. */
  readonly records: readonly WordRecord[];
  readonly glosses: ReadonlyMap<string, ReadonlySet<string>>;
  /** Gloss → every lemma with that gloss in any sense, sorted. */
  readonly lemmasByGloss: ReadonlyMap<string, readonly string[]>;
  /** Lemma → its known BD confusions (`09 §5.1`, from `l1_error_patterns`). */
  readonly confusions: ReadonlyMap<string, ReadonlySet<string>>;
}

export function buildIndex(
  records: readonly WordRecord[],
  patterns: readonly ErrorPattern[],
): WordIndex {
  const sorted = [...records].sort((a, b) => compareLemmas(a.lemma, b.lemma));
  const glosses = new Map<string, ReadonlySet<string>>();
  const byGloss = new Map<string, string[]>();
  for (const word of sorted) {
    if (glosses.has(word.lemma)) throw new Error(`duplicate lemma: ${word.lemma}`);
    const set = allGlosses(word);
    glosses.set(word.lemma, set);
    for (const gloss of set) byGloss.set(gloss, [...(byGloss.get(gloss) ?? []), word.lemma]);
  }
  return { records: sorted, glosses, lemmasByGloss: byGloss, confusions: confusionPairs(patterns) };
}

/** `09 §5.1` ±25% frequency. A word outside the frequency list only matches another one. */
export function frequencyClose(answer: number | null, candidate: number | null): boolean {
  if (answer === null || candidate === null) return answer === candidate;
  return Math.abs(candidate - answer) <= DISTRACTOR_FREQUENCY_TOLERANCE * answer;
}

export function disjoint(a: ReadonlySet<string>, b: ReadonlySet<string>): boolean {
  for (const x of a) if (b.has(x)) return false;
  return true;
}

/**
 * The `09 §5.1` filter for one candidate. It must be another word, of the same part of
 * speech (the returned sense is the one that matches), the same band, a frequency rank
 * within ±25%, and share no Bangla gloss with ANY sense of the answer — so it cannot be
 * a valid answer to a prompt built from any of the answer's senses (`21 §9`).
 */
export function eligibleSense(
  index: WordIndex,
  answer: WordRecord,
  sense: WordSense,
  candidate: WordRecord,
): WordSense | null {
  if (candidate.lemma.toLowerCase() === answer.lemma.toLowerCase()) return null;
  if (bandOf(candidate.cefrjLevel) !== bandOf(answer.cefrjLevel)) return null;
  if (!frequencyClose(answer.frequencyRank, candidate.frequencyRank)) return null;
  const a = index.glosses.get(answer.lemma) ?? allGlosses(answer);
  const c = index.glosses.get(candidate.lemma) ?? allGlosses(candidate);
  if (!disjoint(a, c)) return null;
  return candidate.senses.find((s) => s.pos === sense.pos) ?? null;
}

export interface Distractor {
  readonly word: WordRecord;
  readonly sense: WordSense;
  /** 0 a known BD confusion, 1 shares a pack with the answer, 2 neither. */
  readonly tier: 0 | 1 | 2;
}

/**
 * `count` distractors, or null when fewer qualify. Preference: a known BD confusion
 * first (`09 §5.1` "should"), then a word from one of the answer's packs — a theme is
 * the nearest thing to a semantic neighbour the v0.1 data has; the WordNet/embedding
 * rule is not checked (P-row, `09 §11` NQ6) — then the rest. Ties are broken by the
 * seeded shuffle, so the choice varies across items but never across runs.
 *
 * `distinctGloss`: the options will show glosses, so no two may show the same one.
 */
export function pickDistractors(
  index: WordIndex,
  answer: WordRecord,
  sense: WordSense,
  rng: Rng,
  count: number,
  distinctGloss: boolean,
): Distractor[] | null {
  const confusions = index.confusions.get(answer.lemma.toLowerCase()) ?? new Set<string>();
  // A band pack (CSQ13) holds every spine word of the band, and distractors are already
  // band-matched, so sharing it says nothing about theme: only themed packs count here.
  const packs = new Set(answer.packs.filter((p) => !isBandPack(p)));
  const pool: Distractor[] = [];
  for (const word of shuffled(index.records, rng)) {
    const match = eligibleSense(index, answer, sense, word);
    if (match === null) continue;
    let tier: Distractor['tier'] = 2;
    if (confusions.has(word.lemma.toLowerCase())) tier = 0;
    else if (word.packs.some((p) => packs.has(p))) tier = 1;
    pool.push({ word, sense: match, tier });
  }
  // A stable sort keeps the shuffled order inside each tier.
  pool.sort((a, b) => a.tier - b.tier);
  const picked: Distractor[] = [];
  const shown = new Set<string>([glossKey(sense.glossBn[0] ?? '')]);
  for (const d of pool) {
    if (picked.length === count) break;
    const gloss = glossKey(d.sense.glossBn[0] ?? '');
    if (distinctGloss && shown.has(gloss)) continue;
    shown.add(gloss);
    picked.push(d);
  }
  return picked.length === count ? picked : null;
}
