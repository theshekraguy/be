import type { ReactNode } from 'react';
import {
  Pressable as RNPressable,
  type GestureResponderEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { layout, type HapticToken } from '@boro/tokens';
import { useHaptics } from '../platform/HapticsProvider.js';

export interface PressableProps {
  readonly children: ReactNode;
  readonly onPress?: (e: GestureResponderEvent) => void;
  readonly haptic?: HapticToken;
  readonly disabled?: boolean;
  /** Required: an icon-only or decorative-looking target needs a spoken name. */
  readonly accessibilityLabel: string;
  readonly accessibilityRole?: 'button' | 'link' | 'checkbox' | 'radio' | 'tab';
  readonly accessibilityState?: { readonly selected?: boolean; readonly checked?: boolean };
  readonly style?: StyleProp<ViewStyle>;
  readonly testID?: string;
}

export function Pressable({
  children,
  onPress,
  haptic,
  disabled = false,
  accessibilityLabel,
  accessibilityRole = 'button',
  accessibilityState,
  style,
  testID,
}: PressableProps): ReactNode {
  const play = useHaptics();

  return (
    <RNPressable
      onPress={(e) => {
        if (disabled) return;
        if (haptic !== undefined) play(haptic);
        onPress?.(e);
      }}
      disabled={disabled}
      accessibilityLabel={accessibilityLabel}
      accessibilityRole={accessibilityRole}
      accessibilityState={{ disabled, ...accessibilityState }}
      // `04 §6`: 44 pt minimum touch target, expanded rather than enlarged so a
      // small visual control still meets it.
      hitSlop={layout.minTouchTarget / 4}
      style={style}
      {...(testID !== undefined ? { testID } : {})}
    >
      {children}
    </RNPressable>
  );
}
