import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BackHandler, Platform, ScrollView, View } from 'react-native';
import { Link, useLocalSearchParams, useRouter, type Href } from 'expo-router';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  AchievementBadge,
  BottomSheet,
  Box,
  Button,
  Card,
  ExerciseShell,
  HStack,
  Icon,
  Stack,
  Text,
  TextSkeleton,
  Toast,
  useLocale,
  useTheme,
} from '@boro/ui';
import { problemCodeKey } from '@boro/i18n';
import type {
  CompleteSessionRequest,
  CompleteSessionResponse,
  HeartsState,
  QueueItem,
  SubmitAnswerRequest,
  SubmitAnswerResponse,
  SubmittedAnswer,
} from '@boro/schemas';
import {
  ApiError,
  completeSession,
  createSession,
  getAchievements,
  getPath,
  newIdempotencyKey,
  submitAnswer,
} from '../../src/api/client';
import {
  advanceToast,
  mapUnlocks,
  toastQueue,
  type ToastQueue,
  type MappedUnlock,
} from '../../src/achievements/unlocks';
import { apiConfig } from '../../src/api/config';
import { ExerciseBody } from '../../src/exercise/ExerciseBody';
import { ANSWER_SCROLL_TAPS } from '../../src/exercise/keyboard';
import {
  answerRequest,
  completionBody,
  elapsedMs,
  revealedAnswerLabel,
  type SolvedAttempt,
} from '../../src/exercise/answer';
import { isServerGraded } from '../../src/exercise/types';
import {
  ExplainButton,
  LessonExplainSheet,
  useExplanationSheet,
} from '../../src/lesson/ExplainHost';
import {
  applyOutcome,
  currentEntry,
  displayedProgress,
  isQueueFinished,
  startQueue,
  type LessonQueue,
} from '../../src/lesson/queue';
import { nextReviewLabel } from '../../src/lesson/due';
import {
  checkpointView,
  feedbackKey,
  heartRowCount,
  nextStep,
  stageChanged,
  type CheckpointView,
} from '../../src/lesson/results';
import { nextRun, shownRun } from '../../src/lesson/run';
import { reviewErrorKey } from '../../src/review/session';

/**
 * A whole lesson: every queued item, in the ten graded types, then
 * `complete` and the results. A wrong answer is shown and asked again at the
 * end of the queue; the lesson ends only when nothing remains (P37).
 *
 * Idempotency keys are minted when an attempt or the completion starts, and held
 * with the body across retries. They are never minted inside the mutation.
 */
