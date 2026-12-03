import { useEffect, useState, type ReactNode } from 'react';
import { View, type StyleProp, type TextStyle } from 'react-native';
import { moment, type SemanticToken, type TypeToken } from '@boro/tokens';
import { Text } from '../primitives/Text.js';
import { useTheme } from '../theme/useTheme.js';

/**
 * `04 §5.2` `easing.decelerate` is cubic-bezier(0.16, 1, 0.3, 1): fast, then a
 * long soft landing. A quintic ease-out tracks it within a frame at 420 ms, and
 * is cheap enough to run on the JS thread for one number.
 */
export function decelerate(t: number): number {
  if (!Number.isFinite(t) || t <= 0) return 0;
  if (t >= 1) return 1;
  return 1 - (1 - t) ** 5;
}

/** The value shown `elapsed` ms into a count from `from` to `to`. Whole numbers only. */
export function countAt(from: number, to: number, elapsed: number, durationMs: number): number {
  if (durationMs <= 0) return Math.round(to);
  return Math.round(from + (to - from) * decelerate(elapsed / durationMs));
}

export interface CountUpTiming {
  readonly value: number;
  /** Where the count starts. Default 0. */
  readonly from?: number;
  readonly durationMs?: number;
  readonly delayMs?: number;
  /** Jump to the final value, e.g. after a skip tap. */
  readonly settled?: boolean;
}

/**
 * The number to show right now while counting to `value`. Reduced motion and
 * lite return `value` at once. Also drives anything that moves with the count,
 * such as a goal ring's sweep.
 */
export function useCountUp({
  value,
  from = 0,
  durationMs = moment.xpCountUpMs,
  delayMs = 0,
  settled = false,
}: CountUpTiming): number {
  const theme = useTheme();
  const still = theme.reduceMotion || theme.lite || settled;
  const [shown, setShown] = useState(still ? value : from);

  useEffect(() => {
    if (still) {
      setShown(value);
      return undefined;
    }
    let frame = 0;
    let start: number | null = null;
    // A frame already queued when the effect is cleaned up can still fire (CI has
    // seen one land after jsdom's teardown). It must not touch state after unmount.
    let cancelled = false;
    const tick = (now: number): void => {
      if (cancelled) return;
      if (start === null) start = now;
      const elapsed = now - start - delayMs;
      setShown(elapsed <= 0 ? from : countAt(from, value, elapsed, durationMs));
      if (elapsed < durationMs) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
    };
  }, [still, value, from, durationMs, delayMs]);

  return shown;
}

export interface CountUpProps extends CountUpTiming {
  /** Already localised: numerals follow the learner's setting (P48). */
  readonly format: (n: number) => string;
  readonly token: TypeToken;
  readonly color?: SemanticToken;
  readonly align?: 'left' | 'center' | 'right';
  /** Announced once, as the final value — never the running count. */
  readonly accessibilityLabel: string;
  readonly style?: StyleProp<TextStyle>;
  readonly testID?: string;
}

/**
 * A number that counts up to its value (`04 §5.3` "XP award": 420 ms,
 * decelerating, tabular digits). The text type tokens for numbers are tabular,
 * so the digits do not jitter. Reduced motion and lite show the final value.
 */
export function CountUp({
  value,
  from = 0,
  durationMs = moment.xpCountUpMs,
  delayMs = 0,
  format,
  token,
  color,
  align,
  settled = false,
  accessibilityLabel,
  style,
  testID,
}: CountUpProps): ReactNode {
  const shown = useCountUp({ value, from, durationMs, delayMs, settled });

  // One accessible node with the final value as its name, so a screen reader
  // never reads the digits mid-count.
  return (
    <View
      accessible
      accessibilityRole="text"
      accessibilityLabel={accessibilityLabel}
      {...(testID !== undefined ? { testID } : {})}
    >
      <Text
        token={token}
        {...(color !== undefined ? { color } : {})}
        {...(align !== undefined ? { align } : {})}
        style={[{ fontVariant: ['tabular-nums'] }, style]}
      >
        {format(shown)}
      </Text>
    </View>
  );
}
