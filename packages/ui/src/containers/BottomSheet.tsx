import { useEffect, useRef, type ReactNode } from 'react';
import {
  Modal,
  ScrollView,
  View,
  useWindowDimensions,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { breakpoints, duration, layout, opacity, radius, spring } from '@boro/tokens';
import { Pressable } from '../primitives/Pressable.js';
import { spaceAt } from '../primitives/Box.js';
import { useTheme } from '../theme/useTheme.js';
import { useSound } from '../platform/SoundProvider.js';

/**
 * Sheet ceiling — the design system lists native detents at 0.9; the brief caps
 * the in-app sheet at ~85% so the feedback card stays visible behind the scrim.
 */
const SHEET_MAX_FRACTION = 0.85;

export interface BottomSheetProps {
  readonly visible: boolean;
  readonly onClose: () => void;
  readonly children: ReactNode;
  /** Already localised. Names the scrim and the sheet for the screen reader. */
  readonly accessibilityLabel: string;
  readonly testID?: string;
}

/**
 * In-app bottom sheet (`04` Sheets · brief T-029b).
 *
 * RN `Modal` (transparent) + a Reanimated slide-up with `spring.sheet`. A scrim
 * tap and Android back (`onRequestClose`) both close it. Top radii are `xl`.
 * Reduced motion fades; `lite` snaps open with no travel. No new dependency.
 * Opening and closing play the paper swish (`25 §5` #12) through `useSound`.
 */
export function BottomSheet({
  visible,
  onClose,
  children,
  accessibilityLabel,
  testID,
}: BottomSheetProps): ReactNode {
  const theme = useTheme();
  const { height: windowHeight } = useWindowDimensions();
  // jsdom / first paint can report 0; fall back to the tablet breakpoint width
  // used as a stand-in height so the sheet is not clipped to nothing.
  const maxHeight = Math.round(
    (windowHeight > 0 ? windowHeight : breakpoints.lg) * SHEET_MAX_FRACTION,
  );
  const travel = useSharedValue(maxHeight);
  const fade = useSharedValue(0);

  const quiet = theme.reduceMotion || theme.lite;

  // A change of `visible`, not the first render: a screen that mounts with its
  // sheet closed is silent, and so is one that mounts with it already open.
  const sound = useSound();
  const shown = useRef(visible);
  useEffect(() => {
    if (shown.current === visible) return;
    shown.current = visible;
    sound(visible ? 'sheetOpen' : 'sheetClose');
  }, [visible, sound]);

  useEffect(() => {
    if (!visible) {
      travel.value = maxHeight;
      fade.value = 0;
      return;
    }
    if (quiet) {
      travel.value = 0;
      // lite → instant; reduced-motion alone → a short fade (brief: fade or instant).
      fade.value = theme.lite ? 1 : withTiming(1, { duration: duration.fast });
      return;
    }
    travel.value = maxHeight;
    fade.value = 1;
    travel.value = withSpring(0, spring.sheet);
  }, [visible, quiet, theme.lite, theme.reduceMotion, maxHeight, travel, fade]);

  const panelStyle = useAnimatedStyle(() => {
    if (quiet) {
      return { opacity: fade.value, transform: [{ translateY: 0 }] };
    }
    return { opacity: 1, transform: [{ translateY: travel.value }] };
  }, [quiet]);

  const scrimStyle = useAnimatedStyle(() => ({ opacity: fade.value * opacity.scrim }), []);

  const sheetChrome: StyleProp<ViewStyle> = {
    maxHeight,
    backgroundColor: theme.colors['bg/surface'],
    borderTopLeftRadius: radius.xl,
    borderTopRightRadius: radius.xl,
    paddingHorizontal: layout.gutterMobile,
    paddingTop: spaceAt(5),
    paddingBottom: spaceAt(7),
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={onClose}
      {...(testID !== undefined ? { testID } : {})}
    >
      <View style={{ flex: 1, justifyContent: 'flex-end' }}>
        <Animated.View
          style={[
            {
              position: 'absolute',
              top: 0,
              right: 0,
              bottom: 0,
              left: 0,
              backgroundColor: theme.colors['bg/immersive'],
            },
            scrimStyle,
          ]}
        >
          <Pressable
            accessibilityLabel={accessibilityLabel}
            accessibilityRole="button"
            onPress={onClose}
            style={{ flex: 1 }}
            testID={testID !== undefined ? `${testID}-scrim` : 'bottom-sheet-scrim'}
          >
            <View style={{ flex: 1 }} />
          </Pressable>
        </Animated.View>

        <Animated.View
          accessibilityLabel={accessibilityLabel}
          style={[sheetChrome, panelStyle]}
          testID={testID !== undefined ? `${testID}-panel` : 'bottom-sheet-panel'}
        >
          <ScrollView
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
            bounces={false}
          >
            {children}
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}