export default function LessonScreen(): React.ReactElement {
  const { t } = useLocale();
  const { id } = useLocalSearchParams<{ id: string }>();

  // One key and one body per screen visit, held across query retries: a retry is
  // the same request, so the server answers with the same session (`05 §4.3`).
  const startKeyRef = useRef<string>(newIdempotencyKey());
  const startBodyRef = useRef({
    lessonId: id,
    mode: 'normal' as const,
    clientStartedAt: new Date().toISOString(),
    tzOffsetMinutes: -new Date().getTimezoneOffset(),
  });

  const session = useQuery({
    queryKey: ['lesson-session', id, startKeyRef.current],
    queryFn: () => createSession(apiConfig(), startBodyRef.current, startKeyRef.current),
    retry: 1,
  });

  const sessionId = session.data?.sessionId ?? null;
  const [queue, setQueue] = useState<LessonQueue<QueueItem> | null>(null);
  const [queueSession, setQueueSession] = useState<string | null>(null);
  const [hearts, setHearts] = useState<HeartsState | null>(null);
  const [stuck, setStuck] = useState(false);
  const [run, setRun] = useState(0);
  const [quitOpen, setQuitOpen] = useState(false);
  const router = useRouter();

  if (session.data !== undefined && sessionId !== queueSession) {
    setQueueSession(sessionId);
    setQueue(startQueue(session.data.items));
    setHearts(session.data.hearts);
  }

  const entry = queue === null ? undefined : currentEntry(queue);
  const identity = entry === undefined ? null : `${entry.item.itemId}:${entry.attemptNo}`;

  // A re-asked item is a new attempt, so it gets a new key. A retry of the same
  // attempt reuses the key and the body captured on the first check.
  const keyRef = useRef<string | null>(null);
  const attemptBodyRef = useRef<SubmitAnswerRequest | null>(null);
  const attemptIdentity = useRef<string | null>(null);
  const startedAt = useRef(0);
  const solvedRef = useRef<Map<string, SolvedAttempt>>(new Map());
  const consumed = useRef<SubmitAnswerResponse | null>(null);
  const completeKeyRef = useRef<string | null>(null);
  const completeBodyRef = useRef<CompleteSessionRequest | null>(null);

  if (identity !== attemptIdentity.current) {
    attemptIdentity.current = identity;
    attemptBodyRef.current = null;
    if (identity !== null) {
      keyRef.current = newIdempotencyKey();
      startedAt.current = Date.now();
    }
  }

  const [draftIdentity, setDraftIdentity] = useState<string | null>(null);
  const [draft, setDraft] = useState<SubmittedAnswer | null>(null);
  if (identity !== draftIdentity) {
    setDraftIdentity(identity);
    setDraft(null);
  }

  const answer = useMutation<SubmitAnswerResponse, ApiError, SubmitAnswerRequest>({
    mutationFn: (body) => {
      const key = keyRef.current;
      if (key === null || session.data === undefined) throw new Error('no attempt');
      return submitAnswer(apiConfig(), session.data.sessionId, body, key);
    },
    onSuccess: (res) => setHearts(res.hearts),
  });
  const {
    mutate: submit,
    reset: resetAnswer,
    isPending: answerPending,
    isError: answerFailed,
    data: graded,
    error: answerErr,
  } = answer;

  const complete = useMutation<CompleteSessionResponse, ApiError, void>({
    mutationFn: () => {
      const key = completeKeyRef.current;
      const body = completeBodyRef.current;
      if (key === null || body === null || session.data === undefined) {
        throw new Error('no completion');
      }
      return completeSession(apiConfig(), session.data.sessionId, body, key);
    },
  });
  const {
    mutate: finish,
    isPending: finishPending,
    isError: finishFailed,
    data: results,
    error: finishErr,
  } = complete;

  const onAnswer = useCallback((next: SubmittedAnswer | null) => {
    setDraft(next);
  }, []);

  const onCheck = useCallback(() => {
    if (entry === undefined || draft === null || keyRef.current === null) return;
    // The ref is set before the request leaves, so a second tap cannot build a
    // different body for the same key.
    if (attemptBodyRef.current !== null || answerPending) return;
    const body = answerRequest({
      itemId: entry.item.itemId,
      answer: draft,
      elapsedMs: elapsedMs(startedAt.current, Date.now()),
      attemptNo: entry.attemptNo,
      clientTs: new Date().toISOString(),
      tzOffsetMinutes: -new Date().getTimezoneOffset(),
    });
    attemptBodyRef.current = body;
    submit(body);
  }, [entry, draft, answerPending, submit]);

  const onRetryAnswer = useCallback(() => {
    const body = attemptBodyRef.current;
    if (body === null || answerPending) return;
    submit(body);
  }, [answerPending, submit]);

  const onContinue = useCallback(() => {
    if (queue === null || graded === undefined || entry === undefined) return;
    if (consumed.current === graded) return;
    consumed.current = graded;
    setRun((current) => nextRun(current, graded.correct, entry.attemptNo));
    if (graded.correct) {
      solvedRef.current.set(entry.item.itemId, {
        attempts: entry.attemptNo,
        elapsedMs: attemptBodyRef.current?.elapsedMs ?? 0,
      });
    }
    const next = applyOutcome(queue, graded.correct);
    if (isQueueFinished(next) && next.total > 0 && session.data !== undefined) {
      if (completeBodyRef.current === null) {
        const body = completionBody(
          session.data.items.map((item) => ({
            itemId: item.itemId,
            skillKey: item.exercise.skillKey,
          })),
          solvedRef.current,
          new Date().toISOString(),
          -new Date().getTimezoneOffset(),
        );
        // Nothing to send, so no key is minted. The session stays open on the
        // server (P37); the screen sends the learner home rather than invent a skip.
        if (body === null) {
          setStuck(true);
          return;
        }
        completeKeyRef.current = newIdempotencyKey();
        completeBodyRef.current = body;
      }
      setQueue(next);
      resetAnswer();
      finish();
      return;
    }
    setQueue(next);
    resetAnswer();
  }, [queue, graded, entry, session.data, resetAnswer, finish]);

  const onRetryFinish = useCallback(() => {
    if (finishPending || completeBodyRef.current === null) return;
    finish();
  }, [finishPending, finish]);

  const loading = session.data === undefined && (session.isPending || session.isFetching);
  const outOfHearts =
    answerFailed && answerErr instanceof ApiError && answerErr.code === 'OUT_OF_HEARTS';

  // Hooks before any early return — the sheet state follows the graded answer.
  const explain = useExplanationSheet(graded, identity);

  // `04 §6.9`: leaving a lesson asks first — ✕ and Android back alike. Results and
  // error states have nothing to lose, so back works normally there.
  const inExercise = results === undefined && entry !== undefined && !stuck;
  useEffect(() => {
    // The hardware back button is Android's; elsewhere there is nothing to intercept.
    if (!inExercise || Platform.OS !== 'android') return undefined;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      setQuitOpen(true);
      return true;
    });
    return () => sub.remove();
  }, [inExercise]);
  const onQuit = useCallback(() => {
    setQuitOpen(false);
    if (router.canGoBack()) router.back();
    else router.replace('/');
  }, [router]);

  if (loading) {
    return (
      <LessonFrame>
        <LoadingCard />
      </LessonFrame>
    );
  }

  if (session.isError || session.data === undefined || queue === null) {
    return (
      <LessonFrame>
        <ProblemCard error={session.error} onRetry={() => void session.refetch()} />
      </LessonFrame>
    );
  }

  if (results !== undefined) {
    return (
      <ResultsFrame
        overlay={
          results.achievementsUnlocked.length > 0 ? (
            <UnlockToasts ids={results.achievementsUnlocked} />
          ) : null
        }
      >
        <Results data={results} />
      </ResultsFrame>
    );
  }

  if (stuck) {
    return (
      <LessonFrame>
        <ProblemCard error={null} onRetry={() => undefined} home />
      </LessonFrame>
    );
  }

  if (isQueueFinished(queue)) {
    return (
      <LessonFrame>
        {finishFailed ? (
          <ProblemCard error={finishErr} onRetry={onRetryFinish} />
        ) : (
          <ResultsSkeleton />
        )}
      </LessonFrame>
    );
  }

  if (outOfHearts) {
    return (
      <LessonFrame>
        <OutOfHearts />
      </LessonFrame>
    );
  }

  if (entry === undefined) {
    return (
      <LessonFrame>
        <ProblemCard error={null} onRetry={() => void session.refetch()} />
      </LessonFrame>
    );
  }

  const supported = isServerGraded(entry.item.exercise.type);
  const awaiting = graded === undefined;

  return (
    <>
      <ExerciseShell
        prompt={entry.item.exercise.prompt}
        progress={displayedProgress(queue.solved, queue.total, graded?.correct === true)}
        run={shownRun(run, graded, entry.attemptNo)}
        hearts={heartRowCount(hearts)}
        onClose={() => setQuitOpen(true)}
        {...(awaiting ? {} : { ctaLabel: t('lesson.continue') })}
        ctaDisabled={awaiting && (draft === null || answerPending || answerFailed || !supported)}
        onCheck={awaiting ? onCheck : onContinue}
        {...(graded !== undefined
          ? {
              feedbackTone: graded.correct ? ('success' as const) : ('danger' as const),
              feedback: (
                <AnswerFeedback
                  graded={graded}
                  exercise={entry.item.exercise}
                  onExplain={explain.explanationId !== null ? explain.openSheet : null}
                />
              ),
            }
          : {})}
        dockNote={
          answerFailed && !outOfHearts ? (
            <AnswerProblem error={answerErr} onRetry={onRetryAnswer} />
          ) : !supported ? (
            <HomeButton />
          ) : null
        }
      >
        <ExerciseBody
          key={identity ?? entry.item.itemId}
          exercise={entry.item.exercise}
          disabled={answerPending || !awaiting || !supported}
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

      <LessonExplainSheet
        open={explain.open}
        explanationId={explain.explanationId}
        onClose={explain.closeSheet}
      />
      <QuitSheet open={quitOpen} onStay={() => setQuitOpen(false)} onQuit={onQuit} />
    </>
  );
}

