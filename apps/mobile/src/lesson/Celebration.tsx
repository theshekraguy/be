/**
 * The lesson-complete moment (`04 §5.3`, P84) — a Deep-zone celebration
 * (`04 §2.1`), not a list in a card. It is the daily payoff, so it gets craft:
 *
 * 1. "পাঠ শেষ!" pops in (display type, Baloo).
 * 2. The XP counts up in gold hero numerals (420 ms, decelerating) while the
 *    day's goal ring sweeps with it.
 * 3. The reward tiles (pearls, streak, GP) pop in, staggered.
 * 4. The tree that just grew grows on screen, on the engine's own curve
 *    (`spring.flow`); a new stage says so and plays the stage-up haptic.
 *
 * All of it lands within `duration.celebrate`, a tap anywhere lands it at once
 * (`04 §2` rule 6), and the next action sits in the dock from the first frame —
 * the celebration never blocks it. Reduced motion and lite show the final state.
 */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  Pressable as RNPressable,
  ScrollView,
  StyleSheet,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import Animated, {
  interpolate,
  useAnimatedStyle,
  useDerivedValue,
  useSharedValue,
  withDelay,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import {
  Canvas,
  Circle,
  Group,
  LinearGradient,
  Picture,
  RadialGradient,
  Rect,
  vec,
} from '@shopify/react-native-skia';
import { useQuery } from '@tanstack/react-query';
import { formatNumber } from '@boro/i18n';
import type { CompleteSessionResponse, TreeSpecies } from '@boro/schemas';
import {
  FOREST_SCENE,
  entrance,
  moment,
  opacity,
  palette,
  radius,
  space,
  spring,
} from '@boro/tokens';
import {
  CountUp,
  GoalRing,
  HStack,
  Icon,
  MASCOT_SIZES,
  Mascot,
  PopIn,
  Stack,
  Text,
  ThemeProvider,
  spaceAt,
  useCountUp,
  useHaptics,
  useLocale,
  useTheme,
} from '@boro/ui';
import { apiConfig } from '../api/config';
import { getForest } from '../api/client';
import { FOREST_QUERY_KEY } from '../forest/view';
import { MASCOTS } from '../mascots/art';
import { treePicture } from '../forest/scene/sprites';
import { TREE_GROUND, treeHeight } from '../forest/scene/treeArt';
import { rewardTiles, treeGrowth, type RewardTile } from './results';

const BEAT = entrance.celebrationBeatMs;
/** The tree's stage on screen: a full-grown tree fills it. */
const TREE_BOX = space[13] + space[11];
/** How much of the box the grown tree takes. */
const TREE_FILL = 0.85;

export interface CelebrationProps {
  readonly data: CompleteSessionResponse;
  /** Shown between the tiles and the tree, e.g. the checkpoint block. */
  readonly extra?: ReactNode;
  /** The next action, in the dock. Present from the first frame. */
  readonly action: ReactNode;
  /** Above the scene, in flow: the achievement unlock toasts. */
  readonly overlay?: ReactNode;
}

/** Deep-zone results. Dark in both themes, like the forest (`04 §8`). */
export function Celebration(props: CelebrationProps): React.ReactElement {
  const theme = useTheme();
  return (
    <ThemeProvider
      appearance="dark"
      lite={theme.lite}
      reduceMotion={theme.reduceMotion}
      fontScale={theme.fontScale}
    >
      <CelebrationBody {...props} />
    </ThemeProvider>
  );
}

function CelebrationBody({ data, extra, action, overlay }: CelebrationProps): React.ReactElement {
  const copy = useLocale();
  const { t } = copy;
  const play = useHaptics();
  const [settled, setSettled] = useState(false);
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);
  const tiles = useMemo(() => rewardTiles(data), [data]);

  useEffect(() => {
    play('lessonComplete');
  }, [play]);

  const goal = data.dailyGoal;
  const goalBefore = Math.max(0, goal.earnedXp - data.xp.total);
  const ringValue = useCountUp({ value: goal.earnedXp, from: goalBefore, delayMs: BEAT, settled });
  const number = (n: number): string =>
    formatNumber(n, { locale: copy.locale, banglaNumerals: copy.banglaNumerals });

  const onLayout = (e: LayoutChangeEvent): void => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 0 && height > 0) setSize({ width, height });
  };

  return (
    <View style={styles.root} onLayout={onLayout}>
      {size !== null ? <Backdrop width={size.width} height={size.height} /> : null}
      {overlay}
      <ScrollView style={styles.fill} contentContainerStyle={styles.scroll}>
        {/* A tap anywhere lands the celebration; not a control of its own. */}
        <RNPressable accessible={false} onPress={() => setSettled(true)} style={styles.centre}>
          <Stack gap={6} align="center">
            <Stack gap={2} align="center">
              <PopIn settled={settled}>
                <Text token="display-l" align="center" accessibilityRole="header">
                  {t('lesson.complete')}
                </Text>
              </PopIn>
              <PopIn settled={settled} delayMs={BEAT}>
                <CountUp
                  value={data.xp.total}
                  delayMs={BEAT}
                  settled={settled}
                  format={(n) => t('lesson.stat.xpValue', { xp: n })}
                  token="num-hero"
                  color="reward/text"
                  align="center"
                  accessibilityLabel={t('lesson.xpEarned', { xp: data.xp.total })}
                  testID="celebration-xp"
                />
              </PopIn>
              <PopIn settled={settled} delayMs={BEAT}>
                <HStack gap={3} align="center">
                  <GoalRing
                    value={ringValue}
                    target={goal.targetXp}
                    size="sm"
                    accessibilityLabel={t('lesson.dailyGoal', {
                      earned: goal.earnedXp,
                      target: goal.targetXp,
                    })}
                  />
                  <Text token="body-m" color="text/secondary">
                    {t('lesson.dailyGoal', { earned: goal.earnedXp, target: goal.targetXp })}
                  </Text>
                </HStack>
              </PopIn>
            </Stack>

            <HStack gap={3} justify="center" align="stretch" style={styles.tiles}>
              {tiles.map((tile, i) => (
                <PopIn
                  key={tile.kind}
                  settled={settled}
                  delayMs={BEAT * 2 + i * entrance.staggerMs}
                  style={styles.tileSlot}
                >
                  <RewardTileView tile={tile} format={number} />
                </PopIn>
              ))}
            </HStack>

            {extra}

            {data.tree !== null ? (
              <PopIn settled={settled} delayMs={BEAT * 3} kind="rise">
                <TreeMoment tree={data.tree} settled={settled} />
              </PopIn>
            ) : null}
          </Stack>
        </RNPressable>
      </ScrollView>
      <View style={styles.dock}>{action}</View>
    </View>
  );
}

