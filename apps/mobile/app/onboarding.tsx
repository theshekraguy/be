import { useCallback, useEffect, useReducer, useRef } from 'react';
import { useRouter } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { bn, en } from '@boro/i18n';
import { Button, ExerciseShell, OptionChip, Stack, Text, useLocale } from '@boro/ui';
import { DailyGoal, LearningReason, type OnboardingRequest } from '@boro/schemas';
import { apiConfig } from '../src/api/config';
import { postOnboarding } from '../src/api/client';
import { analytics } from '../src/analytics/analytics';
import { AnswerProblem } from '../src/flow/AnswerProblem';
import {
  INITIAL_DRAFT,
  flowElapsedMs,
  goalLabelKey,
  goalLabelValues,
  onboardingBody,
  onboardingReducer,
  reasonLabelKey,
} from '../src/onboarding/state';

/**
 * Why you're learning, then a daily goal (`03 ON-2`, `ON-3`). Two steps, one route.
 * Flow template (`04 §6.7`, §6.9): centred content, one primary in the dock.
 *
 * No ✕: onboarding cannot be quit — there is nowhere else to go until it is done.
 *
 * Online-only in v0.1: a guest start already needs the network, and this call
 * awards nothing, so there is no outbox entry (I2, AQ18). The notification ask
 * (`ON-7`) is not this screen — it comes after the first lesson.
 *
 * TODO(spec): Next stays disabled until a reason is chosen. The brief does not
 * say what a tap with no selection does, and the request cannot be built without one.
 */
export default function OnboardingScreen(): React.ReactElement {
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
  const onReason = draft.step === 'reason';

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
    <ExerciseShell
      prompt={
        onReason
          ? { bn: bn['onboarding.welcome'], en: en['onboarding.welcome'] }
          : { bn: bn['onboarding.dailyGoal'], en: en['onboarding.dailyGoal'] }
      }
      // Two-step স্রোত: half after the reason screen, full on the goal.
      progress={onReason ? 0.5 : 1}
      hearts={null}
      ctaLabel={onReason ? t('onboarding.next') : t('onboarding.done')}
      ctaDisabled={onReason ? draft.reason === null || isPending : body === null || isPending}
      onCheck={onReason ? onNext : onDone}
      dockNote={
        onReason ? null : (
          <Stack gap={3}>
            <Button
              variant="plain"
              label={t('onboarding.back')}
              disabled={isPending}
              onPress={onBack}
            />
            {isError ? <AnswerProblem error={error} onRetry={onRetry} /> : null}
          </Stack>
        )
      }
    >
      {onReason ? (
        <Stack gap={3}>
          <Text token="title-s">{t('onboarding.whyLearn')}</Text>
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
      ) : (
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
      )}
    </ExerciseShell>
  );
}
