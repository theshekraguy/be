import { useEffect, type ReactNode } from 'react';
import { View } from 'react-native';
import { duration, radius } from '@boro/tokens';
import Animated, { useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';
import { Button } from '../controls/Button.js';
import { useLocale } from '../i18n/LocaleProvider.js';
import { spaceAt } from '../primitives/Box.js';
import { Stack } from '../primitives/Stack.js';
import { Text } from '../primitives/Text.js';
import { useTheme } from '../theme/useTheme.js';
import { HeartRow } from './HeartRow.js';

/**
 * Progress is a fraction. Anything outside 0–1 (or not a number) would scale the
 * bar the wrong way or off the track, so it is clamped before it is drawn.
 */
function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value < 0) return 0;
  if (value > 1) return 1;
  return value;
}

function ProgressBar({ progress }: { readonly progress: number }): ReactNode {
  const theme = useTheme();
  const { t } = useLocale();
  const clamped = clamp01(progress);
  const scale = useSharedValue(clamped);

  useEffect(() => {
    const next = clamp01(progress);
    // System-initiated, so a duration, not a spring (`04 §5.1`). Reduced motion
    // still updates the value — the bar must show where the learner is — it just
    // does not travel. `transform: scaleX`, never width (CLAUDE.md §5).
    scale.value = theme.reduceMotion
      ? withTiming(next, { duration: 0 })
      : withTiming(next, { duration: duration.base });
  }, [progress, theme.reduceMotion, scale]);

  const fillStyle = useAnimatedStyle(() => {
    return { transform: [{ scaleX: scale.value }] };
  }, [scale]);

  // `accessibilityValue` wants integers. 0–100 is the fraction the bar draws,
  // spoken as a percent, and it stays in range even when the prop does not.
  const percent = Math.round(clamped * 100);

  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={t('lesson.progress')}
      accessibilityValue={{ min: 0, max: 100, now: percent }}
      // react-native-web does not unpack `accessibilityValue`. The aliases are
      // what jsdom and Storybook actually expose.
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={percent}
      testID="exercise-progress"
      style={{
        height: spaceAt(2),
        borderRadius: radius.pill,
        backgroundColor: theme.colors['bg/surface-sunken'],
        overflow: 'hidden',
      }}
    >
      <Animated.View
        testID="exercise-progress-fill"
        style={[
          {
            height: '100%',
            width: '100%',
            backgroundColor: theme.colors['brand/fill'],
            // Scale from the start edge so 0.4 fills the first 40%, not the middle.
            transformOrigin: 'left center',
          },
          fillStyle,
        ]}
      />
    </View>
  );
}

export interface ExerciseShellProps {
  /** Bilingual instruction. The active locale is shown; Bangla is the default. */
  readonly prompt: { readonly bn: string; readonly en: string };
  /** The exercise body — chips, tiles, a blank. The shell does not grade it. */
  readonly children: ReactNode;
  /** 0–1, how far through the lesson. */
  readonly progress: number;
  /** `null` hides the heart row. See `HeartRow`. */
  readonly hearts: number | 'unlimited' | null;
  readonly onCheck: () => void;
  /**
   * Already localised. Defaults to `lesson.check`. The parent swaps it for
   * "continue" after grading — this shell never decides that, because it does
   * not know whether the answer was right.
   */
  readonly ctaLabel?: string;
  readonly ctaDisabled?: boolean;
  readonly testID?: string;
}

/**
 * The lesson frame: progress, hearts, a Bangla-first prompt, the body, and the
 * slab CTA (`04 §6.5`). It reports the check tap upward and renders nothing else
 * about correctness.
 */
export function ExerciseShell({
  prompt,
  children,
  progress,
  hearts,
  onCheck,
  ctaLabel,
  ctaDisabled = false,
  testID,
}: ExerciseShellProps): ReactNode {
  const { locale, t } = useLocale();
  // `24 §5` P53, delegated default: the prompt is the active locale only. Default locale is Bangla.
  const promptText = prompt[locale];

  return (
    <Stack gap={5} grow {...(testID !== undefined ? { testID } : {})}>
      <ProgressBar progress={progress} />
      <HeartRow hearts={hearts} testID="heart-row" />
      <Text token="body-l" accessibilityRole="header" testID="exercise-prompt">
        {promptText}
      </Text>
      <Stack gap={4} grow>
        {children}
      </Stack>
      <Button
        variant="slab"
        size="lg"
        label={ctaLabel ?? t('lesson.check')}
        onPress={onCheck}
        disabled={ctaDisabled}
        testID="exercise-check"
      />
    </Stack>
  );
}
