import { useMemo, type ReactNode } from 'react';
import { ActivityIndicator, View, type GestureResponderEvent, type ViewStyle } from 'react-native';
import {
  layout,
  opacity,
  radius,
  spring,
  type HapticToken,
  type SemanticToken,
  type TypeToken,
} from '@boro/tokens';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Pressable } from '../primitives/Pressable.js';
import { Text } from '../primitives/Text.js';
import { spaceAt } from '../primitives/Box.js';
import { useTheme } from '../theme/useTheme.js';

export type ButtonVariant = 'primary' | 'secondary' | 'tinted' | 'plain' | 'danger' | 'slab';
export type ButtonSize = 'sm' | 'md' | 'lg';

export interface ButtonProps {
  readonly label: string;
  readonly onPress?: (e: GestureResponderEvent) => void;
  readonly variant?: ButtonVariant;
  readonly size?: ButtonSize;
  readonly loading?: boolean;
  readonly disabled?: boolean;
  readonly haptic?: HapticToken;
  readonly accessibilityLabel?: string;
  readonly testID?: string;
}

interface Skin {
  readonly fill: SemanticToken | null;
  readonly text: SemanticToken;
  readonly border: SemanticToken | null;
  /** The slab's bottom edge — `04 §6.5`'s 4 px lip that compresses on press. */
  readonly edge: SemanticToken | null;
}

/**
 * A record rather than a switch: adding a variant is then a compile error here
 * until it has a skin, which is how `brand/fill` keeps its paired text token.
 * `04 §7` — never white text on gold, and `brand/fill` at 2.9:1 is not text-safe,
 * so the fill and its text token are chosen together, never independently.
 */
const SKINS: Record<ButtonVariant, Skin> = {
  primary: { fill: 'brand/fill', text: 'text/on-brand', border: null, edge: null },
  secondary: { fill: null, text: 'brand/text', border: 'border/strong', edge: null },
  tinted: { fill: 'brand/tint', text: 'brand/text', border: null, edge: null },
  plain: { fill: null, text: 'brand/text', border: null, edge: null },
  danger: { fill: 'danger/fill', text: 'text/on-brand', border: null, edge: null },
  slab: { fill: 'brand/fill', text: 'text/on-brand', border: null, edge: 'brand/fill-hover' },
};

/**
 * A disabled slab is not a faded teal one: at half opacity its lip shows
 * through and it still reads as "press me" (found in the 2026-11-26 design
 * pass). It turns grey instead — sunken face, muted label, a grey lip — the way
 * an unanswered lesson's check button should look.
 */
const SLAB_DISABLED: Skin = {
  fill: 'bg/surface-sunken',
  text: 'text/tertiary',
  border: null,
  edge: 'border/strong',
};

const SIZES: Record<ButtonSize, { readonly height: number; readonly token: TypeToken }> = {
  // `04 §6`: 44 pt is the minimum touch target, so `sm` does not go below it.
  sm: { height: layout.minTouchTarget, token: 'label-m' },
  md: { height: 52, token: 'label-l' },
  lg: { height: 58, token: 'label-l' },
};

/** `04 §6.5`: the slab's bottom edge. Pressing it compresses the lip to zero. */
const SLAB_EDGE_PX = 4;

export function Button({
  label,
  onPress,
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled = false,
  haptic = 'buttonPress',
  accessibilityLabel,
  testID,
}: ButtonProps): ReactNode {
  const theme = useTheme();
  const dims = SIZES[size];
  const inert = disabled || loading;
  // A loading slab keeps its colour (it is working, not unavailable).
  const greySlab = variant === 'slab' && disabled && !loading;
  const skin = greySlab ? SLAB_DISABLED : SKINS[variant];

  const pressed = useSharedValue(0);

  // The slab drops by its own lip height, so the face meets the edge and the button
  // looks physically compressed rather than merely darker.
  // The dependency array is explicit rather than left to the Babel plugin: the
  // plugin is not in the test or Storybook pipelines, and Reanimated throws there.
  const faceStyle = useAnimatedStyle(() => {
    if (variant !== 'slab') return {};
    return {
      transform: [{ translateY: pressed.value * SLAB_EDGE_PX }],
    };
  }, [variant]);

  // Non-slab variants scale a hair instead. `transform` and `opacity` only — never
  // width or height (CLAUDE.md §5).
  const bodyStyle = useAnimatedStyle(() => {
    if (variant === 'slab') return {};
    return { transform: [{ scale: 1 - pressed.value * 0.02 }] };
  }, [variant]);

  const press = (to: number): void => {
    // Reduced motion gets the state change without the travel: the button must
    // still show it was pressed (CLAUDE.md §5).
    pressed.value = theme.reduceMotion
      ? withTiming(to, { duration: 0 })
      : withSpring(to, spring.snap);
  };

  const base = useMemo<ViewStyle>(
    () => ({
      height: dims.height,
      paddingHorizontal: spaceAt(5),
      alignItems: 'center',
      justifyContent: 'center',
      borderRadius: variant === 'slab' || variant === 'primary' ? radius.pill : radius.md,
      ...(skin.fill !== null ? { backgroundColor: theme.colors[skin.fill] } : {}),
      ...(skin.border !== null ? { borderWidth: 1, borderColor: theme.colors[skin.border] } : {}),
      opacity: inert && !greySlab ? opacity.disabled : 1,
    }),
    [dims.height, variant, skin.fill, skin.border, theme.colors, inert, greySlab],
  );

  const face = (
    <Animated.View style={[base, variant === 'slab' ? faceStyle : bodyStyle]}>
      {loading ? (
        <ActivityIndicator
          color={theme.colors[skin.text]}
          accessibilityLabel={accessibilityLabel ?? label}
        />
      ) : (
        <Text token={dims.token} color={skin.text} numberOfLines={1}>
          {label}
        </Text>
      )}
    </Animated.View>
  );

  return (
    <Pressable
      accessibilityLabel={accessibilityLabel ?? label}
      accessibilityRole="button"
      disabled={inert}
      haptic={haptic}
      {...(onPress !== undefined ? { onPress } : {})}
      {...(testID !== undefined ? { testID } : {})}
      style={{ alignSelf: 'stretch' }}
    >
      <View
        onTouchStart={() => press(1)}
        onTouchEnd={() => press(0)}
        onTouchCancel={() => press(0)}
      >
        {variant === 'slab' && skin.edge !== null ? (
          // The lip sits behind the face. Its height is the travel distance, so the
          // overall box never changes size and the row above cannot reflow on press.
          <View
            style={{
              borderRadius: radius.pill,
              backgroundColor: theme.colors[skin.edge],
              paddingBottom: SLAB_EDGE_PX,
            }}
          >
            {face}
          </View>
        ) : (
          face
        )}
      </View>
    </Pressable>
  );
}
