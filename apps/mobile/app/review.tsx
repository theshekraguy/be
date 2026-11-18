import { useCallback, useMemo, useRef, useState } from 'react';
import { ScrollView } from 'react-native';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Box, Button, Card, Icon, Stack, Text, TextSkeleton, useTheme } from '@boro/ui';
import { DEFAULT_LOCALE, translate as t } from '@boro/i18n';
import type { GradeCardRequest, GradeCardResponse } from '@boro/schemas';
import { apiConfig } from '../src/api/config';
import { getReviewQueue, gradeCard, newIdempotencyKey } from '../src/api/client';
import type { ApiError } from '../src/api/client';
import {
  expectedAnswerLabel,
  nextProgress,
  playableCards,
  reviewCopy,
  reviewErrorKey,
  reviewFinished,
} from '../src/review/session';

/**
 * T-030c: today's due cards, one at a time.
 *
 * Only `mcq_text` is rendered. Anything else is skipped, not graded — T-027 adds
 * the other renderers. Hearts stay off (`02 §5.4`) and there is no combo. The
 * result is a state change, not a motion, so reduced-motion and `lite` have
 * nothing to strip.
 */
export default function ReviewScreen(): React.ReactElement {
  const queue = useQuery({
    queryKey: ['review-queue'],
    queryFn: () => getReviewQueue(apiConfig()),
    retry: 1,
  });

  const served = queue.data?.cards;
  const playable = useMemo(() => playableCards(served ?? []), [served]);

  const [index, setIndex] = useState(0);
  const [totalXp, setTotalXp] = useState(0);
  const [chosen, setChosen] = useState<string | null>(null);

  const card = playable[index];
  const cardId = card?.card.id ?? null;

  // A new card gets a new key, minted when that card is shown. A retry of the
  // same card reuses it, and reuses the body captured on the first tap — a fresh
  // `elapsedMs` would be a different request and the server would refuse the replay.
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

  // Drop the previous card's selection before paint, so it never flashes on the next one.
  const [choiceCardId, setChoiceCardId] = useState<string | null>(null);
  if (cardId !== choiceCardId) {
    setChoiceCardId(cardId);
    setChosen(null);
  }

  const grade = useMutation<
    GradeCardResponse,
    ApiError,
    { cardId: string; body: GradeCardRequest }
  >({
    mutationFn: (vars) => {
      if (keyRef.current === null) keyRef.current = newIdempotencyKey();
      return gradeCard(apiConfig(), vars.cardId, vars.body, keyRef.current);
    },
  });
  const { mutate, reset, isPending, isError, data, error } = grade;

  const onPick = useCallback(
    (optionId: string) => {
      if (card === undefined || card.exercise.type !== 'mcq_text') return;
      if (chosen !== null || isPending || data !== undefined) return;
      const body: GradeCardRequest = {
        itemId: card.itemId,
        answer: { kind: 'option', optionId },
        // Wall-clock here is advisory only — the server caps it, as on the lesson screen.
        elapsedMs: Math.max(0, Date.now() - startedAt.current),
        attemptNo: 1,
        usedHint: false,
        usedExplain: false,
        clientTs: new Date().toISOString(),
        tzOffsetMinutes: -new Date().getTimezoneOffset(),
      };
      attemptRef.current = body;
      setChosen(optionId);
      mutate({ cardId: card.card.id, body });
    },
    [card, chosen, isPending, data, mutate],
  );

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

  const options = useMemo(
    () => (card?.exercise.type === 'mcq_text' ? card.exercise.options : []),
    [card],
  );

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

  if (
    reviewFinished(index, playable.length) ||
    card === undefined ||
    card.exercise.type !== 'mcq_text'
  ) {
    return (
      <ReviewFrame>
        <Done totalXp={totalXp} />
      </ReviewFrame>
    );
  }

  const expected =
    data !== undefined && !data.correct
      ? expectedAnswerLabel(data.expected, card.exercise.options)
      : null;

  return (
    <ReviewFrame>
      {/* `dueTotal` is the backlog; the header counts the cards this screen will show (`07 §2.6`). */}
      <Text token="title-m" accessibilityRole="header">
        {reviewCopy('review.todaysSet', DEFAULT_LOCALE, { count: playable.length })}
      </Text>
      <Card>
        <Stack gap={4}>
          <Text token="title-m">{card.exercise.prompt.bn}</Text>
          {options.map((option) =>
            option.text === undefined ? null : (
              <Button
                key={option.id}
                label={option.text}
                variant={chosen === option.id ? 'primary' : 'secondary'}
                size="lg"
                disabled={chosen !== null}
                onPress={() => onPick(option.id)}
              />
            ),
          )}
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
              <Text token="title-s">{data.correct ? t('lesson.correct') : t('lesson.wrong')}</Text>
              {expected !== null ? (
                <Text token="body-m">{t('lesson.correctAnswer', { answer: expected })}</Text>
              ) : null}
              <Text token="body-m" color="text/secondary">
                {reviewCopy('lesson.xpEarned', DEFAULT_LOCALE, { xp: data.xpAwarded })}
              </Text>
            </Stack>
          </Card>
          <Button label={t('lesson.next')} size="lg" onPress={onNext} />
        </>
      ) : null}

      {isError && data === undefined ? <ProblemCard error={error} onRetry={onRetryGrade} /> : null}
    </ReviewFrame>
  );
}

function ReviewFrame({ children }: { readonly children: React.ReactNode }): React.ReactElement {
  const theme = useTheme();
  return (
    <ScrollView style={{ backgroundColor: theme.colors['bg/page'] }}>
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
  return (
    <Card>
      <Stack gap={3}>
        <Text token="title-m">{t('review.noneDue')}</Text>
        <Text token="body-l" color="text/secondary">
          {reviewCopy('review.sessionXp', DEFAULT_LOCALE, { xp: totalXp })}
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
  return (
    <Card>
      <Stack gap={3}>
        <Text token="body-m">{t(reviewErrorKey(error))}</Text>
        <Button label={t('error.retry')} onPress={onRetry} />
      </Stack>
    </Card>
  );
}
