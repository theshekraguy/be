import { useCallback, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Redirect, useRouter } from 'expo-router';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { radius, typography } from '@boro/tokens';
import {
  Box,
  Button,
  Card,
  Stack,
  Text,
  TextSkeleton,
  spaceAt,
  useLocale,
  useTheme,
} from '@boro/ui';
import type { PlacementAnswerRequest, PlacementResult, SubmittedAnswer } from '@boro/schemas';
import { answerPlacement, startPlacement } from '../src/api/client';
import { apiConfig } from '../src/api/config';
import { analytics } from '../src/analytics/analytics';
import { ExerciseBody } from '../src/exercise/ExerciseBody';
import { ANSWER_SCROLL_TAPS } from '../src/exercise/keyboard';
import { elapsedMs } from '../src/exercise/answer';
import { isServerGraded } from '../src/exercise/types';
import {
  placementAnswerBody,
  placementErrorAction,
  progressFraction,
  progressLabel,
  progressPosition,
  resultLabel,
  resumeItem,
} from '../src/placement/state';
import { reviewErrorKey } from '../src/review/session';

const TITLE_LINE = typography['title-s'].lineHeightBn ?? typography['title-s'].lineHeight;
const BODY_LINE = typography['body-m'].lineHeightBn ?? typography['body-m'].lineHeight;

/**
 * Placement (`03 ON-4`, `20 §6.2`, AQ19). An intro, then one item at a time,
 * then the result. The learner is never told whether an item was right.
 *
 * Online-only in v0.1. These calls award nothing, so there is no outbox entry
 * (I2). A network error stays on the current item; the server resumes the attempt.
 *
 * There is no global gate. A learner who leaves mid-test is not sent back here
 * from home. The unfinished attempt can be opened again only from a future
 * Settings entry, which does not exist yet.
 */
