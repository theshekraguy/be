import { useEffect, useRef, type ReactNode } from 'react';
import {
  duration,
  layout,
  moment,
  opacity,
  radius,
  spring,
  type SemanticToken,
} from '@boro/tokens';
import type { BnKey } from '@boro/i18n';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useLocale } from '../i18n/LocaleProvider.js';
import { spaceAt } from '../primitives/Box.js';
import { Icon, type IconName } from '../primitives/Icon.js';
import { Pressable } from '../primitives/Pressable.js';
import { HStack } from '../primitives/Stack.js';
import { Text } from '../primitives/Text.js';
import { useHaptics } from '../platform/HapticsProvider.js';
import { useTheme } from '../theme/useTheme.js';

export type OptionChipState = 'default' | 'selected' | 'correct' | 'wrong' | 'disabled';

export interface OptionChipProps {
  readonly id: string;
  /** The option's own text — content, not an i18n key. */
  readonly label: string;
  readonly state?: OptionChipState;
  /**
   * Locks the press without changing the visual state. A graded blank still
   * shows which chip was chosen; it just cannot be changed.
   */
  readonly disabled?: boolean;
  readonly onPress?: (id: string) => void;
  readonly testID?: string;
}

interface Skin {
  readonly fill: SemanticToken;
  readonly text: SemanticToken;
  readonly border: SemanticToken;
  readonly icon: IconName | null;
}

/**
 * A record rather than a switch: a new state does not compile until it has a
 * skin, so correct cannot silently fall through to the default fill.
 */
const SKINS: Record<OptionChipState, Skin> = {
  default: { fill: 'bg/surface', text: 'text/primary', border: 'border/strong', icon: null },
  selected: { fill: 'brand/tint', text: 'brand/text', border: 'brand/text', icon: null },
  correct: { fill: 'success/tint', text: 'success/text', border: 'success/text', icon: 'check' },
  wrong: { fill: 'danger/tint', text: 'danger/text', border: 'danger/text', icon: 'close' },
  disabled: {
    fill: 'bg/surface-sunken',
    text: 'text/secondary',
    border: 'border/hairline',
    icon: null,
  },
};

/** `04 §5.3`: the chip scales 1.0 → 1.04 → 1.0. A scale, not a layout size. */
const CORRECT_PEAK_SCALE = 1.04;

interface Announcement {
  readonly accessibilityState: {
    readonly selected?: boolean;
    readonly checked?: boolean;
    readonly disabled?: boolean;
  };
  readonly nameKey: BnKey | null;
}

/**
 * Colour is never the only channel. `selected` / `checked` are what the screen
 * reader gets; the name suffix is the word, because "checked" alone cannot say
 * whether the chip was merely chosen or marked correct.
 */
function announcement(state: OptionChipState): Announcement {
  switch (state) {
    case 'selected':
      return { accessibilityState: { selected: true }, nameKey: 'lesson.selected' };
    case 'correct':
      return {
        accessibilityState: { checked: true, disabled: true },
        nameKey: 'lesson.correct',
      };
    case 'wrong':
      return { accessibilityState: { checked: false, disabled: true }, nameKey: 'lesson.wrong' };
    case 'disabled':
      return { accessibilityState: { disabled: true }, nameKey: null };
    case 'default':
      return { accessibilityState: {}, nameKey: null };
  }
}

export function OptionChip({
  id,
  label,
  state = 'default',
  disabled = false,
  onPress,
  testID,
}: OptionChipProps): ReactNode {
  const theme = useTheme();
  const { t } = useLocale();
  const play = useHaptics();
  const skin = SKINS[state];
  const announced = announcement(state);
  const inert = disabled || state === 'disabled' || state === 'correct' || state === 'wrong';

  const scale = useSharedValue(1);
  const shift = useSharedValue(0);
  const iconOpacity = useSharedValue(skin.icon !== null ? 1 : 0);
  const prev = useRef(state);

  useEffect(() => {
    const from = prev.current;
    prev.current = state;
    // Mounting already-correct (a story, a restored answer) must not buzz and
    // must not replay the pop. The transition is the event.
    if (from === state) return;

    // Only the learner's own pick sounds: it was `selected` when the answer was
    // checked. A wrong pick also reveals the right option (`default` → `correct`),
    // and that must not play "correct" over the "wrong" (founder, 2026-12-03).
    if (from === 'selected' && state === 'correct') play('correct');
    else if (from === 'selected' && state === 'wrong') play('wrong');

    const instant = { duration: 0 };
    if (state === 'correct' && !theme.reduceMotion) {
      scale.value = withSequence(
        withSpring(CORRECT_PEAK_SCALE, spring.snap),
        withSpring(1, spring.snap),
      );
    } else {
      scale.value = withTiming(1, instant);
    }

    // A single settle, never a shake. A shake reads as scolding (`04 §5.3`).
    if (state === 'wrong' && !theme.reduceMotion) {
      shift.value = withSequence(
        withTiming(moment.wrongSettlePx, { duration: duration.fast }),
        withTiming(0, { duration: duration.fast }),
      );
    } else {
      shift.value = withTiming(0, instant);
    }

    const show = state === 'correct' || state === 'wrong';
    iconOpacity.value = withTiming(show ? 1 : 0, {
      duration: theme.reduceMotion ? 0 : moment.checkIconDrawMs,
    });
  }, [state, play, theme.reduceMotion, scale, shift, iconOpacity]);

  const faceStyle = useAnimatedStyle(() => {
    return { transform: [{ translateX: shift.value }, { scale: scale.value }] };
  }, [shift, scale]);

  const iconStyle = useAnimatedStyle(() => {
    return { opacity: iconOpacity.value };
  }, [iconOpacity]);

  const name = announced.nameKey === null ? label : `${label}, ${t(announced.nameKey)}`;

  return (
    <Pressable
      accessibilityLabel={name}
      accessibilityRole="radio"
      accessibilityState={announced.accessibilityState}
      disabled={inert}
      haptic="buttonPress"
      {...(onPress !== undefined && !inert ? { onPress: () => onPress(id) } : {})}
      {...(testID !== undefined ? { testID } : {})}
      style={{ alignSelf: 'stretch' }}
    >
      <Animated.View
        style={[
          {
            minHeight: layout.minTouchTarget,
            paddingHorizontal: spaceAt(4),
            paddingVertical: spaceAt(2),
            borderRadius: radius.pill,
            borderWidth: 1,
            borderColor: theme.colors[skin.border],
            backgroundColor: theme.colors[skin.fill],
            alignItems: 'center',
            justifyContent: 'center',
            opacity: state === 'disabled' ? opacity.disabled : 1,
          },
          faceStyle,
        ]}
      >
        <HStack gap={2} align="center" justify="center">
          <Text token="body-l" color={skin.text}>
            {label}
          </Text>
          {skin.icon !== null ? (
            <Animated.View style={iconStyle}>
              <Icon name={skin.icon} size="sm" color={skin.text} />
            </Animated.View>
          ) : null}
        </HStack>
      </Animated.View>
    </Pressable>
  );
}
