import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView } from 'react-native';
import { Link } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { typography } from '@boro/tokens';
import {
  Box,
  Button,
  Card,
  ExerciseShell,
  HStack,
  Icon,
  Stack,
  Text,
  TextSkeleton,
  useLocale,
  useTheme,
} from '@boro/ui';
import type {
  MistakeAnswerResponse,
  QueueItem,
  SubmitAnswerRequest,
  SubmittedAnswer,
} from '@boro/schemas';
import { apiConfig } from '../../src/api/config';
import {
  answerMistake,
  getMistakeRetry,
  newIdempotencyKey,
  type ApiError,
} from '../../src/api/client';
import { learnerCopy } from '../../src/copy';
import { ExerciseBody } from '../../src/exercise/ExerciseBody';
import { answerRequest, elapsedMs, revealedAnswerLabel } from '../../src/exercise/answer';
import { useGradeCue } from '../../src/exercise/useGradeCue';
import { AnswerProblem } from '../../src/flow/AnswerProblem';
import { QuitSheet, useQuitConfirmation } from '../../src/flow/quit';
import { sectionView } from '../../src/home/state';
import { isNetworkFailure } from '../../src/net/connectivity';
import { reviewErrorKey } from '../../src/review/session';
import {
  MISTAKES_LIST_KEY,
  MISTAKES_RETRY_KEY,
  advanceRetry,
  clearedElsewhere,
  mistakeEmptyCopy,
  mistakeFeedback,
  retryFinished,
  retrySummary,
  startRetry,
  playableRetries,
  type MistakeFeedback,
  type RetryWalk,
} from '../../src/mistakes/state';

const TITLE_LINE = typography['title-m'].lineHeightBn ?? typography['title-m'].lineHeight;
const BODY_LINE = typography['body-m'].lineHeightBn ?? typography['body-m'].lineHeight;

/**
 * Up to ten of the learner's own mistakes — a Flow screen (`04 §6.7`, §6.9), once
 * each, in the order the server sent them (`02 §8.2`). A miss is not asked again
 * here — the ledger brings it back. Nothing on this screen awards XP, GP, pearls,
 * hearts or a streak (P59).
 *
 * One idempotency key per item, minted when the item is shown and held with the
 * body across retries. It is never minted inside the mutation. Offline is the
 * app's one banner (`04 §6.11`); a failed answer retries in the dock.
 */
type RetryGrade =
  { readonly kind: 'graded'; readonly body: MistakeAnswerResponse } | { readonly kind: 'skipped' };