function RewardTileView({
  tile,
  format,
}: {
  readonly tile: RewardTile;
  readonly format: (n: number) => string;
}): React.ReactElement {
  const theme = useTheme();
  const { t } = useLocale();
  const iconColor =
    tile.kind === 'gp' ? 'success/text' : tile.kind === 'streak' ? 'reward/fill' : 'reward/text';
  return (
    <View
      accessible
      accessibilityLabel={t(tile.spokenKey, tile.spokenValues)}
      style={[
        styles.tile,
        {
          backgroundColor: theme.colors['bg/surface'],
          borderColor: theme.colors['border/hairline'],
        },
      ]}
      testID={`celebration-tile-${tile.kind}`}
    >
      <Icon name={tile.icon} size="md" color={iconColor} />
      <Text token="num-stat" align="center">
        {format(tile.value)}
      </Text>
      <Text token="label-m" color="text/secondary" align="center">
        {t(tile.labelKey)}
      </Text>
    </View>
  );
}

/**
 * The tree that grew, growing: from this lesson's starting scale to its new one
 * (`04 §5.3` "Tree growth", `moment.treeGrowthMs` via `spring.flow`). The species
 * comes from the forest the বন tab already caches.
 */
function TreeMoment({
  tree,
  settled,
}: {
  readonly tree: NonNullable<CompleteSessionResponse['tree']>;
  readonly settled: boolean;
}): React.ReactElement {
  const { t } = useLocale();
  const theme = useTheme();
  const play = useHaptics();
  const growth = treeGrowth(tree);
  const forest = useQuery({
    queryKey: FOREST_QUERY_KEY,
    queryFn: () => getForest(apiConfig()),
    retry: 1,
  });
  const species: TreeSpecies | null =
    forest.data?.trees.find((row) => row.id === tree.treeId)?.species ?? null;

  const still = theme.reduceMotion || theme.lite || settled;
  const scale = useSharedValue(still ? growth.toScale : growth.fromScale);
  useEffect(() => {
    if (still) {
      scale.value = growth.toScale;
      return;
    }
    scale.value = growth.fromScale;
    scale.value = withDelay(BEAT * 3, withSpring(growth.toScale, spring.flow));
  }, [still, growth.fromScale, growth.toScale, scale]);

  useEffect(() => {
    if (!growth.stageUp) return undefined;
    const id = setTimeout(() => play('treeStageUp'), still ? 0 : BEAT * 3);
    return () => clearTimeout(id);
  }, [growth.stageUp, play, still]);

  // Sized so the tree as it is NOW fills most of the box, whatever its stage: a
  // seedling is as present here as an Ancient tree. Its foot stays on the bed.
  const drawn = species === null ? FOREST_SCENE.treeBaseSize : treeHeight(species, tree.stageAfter);
  const fit = (TREE_BOX * TREE_FILL) / (drawn * growth.toScale);
  const transform = useDerivedValue(() => {
    const k = scale.value * fit;
    return [
      { translateX: TREE_BOX / 2 - (FOREST_SCENE.treeBaseSize * k) / 2 },
      { translateY: TREE_BOX - TREE_GROUND * k },
      { scale: k },
    ];
  });

  return (
    <Stack gap={2} align="center">
      <View style={{ width: TREE_BOX, height: TREE_BOX }}>
        {species !== null ? (
          <Canvas style={{ width: TREE_BOX, height: TREE_BOX }}>
            <Circle
              cx={TREE_BOX / 2}
              cy={TREE_BOX * 0.55}
              r={TREE_BOX / 2}
              opacity={opacity.celebrationShaft}
            >
              <RadialGradient
                c={vec(TREE_BOX / 2, TREE_BOX * 0.55)}
                r={TREE_BOX / 2}
                colors={[palette.kelp[300], 'transparent']}
              />
            </Circle>
            <Group transform={transform}>
              <Picture picture={treePicture(species, tree.stageAfter)} />
            </Group>
          </Canvas>
        ) : null}
        {growth.stageUp ? <ShaplaDrift still={still} /> : null}
      </View>
      <Text token="title-m" align="center">
        {growth.stageUp ? t('forest.stageUp') : t('lesson.treeGrewLittle')}
      </Text>
    </Stack>
  );
}

