/**
 * A tree in a small window of deep water — the বন glance on home (P85). The
 * real drawing (`treeArt.ts`), fitted by its own drawn height so a seedling is
 * as present as an Ancient tree, with vigour as colour only (I4). Static: the
 * Dashboard zone does not loop (`04 §2` rule 7).
 */
import { useMemo } from 'react';
import { View } from 'react-native';
import {
  Canvas,
  Circle,
  ColorMatrix,
  Group,
  LinearGradient,
  Paint,
  Picture,
  RadialGradient,
  Rect,
  vec,
} from '@shopify/react-native-skia';
import type { TreeSpecies } from '@boro/schemas';
import { FOREST_SCENE, opacity, palette, radius } from '@boro/tokens';
import { vigourSaturation } from './layout';
import { saturationMatrix, treePicture } from './sprites';
import { TREE_GROUND, treeHeight } from './treeArt';

/** How much of the window's height the tree takes. */
const TREE_FILL = 0.78;

export interface TreeThumbProps {
  readonly species: TreeSpecies;
  readonly stage: number;
  readonly vigour?: number;
  /** Side length in px. */
  readonly size: number;
  readonly testID?: string;
}

export function TreeThumb({
  species,
  stage,
  vigour = 100,
  size,
  testID,
}: TreeThumbProps): React.ReactElement {
  const picture = useMemo(() => treePicture(species, stage), [species, stage]);
  const matrix = useMemo(() => saturationMatrix(vigourSaturation(vigour)), [vigour]);
  const k = (size * TREE_FILL) / treeHeight(species, stage);
  const bed = size * 0.9;
  return (
    <View
      style={{ width: size, height: size, borderRadius: radius.md, overflow: 'hidden' }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      {...(testID !== undefined ? { testID } : {})}
    >
      <Canvas style={{ width: size, height: size }}>
        <Rect x={0} y={0} width={size} height={size}>
          <LinearGradient
            start={vec(0, 0)}
            end={vec(0, size)}
            colors={[palette.meghna[600], palette.meghna[900]]}
          />
        </Rect>
        <Circle cx={size / 2} cy={size * 0.45} r={size / 2} opacity={opacity.celebrationShaft}>
          <RadialGradient
            c={vec(size / 2, size * 0.45)}
            r={size / 2}
            colors={[palette.kelp[300], 'transparent']}
          />
        </Circle>
        <Group
          transform={[
            { translateX: size / 2 - (FOREST_SCENE.treeBaseSize * k) / 2 },
            { translateY: bed - TREE_GROUND * k },
            { scale: k },
          ]}
          layer={
            <Paint>
              <ColorMatrix matrix={matrix} />
            </Paint>
          }
        >
          <Picture picture={picture} />
        </Group>
      </Canvas>
    </View>
  );
}
