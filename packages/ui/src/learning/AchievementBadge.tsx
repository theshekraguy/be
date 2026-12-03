import type { ReactNode } from 'react';
import { View } from 'react-native';
import { Image, type ImageSource } from 'expo-image';
import Svg, { Circle } from 'react-native-svg';
import { space, type SemanticToken } from '@boro/tokens';
import { Icon, type IconName, type IconSize } from '../primitives/Icon.js';
import { useTheme } from '../theme/useTheme.js';

/**
 * Diameters from the space scale, the same three a goal ring is allowed to be.
 * A raw pixel size would be a magic number (R5).
 */
export const BADGE_SIZES = {
  sm: space[11],
  md: space[12],
  lg: space[13],
} as const;

export type BadgeSize = keyof typeof BADGE_SIZES;

/** Thick enough to read at `sm` on the floor device. Same stroke as `GoalRing`. */
const STROKE = space[3];
/** The beads of the inner border: their size, and the gap that follows from it. */
const BEAD = space[1] * 1.5;

/**
 * The emblem's box as a fraction of the badge's diameter. A property of the art,
 * not a design token: the frames' cream centres are 0.52 (bronze, silver) and
 * 0.56 (gold) of the frame across, and an emblem's 512 artboard keeps a margin
 * around its subject, so 0.5 keeps every emblem inside every centre.
 */
const EMBLEM_SCALE = 0.5;

/**
 * The six categories on `Achievement.category`. This package does not import
 * `packages/schemas` (no new dependency); the union matches that enum.
 */
export const BADGE_CATEGORIES = [
  'learning',
  'streak',
  'social',
  'forest',
  'exam',
  'exploration',
] as const;
export type BadgeCategory = (typeof BADGE_CATEGORIES)[number];

export const BADGE_TIERS = ['bronze', 'silver', 'gold'] as const;
export type BadgeTier = (typeof BADGE_TIERS)[number];

/**
 * The rickshaw-art badge (`25 §3`): the frame for this badge's tier and its own
 * emblem, as image sources (a bundled asset in the app, a URL in Storybook). The
 * app owns the files, so it passes them in; this package imports no art.
 */
export interface BadgeArt {
  readonly frame: ImageSource | number | string;
  readonly emblem: ImageSource | number | string;
}

/**
 * Nearest glyph already in `Icon`. Learning keeps the book, streak the flame
 * the home screen already uses, social the heart, forest the leaf, exam the
 * star. Exploration (reading, grammar, the mistake ledger) uses the forward
 * chevron — the existing "go further" glyph. No new icon asset (T-039b).
 */
const CATEGORY_ICON: Record<BadgeCategory, IconName> = {
  learning: 'book',
  streak: 'flame',
  social: 'heart',
  forest: 'leaf',
  exam: 'star',
  exploration: 'chevronRight',
};

/** The icon scale, kept inside the stroke. `lg` is the largest icon that exists. */
const ICON_FOR_SIZE: Record<BadgeSize, IconSize> = {
  sm: 'md',
  md: 'lg',
  lg: 'lg',
};

const TIER_RING: Record<BadgeTier, SemanticToken> = {
  bronze: 'badge/bronze',
  silver: 'badge/silver',
  gold: 'badge/gold',
};

export interface AchievementBadgeProps {
  readonly tier: BadgeTier;
  readonly category: BadgeCategory;
  readonly locked: boolean;
  readonly size: BadgeSize;
  /**
   * Already localised. The badge draws no words: Bangla copy belongs to the
   * screen, and a gold ring is not a surface text can sit on (`04 §3.4`).
   */
  readonly accessibilityLabel: string;
  /** The rickshaw art. Without it (an achievement this build has no art for), the generic ring. */
  readonly art?: BadgeArt | undefined;
  readonly testID?: string;
}

/**
 * An achievement badge (`03 GM-10`, T-039).
 *
 * **With art**, earned: the tier's rickshaw frame with the emblem in its cream
 * centre. Locked: the sunken disc and `border/strong` ring below, with the emblem
 * as a flat `text/tertiary` silhouette (`25 §3.3`), so a locked badge carries
 * neither tier colour nor the emblem's colours but still says what it is for.
 *
 * **Without art**, the generic frame: unlocked, the ring is the tier colour and the
 * category icon sits on `bg/surface` — including gold, where the stroke is
 * `badge/gold` and nothing is typed on it. Locked, the disc is sunken, the icon is
 * muted, and the ring is `border/strong`.
 */
export function AchievementBadge({
  tier,
  category,
  locked,
  size,
  accessibilityLabel,
  art,
  testID,
}: AchievementBadgeProps): ReactNode {
  const theme = useTheme();
  const diameter = BADGE_SIZES[size];
  const center = diameter / 2;
  const radius = (diameter - STROKE) / 2;
  const ring: SemanticToken = locked ? 'border/strong' : TIER_RING[tier];
  const fill: SemanticToken = locked ? 'bg/surface-sunken' : 'bg/surface';
  const iconColor: SemanticToken = locked ? 'text/tertiary' : 'text/primary';
  const emblem = diameter * EMBLEM_SCALE;
  const framed = art !== undefined && !locked;

  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={accessibilityLabel}
      style={{
        width: diameter,
        height: diameter,
        alignItems: 'center',
        justifyContent: 'center',
      }}
      {...(testID !== undefined ? { testID } : {})}
    >
      {framed ? (
        <Image
          source={art.frame}
          style={{ position: 'absolute', width: diameter, height: diameter }}
          contentFit="contain"
          accessible={false}
          testID="badge-frame"
        />
      ) : (
        <Svg
          width={diameter}
          height={diameter}
          viewBox={`0 0 ${diameter} ${diameter}`}
          style={{ position: 'absolute' }}
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants"
        >
          <Circle
            cx={center}
            cy={center}
            r={radius}
            stroke={theme.colors[ring]}
            strokeWidth={STROKE}
            fill={theme.colors[fill]}
            testID="badge-ring"
          />
          {locked || art !== undefined ? null : (
            // A beaded inner border in the tier colour, a nod to the rickshaw frames
            // for a badge this build has no art for. Earned badges only.
            <Circle
              cx={center}
              cy={center}
              r={radius - STROKE}
              stroke={theme.colors[TIER_RING[tier]]}
              strokeWidth={BEAD}
              strokeDasharray={`0 ${BEAD * 2.5}`}
              strokeLinecap="round"
              fill="none"
              testID="badge-beads"
            />
          )}
        </Svg>
      )}
      {/* Its own layer above the absolutely placed ring: on web an absolute sibling
          paints over an unpositioned one, and the icon vanished (2026-11-26 pass). */}
      <View style={{ zIndex: 1 }}>
        {art === undefined ? (
          <Icon name={CATEGORY_ICON[category]} size={ICON_FOR_SIZE[size]} color={iconColor} />
        ) : (
          <Image
            source={art.emblem}
            style={{ width: emblem, height: emblem }}
            contentFit="contain"
            accessible={false}
            {...(locked ? { tintColor: theme.colors['text/tertiary'] } : {})}
            testID="badge-emblem"
          />
        )}
      </View>
    </View>
  );
}
