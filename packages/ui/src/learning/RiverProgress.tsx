import { useEffect, useRef, useState, type ReactNode } from 'react';
import { View, type LayoutChangeEvent } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { duration, opacity, radius, spring } from '@boro/tokens';
import { useLocale } from '../i18n/LocaleProvider.js';
import { spaceAt } from '../primitives/Box.js';
import { Text } from '../primitives/Text.js';
import { useTheme } from '../theme/useTheme.js';

/**
 * Consecutive first-try correct answers that turn the current mustard (`04 §6.9`).
 * Display only — the run awards nothing, and a miss simply ends it (I4).
 */
export const RIVER_RUN_THRESHOLD = 3;

/** Track height: thick enough to read as a river, not a hairline. */
const TRACK_HEIGHT = spaceAt(4) - spaceAt(1);
/** The fish rides on the water: wider than the track is tall, and clearly visible. */
const FISH_SIZE = spaceAt(8);
/**
 * How far the run label rises as it appears. A number, not a `spaceAt` call, because
 * the label style is a worklet on the UI thread and cannot call a plain JS function
 * (Expo Go crashed on the founder's phone, 2026-11-26).
 */
const LABEL_RISE = spaceAt(3);
/**
 * A full-bodied hilsa facing forward (right), drawn on a 40 × 24 grid. Its own
 * shape rather than the slender rank silhouette, which is a 4 px sliver at this
 * size. White with a dark outline so it reads on the empty track and on the fill.
 */
const FISH_VIEWBOX = '0 0 40 24';
const FISH_PATH = 'M37 12C31 4.5 20 3.5 12 7.5L4 2.5l2.5 9.5L4 21.5l8-5c8 4 19 3 25-4.5z';
const FISH_EYE = 'M30.5 10.2a1.3 1.3 0 102.6 0 1.3 1.3 0 10-2.6 0z';
/** The share of the fish that sits behind the fill's leading edge. */
const FISH_LEAD = 0.75;
/** Tail flick on each advance, in degrees. */
const FLICK_DEG = 6;

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}

export interface RiverProgressProps {
  /** 0–1 share of the lesson done. */
  readonly progress: number;
  /** Consecutive first-try correct answers in this session (0 when none). */
  readonly run?: number;
  readonly testID?: string;
}

/**
 * "স্রোত" — the lesson progress bar (`04 §6.9`). A thick pill whose fill carries a
 * sheen band, with a small hilsa riding the leading edge. On a run of
 * `RIVER_RUN_THRESHOLD` first-try answers the fill turns `reward/fill` and a short
 * "৩ টানা!" label floats up for ≤ `duration.celebrate`. Transform and opacity
 * only; reduced motion and lite jump straight to the new state.
 */
export function RiverProgress({ progress, run = 0, testID }: RiverProgressProps): ReactNode {
  const theme = useTheme();
  const { t } = useLocale();
  const still = theme.reduceMotion || theme.lite;
  const value = clamp01(progress);
  const [width, setWidth] = useState(0);

  const fill = useSharedValue(value);
  const tilt = useSharedValue(0);
  const lastValue = useRef(value);

  useEffect(() => {
    if (still) {
      fill.value = value;
    } else {
      fill.value = withSpring(value, spring.flow);
      if (value > lastValue.current) {
        tilt.value = withSequence(withSpring(-FLICK_DEG, spring.pop), withSpring(0, spring.pop));
      }
    }
    lastValue.current = value;
  }, [value, still, fill, tilt]);

  const running = run >= RIVER_RUN_THRESHOLD;
  const [shownRun, setShownRun] = useState<number | null>(null);
  const label = useSharedValue(0);

  useEffect(() => {
    if (!running) {
      setShownRun(null);
      return undefined;
    }
    setShownRun(run);
    label.value = still ? 1 : withSpring(1, spring.pop);
    const timer = setTimeout(() => {
      label.value = still ? 0 : withTiming(0, { duration: duration.fast });
      setShownRun(null);
    }, duration.celebrate);
    return () => clearTimeout(timer);
  }, [run, running, still, label]);

  const fillStyle = useAnimatedStyle(() => {
    return { transform: [{ scaleX: fill.value }] };
  }, [fill]);

  const fishStyle = useAnimatedStyle(() => {
    const x = Math.max(0, fill.value * width - FISH_SIZE * FISH_LEAD);
    return { transform: [{ translateX: x }, { rotate: `${tilt.value}deg` }] };
  }, [fill, tilt, width]);

  const labelStyle = useAnimatedStyle(() => {
    const x = Math.max(0, fill.value * width - FISH_SIZE);
    return {
      opacity: label.value,
      transform: [{ translateX: x }, { translateY: (1 - label.value) * LABEL_RISE }],
    };
  }, [label, fill, width]);

  const onLayout = (e: LayoutChangeEvent): void => {
    setWidth(e.nativeEvent.layout.width);
  };

  const percent = Math.round(value * 100);
  const fillColor = running ? theme.colors['reward/fill'] : theme.colors['brand/fill'];

  return (
    <View
      onLayout={onLayout}
      accessibilityRole="progressbar"
      accessibilityLabel={t('lesson.progress')}
      accessibilityValue={{ min: 0, max: 100, now: percent }}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      {...(testID !== undefined ? { testID } : {})}
      style={{ height: FISH_SIZE, justifyContent: 'center' }}
    >
      <View
        style={{
          height: TRACK_HEIGHT,
          borderRadius: radius.pill,
          backgroundColor: theme.colors['bg/surface-sunken'],
          overflow: 'hidden',
        }}
      >
        <Animated.View
          testID={testID !== undefined ? `${testID}-fill` : undefined}
          style={[
            {
              height: '100%',
              width: '100%',
              borderRadius: radius.pill,
              backgroundColor: fillColor,
              transformOrigin: 'left center',
            },
            fillStyle,
          ]}
        >
          {/* The water's sheen: a light band along the top third of the fill. */}
          <View
            style={{
              position: 'absolute',
              top: spaceAt(1),
              left: spaceAt(3),
              right: spaceAt(3),
              height: TRACK_HEIGHT / 3,
              borderRadius: radius.pill,
              backgroundColor: theme.colors['bg/surface'],
              opacity: theme.name === 'dark' ? opacity.sheenDark : opacity.sheenLight,
            }}
          />
        </Animated.View>
      </View>
      <Animated.View
        pointerEvents="none"
        style={[{ position: 'absolute', left: 0, width: FISH_SIZE, height: FISH_SIZE }, fishStyle]}
      >
        <Svg width={FISH_SIZE} height={FISH_SIZE} viewBox={FISH_VIEWBOX}>
          <Path
            d={FISH_PATH}
            fill={theme.colors['bg/surface']}
            stroke={running ? theme.colors['reward/text'] : theme.colors['brand/text']}
            strokeWidth={2}
            strokeLinejoin="round"
          />
          <Path
            d={FISH_EYE}
            fill={running ? theme.colors['reward/text'] : theme.colors['brand/text']}
          />
        </Svg>
      </Animated.View>
      {shownRun !== null ? (
        <Animated.View
          pointerEvents="none"
          accessibilityLiveRegion="polite"
          style={[{ position: 'absolute', left: 0, bottom: FISH_SIZE }, labelStyle]}
        >
          <Text
            token="label-m"
            color="reward/text"
            testID={testID !== undefined ? `${testID}-run` : undefined}
          >
            {t('lesson.run', { count: shownRun })}
          </Text>
        </Animated.View>
      ) : null}
    </View>
  );
}