export default function MistakeRetryScreen(): React.ReactElement {
  const { t } = useLocale();
  const queryClient = useQueryClient();
  const retry = useQuery({
    queryKey: MISTAKES_RETRY_KEY,
    queryFn: () => getMistakeRetry(apiConfig()),
    retry: 1,
    // Fetched once per visit. A later focus must not swap the set under a
    // half-finished quiz; the snapshot below is what the walk actually uses.
    staleTime: Infinity,
    refetchOnMount: 'always',
  });

  const [items, setItems] = useState<readonly QueueItem[] | null>(null);
  const [walk, setWalk] = useState<RetryWalk>(startRetry);
  const [draft, setDraft] = useState<SubmittedAnswer | null>(null);

  const { data: retryData, isPending, isFetching, isError, error, refetch } = retry;

  useEffect(() => {
    if (items !== null) return;
    if (isFetching || isError || retryData === undefined) return;
    setItems(playableRetries(retryData.items));
  }, [items, isFetching, isError, retryData]);

  const item = items === null ? undefined : items[walk.index];
  const itemId = item?.itemId ?? null;

  const keyRef = useRef<string | null>(null);
  const startedAt = useRef(0);
  const attemptRef = useRef<SubmitAnswerRequest | null>(null);
  const attemptItemId = useRef<string | null>(null);
  const consumed = useRef<RetryGrade | null>(null);

  if (itemId !== attemptItemId.current) {
    attemptItemId.current = itemId;
    attemptRef.current = null;
    if (itemId !== null) {
      keyRef.current = newIdempotencyKey();
      startedAt.current = Date.now();
    }
  }

  const [choiceId, setChoiceId] = useState<string | null>(null);
  if (itemId !== choiceId) {
    setChoiceId(itemId);
    setDraft(null);
  }

  const grade = useMutation<
    RetryGrade,
    ApiError,
    { exerciseId: string; body: SubmitAnswerRequest }
  >({
    mutationFn: async (vars) => {
      const key = keyRef.current;
      if (key === null) throw new Error('no attempt');
      try {
        const body = await answerMistake(apiConfig(), vars.exerciseId, vars.body, key);
        return { kind: 'graded', body };
      } catch (err: unknown) {
        // Already cleared on another device. Not a failure of this attempt.
        if (clearedElsewhere(err)) return { kind: 'skipped' };
        throw err;
      }
    },
  });
  // A retry already cleared elsewhere was not graded here, so it gets no cue.
  useGradeCue(grade.data?.kind === 'graded' ? grade.data.body : undefined);
  const {
    mutate,
    reset,
    isPending: grading,
    isError: gradeFailed,
    data,
    error: gradeError,
  } = grade;

  // A skipped row advances once. `data` is the guard: reset() drops it, so a
  // strict-mode second run sees the same object and does not step twice.
  const handledSkip = useRef<RetryGrade | null>(null);
  useEffect(() => {
    if (data?.kind !== 'skipped') return;
    if (handledSkip.current === data) return;
    handledSkip.current = data;
    setWalk((current) => advanceRetry(current, 'skipped'));
    reset();
  }, [data, reset]);

  const finished = items !== null && retryFinished(walk.index, items.length);
  useEffect(() => {
    if (!finished) return;
    void queryClient.invalidateQueries({ queryKey: MISTAKES_LIST_KEY, exact: true });
  }, [finished, queryClient]);

  const onAnswer = useCallback((next: SubmittedAnswer | null) => {
    setDraft(next);
  }, []);

  const onCheck = useCallback(() => {
    if (item === undefined || draft === null || keyRef.current === null) return;
    if (attemptRef.current !== null || grading || data !== undefined) return;
    const body = answerRequest({
      itemId: item.itemId,
      answer: draft,
      elapsedMs: elapsedMs(startedAt.current, Date.now()),
      attemptNo: 1,
      clientTs: new Date().toISOString(),
      tzOffsetMinutes: -new Date().getTimezoneOffset(),
    });
    attemptRef.current = body;
    mutate({ exerciseId: item.itemId, body });
  }, [item, draft, grading, data, mutate]);

  const onRetryGrade = useCallback(() => {
    if (item === undefined || attemptRef.current === null || grading) return;
    mutate({ exerciseId: item.itemId, body: attemptRef.current });
  }, [item, grading, mutate]);

  const onNext = useCallback(() => {
    if (data?.kind !== 'graded' || consumed.current === data) return;
    consumed.current = data;
    const body = data.body;
    setWalk((current) => advanceRetry(current, { correct: body.correct, resolved: body.resolved }));
    reset();
  }, [data, reset]);

  // `!isError` covers the frame after a successful fetch, before the snapshot
  // effect has stored the set. Showing the error card there would flash.
  const waiting = items === null && (isFetching || isPending || !isError);
  const loadView = sectionView({
    hasData: items !== null,
    isPending: waiting,
    isError: items === null && isError,
    networkFailure: isNetworkFailure(error),
  });

  const inExercise = items !== null && !finished && item !== undefined && data?.kind !== 'skipped';
  const quit = useQuitConfirmation(inExercise);

  if (waiting || (data?.kind === 'skipped' && !finished) || loadView === 'skeleton') {
    return (
      <QuizFrame>
        <LoadingCard />
      </QuizFrame>
    );
  }

  if (items === null) {
    return (
      <QuizFrame>
        <ProblemCard error={error} onRetry={() => void refetch()} />
      </QuizFrame>
    );
  }

  if (finished || item === undefined) {
    return (
      <QuizFrame>
        {/* TODO(spec): an empty retry set has no summary to show. The ledger's
            empty line is the sentence we already have for "nothing here". */}
        {items.length === 0 ? <EmptySet /> : <Summary walk={walk} />}
      </QuizFrame>
    );
  }

  const graded = data?.kind === 'graded' ? data.body : undefined;
  const awaiting = graded === undefined;
  const feedback =
    graded === undefined
      ? null
      : mistakeFeedback(graded.correct, graded.matchKind, graded.resolved);
  const progress = items.length === 0 ? 1 : (walk.index + (awaiting ? 0 : 1)) / items.length;

  return (
    <>
      <ExerciseShell
        prompt={item.exercise.prompt}
        progress={progress}
        hearts={null}
        onClose={quit.requestQuit}
        {...(awaiting ? {} : { ctaLabel: t('lesson.next') })}
        ctaDisabled={awaiting && (draft === null || grading || gradeFailed)}
        onCheck={awaiting ? onCheck : onNext}
        {...(graded !== undefined && feedback !== null
          ? {
              feedbackTone: graded.correct ? ('success' as const) : ('danger' as const),
              feedback: (
                <RetryFeedback graded={graded} exercise={item.exercise} feedback={feedback} />
              ),
            }
          : {})}
        dockNote={
          gradeFailed && graded === undefined ? (
            <AnswerProblem error={gradeError} onRetry={onRetryGrade} />
          ) : null
        }
      >
        <ExerciseBody
          key={itemId ?? item.itemId}
          exercise={item.exercise}
          disabled={grading || graded !== undefined}
          settled={
            graded === undefined
              ? null
              : {
                  correct: graded.correct,
                  ...(graded.expected !== undefined ? { expected: graded.expected } : {}),
                  ...(graded.expectedPairs !== undefined
                    ? { expectedPairs: graded.expectedPairs }
                    : {}),
                }
          }
          onAnswer={onAnswer}
        />
      </ExerciseShell>
      <QuitSheet open={quit.open} onStay={quit.stay} onQuit={quit.quit} />
    </>
  );
}

