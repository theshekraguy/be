/**
 * Static forest silhouette for the share card — the learner's real trees laid
 * out exactly as the বন tab shows them (`describeScene`), with no rays,
 * bubbles or motion (`03 §7.8`, P78, P82).
 */
import { useMemo } from 'react';
import { View } from 'react-native';
import { Canvas } from '@shopify/react-native-skia';
import type { ForestResponse } from '@boro/schemas';
import { describeScene } from '../scene/layout';
import { StillTree, StillWater } from '../scene/ForestScene';

export interface StaticForestSilhouetteProps {
  readonly forest: ForestResponse;
  readonly width: number;
  readonly height: number;
}

/** Deep-zone silhouette only: lite layers, the growing tree's shaft, every tree. */
export function StaticForestSilhouette({
  forest,
  width,
  height,
}: StaticForestSilhouetteProps): React.ReactElement {
  const scene = useMemo(
    () => describeScene({ forest, width, height, lite: true }),
    [forest, width, height],
  );

  return (
    <View
      style={{ width, height }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Canvas style={{ width, height }}>
        <StillWater scene={scene} />
        {scene.trees.map((tree) => (
          <StillTree key={tree.id} tree={tree} />
        ))}
      </Canvas>
    </View>
  );
}
