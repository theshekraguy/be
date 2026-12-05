import { BAND_PACK_SUFFIX, MVP_BD_SIZE, MVP_SPINE_SIZE, PRIORITY_PACKS } from './constants.js';
import type { LexiconRow, SelectedWord } from './schema.js';
import { bandOf } from './word.js';

/** A BD-context pack (`13 §3`): its number (`01`) and its lemmas in file order. */
export interface BdPack {
  readonly id: string;
  readonly lemmas: readonly string[];
}

export interface SelectReport {
  readonly total: number;
  readonly spine: { readonly a1: number; readonly a2: number };
  readonly bd: {
    /** Distinct lemmas across every pack, before the cap. */
    readonly listed: number;
    /** Listed, but already in the spine — kept once, as a spine word. */
    readonly inSpine: number;
    readonly selected: number;
    readonly needsDefinition: number;
    /** Lemmas the 400 cap cut, in the order they were cut. */
    readonly overCap: readonly string[];
  };
}

/** One lemma per line, `#` starts a comment, case and spacing normalised. */
export function parsePack(id: string, text: string): BdPack {
  const lemmas: string[] = [];
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*$/, '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (line.length > 0) lemmas.push(line);
  }
  return { id, lemmas };
}

/** The priority packs first (`21 §5`), then the rest in number order. */
export function orderPacks(packs: readonly BdPack[]): BdPack[] {
  const rank = (id: string): number => {
    const i = PRIORITY_PACKS.indexOf(id);
    return i === -1 ? PRIORITY_PACKS.length : i;
  };
  return [...packs].sort((a, b) => rank(a.id) - rank(b.id) || a.id.localeCompare(b.id));
}

const byFrequency = (a: LexiconRow, b: LexiconRow): number =>
  (a.frequencyRank ?? Number.MAX_SAFE_INTEGER) - (b.frequencyRank ?? Number.MAX_SAFE_INTEGER) ||
  a.lemma.localeCompare(b.lemma);

/**
 * `21 §13` CSQ13 (a): every spine word is in its band-level pack, `<band>-core` — the
 * naming of `13 §8` (`beginner-core`) and `02 §6.3` (`medium-core`) — so `21 §9`'s "at
 * least one pack membership" holds for a spine word that no BD pack lists. The spine is
 * A1–A2 only, so today this is always `beginner-core`.
 */
export function bandPackOf(row: Pick<LexiconRow, 'lemma' | 'cefrjLevel'>): string {
  const band = bandOf(row.cefrjLevel);
  // The spine filter admits only A1 and A2, so a spine row always has a band.
  if (band === null) throw new Error(`spine word without a level: ${row.lemma}`);
  return `${band}${BAND_PACK_SUFFIX}`;
}

/** Whether a pack id is a band-level pack (`bandPackOf`), not a themed one. */
export function isBandPack(id: string): boolean {
  return (['beginner', 'medium', 'advanced'] as const).some(
    (b) => id === `${b}${BAND_PACK_SUFFIX}`,
  );
}

/**
 * `21 §5` — the v0.1 set: 1,100 words from the frequency spine (A1 first, then A2, each
 * by frequency) and up to 400 from the BD-context packs. A spine word must have a simple
 * definition; a BD-pack lemma is kept regardless and marked `needsDefinition` when it has
 * none. Every spine word is also in its band pack (`bandPackOf`); a BD word is not — it
 * has its BD packs. Pure and deterministic: the same inputs always give the same list.
 */
export function selectMvpWords(
  rows: readonly LexiconRow[],
  packs: readonly BdPack[],
): { words: SelectedWord[]; report: SelectReport } {
  const usable = rows.filter(
    (r) => r.defSimpleEn !== null && r.lemma.length > 1 && /^[a-z-]+$/.test(r.lemma),
  );
  const a1 = usable.filter((r) => r.cefrjLevel === 'A1').sort(byFrequency);
  const a2 = usable.filter((r) => r.cefrjLevel === 'A2').sort(byFrequency);
  const spine = [...a1, ...a2].slice(0, MVP_SPINE_SIZE);

  const packsOf = new Map<string, string[]>();
  const listed: string[] = [];
  for (const pack of orderPacks(packs)) {
    for (const lemma of pack.lemmas) {
      const ids = packsOf.get(lemma);
      if (ids === undefined) {
        packsOf.set(lemma, [pack.id]);
        listed.push(lemma);
      } else if (!ids.includes(pack.id)) {
        ids.push(pack.id);
      }
    }
  }

  const spineSet = new Set(spine.map((r) => r.lemma));
  const usableSet = new Set(usable.map((r) => r.lemma));
  const rowOf = new Map(rows.map((r) => [r.lemma, r]));
  const bdCandidates = listed.filter((l) => !spineSet.has(l));
  const bdLemmas = bdCandidates.slice(0, MVP_BD_SIZE);

  const words: SelectedWord[] = [
    ...spine.map((r): SelectedWord => ({
      ...r,
      source: 'spine',
      packs: [...(packsOf.get(r.lemma) ?? []), bandPackOf(r)],
      needsDefinition: false,
    })),
    ...bdLemmas.map((lemma): SelectedWord => {
      // A pack lemma the lexicon knows keeps its IPA and level even without a definition.
      const row = rowOf.get(lemma) ?? emptyRow(lemma);
      return {
        ...row,
        source: 'bd',
        packs: packsOf.get(lemma) ?? [],
        needsDefinition: !usableSet.has(lemma),
      };
    }),
  ];

  const spineA1 = spine.filter((r) => r.cefrjLevel === 'A1').length;
  return {
    words,
    report: {
      total: words.length,
      spine: { a1: spineA1, a2: spine.length - spineA1 },
      bd: {
        listed: listed.length,
        inSpine: listed.length - bdCandidates.length,
        selected: bdLemmas.length,
        needsDefinition: words.filter((w) => w.needsDefinition).length,
        overCap: bdCandidates.slice(MVP_BD_SIZE),
      },
    },
  };
}

function emptyRow(lemma: string): LexiconRow {
  return {
    lemma,
    pos: [],
    frequencyRank: null,
    ngslRank: null,
    cefrjLevel: null,
    defSimpleEn: null,
    ipaUs: null,
    stressPattern: null,
    syllabification: null,
  };
}