function LessonFrame({ children }: { readonly children: React.ReactNode }): React.ReactElement {
  const theme = useTheme();
  return (
    <ScrollView
      keyboardShouldPersistTaps={ANSWER_SCROLL_TAPS}
      style={{ backgroundColor: theme.colors['bg/page'] }}
    >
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

function ResultsSkeleton(): React.ReactElement {
  return (
    <Card>
      <Stack gap={3}>
        <TextSkeleton lineHeight={28} lines={1} />
        <TextSkeleton lineHeight={26} lines={4} gap={3} />
      </Stack>
    </Card>
  );
}

function AnswerFeedback({
  graded,
  exercise,
  onExplain,
}: {
  readonly graded: SubmitAnswerResponse;
  readonly exercise: QueueItem['exercise'];
  /** Null when the answer carried no explanation id — no button. */
  readonly onExplain: (() => void) | null;
}): React.ReactElement {
  const copy = useLocale();
  const { t } = copy;
  const revealed = graded.correct ? null : revealedAnswerLabel(exercise, graded);
  const due = graded.srsUpdate?.due;
  const dueLine = due !== undefined ? nextReviewLabel(due, Date.now(), copy) : null;
  const tone = graded.correct ? 'success/text' : 'danger/text';
  // Lives in the tinted action dock (`04 §6.9`) — no card of its own.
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
      {dueLine !== null ? (
        <Text token="body-s" color="text/secondary">
          {`${t('review.nextDue')} · ${dueLine}`}
        </Text>
      ) : null}
      {onExplain !== null ? <ExplainButton onPress={onExplain} /> : null}
    </Stack>
  );
}

/** A failed answer, in the dock (`04 §6.11`) — retry here; ✕ is always the way out. */
function AnswerProblem({
  error,
  onRetry,
}: {
  readonly error: unknown;
  readonly onRetry: () => void;
}): React.ReactElement {
  const { t } = useLocale();
  return (
    <HStack gap={3} align="center">
      <Stack grow>
        <Text token="body-m">{t(reviewErrorKey(error))}</Text>
      </Stack>
      <Button variant="secondary" size="md" label={t('error.retryShort')} onPress={onRetry} />
    </HStack>
  );
}

/** "পাঠ ছেড়ে যাবে?" — staying is the primary action (`04 §6.9`). */
function QuitSheet({
  open,
  onStay,
  onQuit,
}: {
  readonly open: boolean;
  readonly onStay: () => void;
  readonly onQuit: () => void;
}): React.ReactElement {
  const { t } = useLocale();
  return (
    <BottomSheet
      visible={open}
      onClose={onStay}
      accessibilityLabel={t('lesson.quitTitle')}
      testID="lesson-quit"
    >
      <Stack gap={4}>
        <Text token="title-m">{t('lesson.quitTitle')}</Text>
        <Text token="body-m" color="text/secondary">
          {t('lesson.quitBody')}
        </Text>
        <Button variant="slab" size="lg" label={t('lesson.continue')} onPress={onStay} />
        <Button variant="plain" size="lg" label={t('lesson.quitConfirm')} onPress={onQuit} />
      </Stack>
    </BottomSheet>
  );
}

function Results({ data }: { readonly data: CompleteSessionResponse }): React.ReactElement {
  const copy = useLocale();
  const { t } = copy;
  const checkpoint = data.checkpoint;
  // Titles come from the same path query the map uses. Only a fail with repair
  // ids needs them; a pass, or a lesson that is not a checkpoint, does not fetch.
  // TODO(spec): GQ25 does not say what to show while that read is in flight or
  // when it fails. The score and the calm line stay; a lesson is offered only
  // once it can be named, so a failed read leaves no repair buttons.
  const wantsRepairs =
    checkpoint !== null && !checkpoint.passed && checkpoint.repairLessonIds.length > 0;
  const path = useQuery({
    queryKey: ['learn', 'path'],
    queryFn: () => getPath(apiConfig()),
    enabled: wantsRepairs,
    retry: 1,
  });
  const step = nextStep(data.nextSuggestion);
  const view = checkpointView(checkpoint, path.data ?? null, copy);
  const tree = data.tree;
  return (
    <Card>
      <Stack gap={3}>
        <Text token="title-m">{t('lesson.complete')}</Text>
        {view !== null ? <CheckpointBlock view={view} /> : null}
        <Text token="body-l">{t('lesson.xpEarned', { xp: data.xp.total })}</Text>
        <Text token="body-l">{t('lesson.pearlsEarned', { count: data.pearls })}</Text>
        <Text token="body-l">{t('streak.days', { count: data.streak.currentLength })}</Text>
        {tree !== null ? (
          <Text token="body-l">{t('lesson.gpEarned', { gp: tree.gpAwarded })}</Text>
        ) : null}
        {tree !== null && stageChanged(tree) ? (
          <Stack gap={2}>
            <Text token="body-l">{t('forest.stageUp')}</Text>
            <Text token="body-m" color="text/secondary">
              {t('a11y.treeStage', { stage: tree.stageAfter })}
            </Text>
          </Stack>
        ) : null}
        <Text token="body-m" color="text/secondary">
          {t('lesson.dailyGoal', {
            earned: data.dailyGoal.earnedXp,
            target: data.dailyGoal.targetXp,
          })}
        </Text>
        <Link href={step.href as Href} asChild>
          <Button variant="slab" size="lg" label={t(step.labelKey)} />
        </Link>
      </Stack>
    </Card>
  );
}

/**
 * Score and pass or fail, above the XP lines. Repair lessons are secondary;
 * the next-step button below them stays the primary action (GQ25).
 * A failed path read leaves this block without buttons — the path is not blocked.
 */
function CheckpointBlock({ view }: { readonly view: CheckpointView }): React.ReactElement {
  return (
    <Stack gap={3}>
      <Text token="title-s" accessibilityRole="header">
        {view.heading}
      </Text>
      <Text token="body-l">{view.scoreLabel}</Text>
      <Text token="body-l">{view.outcome}</Text>
      {view.repairs.map((item) => (
        <Link key={item.lessonId} href={item.href as Href} asChild>
          <Button variant="secondary" size="lg" label={item.label} />
        </Link>
      ))}
    </Stack>
  );
}

function OutOfHearts(): React.ReactElement {
  const { t } = useLocale();
  return (
    <Card>
      <Stack gap={3}>
        <Text token="body-m">{t(problemCodeKey('OUT_OF_HEARTS'))}</Text>
        <HomeButton />
      </Stack>
    </Card>
  );
}

function HomeButton(): React.ReactElement {
  const { t } = useLocale();
  return (
    <Link href="/" asChild>
      <Button variant="slab" size="lg" label={t('lesson.goHome')} />
    </Link>
  );
}

function ProblemCard({
  error,
  onRetry,
  home = false,
}: {
  readonly error: unknown;
  readonly onRetry: () => void;
  readonly home?: boolean;
}): React.ReactElement {
  const { t } = useLocale();
  return (
    <Card>
      <Stack gap={3}>
        <Text token="body-m">{t(reviewErrorKey(error))}</Text>
        {home ? <HomeButton /> : <Button label={t('error.retry')} onPress={onRetry} />}
      </Stack>
    </Card>
  );
}

/**
 * The results scroll, with the unlock toast as a sibling so it stays at the
 * top of the safe area instead of scrolling away with the card.
 */
function ResultsFrame({
  children,
  overlay,
}: {
  readonly children: React.ReactNode;
  readonly overlay: React.ReactNode;
}): React.ReactElement {
  const theme = useTheme();
  return (
    <View style={{ flex: 1, backgroundColor: theme.colors['bg/page'] }}>
      <ScrollView style={{ flex: 1, backgroundColor: theme.colors['bg/page'] }}>
        <Box padding={5}>
          <Stack gap={7}>{children}</Stack>
        </Box>
      </ScrollView>
      {overlay}
    </View>
  );
}

/**
 * One toast per id in `achievementsUnlocked`, in that order. The ids are not
 * keys (GQ22), so this reads the achievements catalogue and skips an id it
 * cannot name. A failed read shows no toast — the results card stands on its
 * own. `staleTime: 0` because this call happens after the unlock was written;
 * a minute-fresh cache would still be the pre-lesson list.
 *
 * `key` remounts the toast so its dismiss timer starts over for the next one.
 */
function UnlockToasts({ ids }: { readonly ids: readonly string[] }): React.ReactElement | null {
  const list = useQuery({
    queryKey: ['achievements'],
    queryFn: () => getAchievements(apiConfig()),
    staleTime: 0,
    retry: 1,
  });

  const mapped = useMemo(
    () => (list.data === undefined ? [] : mapUnlocks(ids, list.data.achievements)),
    [ids, list.data],
  );
  const signature = mapped.map((item) => item.id).join('\0');
  const [shownFor, setShownFor] = useState<string | null>(null);
  const [queue, setQueue] = useState<ToastQueue<MappedUnlock>>(() => toastQueue([]));

  if (list.data !== undefined && shownFor !== signature) {
    setShownFor(signature);
    setQueue(toastQueue(mapped));
  }

  const onDismiss = useCallback(() => {
    setQueue((current) => advanceToast(current));
  }, []);

  const { t } = useLocale();
  const current = queue.current;
  if (current === null) return null;
  const title = t(current.titleKey);
  return (
    <Toast
      key={current.id}
      accessibilityLabel={t('achievement.unlockedNamed', { title })}
      onDismiss={onDismiss}
    >
      <HStack gap={3} align="center">
        <AchievementBadge
          tier={current.tier}
          category={current.category}
          locked={false}
          size="sm"
          accessibilityLabel={title}
        />
        <Stack gap={1} grow>
          <Text token="label-m">{t('achievement.unlocked')}</Text>
          <Text token="title-s">{title}</Text>
        </Stack>
      </HStack>
    </Toast>
  );
}
