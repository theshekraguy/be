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
  readonly accessibilityState?: {
    readonly selected?: boolean;
    readonly checked?: boolean | 'mixed';
    readonly busy?: boolean;
  };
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
  // One object, two channels. Native screen readers read `accessibilityState`.
  // `react-native-web` does not unpack that object (it only maps the `aria-*`
  // aliases), so without the aliases a selected chip is silent in Storybook,
  // in jsdom, and on web — colour would be the only channel left.
  const announced = { disabled, ...accessibilityState };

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
      accessibilityState={announced}
      {...(announced.selected !== undefined ? { 'aria-selected': announced.selected } : {})}
      {...(announced.checked !== undefined ? { 'aria-checked': announced.checked } : {})}
      {...(announced.busy !== undefined ? { 'aria-busy': announced.busy } : {})}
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