const SHAPLA = MASCOT_SIZES.sm;

/**
 * `04 §5.3` "Tree growth": on a new stage, Shapla, the forest guardian, drifts
 * past once, across the top of the tree while it grows (same start and length as
 * the growth). Fades in and out at the edges. Still (reduced motion, lite, or a
 * tap to skip): Shapla rests at the top right, so the stage-up still has its guardian.
 */
function ShaplaDrift({ still }: { readonly still: boolean }): React.ReactElement {
  const progress = useSharedValue(still ? 1 : 0);
  useEffect(() => {
    if (still) {
      progress.value = 1;
      return;
    }
    progress.value = 0;
    progress.value = withDelay(BEAT * 3, withTiming(1, { duration: moment.treeGrowthMs }));
  }, [still, progress]);
  const drift = useAnimatedStyle(() => ({
    opacity: still ? 1 : interpolate(progress.value, [0, 0.2, 0.8, 1], [0, 1, 1, 0]),
    transform: [{ translateX: progress.value * (TREE_BOX - SHAPLA) }],
  }));
  return (
    <Animated.View
      pointerEvents="none"
      style={[{ position: 'absolute', top: 0, left: 0 }, drift]}
      testID="celebration-shapla"
    >
      <Mascot art={MASCOTS.shapla} size="sm" />
    </Animated.View>
  );
}

/** Deep water with a soft gold glow where the XP lands. Static: the moment moves, not the sea. */
function Backdrop({
  width,
  height,
}: {
  readonly width: number;
  readonly height: number;
}): React.ReactElement {
  const glow = Math.min(width, height) * 0.6;
  return (
    <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
      <Rect x={0} y={0} width={width} height={height}>
        <LinearGradient
          start={vec(0, 0)}
          end={vec(0, height)}
          colors={[palette.meghna[600], palette.meghna[800], palette.meghna[900]]}
        />
      </Rect>
      <Circle cx={width / 2} cy={height * 0.32} r={glow} opacity={opacity.celebrationGlow}>
        <RadialGradient
          c={vec(width / 2, height * 0.32)}
          r={glow}
          colors={[palette.gold[400], 'transparent']}
        />
      </Circle>
    </Canvas>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: palette.meghna[900],
  },
  fill: {
    flex: 1,
  },
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: space[5],
    paddingVertical: space[7],
  },
  centre: {
    width: '100%',
    alignItems: 'center',
  },
  tiles: {
    width: '100%',
  },
  tileSlot: {
    flex: 1,
  },
  tile: {
    flex: 1,
    alignItems: 'center',
    gap: space[1],
    paddingVertical: space[4],
    paddingHorizontal: space[3],
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
  },
  dock: {
    paddingHorizontal: spaceAt(5),
    paddingTop: spaceAt(3),
    paddingBottom: spaceAt(5),
  },
});
