/**
 * The forest list and a tree's word journal, as plain data. The screens render.
 *
 * Vigour is a word: thriving or resting. It is never a number, and the copy
 * never says the tree is dying (I4, `03 §7.6`). Counts and dates go through
 * the translator the caller passes (AQ26, P48).
 *
 * The journal filter only sees rows already loaded. The read has no forgotten
 * query — `TODO(api)` on `forgottenRows`.
 */
import type { BnKey, Translator } from '@boro/i18n';
import { C, MAX_STAGE } from '@boro/learning-engine';
import type { TreeSpecies } from '@boro/schemas';
import { layout, space, typography } from '@boro/tokens';
import { learnerCopy, learnerDate } from '../copy';

/** Home and the forest list share this cache entry. */
export const FOREST_QUERY_KEY = ['forest'] as const;

export function journalQueryKey(treeId: string): readonly ['forest', 'journal', string] {
  return ['forest', 'journal', treeId];
}

/** Thriving at or above this, resting below (`C.forest.vigourThrivingAt`, R5). */
export const VIGOUR_THRIVING_AT = C.forest.vigourThrivingAt;

const BODY_M = typography['body-m'].lineHeightBn ?? typography['body-m'].lineHeight;
const BODY_S = typography['body-s'].lineHeightBn ?? typography['body-s'].lineHeight;
const LABEL_S = typography['label-s'].lineHeightBn ?? typography['label-s'].lineHeight;

/**
 * First-frame height of a journal row (lemma, gloss, the day), plus the gap
 * under the card. FlashList 2 (the Expo 58 pin) dropped `estimatedItemSize`.
 * The row's `minHeight` is this stand-in, the same way the path uses
 * `pathRowSize` (`path/rows.ts`).
 */
export const JOURNAL_ROW_ESTIMATE =
  BODY_M * 2 + BODY_S + space[2] * 2 + layout.cardPadding * 2 + space[3];

/** The forgotten tag adds one label line and the gap above it. */
export const JOURNAL_ROW_TAG_ESTIMATE = JOURNAL_ROW_ESTIMATE + LABEL_S + space[2];

export function journalRowEstimate(forgotten: boolean): number {
  return forgotten ? JOURNAL_ROW_TAG_ESTIMATE : JOURNAL_ROW_ESTIMATE;
}

const SPECIES_KEY = {
  hijol: 'forest.species.hijol',
  koroch: 'forest.species.koroch',
  sundari: 'forest.species.sundari',
  bot: 'forest.species.bot',
} as const satisfies Record<TreeSpecies, BnKey>;

export type VigourWord = 'thriving' | 'resting';

/** A non-number is resting: we do not claim the tree is thriving. */
export function vigourWord(vigour: number): VigourWord {
  if (!Number.isFinite(vigour) || vigour < VIGOUR_THRIVING_AT) return 'resting';
  return 'thriving';
}

export function vigourKey(vigour: number): 'forest.vigour.thriving' | 'forest.vigour.resting' {
  return vigourWord(vigour) === 'thriving' ? 'forest.vigour.thriving' : 'forest.vigour.resting';
}

function atLeastZero(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.trunc(value);
}

/** `Stage n of 5`. The 5 is `MAX_STAGE`, not a literal in the screen. */
export function stageLabel(stage: number, copy: Translator): string {
  return learnerCopy(copy, 'forest.stageOf', { stage: atLeastZero(stage), total: MAX_STAGE });
}

export function forestScoreLabel(score: number, copy: Translator): string {
  return learnerCopy(copy, 'forest.score', { score: atLeastZero(score) });
}

/** A tree's journal length, or the forest's matured-word total. */
export function maturedCountLabel(count: number, copy: Translator): string {
  return learnerCopy(copy, 'forest.maturedWords', { count: atLeastZero(count) });
}

/**
 * `startedAt – completedAt`, or the growing word when the tree has no end.
 * The two facts are separate from sealed / active.
 */
export function dateRangeLabel(
  startedAt: string,
  completedAt: string | null,
  copy: Translator,
): string {
  if (completedAt === null) return learnerCopy(copy, 'forest.growing');
  return learnerCopy(copy, 'forest.dateRange', {
    start: learnerDate(copy, startedAt),
    end: learnerDate(copy, completedAt),
  });
}

export function learnedLabel(maturedAt: string, copy: Translator): string {
  return learnerCopy(copy, 'forest.learned', { date: learnerDate(copy, maturedAt) });
}

