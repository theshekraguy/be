/**
 * What the home screen shows. Pure: the screen renders the strings and the routes.
 *
 * The streak length is the server's (`liveStreakLength`, P55). This file does not
 * recompute it. Counts go out through `learnerCopy`, so a Bangla locale gets Bangla
 * digits (P48).
 */
import { DEFAULT_LOCALE, type BnKey, type Locale } from '@boro/i18n';
import type { TreeSpecies } from '@boro/schemas';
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

/** `{{progress}} / {{target}}`, with Bangla digits when the locale is `bn`. */
export function questProgressLabel(progress: number, target: number): string {
  return learnerCopy('home.questProgress', {
    progress: countAtLeastZero(progress),
    target: countAtLeastZero(target),
  });
}

/**
 * One quest row. Done when the server says it was claimed, or the count has
 * reached a real target. A zero target is not a completed quest.
 */
export function questLine(quest: QuestInput, locale: Locale = DEFAULT_LOCALE): QuestLine {
  const progress = countAtLeastZero(quest.progress);
  const target = countAtLeastZero(quest.target);
  const done = quest.claimed || (target > 0 && progress >= target);
  return {
    id: quest.id,
    title: quest.title[locale],
    done,
    label: questProgressLabel(progress, target),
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
  readonly speciesKey: BnKey;
  readonly stage: number;
  readonly within: number;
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
    speciesKey: SPECIES_KEY[tree.species],
    stage: tree.stage,
    within: goalFraction(tree.within, 1),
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
