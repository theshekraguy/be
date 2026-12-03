/**
 * What the home screen shows. Pure: the screen renders the strings and the routes.
 *
 * The streak length is the server's (`liveStreakLength`, P55). This file does not
 * recompute it. Counts go out through the translator the caller passes, so
 * numerals follow the learner's setting rather than the locale (AQ26, P48).
 */
import type { BnKey, Translator } from '@boro/i18n';
import type { ProgressResponse, TreeSpecies } from '@boro/schemas';
import { learnerCopy } from '../copy';

/** 0..1. At or past the target the ring (or a bar) is full. */
export function goalFraction(value: number, target: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(target) || target <= 0 || value <= 0) return 0;
  if (value >= target) return 1;
  return value / target;
}

/** `extendedToday` false is the only reason the quiet hint appears. */
export function showStreakHint(extendedToday: boolean): boolean {
  return !extendedToday;
}

/** Gold once today has counted. Otherwise the flame stays quiet — no loss colour. */
export function streakFlame(extendedToday: boolean): 'reward/text' | 'text/tertiary' {
  return extendedToday ? 'reward/text' : 'text/tertiary';
}

/**
 * Props for the home insignia. The server already derived the badge (`level.rank`,
 * AQ17). This only reads that object — it does not call `hilshaRank` or `rankBadge`,
 * so the screen cannot disagree with the read.
 */
export function rankProps(level: ProgressResponse['level']): {
  readonly rank: ProgressResponse['level']['rank']['rank'];
  readonly pips: 1 | 2 | 3 | 4 | 5;
} {
  return { rank: level.rank.rank, pips: asPips(level.rank.pips) };
}

/**
 * `RankInsignia` draws five pips. `SubLevel` is already 1..5 at the boundary;
 * the schema types it as `number`, so this narrows it to the union the component takes.
 */
function asPips(pips: number): 1 | 2 | 3 | 4 | 5 {
  if (pips === 1 || pips === 2 || pips === 3 || pips === 4 || pips === 5) return pips;
  // TODO(spec): a pip count outside 1..5 is not a badge the contract describes.
  // The smallest pip is the only count that does not claim progress the read omitted.
  return 1;
}

export type ContinueState =
  { readonly kind: 'next'; readonly href: string } | { readonly kind: 'done' };

/** A lesson id opens that lesson. Null means the path has nothing left to start. */
export function continueState(nextLessonId: string | null): ContinueState {
  if (nextLessonId === null) return { kind: 'done' };
  return { kind: 'next', href: `/lesson/${nextLessonId}` };
}

export type DueState =
  { readonly kind: 'due'; readonly count: number } | { readonly kind: 'clear' };

/** Zero, negative, or not a number is "nothing due" — no button for a count we cannot show. */
export function dueState(count: number): DueState {
  if (!Number.isFinite(count) || count <= 0) return { kind: 'clear' };
  return { kind: 'due', count };
}

/**
 * The quest card, title and chest together. An empty list is not a card: quest
 * assignment is a nightly job that is not built yet, and the title alone was an
 * empty card. A chest with no quests stays hidden with the card.
 */
export function showQuestsCard(quests: readonly unknown[]): boolean {
  return quests.length > 0;
}

export interface QuestLine {
  readonly id: string;
  readonly title: string;
  readonly done: boolean;
  readonly label: string;
}

export interface QuestInput {
  readonly id: string;
  readonly title: { readonly bn: string; readonly en: string };
  readonly progress: number;
  readonly target: number;
  readonly claimed: boolean;
}

function countAtLeastZero(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return value;
}

/** `{{progress}} / {{target}}`, in the translator's numeral setting. */
export function questProgressLabel(progress: number, target: number, copy: Translator): string {
  return learnerCopy(copy, 'home.questProgress', {
    progress: countAtLeastZero(progress),
    target: countAtLeastZero(target),
  });
}

/**
 * One quest row. Done when the server says it was claimed, or the count has
 * reached a real target. A zero target is not a completed quest. The title is
 * the quest's own text in `copy.locale`.
 */
export function questLine(quest: QuestInput, copy: Translator): QuestLine {
  const progress = countAtLeastZero(quest.progress);
  const target = countAtLeastZero(quest.target);
  const done = quest.claimed || (target > 0 && progress >= target);
  return {
    id: quest.id,
    title: quest.title[copy.locale],
    done,
    label: questProgressLabel(progress, target, copy),
  };
}

export type ChestState = 'claim' | 'opened' | 'waiting';

/** Already opened wins over claimable, so a second tap is not offered. */
export function chestState(chest: {
  readonly claimable: boolean;
  readonly claimed: boolean;
}): ChestState {
  if (chest.claimed) return 'opened';
  if (chest.claimable) return 'claim';
  return 'waiting';
}