export default function PlacementScreen(): React.ReactElement {
  const router = useRouter();
  const queryClient = useQueryClient();
  const copy = useLocale();
  const { t, locale } = copy;

  const start = useMutation({
    mutationFn: () => startPlacement(apiConfig()),
  });
  const {
    mutate: startMutate,
    isPending: startPending,
    isError: startFailed,
    error: startError,
    data,
  } = start;

  const [attemptSeen, setAttemptSeen] = useState<string | null>(null);
  const [localAnswered, setLocalAnswered] = useState<readonly number[]>([]);
  const [result, setResult] = useState<PlacementResult | null>(null);
  // `done: true` with no result is not a place to advance to. The same answer
  // is sent again; a scored attempt replies with the result (AQ19).
  const [hold, setHold] = useState(false);

  // A new attempt must not be filtered by the previous attempt's ordinals,
  // including on this paint — state updates land on the next one.
  if (data !== undefined && data.attemptId !== attemptSeen) {
    setAttemptSeen(data.attemptId);
    setLocalAnswered([]);
    setHold(false);
  }
  const attemptChanged = data !== undefined && data.attemptId !== attemptSeen;
  const answeredOrdinals = attemptChanged ? [] : localAnswered;
  const showHold = attemptChanged ? false : hold;

  const item =
    data === undefined
      ? null
      : resumeItem(data.items, [...data.answeredOrdinals, ...answeredOrdinals]);
  const itemKey = item === null ? null : `${item.itemId}:${item.ordinal}`;

  // Monotonic elapsed (`07 §12.6`). The lesson's helper clamps it into the
  // answer contract; `Date.now()` can go backwards, so the clock is
  // `performance.now()`, the same one onboarding uses for its duration.
  const startedAt = useRef(0);
  const attemptKey = useRef<string | null>(null);
  const attemptBodyRef = useRef<PlacementAnswerRequest | null>(null);
  const pendingOrdinal = useRef<number | null>(null);
  const attemptIdRef = useRef<string | null>(null);
  const resetAnswerRef = useRef<(() => void) | null>(null);
  attemptIdRef.current = data?.attemptId ?? null;

  if (itemKey !== attemptKey.current) {
    attemptKey.current = itemKey;
    attemptBodyRef.current = null;
    pendingOrdinal.current = null;
    if (itemKey !== null) startedAt.current = performance.now();
  }

  const [draftIdentity, setDraftIdentity] = useState<string | null>(null);
  const [draft, setDraft] = useState<SubmittedAnswer | null>(null);
  if (itemKey !== draftIdentity) {
    setDraftIdentity(itemKey);
    setDraft(null);
  }

  const answer = useMutation({
    mutationFn: (body: PlacementAnswerRequest) => {
      const attemptId = attemptIdRef.current;
      if (attemptId === null) throw new Error('no attempt');
      return answerPlacement(apiConfig(), attemptId, body);
    },
    onSuccess: (res) => {
      if (res.done && res.result !== null) {
        setHold(false);
        setResult(res.result);
        // Home read these before the level was written. Both are stale now
        // (AQ17): `['me']` and the progress query that carries the level.
        void queryClient.invalidateQueries({ queryKey: ['me'] });
        void queryClient.invalidateQueries({ queryKey: ['me', 'progress'] });
        analytics.emit('onboarding.placement_completed', {
          band: res.result.band,
          subLevel: res.result.subLevel,
          itemsAnswered: res.result.itemsAnswered,
          hitCeiling: res.result.hitCeiling,
        });
        return;
      }
      if (res.done) {
        setHold(true);
        return;
      }
      const ordinal = pendingOrdinal.current;
      if (ordinal !== null) {
        setLocalAnswered((prev) => (prev.includes(ordinal) ? prev : [...prev, ordinal]));
      }
      setHold(false);
    },
    onError: (err) => {
      // An expired or vanished attempt: re-sending would fail forever. Start again;
      // the new attempt id resets the walk above. The failed body belonged to the
      // old attempt, so it is dropped rather than retried into the new one.
      if (placementErrorAction(err) !== 'restart') return;
      attemptBodyRef.current = null;
      pendingOrdinal.current = null;
      resetAnswerRef.current?.();
      startMutate();
    },
  });
  const {
    mutate: answerMutate,
    isPending: answerPending,
    isError: answerFailed,
    error: answerError,
  } = answer;
  resetAnswerRef.current = answer.reset;

  const onLeave = useCallback(() => {
    // Skip sends nothing: the learner stays at Beginner 1 (`02 §8.1`). The
    // result's level was already written by the server. Either way, home is
    // not a gate back into an unfinished test.
    router.replace('/');
  }, [router]);

  const onStart = useCallback(() => {
    if (startPending) return;
    startMutate();
  }, [startPending, startMutate]);

  const onRetryStart = useCallback(() => {
    if (startPending) return;
    startMutate();
  }, [startPending, startMutate]);

  const onAnswer = useCallback((next: SubmittedAnswer | null) => {
    setDraft(next);
  }, []);

  const onCheck = useCallback(() => {
    if (item === null || draft === null || answerPending) return;
    // Set before the request leaves, so a second tap cannot build another body.
    if (attemptBodyRef.current !== null) return;
    const body = placementAnswerBody({
      itemId: item.itemId,
      answer: draft,
      elapsedMs: elapsedMs(startedAt.current, performance.now()),
    });
    attemptBodyRef.current = body;
    pendingOrdinal.current = item.ordinal;
    answerMutate(body);
  }, [item, draft, answerPending, answerMutate]);

  const onRetryAnswer = useCallback(() => {
    const body = attemptBodyRef.current;
    if (body === null || answerPending) return;
    answerMutate(body);
  }, [answerPending, answerMutate]);

  if (result !== null) {
    return (
      <Frame>
        <ResultCard result={result} onHome={onLeave} />
      </Frame>
    );
  }

  if (startFailed && placementErrorAction(startError) === 'home') {
    return <Redirect href="/" />;
  }

  if (data === undefined) {
    return (
      <Frame>
        <IntroCopy />
        {startPending ? (
          <LoadingCard />
        ) : startFailed ? (
          <ProblemCard error={startError} onRetry={onRetryStart} />
        ) : (
          <Button size="lg" label={t('placement.start')} onPress={onStart} />
        )}
        <Button variant="plain" label={t('placement.skip')} onPress={onLeave} />
      </Frame>
    );
  }

  if (item === null) {
    return (
      <Frame>
        {/* TODO(spec): a resumed form with nothing left to ask and no result. */}
        <ProblemCard error={startFailed ? startError : null} onRetry={onRetryStart} />
        <Button variant="plain" label={t('lesson.goHome')} onPress={onLeave} />
      </Frame>
    );
  }

  const position = progressPosition(data.items, item.ordinal);
  const supported = isServerGraded(item.exercise.type);
  const blocked = !supported || draft === null || answerPending || answerFailed || showHold;

  return (
    <Frame>
      <Stack gap={5}>
        {position !== null ? (
          <ProgressMeter
            label={progressLabel(position.current, position.total, copy)}
            fraction={progressFraction(position.current, position.total)}
            current={position.current}
            total={position.total}
          />
        ) : null}
        <Text token="body-l" accessibilityRole="header">
          {item.exercise.prompt[locale]}
        </Text>
        <ExerciseBody
          key={itemKey ?? item.itemId}
          exercise={item.exercise}
          disabled={answerPending || !supported}
          settled={null}
          onAnswer={onAnswer}
        />
        <Button
          variant="slab"
          size="lg"
          label={t('lesson.check')}
          disabled={blocked}
          onPress={onCheck}
        />
      </Stack>
      {answerFailed || showHold ? (
        <ProblemCard error={answerFailed ? answerError : null} onRetry={onRetryAnswer} />
      ) : null}
      {!supported ? (
        // TODO(spec): the server drops items it cannot grade. A type this client
        // cannot render has no answer to send.
        <Button variant="plain" label={t('lesson.goHome')} onPress={onLeave} />
      ) : null}
    </Frame>
  );
}