function RetryFeedback({
  graded,
  exercise,
  feedback,
}: {
  readonly graded: MistakeAnswerResponse;
  readonly exercise: QueueItem['exercise'];
  readonly feedback: MistakeFeedback;
}): React.ReactElement {
  const { t } = useLocale();
  const revealed = graded.correct ? null : revealedAnswerLabel(exercise, graded);
  const tone = graded.correct ? 'success/text' : 'danger/text';
  return (
    <Stack gap={3}>
      <HStack gap={3} align="center">
        <Icon name={graded.correct ? 'check' : 'close'} size="lg" color={tone} />
        <Text token="title-m" color={tone}>
          {t(feedback.titleKey)}
        </Text>
      </HStack>
      {revealed !== null ? (
        <Text token="body-l">{t('lesson.correctAnswer', { answer: revealed })}</Text>
      ) : null}
      {feedback.lineKey !== null ? <Text token="body-m">{t(feedback.lineKey)}</Text> : null}
    </Stack>
  );
}

function Summary({ walk }: { readonly walk: RetryWalk }): React.ReactElement {
  const copy = useLocale();
  const summary = retrySummary(walk);
  return (
    <Card>
      <Stack gap={3}>
        <Text token="body-l">
          {learnerCopy(copy, 'mistakes.answered', { count: summary.answered })}
        </Text>
        <Text token="body-m">
          {learnerCopy(copy, 'mistakes.correctCount', { count: summary.correct })}
        </Text>
        <Text token="body-m">
          {learnerCopy(copy, 'mistakes.clearedCount', { count: summary.cleared })}
        </Text>
        <BackToLedger />
      </Stack>
    </Card>
  );
}

function EmptySet(): React.ReactElement {
  const copy = useLocale();
  return (
    <Card>
      <Stack gap={3}>
        <Text token="body-m">{mistakeEmptyCopy(copy)}</Text>
        <BackToLedger />
      </Stack>
    </Card>
  );
}

function BackToLedger(): React.ReactElement {
  const { t } = useLocale();
  return (
    <Link href="/mistakes" replace asChild>
      <Button size="lg" label={t('mistakes.back')} />
    </Link>
  );
}

function QuizFrame({ children }: { readonly children: React.ReactNode }): React.ReactElement {
  const theme = useTheme();
  return (
    <ScrollView style={{ backgroundColor: theme.colors['bg/page'] }}>
      <Box padding={5}>
        <Stack gap={7}>{children}</Stack>
      </Box>
    </ScrollView>
  );
}

function LoadingCard(): React.ReactElement {
  return (
    <Card>
      <Stack gap={4}>
        <TextSkeleton lineHeight={TITLE_LINE} lines={2} />
        <TextSkeleton lineHeight={BODY_LINE} lines={4} gap={3} />
      </Stack>
    </Card>
  );
}

function ProblemCard({
  error,
  onRetry,
}: {
  readonly error: unknown;
  readonly onRetry: () => void;
}): React.ReactElement {
  const { t } = useLocale();
  return (
    <Card>
      <Stack gap={3}>
        <Text token="body-m">{t(reviewErrorKey(error))}</Text>
        <Button label={t('error.retry')} onPress={onRetry} />
      </Stack>
    </Card>
  );
}
