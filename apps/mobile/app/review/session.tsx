import { useCallback, useRef, useState } from 'react';
import { ScrollView } from 'react-native';
import { useMutation, useQuery } from '@tanstack/react-query';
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
  GradeCardRequest,
  GradeCardResponse,
  QueueItem,
  SubmittedAnswer,
} from '@boro/schemas';
import { apiConfig } from '../../src/api/config';
import { getReviewQueue, gradeCard, newIdempotencyKey } from '../../src/api/client';
import type { ApiError } from '../../src/api/client';
import { ExerciseBody } from '../../src/exercise/ExerciseBody';
import { answerRequest, elapsedMs, revealedAnswerLabel } from '../../src/exercise/answer';
import { useGradeCue } from '../../src/exercise/useGradeCue';
import { AnswerProblem } from '../../src/flow/AnswerProblem';
import { QuitSheet, useQuitConfirmation } from '../../src/flow/quit';
import { sectionPending, sectionView } from '../../src/home/state';
import { feedbackKey } from '../../src/lesson/results';
import { isNetworkFailure } from '../../src/net/connectivity';
import {
  nextProgress,
  playableCards,
  reviewCopy,
  reviewErrorKey,
  reviewFinished,
} from '../../src/review/session';

/**
 * Today's due cards, one at a time — a Flow screen (`04 §6.7`, §6.9), in the
 * types this screen can draw.
 *
 * A card this screen cannot draw is skipped, not graded. Hearts stay off
 * (`02 §5.4`) and a miss is not asked again — that requeue belongs to the lesson.
 * The result is a state change, not a motion.
 *
 * One idempotency key per card, minted when the card is shown and held with the
 * body across retries. It is never minted inside the mutation. Offline is the
 * app's one banner (`04 §6.11`); a failed answer retries in the dock.
 */