function IntroCopy(): React.ReactElement {
  const { t } = useLocale();
  return (
    <Stack gap={3}>
      <Text token="title-m" accessibilityRole="header">
        {t('placement.title')}
      </Text>
      <Text token="body-m">{t('placement.intro')}</Text>
    </Stack>
  );
}

function ResultCard({
  result,
  onHome,
}: {
  readonly result: PlacementResult;
  readonly onHome: () => void;
}): React.ReactElement {
  const copy = useLocale();
  const { t } = copy;
  return (
    <Card>
      <Stack gap={3}>
        <Text token="title-m" accessibilityRole="header">
          {t('placement.resultHeading')}
        </Text>
        <Text token="body-l">{resultLabel(result.band, result.subLevel, copy)}</Text>
        {result.hitCeiling ? (
          <Text token="body-m" color="text/secondary">
            {t('placement.hitCeiling')}
          </Text>
        ) : null}
        <Button size="lg" label={t('lesson.goHome')} onPress={onHome} />
      </Stack>
    </Card>
  );
}

/**
 * The place in the form, as text and as a track. The track does not animate:
 * placement is a measurement, and the value jumps to the next item.
 * The track matches the lesson bar's height and colours.
 */
function ProgressMeter({
  label,
  fraction,
  current,
  total,
}: {
  readonly label: string;
  readonly fraction: number;
  readonly current: number;
  readonly total: number;
}): React.ReactElement {
  const theme = useTheme();
  return (
    <Stack gap={2}>
      <Text token="body-m" color="text/secondary">
        {label}
      </Text>
      <View
        accessibilityRole="progressbar"
        accessibilityLabel={label}
        accessibilityValue={{ min: 0, max: total, now: current }}
        style={{
          height: spaceAt(2),
          borderRadius: radius.pill,
          backgroundColor: theme.colors['bg/surface-sunken'],
          overflow: 'hidden',
        }}
      >
        <View
          style={{
            height: '100%',
            width: '100%',
            backgroundColor: theme.colors['brand/fill'],
            transformOrigin: 'left center',
            transform: [{ scaleX: fraction }],
          }}
        />
      </View>
    </Stack>
  );
}

function Frame({ children }: { readonly children: React.ReactNode }): React.ReactElement {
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
        <TextSkeleton lineHeight={TITLE_LINE} lines={1} />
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
    <Stack gap={3}>
      <Text token="body-m">{t(reviewErrorKey(error))}</Text>
      <Button label={t('error.retry')} onPress={onRetry} />
    </Stack>
  );
}
