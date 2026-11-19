import type { ReactNode } from 'react';
import { View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import { space } from '@boro/tokens';
import { useTheme } from '../theme/useTheme.js';

/**
 * Diameters from the space scale. A raw pixel size would be a magic number (R5),
 * and these three are the only sizes a goal ring is allowed to be.
 */
export const GOAL_RING_SIZES = {
  sm: space[11],
  md: space[12],
  lg: space[13],
} as const;

export type GoalRingSize = keyof typeof GOAL_RING_SIZES;

/** Thick enough to read at `sm` on the floor device. `space[3]` is 8. */
const STROKE = space[3];

/**
 * SVG strokes start at 3 o'clock. This quarter-turn puts empty at 12 o'clock,
 * which is how a goal ring is read. Geometry, not a product duration.
 */
const ARC_START_DEG = -90;

/** The spoken scale. Same 0–100 a progress bar already uses (`ExerciseShell`). */
const PERCENT = 100;

/**
 * 0..1. At or past the target the ring is full. A non-positive or non-finite
 * target cannot be filled, and a negative value is an empty ring.
 */
export function goalRingFraction(value: number, target: number): number {
  if (!Number.isFinite(value) || !Number.isFinite(target) || target <= 0 || value <= 0) return 0;
  if (value >= target) return 1;
  return value / target;
}

export interface GoalRingProps {
  readonly value: number;
  readonly target: number;
  readonly size: GoalRingSize;
  /**
   * Already localised, including the count. The ring draws no digits: Bangla
   * numerals belong to the screen (`src/copy.ts`, P48), and gold is not a
   * surface text can sit on (`04 §3.4` — white on gold fails, so there is no
   * glyph here to get that wrong).
   */
  readonly accessibilityLabel: string;
  readonly testID?: string;
}

/**
 * The daily-goal ring (`03 GM-5`). Static: the gold sweep is a later animation.
 *
 * The arc is `reward/fill`. It is a stroke, not a plate, so nothing is typed on
 * it. A future glyph that does sit on that gold uses `text/on-gold` — dark, never
 * `text/on-brand`.
 */
export function GoalRing({
  value,
  target,
  size,
  accessibilityLabel,
  testID,
}: GoalRingProps): ReactNode {
  const theme = useTheme();
  const diameter = GOAL_RING_SIZES[size];
  const center = diameter / 2;
  const radius = (diameter - STROKE) / 2;
  const fraction = goalRingFraction(value, target);
  const circumference = 2 * Math.PI * radius;
  const percent = Math.round(fraction * PERCENT);

  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min: 0, max: PERCENT, now: percent }}
      // react-native-web does not unpack `accessibilityValue`. The aliases are
      // what jsdom and Storybook actually expose.
      aria-valuemin={0}
      aria-valuemax={PERCENT}
      aria-valuenow={percent}
      style={{ width: diameter, height: diameter }}
      {...(testID !== undefined ? { testID } : {})}
    >
      <Svg
        width={diameter}
        height={diameter}
        viewBox={`0 0 ${diameter} ${diameter}`}
        accessibilityElementsHidden
        importantForAccessibility="no-hide-descendants"
      >
        <Circle
          cx={center}
          cy={center}
          r={radius}
          stroke={theme.colors['bg/surface-sunken']}
          strokeWidth={STROKE}
          fill="none"
        />
        {fraction > 0 ? (
          <Circle
            cx={center}
            cy={center}
            r={radius}
            stroke={theme.colors['reward/fill']}
            strokeWidth={STROKE}
            fill="none"
            strokeDasharray={circumference}
            strokeDashoffset={circumference * (1 - fraction)}
            strokeLinecap="round"
            rotation={ARC_START_DEG}
            originX={center}
            originY={center}
            testID="goal-ring-arc"
          />
        ) : null}
      </Svg>
    </View>
  );
}