export default function ReviewScreen(): React.ReactElement {
  const copy = useLocale();
  const { t } = copy;
  const queue = useQuery({
    queryKey: ['review-queue'],
    queryFn: () => getReviewQueue(apiConfig()),
    retry: 1,
  });

  const served = queue.data?.cards;
  const playable = playableCards(served ?? []);

  const [index, setIndex] = useState(0);
  const [totalXp, setTotalXp] = useState(0);
  const [draft, setDraft] = useState<SubmittedAnswer | null>(null);

  const card = playable[index];
  const cardId = card?.card.id ?? null;

  const keyRef = useRef<string | null>(null);
  const startedAt = useRef(0);
  const attemptRef = useRef<GradeCardRequest | null>(null);
  const attemptCardId = useRef<string | null>(null);
  const consumed = useRef<GradeCardResponse | null>(null);

  if (cardId !== attemptCardId.current) {
    attemptCardId.current = cardId;
    attemptRef.current = null;
    if (cardId !== null) {
      keyRef.current = newIdempotencyKey();
      startedAt.current = Date.now();
    }
  }

  const [choiceCardId, setChoiceCardId] = useState<string | null>(null);
  if (cardId !== choiceCardId) {
    setChoiceCardId(cardId);
    setDraft(null);
  }

  const grade = useMutation<
    GradeCardResponse,
    ApiError,
    { cardId: string; body: GradeCardRequest }
  >({
    mutationFn: (vars) => {
      const key = keyRef.current;
      if (key === null) throw new Error('no attempt');
      return gradeCard(apiConfig(), vars.cardId, vars.body, key);
    },
  });
  const { mutate, reset, isPending, isError, data, error } = grade;
  useGradeCue(data);

  const onAnswer = useCallback((next: SubmittedAnswer | null) => {
    setDraft(next);
  }, []);

  const onCheck = useCallback(() => {
    if (card === undefined || draft === null || keyRef.current === null) return;
    if (attemptRef.current !== null || isPending || data !== undefined) return;
    const body = answerRequest({
      itemId: card.itemId,
      answer: draft,
      elapsedMs: elapsedMs(startedAt.current, Date.now()),
      attemptNo: 1,
      clientTs: new Date().toISOString(),
      tzOffsetMinutes: -new Date().getTimezoneOffset(),
    });
    attemptRef.current = body;
    mutate({ cardId: card.card.id, body });
  }, [card, draft, isPending, data, mutate]);

  const onRetryGrade = useCallback(() => {
    if (card === undefined || attemptRef.current === null || isPending) return;
    mutate({ cardId: card.card.id, body: attemptRef.current });
  }, [card, isPending, mutate]);

  const onNext = useCallback(() => {
    if (data === undefined || consumed.current === data) return;
    consumed.current = data;
    const next = nextProgress({ index, totalXp }, data.xpAwarded);
    setIndex(next.index);
    setTotalXp(next.totalXp);
    reset();
  }, [data, index, totalXp, reset]);

  const loadView = sectionView({
    hasData: queue.data !== undefined,
    isPending: sectionPending(queue.data, queue.isPending, queue.isFetching),
    isError: queue.isError,
    networkFailure: isNetworkFailure(queue.error),
  });

  const finished =
    reviewFinished(index, playable.length) || (queue.data !== undefined && card === undefined);
  const inExercise = loadView === 'data' && !finished && card !== undefined;
  const quit = useQuitConfirmation(inExercise);

  if (loadView === 'skeleton') {
    return (
      <ReviewFrame>
        <LoadingCard />
      </ReviewFrame>
    );
  }

  if (loadView === 'error' || queue.data === undefined) {
    return (
      <ReviewFrame>
        <ProblemCard error={queue.error} onRetry={() => void queue.refetch()} />
      </ReviewFrame>
    );
  }

  if (finished || card === undefined) {
    return (
      <ReviewFrame>
        <Done totalXp={totalXp} />
      </ReviewFrame>
    );
  }

  const awaiting = data === undefined;
  const progress = playable.length === 0 ? 1 : (index + (awaiting ? 0 : 1)) / playable.length;

  return (
    <>
      <ExerciseShell
        prompt={card.exercise.prompt}
        progress={progress}
        hearts={null}
        onClose={quit.requestQuit}
        {...(awaiting ? {} : { ctaLabel: t('lesson.next') })}
        ctaDisabled={awaiting && (draft === null || isPending || isError)}
        onCheck={awaiting ? onCheck : onNext}
        {...(data !== undefined
          ? {
              feedbackTone: data.correct ? ('success' as const) : ('danger' as const),
              feedback: <AnswerFeedback graded={data} exercise={card.exercise} />,
            }
          : {})}
        dockNote={
          isError && data === undefined ? (
            <AnswerProblem error={error} onRetry={onRetryGrade} />
          ) : null
        }
      >
        <ExerciseBody
          key={cardId ?? card.itemId}
          exercise={card.exercise}
          disabled={isPending || data !== undefined}
          settled={
            data === undefined
              ? null
              : {
                  correct: data.correct,
                  ...(data.expected !== undefined ? { expected: data.expected } : {}),
                  ...(data.expectedPairs !== undefined
                    ? { expectedPairs: data.expectedPairs }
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

function AnswerFeedback({
  graded,
  exercise,
}: {
  readonly graded: GradeCardResponse;
  readonly exercise: QueueItem['exercise'];
}): React.ReactElement {
  const copy = useLocale();
  const { t } = copy;
  const revealed = graded.correct ? null : revealedAnswerLabel(exercise, graded);
  const tone = graded.correct ? 'success/text' : 'danger/text';
  return (
    <Stack gap={3}>
      <HStack gap={3} align="center">
        <Icon name={graded.correct ? 'check' : 'close'} size="lg" color={tone} />
        <Text token="title-m" color={tone}>
          {t(feedbackKey(graded.correct, graded.matchKind))}
        </Text>
      </HStack>
      {revealed !== null ? (
        <Text token="body-l">{t('lesson.correctAnswer', { answer: revealed })}</Text>
      ) : null}
      <Text token="body-m" color="text/secondary">
        {reviewCopy(copy, 'lesson.xpEarned', { xp: graded.xpAwarded })}
      </Text>
    </Stack>
  );
}

function ReviewFrame({ children }: { readonly children: React.ReactNode }): React.ReactElement {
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
        <TextSkeleton lineHeight={28} lines={2} />
        <TextSkeleton lineHeight={26} lines={4} gap={3} />
      </Stack>
    </Card>
  );
}

function Done({ totalXp }: { readonly totalXp: number }): React.ReactElement {
  const copy = useLocale();
  const { t } = copy;
  return (
    <Card>
      <Stack gap={3}>
        <Text token="title-m">{t('review.noneDue')}</Text>
        <Text token="body-l" color="text/secondary">
          {reviewCopy(copy, 'review.sessionXp', { xp: totalXp })}
        </Text>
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
