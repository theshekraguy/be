import type { ReactNode } from 'react';
import { View } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import type { BnKey } from '@boro/i18n';
import { space, type SemanticToken, type TypeToken } from '@boro/tokens';
import { useLocale } from '../i18n/LocaleProvider.js';
import { HStack } from '../primitives/Stack.js';
import { Text } from '../primitives/Text.js';
import { useTheme } from '../theme/useTheme.js';
import { RANK_SILHOUETTES, RANK_VIEWBOX } from './rankSilhouettes.js';

/**
 * Rendered heights from the space scale. `xs` is the 16 px list-row silhouette
 * (`04 §6.5`). `sm` is the stat line, the `num-stat` font size. `lg` is the Me
 * tab and the promotion reveal. A raw pixel would be a magic number (R5).
 */
export const RANK_INSIGNIA_SIZES = {
  xs: space[5],
  sm: space[7],
  lg: space[11],
} as const;

export type RankInsigniaSize = keyof typeof RANK_INSIGNIA_SIZES;

/**
 * `HilshaRank` in `@boro/schemas`. This package does not import schemas (no new
 * dependency); the union matches that type, as `AchievementBadge` mirrors its
 * category enum.
 */
export type HilshaRank = 1 | 2 | 3 | 4;

/** Sub-level. `07 §4.7` draws five pips, and `pips` of them are filled. */
export type RankPips = 1 | 2 | 3 | 4 | 5;

/** `07 §4.7`: `pipsOf` is 5. The spoken label names the same total. */
export const RANK_PIPS_OF = 5;

/** Diameter and gap of a sub-level pip. Both sit on the space scale. */
const PIP_DIAMETER = space[3];
const PIP_GAP = space[1];
/** Ring thickness of an empty pip. A filled pip has no stroke. */
const PIP_STROKE = space[1];

/**
 * Screen pixels. `vectorEffect="non-scaling-stroke"` keeps the gill this wide
 * when the 64-unit drawing is shrunk to 16 px, so the rim survives `xs`.
 */
const GILL_STROKE: Record<RankInsigniaSize, number> = {
  xs: space[1],
  sm: space[1],
  lg: space[2],
};

const NAME_KEY: Record<HilshaRank, BnKey> = {
  1: 'rank.jatka',
  2: 'rank.kishor',
  3: 'rank.purno',
  4: 'rank.boro',
};

/** Stages 1–2 share the beginner silver. 3 is teal, 4 is gold (`04 §1.2.2`). */
const BAND: Record<HilshaRank, SemanticToken> = {
  1: 'rank/beginner',
  2: 'rank/beginner',
  3: 'rank/medium',
  4: 'rank/advanced',
};

/**
 * `lg` is `title-l` (`04 §6.5`). `sm` sits beside a stat, where `num-stat`
 * would be the size match, but `num-stat` is Latin-only (`lineHeightBn: null`)
 * and clips কিশোর ইলিশ. `title-l` is the closest text token that has a Bangla
 * line height (22 px against `num-stat`'s 24; `title-m` is 19).
 *
 * TODO(spec): a name forced on at `xs` has no named style. `label-s` is the
 * only style that fits a 16 px row.
 */
const NAME_STYLE: Record<RankInsigniaSize, TypeToken> = {
  xs: 'label-s',
  sm: 'title-l',
  lg: 'title-l',
};

export interface RankInsigniaProps {
  /** From `rankBadge()`. The component does not derive the rank. */
  readonly rank: HilshaRank;
  readonly pips: RankPips;
  readonly size: RankInsigniaSize;
  /**
   * Stage name beside the fish. Defaults off at `xs` (a list row has no room)
   * and on at `sm` and `lg`.
   */
  readonly showName?: boolean;
  /** Replaces the spoken label. The visible name is unchanged. */
  readonly accessibilityLabel?: string;
  readonly testID?: string;
}

/**
 * The hilsha rank (`04 §1.2.2`): a flat silhouette, the stage name, and five
 * sub-level pips. Tinted by band. Stage 4 adds a gold rim at the gill and
 * nothing else — no face, no interior.
 *
 * Static. The promotion transform is a later task, so there is no motion for
 * reduced-motion or `lite` to switch off.
 */
export function RankInsignia({
  rank,
  pips,
  size,
  showName,
  accessibilityLabel,
  testID,
}: RankInsigniaProps): ReactNode {
  const theme = useTheme();
  const { t } = useLocale();
  const side = RANK_INSIGNIA_SIZES[size];
  const shape = RANK_SILHOUETTES[rank];
  const band = BAND[rank];
  const ink = theme.colors[band];
  // `xs` is the silhouette alone. Pips need a token of room they do not have
  // at 16 px (`04 §6.5`).
  const nameVisible = showName ?? size !== 'xs';
  const pipsVisible = size !== 'xs';
  const rankName = t(NAME_KEY[rank]);
  // Both counts go through the translator, so they follow the numeral setting
  // (`04 §4.3`), not the locale.
  const label = accessibilityLabel ?? t('a11y.rank', { rank: rankName, pips, total: RANK_PIPS_OF });

  const pipSpan = RANK_PIPS_OF * PIP_DIAMETER + (RANK_PIPS_OF - 1) * PIP_GAP;

  return (
    <View
      accessibilityRole="image"
      accessibilityLabel={label}
      {...(testID !== undefined ? { testID } : {})}
    >
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" aria-hidden>
        <HStack gap={2} align="center">
          <Svg
            width={side}
            height={side}
            viewBox={RANK_VIEWBOX}
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            <Path d={shape.body} fill={ink} testID="rank-body" />
            {shape.gill !== undefined ? (
              <Path
                d={shape.gill}
                fill="none"
                stroke={theme.colors['reward/fill']}
                strokeWidth={GILL_STROKE[size]}
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
                testID="rank-gill"
              />
            ) : null}
          </Svg>
          {nameVisible || pipsVisible ? (
            <HStack gap={3} align="center" testID="rank-name-pips">
              {nameVisible ? (
                <Text token={NAME_STYLE[size]} color="text/primary">
                  {rankName}
                </Text>
              ) : null}
              {pipsVisible ? (
                <Svg
                  width={pipSpan}
                  height={PIP_DIAMETER}
                  viewBox={`0 0 ${pipSpan} ${PIP_DIAMETER}`}
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants"
                >
                  {Array.from({ length: RANK_PIPS_OF }, (_, index) => {
                    const filled = index < pips;
                    return (
                      <Circle
                        key={index}
                        cx={PIP_DIAMETER / 2 + index * (PIP_DIAMETER + PIP_GAP)}
                        cy={PIP_DIAMETER / 2}
                        r={filled ? PIP_DIAMETER / 2 : (PIP_DIAMETER - PIP_STROKE) / 2}
                        fill={filled ? ink : 'none'}
                        {...(filled
                          ? {}
                          : { stroke: theme.colors['rank/pip-empty'], strokeWidth: PIP_STROKE })}
                        testID="rank-pip"
                      />
                    );
                  })}
                </Svg>
              ) : null}
            </HStack>
          ) : null}
        </HStack>
      </View>
    </View>
  );
}