const SPECIES_KEY = {
  hijol: 'forest.species.hijol',
  koroch: 'forest.species.koroch',
  sundari: 'forest.species.sundari',
  bot: 'forest.species.bot',
} as const satisfies Record<TreeSpecies, BnKey>;

export interface ActiveTree {
  /** The species itself, so the card can draw the tree (P85). */
  readonly species: TreeSpecies;
  readonly speciesKey: BnKey;
  readonly stage: number;
  readonly within: number;
  /** Colour only (I4): a resting tree is drawn muted, never smaller. */
  readonly vigour: number;
  readonly maturedWords: number;
}

export interface ForestInput {
  readonly activeTreeId: string | null;
  readonly totalMaturedWords: number;
  readonly trees: readonly {
    readonly id: string;
    readonly species: TreeSpecies;
    readonly stage: number;
    readonly within: number;
    readonly vigour: number;
  }[];
}

/**
 * The growing tree, or null when there is nothing active to point at. A dangling
 * id is treated the same as no active tree: the screen has no tree to name.
 */
export function activeTree(forest: ForestInput): ActiveTree | null {
  if (forest.activeTreeId === null) return null;
  const tree = forest.trees.find((item) => item.id === forest.activeTreeId);
  if (tree === undefined) return null;
  return {
    species: tree.species,
    speciesKey: SPECIES_KEY[tree.species],
    stage: tree.stage,
    within: goalFraction(tree.within, 1),
    vigour: tree.vigour,
    maturedWords: countAtLeastZero(forest.totalMaturedWords),
  };
}

/**
 * The review screen's loading check, shared so each home card can fail alone.
 * A refetch that still has data does not flip back to a skeleton.
 */
export function sectionPending(data: unknown, isPending: boolean, isFetching: boolean): boolean {
  return data === undefined && (isPending || isFetching);
}

/** Call after `sectionPending`. An error replaces the card, including stale data. */
export function sectionBroken(isError: boolean, data: unknown): boolean {
  return isError || data === undefined;
}

export type SectionView = 'skeleton' | 'data' | 'error';

/**
 * What a home section draws (`04 §6.11`). Data already on screen stays on screen —
 * a failed refetch never swaps it for an error card. With nothing loaded, a
 * network failure keeps the skeleton (the app's one offline banner explains it);
 * only a server error gets the section's own retry card.
 */
export function sectionView(args: {
  readonly hasData: boolean;
  readonly isPending: boolean;
  readonly isError: boolean;
  readonly networkFailure: boolean;
}): SectionView {
  if (args.hasData) return 'data';
  if (args.isError && !args.networkFailure) return 'error';
  return 'skeleton';
}

export interface HeroLesson {
  readonly unitTitle: { readonly bn: string; readonly en: string } | null;
  /** 1-based place of the unit in the path: the name when the unit has no title. */
  readonly unitNumber: number;
  readonly lessonTitle: { readonly bn: string; readonly en: string } | null;
  /** 1-based place of the next lesson in its unit, and the unit's size. */
  readonly position: number;
  readonly count: number;
  /** The next lesson and up to two after it in the unit — the hero's mini path. */
  readonly upcoming: readonly ('next' | 'later')[];
}

interface HeroPathLesson {
  readonly id: string;
  readonly title: { readonly bn: string; readonly en: string } | null;
}
interface HeroPathUnit {
  readonly title: { readonly bn: string; readonly en: string } | null;
  readonly lessons: readonly HeroPathLesson[];
}

/** How many path nodes the hero card previews (the next one included). */
export const HERO_PREVIEW_NODES = 3;

/**
 * The hero "continue" card's names (`04 §6.8`): which unit and lesson come next.
 * Null when the path is not loaded yet or does not contain the lesson — the card
 * then shows the plain continue button, never a wrong name.
 */
export function heroLesson(
  path: { readonly units: readonly HeroPathUnit[] } | undefined,
  nextLessonId: string | null,
): HeroLesson | null {
  if (path === undefined || nextLessonId === null) return null;
  for (const [unitIndex, unit] of path.units.entries()) {
    const at = unit.lessons.findIndex((lesson) => lesson.id === nextLessonId);
    if (at === -1) continue;
    const lesson = unit.lessons[at];
    if (lesson === undefined) return null;
    const shown = Math.min(HERO_PREVIEW_NODES, unit.lessons.length - at);
    return {
      unitTitle: unit.title,
      unitNumber: unitIndex + 1,
      lessonTitle: lesson.title,
      position: at + 1,
      count: unit.lessons.length,
      upcoming: Array.from({ length: shown }, (_, i) => (i === 0 ? 'next' : 'later')),
    };
  }
  return null;
}
