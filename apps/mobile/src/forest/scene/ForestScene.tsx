/**
 * The Underwater Forest — one Skia canvas that fills the বন tab (P82).
 *
 * It opens on the whole forest, every tree on screen and standing still. The
 * learner can swim: drag to move (sideways the riverbed never ends), pinch to go
 * closer, double-tap to glide back to the whole forest (P94). The riverbed's three
 * layers move at different speeds, which is the depth. The water itself moves
 * slowly: light rays breathe and a few bubbles rise, fixed to the screen. Tapping a
 * tree opens what it learned. Deep-zone colours, so both themes look the same
 * (`04 §8`). Reduced motion stops the ambient motion and the glide after a flick;
 * lite keeps only the bubbles and paints fewer.
 */
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useDerivedValue,
  useFrameCallback,
  useSharedValue,
  withDecay,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated';
import {
  Circle,
  Canvas,
  ColorMatrix,
  Group,
  LinearGradient,
  Paint,
  Path,
  Picture,
  Rect,
  Skia,
  vec,
  type SkPath,
} from '@shopify/react-native-skia';
import type { ForestResponse } from '@boro/schemas';
import { FOREST_SCENE, layout, palette, spring } from '@boro/tokens';
import { Box, Pressable, Text, useLocale, useTheme } from '@boro/ui';
import { treeCard, treeSummary } from '../view';
import {
  createBubblePool,
  describeScene,
  drawCallsWithinBudget,
  rayOpacity,
  treeHitBox,
  vigourSaturation,
  type Bubble,
  type LightRay,
  type SceneDescription,
  type TreePlacement,
} from './layout';
import { layerPicture, saturationMatrix, seedPicture, treePicture } from './sprites';
import { HOME_CAMERA, layerShift, pinch, swim } from './camera';

export interface ForestSceneProps {
  readonly forest: ForestResponse;
  /** A tree was tapped. The screen decides what opens. */
  readonly onOpenTree: (treeId: string) => void;
}

const MS_PER_SECOND = 1000;

/** A still tree: growth sets its size, vigour only its colour (I4). */
export function StillTree({ tree }: { readonly tree: TreePlacement }): React.ReactElement {
  const picture = useMemo(() => treePicture(tree.species, tree.stage), [tree.species, tree.stage]);
  const matrix = useMemo(() => saturationMatrix(vigourSaturation(tree.vigour)), [tree.vigour]);
  return (
    <Group
      transform={[
        { translateX: tree.x - tree.size / 2 },
        { translateY: tree.y - tree.size },
        { scale: tree.scale },
      ]}
    >
      <Group
        layer={
          <Paint>
            <ColorMatrix matrix={matrix} />
          </Paint>
        }
      >
        <Picture picture={picture} />
      </Group>
    </Group>
  );
}

/** The water's colour, fixed to the screen: the surface is always up. */
export function StillWater({ scene }: { readonly scene: SceneDescription }): React.ReactElement {
  const { width, height } = scene;
  return (
    <Rect x={0} y={0} width={width} height={height}>
      <LinearGradient
        start={vec(0, 0)}
        end={vec(0, height)}
        colors={[palette.meghna[600], palette.meghna[800], palette.meghna[900]]}
      />
    </Rect>
  );
}

const TILES = Array.from({ length: FOREST_SCENE.layerTiles }, (_, i) => i - 1);

/**
 * One riverbed layer, repeated side by side so swimming never reaches its end, and
 * moved at its own parallax speed (`FOREST_SCENE.parallax`).
 */
function RiverbedLayer({
  id,
  scene,
  camX,
  camY,
  camS,
}: {
  readonly id: SceneDescription['layers'][number];
  readonly scene: SceneDescription;
  readonly camX: SharedValue<number>;
  readonly camY: SharedValue<number>;
  readonly camS: SharedValue<number>;
}): React.ReactElement {
  const { width, height } = scene;
  const picture = useMemo(() => layerPicture(id, width, height), [id, width, height]);
  const parallax = FOREST_SCENE.parallax[id];
  const transform = useDerivedValue(() => [
    { translateX: layerShift(camX.value, parallax, camS.value, width) },
    { translateY: camY.value },
    { scale: camS.value },
  ]);
  return (
    <Group transform={transform}>
      {TILES.map((i) => (
        <Group key={i} transform={[{ translateX: i * width }]}>
          <Picture picture={picture} />
        </Group>
      ))}
    </Group>
  );
}

