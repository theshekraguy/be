import { useCallback, useEffect, useRef, useState } from 'react';
import { ScrollView } from 'react-native';
import { useMutation, useQuery, type QueryKey } from '@tanstack/react-query';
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
  VocabDeckResponse,
  VocabPackWord,
} from '@boro/schemas';
import type { BnKey } from '@boro/i18n';
import { typography } from '@boro/tokens';
import { apiConfig } from '../api/config';
import { learnerDate } from '../copy';
import { gradeCard, gradeNewSense, newIdempotencyKey } from '../api/client';
import type { ApiError } from '../api/client';
import { ExerciseBody } from '../exercise/ExerciseBody';
import { answerRequest, elapsedMs, revealedAnswerLabel } from '../exercise/answer';
import { useGradeCue } from '../exercise/useGradeCue';
import { AnswerProblem } from '../flow/AnswerProblem';
import { QuitSheet, useQuitConfirmation } from '../flow/quit';
import { sectionPending, sectionView } from '../home/state';
import { feedbackKey } from '../lesson/results';
import { isNetworkFailure } from '../net/connectivity';
import { reviewCopy, reviewErrorKey } from '../review/session';
import {
  EMPTY_TALLY,
  deckEmptyKey,
  deckItemKey,
  deckNextReview,
  deckProgress,
  firstStep,
  newWordCard,
  nextTally,
  playableDeck,
  type DeckStep,
  type DeckTally,
} from './deck';

const TITLE_LINE = typography['title-m'].lineHeightBn ?? typography['title-m'].lineHeight;
const BODY_LINE = typography['body-l'].lineHeightBn ?? typography['body-l'].lineHeight;

/** What a deck needs from its response: the pack deck and the My Words deck both fit. */
export type StudyDeckData = Pick<
  VocabDeckResponse,
  'items' | 'newAvailable' | 'newCardsAllowedToday' | 'nextDueAt'
>;

export interface DeckStudyProps {
  readonly queryKey: QueryKey;
  readonly fetchDeck: () => Promise<StudyDeckData>;
  /** The end card's sentences and its back button. */
  readonly copy: { readonly empty: BnKey; readonly done: BnKey; readonly back: BnKey };
  readonly onBack: () => void;
  /** Once per visit, when the deck arrives: what the server served. */
  readonly onStarted: (served: { readonly dueCount: number; readonly newCount: number }) => void;
  /** Once, when the last item is past and at least one was answered. */
  readonly onCompleted: (tally: DeckTally) => void;
}

/**
 * A deck studied as a Flow screen (`04 §6.7`, §6.9), built like the review session —
 * a vocabulary pack (`03 LB-3`, P114) or My Words (P123).
 *
 * Due cards first, then new words. A new word is shown once — the word, its Bangla
 * glosses, mnemonic, example and, last, its English definition (P158) — then asked as
 * a recognition item. Every
 * answer is graded on the server and written to the one SRS store (I3): a due card
 * through the review route, a new word through the sense route, which creates its
 * card. Hearts stay off and a miss is not asked again, as in review.
 *
 * One idempotency key per item, minted when the item is shown and held across
 * retries. The deck is fetched once per visit and not refetched under the learner.
 * Online only: offline is the app's one banner (`04 §6.11`) and a failed answer
 * retries in the dock.
 */
export function DeckStudy({
  queryKey,
  fetchDeck,
  copy: deckCopy,
  onBack,
  onStarted,
  onCompleted,
}: DeckStudyProps): React.ReactElement {
  const copy = useLocale();
  const { t } = copy;

  const deck = useQuery({
    queryKey,
    queryFn: fetchDeck,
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
  // The lesson's right/wrong haptic and sound, through the same settings (P113, P159).
  useGradeCue(data);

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
    if (started.current || deck.data === undefined) return;
    started.current = true;
    const served = playableDeck(deck.data.items);
    onStarted({
      dueCount: served.filter((i) => i.kind === 'review').length,
      newCount: served.filter((i) => i.kind === 'new').length,
    });
  }, [deck.data, onStarted]);

  // Once, when the last item is past: counts and the review badge moved.
  const completed = useRef(false);
  useEffect(() => {
    if (completed.current || !finished || tally.answered === 0) return;
    completed.current = true;
    onCompleted(tally);
  }, [finished, tally, onCompleted]);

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
          <EndCard
            title={t(deckEmptyKey(deck.data, deckCopy.empty))}
            {...nextReviewDetail(copy, deck.data.nextDueAt)}
            backLabel={t(deckCopy.back)}
            onBack={onBack}
          />
        ) : (
          <EndCard
            title={t(deckCopy.done)}
            backLabel={t(deckCopy.back)}
            detail={reviewCopy(copy, 'review.sessionXp', { xp: tally.totalXp })}
            onBack={onBack}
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

/**
 * The first sight of a word (P158): its Bangla meanings first and large, then the
 * authored mnemonic, then the example with its Bangla; the English definition last and
 * small, unless it is the only meaning there is (`newWordCard`).
 */
function NewWordCard({ word }: { readonly word: VocabPackWord }): React.ReactElement {
  const { t } = useLocale();
  const card = newWordCard(word);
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
        </Stack>
        {card.glosses.length > 0 ? (
          <Stack gap={1} testID="vocab-deck-glosses">
            {card.glosses.map((gloss) => (
              <Text key={gloss} token="title-m">
                {gloss}
              </Text>
            ))}
          </Stack>
        ) : (
          <Stack gap={2}>
            <Text token="label-m" color="text/secondary">
              {t('vocab.definition')}
            </Text>
            <Text token="body-l">{card.definition.text}</Text>
          </Stack>
        )}
        {card.mnemonic !== null ? (
          <Stack gap={2}>
            <Text token="label-m" color="text/secondary">
              {t('vocab.mnemonic')}
            </Text>
            <Text token="body-m">{card.mnemonic}</Text>
          </Stack>
        ) : null}
        {card.example !== null ? (
          <Stack gap={2}>
            <Text token="label-m" color="text/secondary">
              {t('vocab.example')}
            </Text>
            <Text token="body-m">{card.example.en}</Text>
            {card.example.bn !== null ? (
              <Text token="body-m" color="text/secondary">
                {card.example.bn}
              </Text>
            ) : null}
          </Stack>
        ) : null}
        {card.definition.leads ? null : (
          <Stack gap={1}>
            <Text token="label-s" color="text/secondary">
              {t('vocab.definitionEn')}
            </Text>
            <Text token="body-s" color="text/secondary">
              {card.definition.text}
            </Text>
          </Stack>
        )}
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

/** "Next review: …" under an empty deck's title, when a card is waiting (P130). */
function nextReviewDetail(
  copy: ReturnType<typeof useLocale>,
  nextDueAt: string | null,
): { detail?: string } {
  const next = deckNextReview(nextDueAt, new Date());
  if (next === null) return {};
  if (next.kind === 'today') return { detail: copy.t('vocab.deck.nextReviewToday') };
  return { detail: copy.t('vocab.deck.nextReviewOn', { date: learnerDate(copy, next.day) }) };
}

function EndCard({
  title,
  detail,
  backLabel,
  onBack,
}: {
  readonly title: string;
  readonly detail?: string;
  readonly backLabel: string;
  readonly onBack: () => void;
}): React.ReactElement {
  return (
    <Card>
      <Stack gap={3}>
        <Text token="title-m">{title}</Text>
        {detail !== undefined ? (
          <Text token="body-l" color="text/secondary">
            {detail}
          </Text>
        ) : null}
        <Button label={backLabel} onPress={onBack} />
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
