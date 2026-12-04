import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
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
  SubmittedAnswer,
  VocabDeckItem,
  VocabPackWord,
} from '@boro/schemas';
import { typography } from '@boro/tokens';
import { analytics } from '../../src/analytics/analytics';
import { apiConfig } from '../../src/api/config';
import { getVocabDeck, gradeCard, gradeNewSense, newIdempotencyKey } from '../../src/api/client';
import type { ApiError } from '../../src/api/client';
import { ExerciseBody } from '../../src/exercise/ExerciseBody';
import { answerRequest, elapsedMs, revealedAnswerLabel } from '../../src/exercise/answer';
import { AnswerProblem } from '../../src/flow/AnswerProblem';
import { QuitSheet, useQuitConfirmation } from '../../src/flow/quit';
import { sectionPending, sectionView } from '../../src/home/state';
import { feedbackKey } from '../../src/lesson/results';
import { isNetworkFailure } from '../../src/net/connectivity';
import { reviewCopy, reviewErrorKey } from '../../src/review/session';
import {
  EMPTY_TALLY,
  deckEmptyKey,
  deckItemKey,
  deckProgress,
  firstStep,
  nextTally,
  playableDeck,
  vocabDeckQueryKey,
  type DeckStep,
} from '../../src/vocab/deck';
import { VOCAB_PACKS_QUERY_KEY, singleParam, vocabPackQueryKey } from '../../src/vocab/view';

const TITLE_LINE = typography['title-m'].lineHeightBn ?? typography['title-m'].lineHeight;
const BODY_LINE = typography['body-l'].lineHeightBn ?? typography['body-l'].lineHeight;

/**
 * A vocabulary pack studied as a deck (`03 LB-3`, P114) — a Flow screen
 * (`04 §6.7`, §6.9), built like the review session.
 *
 * Due cards first, then the pack's next new words. A new word is shown once — the
 * word, its Bangla gloss, definition, example and mnemonic — then asked as a
 * recognition item. Every answer is graded on the server and written to the one
 * SRS store (I3): a due card through the review route, a new word through the
 * sense route, which creates its card. Hearts stay off and a miss is not asked
 * again, as in review.
 *
 * One idempotency key per item, minted when the item is shown and held across
 * retries. The deck is fetched once per visit and not refetched under the learner.
 * Online only: offline is the app's one banner (`04 §6.11`) and a failed answer
 * retries in the dock.
 */
