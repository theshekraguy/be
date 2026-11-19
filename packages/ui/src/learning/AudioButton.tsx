import { useEffect, useRef, useState, type ReactNode } from 'react';
import { View } from 'react-native';
import { duration, layout, opacity, radius } from '@boro/tokens';
import type { BnKey } from '@boro/i18n';
import Animated, {
  cancelAnimation,
  type SharedValue,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import { useLocale } from '../i18n/LocaleProvider.js';
import { spaceAt } from '../primitives/Box.js';
import { Icon } from '../primitives/Icon.js';
import { Pressable } from '../primitives/Pressable.js';
import { HStack } from '../primitives/Stack.js';
import { Text } from '../primitives/Text.js';
import { useTheme } from '../theme/useTheme.js';
import { useAudio } from '../platform/AudioProvider.js';

export type AudioPhase = 'idle' | 'playing' | 'error';

export interface AudioButtonProps {
  readonly uri: string;
  /**
   * Used instead of `uri` when the theme is `lite`. `MediaRef.lowQualityUrl` is
   * the data-saver variant.
   * `24 §5` P53, delegated default: the theme has no separate data-saver flag, so only `lite`
   * selects this uri.
   */
  readonly lowQualityUri?: string;
  /**
   * Pin the visible phase. Omit it and the button follows the injected player.
   * Stories pin it so playing and error are on screen without a gesture.
   */
  readonly phase?: AudioPhase;
  /**
   * Refuses a new play. A clip that is already playing can still be stopped:
   * the replay cap locks the next play, not the one in flight (P53).
   */
  readonly disabled?: boolean;
  /** Called when a play starts. Not called for a stop, and not when disabled. */
  readonly onPlay?: () => void;
  readonly testID?: string;
}

/** Relative amplitudes, not pixels. Idle shows the shape; playing moves it. */
const WAVEFORM_REST = [0.4, 0.75, 1, 0.7, 0.45] as const;
/** How far the playing pulse dips. A scale, not a layout size. */
const PULSE_LOW = 0.55;

function WaveBar({
  rest,
  motion,
  color,
}: {
  readonly rest: number;
  readonly motion: SharedValue<number>;
  readonly color: string;
}): ReactNode {
  const barStyle = useAnimatedStyle(() => {
    return { transform: [{ scaleY: rest * motion.value }] };
  }, [motion, rest]);

  return (
    <Animated.View
      style={[
        {
          width: spaceAt(1),
          height: spaceAt(5),
          borderRadius: radius.pill,
          backgroundColor: color,
          transformOrigin: 'center bottom',
        },
        barStyle,
      ]}
    />
  );
}

const PHASE_KEY: Record<AudioPhase, BnKey> = {
  idle: 'lesson.playAudio',
  playing: 'lesson.audioPlaying',
  error: 'lesson.audioError',
};

/**
 * Play / playing / error. The player is `AudioProvider` — this file imports no
 * audio library. A press while playing calls `stop`. A rejected `play` is the
 * error state, and pressing it tries again.
 */
export function AudioButton({
  uri,
  lowQualityUri,
  phase: pinned,
  disabled = false,
  onPlay,
  testID,
}: AudioButtonProps): ReactNode {
  const audio = useAudio();
  const theme = useTheme();
  const { t } = useLocale();
  const [live, setLive] = useState<AudioPhase>('idle');
  const phase = pinned ?? live;
  const ticket = useRef(0);
  const mounted = useRef(true);
  const stopRef = useRef(audio.stop);
  stopRef.current = audio.stop;
  const motion = useSharedValue(1);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      // Leaving the exercise must not leave the clip running.
      stopRef.current();
    };
  }, []);

  useEffect(() => {
    const animate = phase === 'playing' && !theme.reduceMotion && !theme.lite;
    if (!animate) {
      motion.value = withTiming(1, { duration: theme.reduceMotion ? 0 : duration.fast });
      return;
    }
    motion.value = withRepeat(
      withSequence(
        withTiming(PULSE_LOW, { duration: duration.base }),
        withTiming(1, { duration: duration.base }),
      ),
      -1,
      false,
    );
    return () => {
      cancelAnimation(motion);
    };
  }, [phase, theme.reduceMotion, theme.lite, motion]);

  const source =
    theme.lite && lowQualityUri !== undefined && lowQualityUri.length > 0 ? lowQualityUri : uri;

  const commit = (next: AudioPhase): void => {
    if (pinned === undefined) setLive(next);
  };

  const onPress = (): void => {
    if (phase === 'playing') {
      ticket.current += 1;
      audio.stop();
      commit('idle');
      return;
    }
    if (disabled) return;
    const mine = ticket.current + 1;
    ticket.current = mine;
    commit('playing');
    onPlay?.();
    void run(mine);
  };

  // Locked only while idle. A playing button stays pressable so the learner can
  // stop the clip that used the last replay.
  const locked = disabled && phase !== 'playing';

  async function run(mine: number): Promise<void> {
    try {
      await audio.play(source);
      if (mounted.current && ticket.current === mine) commit('idle');
    } catch {
      if (mounted.current && ticket.current === mine) commit('error');
    }
  }

  // `24 §5` P53, delegated default: while playing, the visible text is the state. The accessible
  // name also says how to stop, and a press calls stop.
  const label =
    phase === 'playing'
      ? `${t('lesson.audioPlaying')}, ${t('lesson.stopAudio')}`
      : t(PHASE_KEY[phase]);
  const visible = t(PHASE_KEY[phase]);
  const border =
    phase === 'error' ? 'danger/text' : phase === 'playing' ? 'brand/text' : 'border/strong';
  const fill =
    phase === 'error' ? 'danger/tint' : phase === 'playing' ? 'brand/tint' : 'bg/surface';
  const text =
    phase === 'error' ? 'danger/text' : phase === 'playing' ? 'brand/text' : 'text/primary';

  return (
    <Pressable
      accessibilityLabel={label}
      accessibilityState={phase === 'playing' ? { busy: true } : {}}
      disabled={locked}
      haptic="buttonPress"
      onPress={onPress}
      {...(testID !== undefined ? { testID } : {})}
      style={{ alignSelf: 'flex-start' }}
    >
      <HStack
        gap={2}
        align="center"
        style={{
          minHeight: layout.minTouchTarget,
          paddingHorizontal: spaceAt(4),
          borderRadius: radius.pill,
          borderWidth: 1,
          borderColor: theme.colors[border],
          backgroundColor: theme.colors[fill],
          opacity: locked ? opacity.disabled : 1,
        }}
      >
        <Icon name={phase === 'error' ? 'close' : 'speaker'} size="sm" color={text} />
        {/* Decorative. The label carries play / playing / error. */}
        <View aria-hidden style={{ flexDirection: 'row', alignItems: 'flex-end', gap: spaceAt(1) }}>
          {WAVEFORM_REST.map((rest, index) => (
            <WaveBar key={index} rest={rest} motion={motion} color={theme.colors[text]} />
          ))}
        </View>
        <Text token="label-l" color={text}>
          {visible}
        </Text>
      </HStack>
    </Pressable>
  );
}