/** The soft shaft of light over the growing tree. It belongs to the tree, so it swims with it. */
function TreeShaft({ scene }: { readonly scene: SceneDescription }): React.ReactElement | null {
  const lit = scene.trees.find((t) => t.lit);
  const shaftW = lit === undefined ? 0 : lit.size * FOREST_SCENE.lightShaftWidth;
  return (
    <>
      {lit !== undefined ? (
        <Path
          path={rayPath({ topX: lit.x, footX: lit.x, width: shaftW, phase: 0 }, lit.y)}
          opacity={FOREST_SCENE.lightShaftOpacity}
        >
          <LinearGradient
            start={vec(0, 0)}
            end={vec(0, lit.y)}
            colors={[palette.gold[200], 'transparent']}
          />
        </Path>
      ) : null}
    </>
  );
}

function rayPath(ray: LightRay, footY: number): SkPath {
  const top = ray.width / 2;
  // The foot spreads wider than the top, the way light fans out under water.
  const foot = ray.width;
  return Skia.PathBuilder.Make()
    .moveTo(ray.topX - top, 0)
    .lineTo(ray.topX + top, 0)
    .lineTo(ray.footX + foot, footY)
    .lineTo(ray.footX - foot, footY)
    .close()
    .build();
}

function Ray({
  ray,
  footY,
  breathing,
  clock,
}: {
  readonly ray: LightRay;
  readonly footY: number;
  readonly breathing: boolean;
  readonly clock: SharedValue<number>;
}): React.ReactElement {
  const path = useMemo(() => rayPath(ray, footY), [ray, footY]);
  const phase = ray.phase;
  const opacity = useDerivedValue(() =>
    breathing ? rayOpacity(clock.value / MS_PER_SECOND, phase) : FOREST_SCENE.rayOpacity,
  );
  return (
    <Path path={path} opacity={opacity}>
      <LinearGradient
        start={vec(0, 0)}
        end={vec(0, footY)}
        colors={[palette.teal[100], 'transparent']}
      />
    </Path>
  );
}

function RisingBubble({
  bubble,
  width,
  height,
  moving,
  clock,
}: {
  readonly bubble: Bubble;
  readonly width: number;
  readonly height: number;
  readonly moving: boolean;
  readonly clock: SharedValue<number>;
}): React.ReactElement {
  const c = useDerivedValue(() => {
    if (!moving) return vec(bubble.x, bubble.y);
    const t = clock.value / MS_PER_SECOND;
    let cy = bubble.y - bubble.speed * t;
    cy = ((cy % height) + height) % height;
    let cx = bubble.x + Math.sin(bubble.phase + t) * FOREST_SCENE.bubbleWobble;
    cx = ((cx % width) + width) % width;
    return vec(cx, cy);
  });
  return (
    <Circle c={c} r={bubble.r} color={palette.teal[200]} opacity={FOREST_SCENE.bubbleOpacity} />
  );
}

/**
 * Full-bleed forest. It measures itself, so the screen gives it `flex: 1`.
 * Each tree has an invisible button over it — a real touch target with a
 * spoken name — rather than a hit test inside the canvas.
 */
