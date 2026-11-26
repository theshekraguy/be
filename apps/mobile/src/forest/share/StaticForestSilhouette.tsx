/**
 * Static forest silhouette for the share card — the learner's real trees via
 * `describeScene` + `sprites.ts`, at whole-forest zoom, with no particles,
 * sway, or gestures (`03 §7.8`, P78).
 */
import { useMemo } from 'react';
import { View } from 'react-native';
import {
  Canvas,
  ColorMatrix,
  Fill,
  Group,
  LinearGradient,
  Paint,
  Picture,
  Rect,
  vec,
} from '@shopify/react-native-skia';
import type { ForestResponse } from '@boro/schemas';
import { FOREST_SCENE, palette } from '@boro/tokens';
import { describeScene, vigourSaturation, type TreePlacement } from '../scene/layout';
import { layerPicture, saturationMatrix, treePicture } from '../scene/sprites';

export interface StaticForestSilhouetteProps {
  readonly forest: ForestResponse;
  readonly width: number;
  readonly height: number;
}

function StaticTree({ tree }: { readonly tree: TreePlacement }): React.ReactElement {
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

/**
 * Deep-zone silhouette only. Lite layers (no mid), zero particles, camera at
 * world centre, zoom locked to `zoomMin` so the whole forest fits.
 */
export function StaticForestSilhouette({
  forest,
  width,
  height,
}: StaticForestSilhouetteProps): React.ReactElement {
  const scene = useMemo(
    () =>
      describeScene({
        forest,
        viewportWidth: width,
        viewportHeight: height,
        lite: true,
      }),
    [forest, width, height],
  );

  const zoom = scene.zoomMin;
  const cameraX = scene.worldWidth / 2;
  const worldTransform = [
    { translateX: width / 2 },
    { scale: zoom },
    { translateX: -cameraX },
  ] as const;

  return (
    <View
      style={{ width, height }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Canvas style={{ width, height }}>
        <Fill color={palette.meghna[900]} />
        {scene.layers.map((layer) => {
          const pic = layerPicture(layer.id);
          const x = -cameraX * layer.parallax * zoom + width / 2;
          return (
            <Group key={layer.id} transform={[{ translateX: x }, { scale: zoom }]}>
              <Picture picture={pic} />
              <Group transform={[{ translateX: 200 }]}>
                <Picture picture={pic} />
              </Group>
            </Group>
          );
        })}
        <Group transform={[...worldTransform]}>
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
              <StaticTree tree={tree} />
            </Group>
          ))}
        </Group>
      </Canvas>
    </View>
  );
}
