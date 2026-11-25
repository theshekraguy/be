import { useCallback, useEffect, useReducer, useRef } from 'react';
import { ScrollView } from 'react-native';
import { useRouter } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { Box, Button, OptionChip, Stack, Text, useLocale, useTheme } from '@boro/ui';
import { DailyGoal, LearningReason, type OnboardingRequest } from '@boro/schemas';
import { apiConfig } from '../src/api/config';
import { postOnboarding } from '../src/api/client';
import { analytics } from '../src/analytics/analytics';
import {
  INITIAL_DRAFT,
  flowElapsedMs,
  goalLabelKey,
  goalLabelValues,
  onboardingBody,
  onboardingReducer,
  reasonLabelKey,
} from '../src/onboarding/state';
import { reviewErrorKey } from '../src/review/session';

/**
 * Why you're learning, then a daily goal (`03 ON-2`, `ON-3`). Two steps, one route.
 *
 * Online-only in v0.1: a guest start already needs the network, and this call
 * awards nothing, so there is no outbox entry (I2, AQ18). The notification ask
 * (`ON-7`) is not this screen — it comes after the first lesson.
 *
 * TODO(spec): Next stays disabled until a reason is chosen. The brief does not
 * say what a tap with no selection does, and the request cannot be built without one.
 */
export default function OnboardingScreen(): React.ReactElement {
  const theme = useTheme();
  const { t } = useLocale();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [draft, dispatch] = useReducer(onboardingReducer, INITIAL_DRAFT);
  // Lesson elapsed uses Date.now(), which is not monotonic. This flow's duration
  // is from mount, so it uses performance.now() (see flowElapsedMs).
  const startedAt = useRef(performance.now());

  useEffect(() => {
    analytics.emit('onboarding.flow_started', {});
  }, []);

  const submit = useMutation({
    mutationFn: (body: OnboardingRequest) => postOnboarding(apiConfig(), body),
    onSuccess: (user) => {
      queryClient.setQueryData(['me'], user);
      // The ring reads GET /v1/me/progress. A fetch that landed before this write
      // still has the previous target. Drop it so home reads the engine's target
      // for the goal just saved. The client never sends a number (I8).
      void queryClient.removeQueries({ queryKey: ['me', 'progress'] });
      analytics.emit('onboarding.flow_completed', {
        elapsedMs: flowElapsedMs(startedAt.current, performance.now()),
      });
      // Placement is next. Skip and the result both leave for home, and nothing
      // sends the learner back into an unfinished test (see placement.tsx).
      router.replace('/placement');
    },
  });
  const { mutate, reset, isPending, isError, error } = submit;
  const body = onboardingBody(draft);

  const onNext = useCallback(() => {
    if (draft.reason === null || isPending) return;
    analytics.emit('onboarding.reason_selected', { reason: draft.reason });
    dispatch({ type: 'next' });
  }, [draft.reason, isPending]);

  const onDone = useCallback(() => {
    if (body === null || isPending) return;
    analytics.emit('onboarding.goal_selected', { goal: body.dailyGoal });
    mutate(body);
  }, [body, isPending, mutate]);

  const onRetry = useCallback(() => {
    if (body === null || isPending) return;
    mutate(body);
  }, [body, isPending, mutate]);

  const onBack = useCallback(() => {
    if (isPending) return;
    reset();
    dispatch({ type: 'back' });
  }, [isPending, reset]);

  return (
    <ScrollView style={{ backgroundColor: theme.colors['bg/page'] }}>
      <Box padding={5}>
        <Stack gap={7}>
          {draft.step === 'reason' ? (
            <>
              <Stack gap={3}>
                <Text token="title-m" accessibilityRole="header">
                  {t('onboarding.welcome')}
                </Text>
                <Text token="title-s">{t('onboarding.whyLearn')}</Text>
              </Stack>
              <Stack gap={3}>
                {LearningReason.options.map((reason) => (
                  <OptionChip
                    key={reason}
                    id={reason}
                    label={t(reasonLabelKey(reason))}
                    state={draft.reason === reason ? 'selected' : 'default'}
                    onPress={() => {
                      dispatch({ type: 'selectReason', reason });
                      reset();
                    }}
                  />
                ))}
              </Stack>
              <Button
                size="lg"
                label={t('onboarding.next')}
                disabled={draft.reason === null || isPending}
                onPress={onNext}
              />
            </>
          ) : (
            <>
              <Text token="title-m" accessibilityRole="header">
                {t('onboarding.dailyGoal')}
              </Text>
              <Stack gap={3}>
                {DailyGoal.options.map((goal) => (
                  <OptionChip
                    key={goal}
                    id={goal}
                    label={t(goalLabelKey(goal), goalLabelValues(goal))}
                    state={draft.dailyGoal === goal ? 'selected' : 'default'}
                    disabled={isPending}
                    onPress={() => {
                      dispatch({ type: 'selectGoal', dailyGoal: goal });
                      reset();
                    }}
                  />
                ))}
              </Stack>
              <Button
                variant="plain"
                label={t('onboarding.back')}
                disabled={isPending}
                onPress={onBack}
              />
              {isError ? (
                <ProblemCard error={error} onRetry={onRetry} />
              ) : (
                <Button
                  size="lg"
                  label={t('onboarding.done')}
                  disabled={body === null || isPending}
                  onPress={onDone}
                />
              )}
            </>
          )}
        </Stack>
      </Box>
    </ScrollView>
  );
}

/** What happened, and a retry. The choices stay on the screen above this. */
function ProblemCard({
  error,
  onRetry,
}: {
  readonly error: unknown;
  readonly onRetry: () => void;
}): React.ReactElement {
  const { t } = useLocale();
  return (
    <Stack gap={3}>
      <Text token="body-m">{t(reviewErrorKey(error))}</Text>
      <Button label={t('error.retry')} onPress={onRetry} />
    </Stack>
  );
}