export interface ForestTreeInput {
  readonly id: string;
  readonly species: TreeSpecies;
  readonly ordinal: number;
  readonly stage: number;
  readonly wordCount: number;
  readonly startedAt: string;
  readonly completedAt: string | null;
  readonly sealed: boolean;
  readonly vigour: number;
}

export interface TreeCardModel {
  readonly id: string;
  readonly speciesKey: BnKey;
  readonly stageLabel: string;
  readonly wordCountLabel: string;
  readonly dateLabel: string;
  readonly statusKey: 'forest.status.sealed' | 'forest.status.active';
  readonly vigourKey: 'forest.vigour.thriving' | 'forest.vigour.resting';
}

function ordinalRank(ordinal: number): number {
  if (!Number.isFinite(ordinal)) return Number.POSITIVE_INFINITY;
  return ordinal;
}

/** Ascending `ordinal`. A tie keeps the input order. A bad ordinal sorts last. */
export function treesByOrdinal<T extends { readonly ordinal: number }>(trees: readonly T[]): T[] {
  return trees
    .map((tree, index) => ({ tree, index }))
    .sort((a, b) => ordinalRank(a.tree.ordinal) - ordinalRank(b.tree.ordinal) || a.index - b.index)
    .map((row) => row.tree);
}

export function treeCard(tree: ForestTreeInput, copy: Translator): TreeCardModel {
  return {
    id: tree.id,
    speciesKey: SPECIES_KEY[tree.species],
    stageLabel: stageLabel(tree.stage, copy),
    wordCountLabel: maturedCountLabel(tree.wordCount, copy),
    dateLabel: dateRangeLabel(tree.startedAt, tree.completedAt, copy),
    statusKey: tree.sealed ? 'forest.status.sealed' : 'forest.status.active',
    vigourKey: vigourKey(tree.vigour),
  };
}

/**
 * Species i18n key for a journal NavBar title from a cached `ForestResponse`.
 * Missing forest or unknown tree → null so the screen can fall back to
 * `forest.journal`.
 */
export function journalSpeciesKey(
  treeId: string,
  forest:
    | { readonly trees: readonly { readonly id: string; readonly species: TreeSpecies }[] }
    | undefined,
): BnKey | null {
  if (forest === undefined) return null;
  const tree = forest.trees.find((row) => row.id === treeId);
  if (tree === undefined) return null;
  return SPECIES_KEY[tree.species];
}

/** One card per tree, in `ordinal` order. GP and the vigour number are not on it. */
export function forestCards(trees: readonly ForestTreeInput[], copy: Translator): TreeCardModel[] {
  return treesByOrdinal(trees).map((tree) => treeCard(tree, copy));
}

/** Spoken name of a card: the same lines the card shows, and no vigour figure. */
export function treeSummary(model: TreeCardModel, copy: Translator): string {
  return [
    learnerCopy(copy, model.speciesKey),
    model.stageLabel,
    model.wordCountLabel,
    model.dateLabel,
    learnerCopy(copy, model.statusKey),
    learnerCopy(copy, model.vigourKey),
  ].join(', ');
}

/**
 * How many words the tree sheet lists before "see all words" (P82): enough to
 * remind, few enough that the sheet stays short on a small phone.
 */
export const SHEET_WORD_COUNT = 5;

/** The newest words of a tree's journal, for the tree sheet. The server sends newest first. */
export function sheetWords<T>(entries: readonly T[]): T[] {
  return entries.slice(0, SHEET_WORD_COUNT);
}

/** Pages in fetch order. The server already ordered each page newest first. */
export function journalEntries<T>(pages: readonly { readonly data: readonly T[] }[]): T[] {
  return pages.flatMap((page) => page.data);
}

/**
 * TODO(api): `GET /v1/forest/trees/{id}/journal` has no forgotten filter.
 * This only hides rows already loaded. A later page stays on `nextCursor`
 * until the list asks for it.
 */
export function forgottenRows<T extends { readonly forgotten: boolean }>(
  rows: readonly T[],
  onlyForgotten: boolean,
): T[] {
  if (!onlyForgotten) return [...rows];
  return rows.filter((row) => row.forgotten);
}

/**
 * Expo Router may hand a param back as a one-element list. Empty is null:
 * there is no tree to open.
 */
export function singleParam(value: string | readonly string[] | undefined): string | null {
  const raw = Array.isArray(value) ? value[0] : value;
  if (raw === undefined || raw.length === 0) return null;
  return raw;
}
