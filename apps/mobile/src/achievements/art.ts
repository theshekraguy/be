/**
 * The rickshaw-art badges (`25 §3`): three tier frames and one emblem per
 * achievement, composed by `AchievementBadge`. Emblems are keyed by the
 * achievement's slug (`Achievement.key`, migration `0010`).
 *
 * A slug this build has no emblem for (an achievement added on the server later)
 * gets no art, and the badge falls back to its generic ring. Nothing is guessed.
 */
import type { BadgeArt, BadgeTier } from '@boro/ui';
import bronze from '@boro/assets/badges/frames/bronze.svg';
import silver from '@boro/assets/badges/frames/silver.svg';
import gold from '@boro/assets/badges/frames/gold.svg';
import firstCatch from '@boro/assets/badges/emblems/first-catch.svg';
import netFull from '@boro/assets/badges/emblems/net-full.svg';
import riverRunner from '@boro/assets/badges/emblems/river-runner.svg';
import words100 from '@boro/assets/badges/emblems/words-100.svg';
import words500 from '@boro/assets/badges/emblems/words-500.svg';
import words1000 from '@boro/assets/badges/emblems/words-1000.svg';
import flawless from '@boro/assets/badges/emblems/flawless.svg';
import sharpEye from '@boro/assets/badges/emblems/sharp-eye.svg';
import unitComplete from '@boro/assets/badges/emblems/unit-complete.svg';
import memoryKeeper from '@boro/assets/badges/emblems/memory-keeper.svg';
import streak7 from '@boro/assets/badges/emblems/streak-7.svg';
import streak30 from '@boro/assets/badges/emblems/streak-30.svg';
import streak100 from '@boro/assets/badges/emblems/streak-100.svg';
import goalGetter from '@boro/assets/badges/emblems/goal-getter.svg';
import firstSprout from '@boro/assets/badges/emblems/first-sprout.svg';
import growingTall from '@boro/assets/badges/emblems/growing-tall.svg';
import firstTree from '@boro/assets/badges/emblems/first-tree.svg';
import secondChance from '@boro/assets/badges/emblems/second-chance.svg';
import bookworm from '@boro/assets/badges/emblems/bookworm.svg';
import grammarExplorer from '@boro/assets/badges/emblems/grammar-explorer.svg';

const FRAMES: Record<BadgeTier, number> = { bronze, silver, gold };

const EMBLEMS: ReadonlyMap<string, number> = new Map(
  Object.entries({
    'first-catch': firstCatch,
    'net-full': netFull,
    'river-runner': riverRunner,
    'words-100': words100,
    'words-500': words500,
    'words-1000': words1000,
    flawless: flawless,
    'sharp-eye': sharpEye,
    'unit-complete': unitComplete,
    'memory-keeper': memoryKeeper,
    'streak-7': streak7,
    'streak-30': streak30,
    'streak-100': streak100,
    'goal-getter': goalGetter,
    'first-sprout': firstSprout,
    'growing-tall': growingTall,
    'first-tree': firstTree,
    'second-chance': secondChance,
    bookworm: bookworm,
    'grammar-explorer': grammarExplorer,
  }),
);

/** The art for one badge, or undefined when this build has none for `slug`. */
export function badgeArt(slug: string, tier: BadgeTier): BadgeArt | undefined {
  const emblem = EMBLEMS.get(slug);
  if (emblem === undefined) return undefined;
  return { frame: FRAMES[tier], emblem };
}
