import type { ReactNode } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { layout, spring } from '@boro/tokens';
import { Button } from '../controls/Button.js';
import { useLocale } from '../i18n/LocaleProvider.js';
import { Icon } from '../primitives/Icon.js';
import { Pressable } from '../primitives/Pressable.js';
import { spaceAt } from '../primitives/Box.js';
import { Stack } from '../primitives/Stack.js';
import { Text } from '../primitives/Text.js';
import { useTheme } from '../theme/useTheme.js';
import { HeartRow } from './HeartRow.js';
import { RiverProgress } from './RiverProgress.js';

export type DockTone = 'success' | 'danger';

export interface ExerciseShellProps {
  /** Bilingual instruction. The active locale is shown; Bangla is the default. */
  readonly prompt: { readonly bn: string; readonly en: string };
  /** The exercise body — chips, tiles, a blank. The shell does not grade it. */
  readonly children: ReactNode;
  /** 0–1, how far through the lesson. */
  readonly progress: number;
  /** Consecutive first-try correct answers this session — the bar's টানা state. */
  readonly run?: number;
  /** `null` hides the hearts. See `HeartRow`. */
  readonly hearts: number | 'unlimited' | null;
  readonly onCheck: () => void;
  /**
   * Already localised. Defaults to `lesson.check`. The parent swaps it for
   * "continue" after grading — this shell never decides that, because it does
   * not know whether the answer was right.
   */
  readonly ctaLabel?: string;
  readonly ctaDisabled?: boolean;
  /** ✕ in the flow bar. Omitted hides it. The parent confirms before quitting. */
  readonly onClose?: () => void;
  /**
   * The graded-answer panel (`04 §6.9`). When present the dock becomes it: tinted
   * by `feedbackTone`, the panel's content above the same CTA, so the thumb never
   * moves between "check" and "continue".
   */
  readonly feedback?: ReactNode;
  readonly feedbackTone?: DockTone;
  /** A line above the CTA that is not feedback — an answer that failed to send. */
  readonly dockNote?: ReactNode;
  readonly testID?: string;
}

const DOCK_TINT: Record<DockTone, 'success/tint' | 'danger/tint'> = {
  success: 'success/tint',
  danger: 'danger/tint',
};

/**
 * The lesson frame — the Flow template (`04 §6.7`, §6.9): a flow bar (✕, the
 * স্রোত progress bar, hearts), the prompt and body centred in the space between
 * the bar and the dock, and the action dock pinned to the bottom holding the one
 * slab CTA. After grading the dock grows into the feedback panel.
 */
export function ExerciseShell({
  prompt,
  children,
  progress,
  run = 0,
  hearts,
  onCheck,
  ctaLabel,
  ctaDisabled = false,
  onClose,
  feedback,
  feedbackTone,
  dockNote,
  testID,
}: ExerciseShellProps): ReactNode {
  const theme = useTheme();
  const { locale, t } = useLocale();
  const still = theme.reduceMotion || theme.lite;
  // `24 §5` P53, delegated default: the prompt is the active locale only. Default locale is Bangla.
  const promptText = prompt[locale];
  const showFeedback = feedback !== undefined && feedback !== null;
  const dockBackground =
    showFeedback && feedbackTone !== undefined
      ? theme.colors[DOCK_TINT[feedbackTone]]
      : theme.colors['bg/page'];

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={{ flex: 1, backgroundColor: theme.colors['bg/page'] }}
      {...(testID !== undefined ? { testID } : {})}
    >
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          gap: spaceAt(3),
          paddingHorizontal: layout.gutterMobile,
          paddingTop: spaceAt(2),
          minHeight: layout.minTouchTarget + spaceAt(2),
        }}
      >
        {onClose !== undefined ? (
          <Pressable
            accessibilityLabel={t('lesson.quit')}
            onPress={onClose}
            haptic="buttonPress"
            testID="exercise-close"
            style={{
              width: layout.minTouchTarget,
              height: layout.minTouchTarget,
              alignItems: 'center',
              justifyContent: 'center',
            }}
          >
            <Icon name="close" color="text/secondary" />
          </Pressable>
        ) : null}
        <View style={{ flex: 1 }}>
          <RiverProgress progress={progress} run={run} testID="exercise-progress" />
        </View>
        <HeartRow hearts={hearts} compact testID="heart-row" />
      </View>

      <ScrollView
        keyboardShouldPersistTaps="handled"
        style={{ flex: 1 }}
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: 'center',
          paddingHorizontal: layout.gutterMobile,
          paddingVertical: spaceAt(7),
        }}
      >
        <Stack gap={6}>
          <Text token="title-m" accessibilityRole="header" testID="exercise-prompt">
            {promptText}
          </Text>
          <Stack gap={4}>{children}</Stack>
        </Stack>
      </ScrollView>

      <View
        testID="exercise-dock"
        style={{
          backgroundColor: dockBackground,
          borderTopWidth: showFeedback ? 0 : 1,
          borderTopColor: theme.colors['border/hairline'],
          paddingHorizontal: layout.gutterMobile,
          paddingTop: spaceAt(5),
          paddingBottom: spaceAt(5),
          gap: spaceAt(4),
        }}
      >
        {showFeedback ? (
          <Animated.View
            testID="exercise-feedback"
            {...(still
              ? {}
              : {
                  entering: FadeInDown.springify()
                    .damping(spring.sheet.damping)
                    .stiffness(spring.sheet.stiffness),
                })}
          >
            {feedback}
          </Animated.View>
        ) : null}
        {dockNote !== undefined && dockNote !== null ? dockNote : null}
        <Button
          variant="slab"
          size="lg"
          label={ctaLabel ?? t('lesson.check')}
          onPress={onCheck}
          disabled={ctaDisabled}
          testID="exercise-check"
        />
      </View>
    </KeyboardAvoidingView>
  );
}
