import { useCallback, useRef, useState } from 'react';
import { ScrollView } from 'react-native';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Box, Button, Card, Icon, Stack, Text, TextSkeleton, useLocale, useTheme } from '@boro/ui';
import type { GradeCardRequest, GradeCardResponse, SubmittedAnswer } from '@boro/schemas';
import { apiConfig } from '../../src/api/config';
import { getReviewQueue, gradeCard, newIdempotencyKey } from '../../src/api/client';
import type { ApiError } from '../../src/api/client';
import { ExerciseBody } from '../../src/exercise/ExerciseBody';
import { ANSWER_SCROLL_TAPS } from '../../src/exercise/keyboard';
import { answerRequest, elapsedMs, revealedAnswerLabel } from '../../src/exercise/answer';
import { feedbackKey } from '../../src/lesson/results';
import {
  nextProgress,
  playableCards,
  reviewCopy,
  reviewErrorKey,
  reviewFinished,
} from '../../src/review/session';

/**
 * Today's due cards, one at a time, in the types this screen can draw.
 *
 * A card this screen cannot draw is skipped, not graded. Hearts stay off
 * (`02 §5.4`) and a miss is not asked again — that requeue belongs to the lesson.
 * The result is a state change, not a motion.
 *
 * One idempotency key per card, minted when the card is shown and held with the
 * body across retries. It is never minted inside the mutation.
 */
export default function ReviewScreen(): React.ReactElement {
  const copy = useLocale();
  const { t, locale } = copy;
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

  const loading = queue.data === undefined && (queue.isPending || queue.isFetching);

  if (loading) {
    return (
      <ReviewFrame>
        <LoadingCard />
      </ReviewFrame>
    );
  }

  if (queue.isError || queue.data === undefined) {
    return (
      <ReviewFrame>
        <ProblemCard error={queue.error} onRetry={() => void queue.refetch()} />
      </ReviewFrame>
    );
  }

  if (reviewFinished(index, playable.length) || card === undefined) {
    return (
      <ReviewFrame>
        <Done totalXp={totalXp} />
      </ReviewFrame>
    );
  }

  const revealed =
    data !== undefined && !data.correct ? revealedAnswerLabel(card.exercise, data) : null;

  return (
    <ReviewFrame>
      {/* `dueTotal` is the backlog; the header counts the cards this screen can show. */}
      <Text token="title-m" accessibilityRole="header">
        {reviewCopy(copy, 'review.todaysSet', { count: playable.length })}
      </Text>
      <Card>
        <Stack gap={4}>
          <Text token="title-m">{card.exercise.prompt[locale]}</Text>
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
        </Stack>
      </Card>

      {data !== undefined ? (
        <>
          <Card level="overlay">
            <Stack gap={3}>
              <Icon
                name={data.correct ? 'check' : 'close'}
                size="lg"
                color={data.correct ? 'success/text' : 'danger/text'}
              />
              <Text token="title-s">{t(feedbackKey(data.correct, data.matchKind))}</Text>
              {revealed !== null ? (
                <Text token="body-m">{t('lesson.correctAnswer', { answer: revealed })}</Text>
              ) : null}
              <Text token="body-m" color="text/secondary">
                {reviewCopy(copy, 'lesson.xpEarned', { xp: data.xpAwarded })}
              </Text>
            </Stack>
          </Card>
          <Button label={t('lesson.next')} size="lg" onPress={onNext} />
        </>
      ) : (
        <Button
          label={t('lesson.check')}
          size="lg"
          disabled={draft === null || isPending}
          onPress={onCheck}
        />
      )}

      {isError && data === undefined ? <ProblemCard error={error} onRetry={onRetryGrade} /> : null}
    </ReviewFrame>
  );
}

function ReviewFrame({ children }: { readonly children: React.ReactNode }): React.ReactElement {
  const theme = useTheme();
  return (
    <ScrollView
      keyboardShouldPersistTaps={ANSWER_SCROLL_TAPS}
      style={{ backgroundColor: theme.colors['bg/page'] }}
    >
      {/* Gutter 16 (space 5), section rhythm 24 (space 7) — `04 §6.1`. */}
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
        {/* title-m and body-m Bangla line heights, so the question does not reflow in. */}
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
