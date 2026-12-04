import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ScrollView } from 'react-native';
import { Link, useLocalSearchParams, type Href } from 'expo-router';
import { useMutation, useQuery } from '@tanstack/react-query';
import {
  AchievementBadge,
  Box,
  Button,
  Card,
  ExerciseShell,
  HStack,
  Icon,
  Mascot,
  PopIn,
  Stack,
  Text,
  TextSkeleton,
  Toast,
  useLocale,
  useTheme,
} from '@boro/ui';
import { problemCodeKey } from '@boro/i18n';
import { moment } from '@boro/tokens';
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
import { badgeArt } from '../../src/achievements/art';
import { MASCOTS } from '../../src/mascots/art';
import { playSfx } from '../../src/platform/sfx';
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
import { useGradeCue } from '../../src/exercise/useGradeCue';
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
  leaveFinishedLesson,
  nextStep,
  type CheckpointView,
} from '../../src/lesson/results';
import { nextRun, shownRun } from '../../src/lesson/run';
import { AnswerProblem } from '../../src/flow/AnswerProblem';
import { Celebration } from '../../src/lesson/Celebration';
import { QuitSheet, useQuitConfirmation } from '../../src/flow/quit';
import { reviewErrorKey } from '../../src/review/session';
import {
  answerOffline,
  completeOffline,
  startLesson,
  type Started,
} from '../../src/lesson/offlinePlay';
import { findPackForLesson } from '../../src/offline/packs';
import { queueOffline } from '../../src/offline/outboxSync';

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

  // One start per screen visit: a refetch (focus, retry) must neither open a second
  // offline session nor queue a second `session.create` (P105).
  const startedRef = useRef<Promise<Started> | null>(null);
  const started = useQuery({
    queryKey: ['lesson-session', id, startKeyRef.current],
    queryFn: () => {
      startedRef.current ??= startLesson(startBodyRef.current, {
        createOnline: () => createSession(apiConfig(), startBodyRef.current, startKeyRef.current),
        findPack: findPackForLesson,
        queue: queueOffline,
        newSessionId: newIdempotencyKey,
      }).catch((err: unknown) => {
        startedRef.current = null;
        throw err;
      });
      return startedRef.current;
    },
    retry: 1,
  });
  const session = { ...started, data: started.data?.session };
  const offline = started.data?.mode === 'offline' ? started.data.lesson : null;

  const sessionId = session.data?.sessionId ?? null;
  const [queue, setQueue] = useState<LessonQueue<QueueItem> | null>(null);
  const [queueSession, setQueueSession] = useState<string | null>(null);
  const [hearts, setHearts] = useState<HeartsState | null>(null);
  const [stuck, setStuck] = useState(false);
  const [run, setRun] = useState(0);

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
      if (offline !== null) return answerOffline(offline, body, { queue: queueOffline });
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
  useGradeCue(graded);

  // `null` is an offline completion: queued, and rewarded when it syncs (P105).
  const complete = useMutation<CompleteSessionResponse | null, ApiError, void>({
    mutationFn: async () => {
      const key = completeKeyRef.current;
      const body = completeBodyRef.current;
      if (key === null || body === null || session.data === undefined) {
        throw new Error('no completion');
      }
      if (offline !== null) {
        await completeOffline(offline, body, { queue: queueOffline });
        return null;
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
  const quit = useQuitConfirmation(inExercise);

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
        <ProblemCard error={started.error} onRetry={() => void started.refetch()} />
      </LessonFrame>
    );
  }

  if (results === null) {
    return (
      <LessonFrame>
        <OfflineDone />
      </LessonFrame>
    );
  }

  if (results !== undefined) {
    return <Results data={results} />;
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
        <ProblemCard error={null} onRetry={() => void started.refetch()} />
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
        onClose={quit.requestQuit}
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
      <QuitSheet open={quit.open} onStay={quit.stay} onQuit={quit.quit} />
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
  const { t } = useLocale();
  // `04 §5.3`: past `loadingMascotAfterMs`, Chingri keeps the learner company. The
  // skeleton stays: it is the layout, and Chingri is only company.
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    const id = setTimeout(() => setSlow(true), moment.loadingMascotAfterMs);
    return () => clearTimeout(id);
  }, []);
  return (
    <Stack gap={5}>
      <Card>
        <Stack gap={4}>
          <TextSkeleton lineHeight={28} lines={2} />
          <TextSkeleton lineHeight={26} lines={4} gap={3} />
        </Stack>
      </Card>
      {slow ? (
        <PopIn kind="rise">
          <HStack gap={3} align="center" testID="lesson-loading-chingri">
            <Mascot art={MASCOTS.chingri} size="sm" />
            <Text token="body-m" color="text/secondary">
              {t('loading.chingri')}
            </Text>
          </HStack>
        </PopIn>
      ) : null}
    </Stack>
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
  const body = (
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
  if (graded.correct) return body;
  // `04 §5.3` "Answer wrong": Chingri peeks in from the bottom-left. Chingri takes
  // the blame for mistakes (`04 §1.2`), so the miss reads as shared, not scolded.
  return (
    <HStack gap={3} align="flex-end">
      <PopIn kind="rise" testID="lesson-wrong-chingri">
        <Mascot art={MASCOTS.chingri} size="sm" />
      </PopIn>
      {/* `flex: 1` lets the column shrink to the space beside Chingri, so a long
          answer wraps instead of running off the screen. */}
      <Stack gap={0} style={{ flex: 1 }}>
        {body}
      </Stack>
    </HStack>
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
  return (
    <Celebration
      data={data}
      overlay={
        data.achievementsUnlocked.length > 0 ? (
          <UnlockToasts ids={data.achievementsUnlocked} />
        ) : null
      }
      extra={view !== null ? <CheckpointBlock view={view} /> : null}
      action={
        <Link href={step.href as Href} {...leaveFinishedLesson(step.href)} asChild>
          <Button variant="slab" size="lg" label={t(step.labelKey)} testID="results-next" />
        </Link>
      }
    />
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
      {/* Kakra, the examiner, appears only for checkpoints and exams (`04 §1.2`). */}
      <HStack gap={3} align="center">
        <Mascot art={MASCOTS.kakra} size="sm" testID="checkpoint-kakra" />
        <Text token="title-s" accessibilityRole="header">
          {view.heading}
        </Text>
      </HStack>
      <Text token="body-l">{view.scoreLabel}</Text>
      <Text token="body-l">{view.outcome}</Text>
      {view.repairs.map((item) => (
        <Link
          key={item.lessonId}
          href={item.href as Href}
          {...leaveFinishedLesson(item.href)}
          asChild
        >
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

/**
 * The end of a lesson played offline (P105). Nothing earned is shown: the server
 * computes it when the lesson syncs, and a number shown now could go down later,
 * which `05 §8.3` forbids without the sync indicator.
 */
function OfflineDone(): React.ReactElement {
  const { t } = useLocale();
  return (
    <Card>
      <Stack gap={4}>
        <Text token="title-m" accessibilityRole="header">
          {t('lesson.offlineDoneTitle')}
        </Text>
        <Text token="body-m">{t('lesson.offlineDoneBody')}</Text>
        <HomeButton />
      </Stack>
    </Card>
  );
}

function HomeButton(): React.ReactElement {
  const { t } = useLocale();
  return (
    <Link href="/" {...leaveFinishedLesson('/')} asChild>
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
  const currentId = current?.id ?? null;
  // `25 §5` #9: each unlock toast arrives with the achievement flourish.
  useEffect(() => {
    if (currentId !== null) playSfx('achievement');
  }, [currentId]);
  if (current === null) return null;
  const title = t(current.titleKey);
  return (
    <Toast
      key={current.id}
      layout="flow"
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
          art={badgeArt(current.key, current.tier)}
        />
        <Stack gap={1} grow>
          <Text token="label-m">{t('achievement.unlocked')}</Text>
          <Text token="title-s">{title}</Text>
        </Stack>
      </HStack>
    </Toast>
  );
}