export default function VocabStudyScreen(): React.ReactElement {
  const copy = useLocale();
  const { t } = copy;
  const router = useRouter();
  const queryClient = useQueryClient();
  const params = useLocalSearchParams<{ slug: string | string[] }>();
  const slug = singleParam(params.slug);

  const deck = useQuery({
    queryKey: vocabDeckQueryKey(slug ?? ''),
    queryFn: () => {
      if (slug === null) throw new Error('missing slug');
      return getVocabDeck(apiConfig(), slug);
    },
    enabled: slug !== null,
    retry: 1,
    // Answered items leave the server's deck; a refetch mid-session would shift
    // the index under the learner. A new visit fetches afresh.
    staleTime: Infinity,
    gcTime: 0,
    refetchOnReconnect: false,
    refetchOnWindowFocus: false,
  });

  const items = playableDeck(deck.data?.items ?? []);
  const [tally, setTally] = useState(EMPTY_TALLY);
  const [draft, setDraft] = useState<SubmittedAnswer | null>(null);
  const [step, setStep] = useState<DeckStep>('exercise');

  const item = items[tally.index];
  const itemKey = item === undefined ? null : deckItemKey(item);

  const keyRef = useRef<string | null>(null);
  const startedAt = useRef(0);
  const attemptRef = useRef<GradeCardRequest | null>(null);
  const attemptKey = useRef<string | null>(null);
  const consumed = useRef<GradeCardResponse | null>(null);

  if (itemKey !== attemptKey.current) {
    attemptKey.current = itemKey;
    attemptRef.current = null;
    if (itemKey !== null) keyRef.current = newIdempotencyKey();
  }

  const [shownKey, setShownKey] = useState<string | null>(null);
  if (itemKey !== shownKey) {
    setShownKey(itemKey);
    setDraft(null);
    setStep(item === undefined ? 'exercise' : firstStep(item));
  }

  // The answer clock starts when the exercise is on screen, not the new-word card.
  useEffect(() => {
    if (itemKey !== null && step === 'exercise') startedAt.current = Date.now();
  }, [itemKey, step]);

  const grade = useMutation<
    GradeCardResponse,
    ApiError,
    { item: VocabDeckItem; body: GradeCardRequest }
  >({
    mutationFn: (vars) => {
      const key = keyRef.current;
      if (key === null) throw new Error('no attempt');
      return vars.item.kind === 'review'
        ? gradeCard(apiConfig(), vars.item.card.id, vars.body, key)
        : gradeNewSense(apiConfig(), vars.item.word.senseId, vars.body, key);
    },
  });
  const { mutate, reset, isPending, isError, data, error } = grade;

  const onAnswer = useCallback((next: SubmittedAnswer | null) => {
    setDraft(next);
  }, []);

  const onPractise = useCallback(() => {
    setStep('exercise');
  }, []);

  const onCheck = useCallback(() => {
    if (item === undefined || draft === null || keyRef.current === null) return;
    if (attemptRef.current !== null || isPending || data !== undefined) return;
    const body = answerRequest({
      itemId: item.itemId,
      answer: draft,
      elapsedMs: elapsedMs(startedAt.current, Date.now()),
      attemptNo: 1,
      clientTs: new Date().toISOString(),
      tzOffsetMinutes: -new Date().getTimezoneOffset(),
    });
    attemptRef.current = body;
    mutate({ item, body });
  }, [item, draft, isPending, data, mutate]);

  const onRetryGrade = useCallback(() => {
    if (item === undefined || attemptRef.current === null || isPending) return;
    mutate({ item, body: attemptRef.current });
  }, [item, isPending, mutate]);

  const onNext = useCallback(() => {
    if (item === undefined || data === undefined || consumed.current === data) return;
    consumed.current = data;
    setTally(nextTally(tally, item, data));
    reset();
  }, [item, data, tally, reset]);

  const loadView = sectionView({
    hasData: deck.data !== undefined,
    isPending: sectionPending(deck.data, deck.isPending, deck.isFetching),
    isError: deck.isError,
    networkFailure: isNetworkFailure(deck.error),
  });

  const finished = deck.data !== undefined && item === undefined;
  const inSession = loadView === 'data' && !finished;
  const quit = useQuitConfirmation(inSession);

  // Once per visit, when the deck arrives.
  const started = useRef(false);
  useEffect(() => {
    if (started.current || deck.data === undefined || slug === null) return;
    started.current = true;
    const served = playableDeck(deck.data.items);
    analytics.emit('vocab.deck_started', {
      slug,
      dueCount: served.filter((i) => i.kind === 'review').length,
      newCount: served.filter((i) => i.kind === 'new').length,
    });
  }, [deck.data, slug]);

  // Once, when the last item is past: the pack's counts and the review badge moved.
  const completed = useRef(false);
  useEffect(() => {
    if (completed.current || !finished || slug === null || tally.answered === 0) return;
    completed.current = true;
    analytics.emit('vocab.deck_completed', {
      slug,
      answered: tally.answered,
      correct: tally.correct,
      newWords: tally.newWords,
    });
    void queryClient.invalidateQueries({ queryKey: VOCAB_PACKS_QUERY_KEY });
    void queryClient.invalidateQueries({ queryKey: vocabPackQueryKey(slug) });
    void queryClient.invalidateQueries({ queryKey: ['review-queue'] });
  }, [finished, slug, tally, queryClient]);

  const back = useCallback(() => {
    if (router.canGoBack()) router.back();
    else router.replace(slug === null ? '/vocab' : `/vocab/${slug}`);
  }, [router, slug]);

  if (slug === null) {
    return (
      <StudyFrame>
        <EndCard title={t('vocab.deck.empty')} onBack={back} />
      </StudyFrame>
    );
  }

  if (loadView === 'skeleton') {
    return (
      <StudyFrame>
        <LoadingCard />
      </StudyFrame>
    );
  }

  if (loadView === 'error' || deck.data === undefined) {
    return (
      <StudyFrame>
        <ProblemCard error={deck.error} onRetry={() => void deck.refetch()} />
      </StudyFrame>
    );
  }

  if (item === undefined) {
    return (
      <StudyFrame>
        {tally.answered === 0 ? (
          <EndCard title={t(deckEmptyKey(deck.data))} onBack={back} />
        ) : (
          <EndCard
            title={t('vocab.deck.done')}
            detail={reviewCopy(copy, 'review.sessionXp', { xp: tally.totalXp })}
            onBack={back}
          />
        )}
      </StudyFrame>
    );
  }

  const awaiting = data === undefined;
  const progress = deckProgress(tally.index, items.length, !awaiting);

  if (step === 'intro' && item.kind === 'new') {
    const label = t('vocab.deck.newWord');
    return (
      <>
        <ExerciseShell
          prompt={{ bn: label, en: label }}
          progress={progress}
          hearts={null}
          onClose={quit.requestQuit}
          ctaLabel={t('vocab.deck.practise')}
          onCheck={onPractise}
          testID="vocab-deck-intro"
        >
          <NewWordCard word={item.word} />
        </ExerciseShell>
        <QuitSheet open={quit.open} onStay={quit.stay} onQuit={quit.quit} />
      </>
    );
  }

  return (
    <>
      <ExerciseShell
        prompt={item.exercise.prompt}
        progress={progress}
        hearts={null}
        onClose={quit.requestQuit}
        {...(awaiting ? {} : { ctaLabel: t('lesson.next') })}
        ctaDisabled={awaiting && (draft === null || isPending || isError)}
        onCheck={awaiting ? onCheck : onNext}
        {...(data !== undefined
          ? {
              feedbackTone: data.correct ? ('success' as const) : ('danger' as const),
              feedback: <AnswerFeedback graded={data} exercise={item.exercise} />,
            }
          : {})}
        dockNote={
          isError && data === undefined ? (
            <AnswerProblem error={error} onRetry={onRetryGrade} />
          ) : null
        }
        testID="vocab-deck-exercise"
      >
        <ExerciseBody
          key={itemKey ?? item.itemId}
          exercise={item.exercise}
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

/** The first sight of a word: the same fields the pack's mnemonic view shows. */
function NewWordCard({ word }: { readonly word: VocabPackWord }): React.ReactElement {
  const { t } = useLocale();
  return (
    <Card>
      <Stack gap={4}>
        <Stack gap={1}>
          <Text token="title-l">{word.lemma}</Text>
          {word.ipaGb !== null ? (
            <Text token="body-s" color="text/secondary">
              {word.ipaGb}
            </Text>
          ) : null}
          {word.glossBn !== null ? <Text token="body-l">{word.glossBn}</Text> : null}
        </Stack>
        <Stack gap={2}>
          <Text token="label-m" color="text/secondary">
            {t('vocab.definition')}
          </Text>
          <Text token="body-m">{word.definitionEn}</Text>
        </Stack>
        {word.example !== null ? (
          <Stack gap={2}>
            <Text token="label-m" color="text/secondary">
              {t('vocab.example')}
            </Text>
            <Text token="body-m">{word.example}</Text>
          </Stack>
        ) : null}
        {word.mnemonic !== null ? (
          <Stack gap={2}>
            <Text token="label-m" color="text/secondary">
              {t('vocab.mnemonic')}
            </Text>
            <Text token="body-m">{word.mnemonic.body}</Text>
          </Stack>
        ) : null}
      </Stack>
    </Card>
  );
}

function AnswerFeedback({
  graded,
  exercise,
}: {
  readonly graded: GradeCardResponse;
  readonly exercise: VocabDeckItem['exercise'];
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

function StudyFrame({ children }: { readonly children: React.ReactNode }): React.ReactElement {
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

function EndCard({
  title,
  detail,
  onBack,
}: {
  readonly title: string;
  readonly detail?: string;
  readonly onBack: () => void;
}): React.ReactElement {
  const { t } = useLocale();
  return (
    <Card>
      <Stack gap={3}>
        <Text token="title-m">{title}</Text>
        {detail !== undefined ? (
          <Text token="body-l" color="text/secondary">
            {detail}
          </Text>
        ) : null}
        <Button label={t('vocab.deck.backToPack')} onPress={onBack} />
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
