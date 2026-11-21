/**
 * Living Underwater Forest scene — one Skia canvas, pan / pinch, tap → journal.
 * Deep-zone colours (meghna / kelp) so both themes look identical (`04 §8`).
 */
import { useEffect, useMemo, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import {
  runOnJS,
  useDerivedValue,
  useFrameCallback,
  useSharedValue,
  withSpring,
  type SharedValue,
} from 'react-native-reanimated';
import {
  Canvas,
  Circle,
  ColorMatrix,
  Fill,
  Group,
  LinearGradient,
  Paint,
  Picture,
  Rect,
  vec,
} from '@shopify/react-native-skia';
import { useRouter, type Href } from 'expo-router';
import type { ForestResponse } from '@boro/schemas';
import { FOREST_SCENE, layout, palette, spring } from '@boro/tokens';
import { Box, Text, useLocale, useTheme } from '@boro/ui';
import {
  clampCameraX,
  clampZoom,
  createBubblePool,
  describeScene,
  drawCallsWithinBudget,
  hitTestTree,
  screenToWorld,
  vigourSaturation,
  type Bubble,
  type SceneDescription,
  type TreePlacement,
} from './layout';
import { layerPicture, saturationMatrix, seedPicture, treePicture } from './sprites';

export interface ForestSceneProps {
  readonly forest: ForestResponse;
}

const SPRING_FLOW = spring.flow;
const MS_PER_SECOND = 1000;

function TreeSprite({
  tree,
  swayEnabled,
  reduceMotion,
  clock,
}: {
  readonly tree: TreePlacement;
  readonly swayEnabled: boolean;
  readonly reduceMotion: boolean;
  readonly clock: SharedValue<number>;
}): React.ReactElement {
  const picture = useMemo(() => treePicture(tree.species, tree.stage), [tree.species, tree.stage]);
  const matrix = useMemo(() => saturationMatrix(vigourSaturation(tree.vigour)), [tree.vigour]);

  const transform = useDerivedValue(() => {
    const sway =
      swayEnabled && !reduceMotion
        ? Math.sin(
            (clock.value / MS_PER_SECOND) * FOREST_SCENE.swayRadPerSecond +
              tree.x * FOREST_SCENE.swayPhasePerUnit,
          ) * FOREST_SCENE.swayAmplitude
        : 0;
    return [
      { translateX: tree.x - tree.size / 2 + sway },
      { translateY: tree.y - tree.size },
      { scale: tree.scale },
    ];
  });

  return (
    <Group transform={transform}>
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

function RisingBubble({
  bubble,
  worldWidth,
  worldHeight,
  reduceMotion,
  clock,
}: {
  readonly bubble: Bubble;
  readonly worldWidth: number;
  readonly worldHeight: number;
  readonly reduceMotion: boolean;
  readonly clock: SharedValue<number>;
}): React.ReactElement {
  const c = useDerivedValue(() => {
    if (reduceMotion) {
      return vec(bubble.x, bubble.y);
    }
    const t = clock.value / MS_PER_SECOND;
    let cy = bubble.y - bubble.speed * t;
    cy = ((cy % worldHeight) + worldHeight) % worldHeight;
    let cx = bubble.x + Math.sin(bubble.phase + t) * FOREST_SCENE.bubbleWobble;
    cx = ((cx % worldWidth) + worldWidth) % worldWidth;
    return vec(cx, cy);
  });

  return (
    <Circle c={c} r={bubble.r} color={palette.teal[200]} opacity={FOREST_SCENE.bubbleOpacity} />
  );
}

function ParallaxLayer({
  layerId,
  parallax,
  cameraX,
  zoom,
  width,
}: {
  readonly layerId: 'far' | 'mid' | 'near';
  readonly parallax: number;
  readonly cameraX: SharedValue<number>;
  readonly zoom: SharedValue<number>;
  readonly width: number;
}): React.ReactElement {
  const pic = useMemo(() => layerPicture(layerId), [layerId]);
  const transform = useDerivedValue(() => {
    const z = zoom.value > 0 ? zoom.value : 1;
    const x = -cameraX.value * parallax * z + width / 2;
    return [{ translateX: x }, { scale: z }];
  });
  return (
    <Group transform={transform}>
      <Picture picture={pic} />
      <Group transform={[{ translateX: 200 }]}>
        <Picture picture={pic} />
      </Group>
    </Group>
  );
}

function SceneWorld({
  scene,
  reduceMotion,
  width,
  cameraX,
  zoom,
  clock,
}: {
  readonly scene: SceneDescription;
  readonly reduceMotion: boolean;
  readonly width: number;
  readonly cameraX: SharedValue<number>;
  readonly zoom: SharedValue<number>;
  readonly clock: SharedValue<number>;
}): React.ReactElement {
  const pool = useMemo(
    () => createBubblePool(scene.particleCount, scene.worldWidth, scene.worldHeight),
    [scene.particleCount, scene.worldWidth, scene.worldHeight],
  );

  const worldTransform = useDerivedValue(() => {
    const z = zoom.value > 0 ? zoom.value : 1;
    return [{ translateX: width / 2 }, { scale: z }, { translateX: -cameraX.value }];
  });

  return (
    <>
      {scene.layers.map((layer) => (
        <ParallaxLayer
          key={layer.id}
          layerId={layer.id}
          parallax={layer.parallax}
          cameraX={cameraX}
          zoom={zoom}
          width={width}
        />
      ))}

      <Group transform={worldTransform}>
        {pool.map((bubble, i) => (
          <RisingBubble
            key={i}
            bubble={bubble}
            worldWidth={scene.worldWidth}
            worldHeight={scene.worldHeight}
            reduceMotion={reduceMotion}
            clock={clock}
          />
        ))}

        {scene.trees.map((tree) => (
          <Group key={tree.id}>
            {tree.lit ? (
              <Rect
                x={tree.x - FOREST_SCENE.lightShaftWidth / 2}
                y={0}
                width={FOREST_SCENE.lightShaftWidth}
                height={tree.y}
                opacity={FOREST_SCENE.lightShaftOpacity}
              >
                <LinearGradient
                  start={vec(tree.x, 0)}
                  end={vec(tree.x, tree.y)}
                  colors={[palette.gold[200], palette.meghna[900]]}
                />
              </Rect>
            ) : null}
            <TreeSprite
              tree={tree}
              swayEnabled={scene.swayEnabled}
              reduceMotion={reduceMotion}
              clock={clock}
            />
          </Group>
        ))}

        {scene.empty ? (
          <Group
            transform={[
              { translateX: scene.worldWidth / 2 - FOREST_SCENE.seedSize / 2 },
              {
                translateY: scene.worldHeight * FOREST_SCENE.bedY - FOREST_SCENE.seedSize,
              },
            ]}
          >
            <Picture picture={seedPicture()} />
          </Group>
        ) : null}
      </Group>
    </>
  );
}

/**
 * Fixed-height forest scene for the বন tab. Pan to swim, pinch to zoom out,
 * tap a tree for its journal. Ambient motion respects reduced-motion and lite.
 */
export function ForestScene({ forest }: ForestSceneProps): React.ReactElement {
  const theme = useTheme();
  const { t } = useLocale();
  const router = useRouter();
  const [viewport, setViewport] = useState<{ width: number; height: number }>({
    width: layout.contentMaxWidth,
    height: FOREST_SCENE.height,
  });

  const scene = useMemo(
    () =>
      describeScene({
        forest,
        viewportWidth: viewport.width,
        viewportHeight: viewport.height,
        lite: theme.lite,
      }),
    [forest, viewport.width, viewport.height, theme.lite],
  );

  useEffect(() => {
    if (__DEV__ && !drawCallsWithinBudget(scene)) {
      throw new Error(
        `forest scene draw budget exceeded: ${scene.trees.length} trees, lite=${String(theme.lite)}`,
      );
    }
  }, [scene, theme.lite]);

  const cameraX = useSharedValue(scene.worldWidth / 2);
  const zoom = useSharedValue(scene.zoomMax);
  const startZoom = useSharedValue(scene.zoomMax);
  const clock = useSharedValue(0);
  const reduceMotionFlag = useSharedValue(theme.reduceMotion ? 1 : 0);

  useEffect(() => {
    cameraX.value = scene.worldWidth / 2;
    zoom.value = scene.zoomMax;
  }, [scene.worldWidth, scene.zoomMax, cameraX, zoom]);

  useEffect(() => {
    reduceMotionFlag.value = theme.reduceMotion ? 1 : 0;
  }, [theme.reduceMotion, reduceMotionFlag]);

  useFrameCallback((frame) => {
    if (reduceMotionFlag.value === 1) return;
    clock.value = frame.timeSinceFirstFrame;
  });

  const openTree = (treeId: string): void => {
    router.push(`/forest/${treeId}` as Href);
  };

  const handleTap = (x: number, y: number): void => {
    const world = screenToWorld(
      x,
      y,
      cameraX.value,
      zoom.value,
      viewport.width,
      viewport.height,
      scene.worldHeight,
    );
    const id = hitTestTree(scene, world.x, world.y);
    if (id !== null) openTree(id);
  };

  const worldWidth = scene.worldWidth;
  const zoomMin = scene.zoomMin;
  const zoomMax = scene.zoomMax;
  const viewW = viewport.width;

  const pan = Gesture.Pan()
    .onChange((e) => {
      'worklet';
      const z = zoom.value > 0 ? zoom.value : 1;
      const next = cameraX.value - e.changeX / z;
      cameraX.value = clampCameraX(next, worldWidth, viewW, z);
    })
    .onEnd((e) => {
      'worklet';
      const z = zoom.value > 0 ? zoom.value : 1;
      const projected = cameraX.value - e.velocityX / z / 60;
      const target = clampCameraX(projected, worldWidth, viewW, z);
      cameraX.value = withSpring(target, SPRING_FLOW);
    });

  const pinch = Gesture.Pinch()
    .onStart(() => {
      'worklet';
      startZoom.value = zoom.value;
    })
    .onChange((e) => {
      'worklet';
      zoom.value = clampZoom(startZoom.value * e.scale, zoomMin, zoomMax);
    })
    .onEnd(() => {
      'worklet';
      const target = clampZoom(zoom.value, zoomMin, zoomMax);
      zoom.value = withSpring(target, SPRING_FLOW);
    });

  const tap = Gesture.Tap().onEnd((e) => {
    'worklet';
    runOnJS(handleTap)(e.x, e.y);
  });

  const gesture = Gesture.Simultaneous(Gesture.Race(tap, pan), pinch);

  const onLayout = (e: LayoutChangeEvent): void => {
    const { width, height } = e.nativeEvent.layout;
    if (width > 0 && height > 0) {
      setViewport({ width, height });
    }
  };

  const a11y =
    scene.empty || scene.activeStage === null
      ? t('forest.scene.a11yEmpty')
      : t('forest.scene.a11y', {
          count: scene.trees.length,
          stage: scene.activeStage,
        });

  return (
    <View
      style={[styles.root, { height: FOREST_SCENE.height }]}
      onLayout={onLayout}
      accessibilityLabel={a11y}
      accessibilityRole="image"
      testID="forest-scene"
    >
      <GestureDetector gesture={gesture}>
        <View style={styles.fill} collapsable={false}>
          <Canvas style={{ width: viewport.width, height: viewport.height }}>
            <Fill color={palette.meghna[900]} />
            <SceneWorld
              scene={scene}
              reduceMotion={theme.reduceMotion}
              width={viewport.width}
              cameraX={cameraX}
              zoom={zoom}
              clock={clock}
            />
          </Canvas>
        </View>
      </GestureDetector>
      {scene.empty ? (
        <View style={styles.emptyCopy} pointerEvents="none">
          <Box paddingX={5}>
            <Text token="body-m" align="center" style={{ color: palette.silver[50] }}>
              {t('forest.scene.empty')}
            </Text>
          </Box>
        </View>
      ) : null}
    </View>
  );
}

/** Same-height stand-in while the forest query has no data. */
export function ForestSceneSkeleton(): React.ReactElement {
  return (
    <View
      style={[styles.root, styles.skeleton, { height: FOREST_SCENE.height }]}
      testID="forest-scene-skeleton"
      accessibilityRole="image"
    />
  );
}

const styles = StyleSheet.create({
  root: {
    width: '100%',
    overflow: 'hidden',
    backgroundColor: palette.meghna[900],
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
