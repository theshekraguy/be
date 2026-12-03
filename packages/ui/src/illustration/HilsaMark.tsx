import type { ReactNode } from 'react';
import { View, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Path } from 'react-native-svg';
import type { SemanticToken } from '@boro/tokens';
import { useTheme } from '../theme/useTheme.js';

/**
 * A full-bodied hilsa facing right, on a 40 × 24 grid — the same fish that rides
 * the lesson's progress bar (`04 §6.9`), so the brand has one fish, not several.
 */
export const HILSA_VIEWBOX = '0 0 40 24';
export const HILSA_PATH = 'M37 12C31 4.5 20 3.5 12 7.5L4 2.5l2.5 9.5L4 21.5l8-5c8 4 19 3 25-4.5z';
export const HILSA_EYE = 'M30.5 10.2a1.3 1.3 0 102.6 0 1.3 1.3 0 10-2.6 0z';
/** Width over height of the fish's grid. */
export const HILSA_ASPECT = 40 / 24;

export interface HilsaMarkProps {
  /** Width in px; the height follows the fish's own proportions. */
  readonly width: number;
  readonly color?: SemanticToken;
  /** For a background mark behind content. Decorative marks stay faint. */
  readonly opacity?: number;
  /** A few bubbles rising from its mouth: the empty-state illustration. */
  readonly bubbles?: boolean;
  readonly style?: StyleProp<ViewStyle>;
  readonly testID?: string;
}

/**
 * The hilsa as a flat mark (`04 §1.3`: flat fill, no gradient inside the
 * character). Always decorative: hidden from the screen reader, because the
 * words around it carry the meaning.
 */
export function HilsaMark({
  width,
  color = 'brand/vivid',
  opacity = 1,
  bubbles = false,
  style,
  testID,
}: HilsaMarkProps): ReactNode {
  const theme = useTheme();
  const height = width / HILSA_ASPECT;
  const fill = theme.colors[color];
  return (
    <View
      style={[{ width, height: bubbles ? height * 1.6 : height, opacity }, style]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
      {...(testID !== undefined ? { testID } : {})}
    >
      <Svg
        width={width}
        height={bubbles ? height * 1.6 : height}
        viewBox={bubbles ? '0 -14 40 38' : HILSA_VIEWBOX}
      >
        {bubbles ? (
          <>
            <Circle cx={37} cy={4} r={1.6} fill="none" stroke={fill} strokeWidth={1} />
            <Circle cx={34} cy={-3} r={2.2} fill="none" stroke={fill} strokeWidth={1} />
            <Circle cx={38} cy={-10} r={1.3} fill="none" stroke={fill} strokeWidth={1} />
          </>
        ) : null}
        <Path d={HILSA_PATH} fill={fill} />
        <Path d={HILSA_EYE} fill={theme.colors['bg/surface']} />
      </Svg>
    </View>
  );
}
