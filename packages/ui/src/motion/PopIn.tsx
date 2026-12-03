import { useEffect, type ReactNode } from 'react';
import type { StyleProp, ViewStyle } from 'react-native';
import Animated, {
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withSpring,
} from 'react-native-reanimated';
import { entrance, spring } from '@boro/tokens';
import { useTheme } from '../theme/useTheme.js';

export type PopInKind = 'pop' | 'rise';

export interface PopInProps {
  readonly children: ReactNode;
  /**
   * `pop` — a celebration beat: scales up from `entrance.popFromScale` with
   * `spring.pop`'s deliberate overshoot. `rise` — a calm dashboard entrance:
   * fades in while rising `entrance.riseDistance`, with `spring.flow`.
   */
  readonly kind?: PopInKind;
  /** Wait this long before arriving (a stagger). */
  readonly delayMs?: number;
  /** Land at once, e.g. after the learner tapped to skip the celebration. */
  readonly settled?: boolean;
  readonly style?: StyleProp<ViewStyle>;
  readonly testID?: string;
}

/**
 * One element arriving (`04 §5.3`). Transform and opacity only, on the UI
 * thread, interruptible. Reduced motion and lite show it at rest straight away
 * (`04 §5.1` rule 5): nothing informational is hidden behind the animation.
 */
export function PopIn({
  children,
  kind = 'pop',
  delayMs = 0,
  settled = false,
  style,
  testID,
}: PopInProps): ReactNode {
  const theme = useTheme();
  const still = theme.reduceMotion || theme.lite || settled;
  const progress = useSharedValue(still ? 1 : 0);

  useEffect(() => {
    if (still) {
      progress.value = 1;
      return;
    }
    progress.value = withDelay(delayMs, withSpring(1, kind === 'pop' ? spring.pop : spring.flow));
  }, [still, delayMs, kind, progress]);

  const fromScale = entrance.popFromScale;
  const rise = entrance.riseDistance;
  const animated = useAnimatedStyle(() => {
    if (kind === 'pop') {
      return {
        opacity: interpolate(progress.value, [0, 0.4], [0, 1], 'clamp'),
        transform: [{ scale: interpolate(progress.value, [0, 1], [fromScale, 1]) }],
      };
    }
    return {
      opacity: interpolate(progress.value, [0, 1], [0, 1], 'clamp'),
      transform: [{ translateY: interpolate(progress.value, [0, 1], [rise, 0]) }],
    };
  }, [kind, fromScale, rise]);

  return (
    <Animated.View style={[style, animated]} {...(testID !== undefined ? { testID } : {})}>
      {children}
    </Animated.View>
  );
}