export function ForestScene({ forest, onOpenTree }: ForestSceneProps): React.ReactElement {
  const theme = useTheme();
  const copy = useLocale();
  const { t } = copy;
  const [size, setSize] = useState<{ width: number; height: number } | null>(null);

  const scene = useMemo(
    () =>
      size === null
        ? null
        : describeScene({ forest, width: size.width, height: size.height, lite: theme.lite }),
    [forest, size, theme.lite],
  );

  useEffect(() => {
    if (__DEV__ && scene !== null && !drawCallsWithinBudget(scene)) {
      throw new Error(
        `forest scene draw budget exceeded: ${scene.trees.length} trees, lite=${String(theme.lite)}`,
      );
    }
  }, [scene, theme.lite]);

  const pool = useMemo(
    () => (scene === null ? [] : createBubblePool(scene.particleCount, scene.width, scene.height)),
    [scene],
  );

  const clock = useSharedValue(0);
  const still = useSharedValue(theme.reduceMotion ? 1 : 0);
  useEffect(() => {
    still.value = theme.reduceMotion ? 1 : 0;
  }, [theme.reduceMotion, still]);
  useFrameCallback((frame) => {
    if (still.value === 1) return;
    clock.value = frame.timeSinceFirstFrame;
  });

  const trees = useMemo(() => new Map(forest.trees.map((tree) => [tree.id, tree])), [forest.trees]);

  // The camera: scene point p is drawn at (x, y) + scale · p. It opens on the whole forest.
  const camX = useSharedValue(HOME_CAMERA.x);
  const camY = useSharedValue(HOME_CAMERA.y);
  const camS = useSharedValue(HOME_CAMERA.scale);
  const sceneH = useSharedValue(0);
  // When the camera last moved under a finger. A release over a tree right after is
  // the end of a swim, not a tap on it.
  const lastSwim = useSharedValue(0);
  useEffect(() => {
    if (scene === null) return;
    sceneH.value = scene.height;
    camX.value = HOME_CAMERA.x;
    camY.value = HOME_CAMERA.y;
    camS.value = HOME_CAMERA.scale;
  }, [scene, sceneH, camX, camY, camS]);

  const gesture = useMemo(() => {
    const stop = (): void => {
      'worklet';
      cancelAnimation(camX);
      cancelAnimation(camY);
      cancelAnimation(camS);
    };
    const drag = Gesture.Pan()
      .averageTouches(true)
      .onBegin(stop)
      .onChange((e) => {
        lastSwim.value = Date.now();
        const next = swim(
          { x: camX.value, y: camY.value, scale: camS.value },
          e.changeX,
          e.changeY,
          sceneH.value,
        );
        camX.value = next.x;
        camY.value = next.y;
      })
      .onEnd((e) => {
        // A flick glides on and slows, the way a swimmer coasts. Not with reduced motion.
        if (still.value === 1) return;
        const floor = sceneH.value - sceneH.value * camS.value;
        camX.value = withDecay({ velocity: e.velocityX });
        camY.value = withDecay({ velocity: e.velocityY, clamp: [floor, 0] });
      });
    const zoom = Gesture.Pinch()
      .onBegin(stop)
      .onChange((e) => {
        lastSwim.value = Date.now();
        const next = pinch(
          { x: camX.value, y: camY.value, scale: camS.value },
          e.focalX,
          e.focalY,
          e.scaleChange,
          sceneH.value,
        );
        camX.value = next.x;
        camY.value = next.y;
        camS.value = next.scale;
      });
    const home = Gesture.Tap()
      .numberOfTaps(2)
      .onEnd(() => {
        if (still.value === 1) {
          camX.value = HOME_CAMERA.x;
          camY.value = HOME_CAMERA.y;
          camS.value = HOME_CAMERA.scale;
          return;
        }
        camX.value = withSpring(HOME_CAMERA.x, spring.flow);
        camY.value = withSpring(HOME_CAMERA.y, spring.flow);
        camS.value = withSpring(HOME_CAMERA.scale, spring.flow);
      });
    return Gesture.Simultaneous(drag, zoom, home);
  }, [camX, camY, camS, sceneH, still, lastSwim]);

  const openTree = (id: string): void => {
    if (Date.now() - lastSwim.value < FOREST_SCENE.tapAfterSwimMs) return;
    onOpenTree(id);
  };

  const world = useDerivedValue(() => [
    { translateX: camX.value },
    { translateY: camY.value },
    { scale: camS.value },
  ]);
  // The tap targets ride the same camera, so a tree's button stays on the tree.
  const targets = useAnimatedStyle(() => ({
    transform: [{ translateX: camX.value }, { translateY: camY.value }, { scale: camS.value }],
  }));

  const onLayout = (e: LayoutChangeEvent): void => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 0 && height > 0) setSize({ width, height });
  };

  const a11y =
    scene === null || scene.empty || scene.activeStage === null
      ? t('forest.scene.a11yEmpty')
      : t('forest.scene.a11y', { count: scene.trees.length, stage: scene.activeStage });

  const moving = !theme.reduceMotion;
  const breathing = moving && !theme.lite;

  return (
    <GestureDetector gesture={gesture}>
      <View style={styles.root} onLayout={onLayout} testID="forest-scene">
        {scene !== null ? (
          <>
            <Canvas
              style={{ width: scene.width, height: scene.height }}
              accessibilityLabel={a11y}
              accessibilityRole="image"
            >
              <StillWater scene={scene} />
              {scene.layers.map((id) => (
                <RiverbedLayer key={id} id={id} scene={scene} camX={camX} camY={camY} camS={camS} />
              ))}
              {scene.rays.map((ray, i) => (
                <Ray
                  key={i}
                  ray={ray}
                  footY={scene.height * FOREST_SCENE.bedY}
                  breathing={breathing}
                  clock={clock}
                />
              ))}
              <Group transform={world}>
                <TreeShaft scene={scene} />
                {scene.trees.map((tree) => (
                  <StillTree key={tree.id} tree={tree} />
                ))}
                {scene.empty ? (
                  <Group
                    transform={[
                      { translateX: scene.seed.x - scene.seed.size / 2 },
                      { translateY: scene.seed.y - scene.seed.size },
                      { scale: FOREST_SCENE.seedScale },
                    ]}
                  >
                    <Picture picture={seedPicture()} />
                  </Group>
                ) : null}
              </Group>
              {pool.map((bubble, i) => (
                <RisingBubble
                  key={i}
                  bubble={bubble}
                  width={scene.width}
                  height={scene.height}
                  moving={moving}
                  clock={clock}
                />
              ))}
            </Canvas>

            <Animated.View pointerEvents="box-none" style={[styles.targets, targets]}>
              {scene.trees.map((placement) => {
                const tree = trees.get(placement.id);
                if (tree === undefined) return null;
                return (
                  <Pressable
                    key={placement.id}
                    accessibilityRole="button"
                    accessibilityLabel={treeSummary(treeCard(tree, copy), copy)}
                    onPress={() => openTree(placement.id)}
                    style={[styles.hit, treeHitBox(placement)]}
                    testID={`forest-tree-${placement.id}`}
                  >
                    <View style={styles.fill} />
                  </Pressable>
                );
              })}
            </Animated.View>

            {scene.empty ? (
              <View style={styles.emptyCopy} pointerEvents="none">
                <Box paddingX={5}>
                  <Text token="body-m" align="center" style={{ color: palette.silver[50] }}>
                    {t('forest.scene.empty')}
                  </Text>
                </Box>
              </View>
            ) : null}
          </>
        ) : null}
      </View>
    </GestureDetector>
  );
}

/** Same full-bleed water while the forest query has no data. */
export function ForestSceneSkeleton(): React.ReactElement {
  return <View style={[styles.root, styles.skeleton]} testID="forest-scene-skeleton" />;
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    width: '100%',
    overflow: 'hidden',
    backgroundColor: palette.meghna[900],
  },
  hit: {
    position: 'absolute',
  },
  targets: {
    ...StyleSheet.absoluteFill,
    // The camera scales from the scene's top-left corner, as the canvas does.
    transformOrigin: 'left top',
  },
  fill: {
    flex: 1,
  },
  skeleton: {
    backgroundColor: palette.meghna[800],
  },
  emptyCopy: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
    paddingBottom: layout.itemGap * 2,
  },
});
