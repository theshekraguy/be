import { useCallback, useRef } from 'react';
import { ScrollView, View } from 'react-native';
import { Link, Redirect, useFocusEffect, type Href } from 'expo-router';
import { useMutation, useQuery } from '@tanstack/react-query';
import { typography } from '@boro/tokens';
import {
  Box,
  Button,
  Card,
  GOAL_RING_SIZES,
  GoalRing,
  HStack,
  Icon,
  Pressable,
  RANK_INSIGNIA_SIZES,
  RankInsignia,
  Skeleton,
  Stack,
  Text,
  TextSkeleton,
  spaceAt,
  useLocale,
  useTheme,
} from '@boro/ui';
import type {
  ClaimChestRequest,
  ClaimChestResponse,
  DailyQuestsResponse,
  ForestResponse,
  ProgressResponse,
} from '@boro/schemas';
import { apiConfig } from '../src/api/config';
import {
  claimChest,
  getForest,
  getMe,
  getProgress,
  getQuestsToday,
  newIdempotencyKey,
  type ApiError,
} from '../src/api/client';
import { FOREST_QUERY_KEY } from '../src/forest/view';
import {
  activeTree,
  chestState,
  continueState,
  dueState,
  goalFraction,
  questLine,
  rankProps,
  sectionBroken,
  sectionPending,
  showQuestsCard,
  showStreakHint,
  streakFlame,
} from '../src/home/state';
import { onboardingGate } from '../src/onboarding/gate';
import { reviewErrorKey } from '../src/review/session';

const TITLE_LINE = typography['title-s'].lineHeightBn ?? typography['title-s'].lineHeight;
const BODY_LINE = typography['body-m'].lineHeightBn ?? typography['body-m'].lineHeight;

/**
 * The rank row is the taller of the `sm` silhouette and the name. The name is
 * `title-l` — the closest text token to `num-stat` that has a Bangla line height —
 * so কিশোর ইলিশ is not clipped. The skeleton keeps that height so the header does not jump.
 */
const RANK_ROW = Math.max(
  RANK_INSIGNIA_SIZES.sm,
  typography['title-l'].lineHeightBn ?? typography['title-l'].lineHeight,
);

/** Spoken 0–100, the same scale the goal ring and the lesson bar use. */
const PERCENT = 100;

/**
 * Home (`01 §5`): streak, the daily goal and hilsha rank, the next lesson, what
 * is due, the growing tree, and today's three quests, then links to achievements
 * and the report.
 * Each read stands alone, so one failure does not blank the others.
 *
 * The chest claim mints one idempotency key when the tap happens and holds it
 * with that body across retries. The key is never minted inside the mutation.
 *
 * A learner who has not finished onboarding is sent there before this paints.
 * A failed `/v1/me` is not: they can onboard later, and lessons stay reachable.
 */
export default function Home(): React.ReactElement {
  const { t } = useLocale();
  const tzOffsetMinutes = -new Date().getTimezoneOffset();

  const me = useQuery({
    queryKey: ['me'],
    queryFn: () => getMe(apiConfig()),
    retry: 1,
  });
  const gate = onboardingGate({
    status: me.status,
    onboardingComplete: me.data?.onboardingComplete,
  });

  const progress = useQuery({
    queryKey: ['me', 'progress', tzOffsetMinutes],
    queryFn: () => getProgress(apiConfig(), tzOffsetMinutes),
    retry: 1,
  });
  const forest = useQuery({
    queryKey: FOREST_QUERY_KEY,
    queryFn: () => getForest(apiConfig()),
    retry: 1,
  });
  const quests = useQuery({
    queryKey: ['quests', 'today', tzOffsetMinutes],
    queryFn: () => getQuestsToday(apiConfig(), tzOffsetMinutes),
    retry: 1,
  });

  // The query result object is a new identity every render. Depending on it would
  // refetch on every paint. `refetch` itself is stable.
  const { refetch: refetchProgress } = progress;
  const { refetch: refetchForest } = forest;
  const { refetch: refetchQuests } = quests;

  useFocusEffect(
    useCallback(() => {
      void refetchProgress();
      void refetchForest();
      void refetchQuests();
    }, [refetchProgress, refetchForest, refetchQuests]),
  );

  // One key and one body for this claim, including a failed one: a retry is the
  // same request (`05 §4.3`). A new body on the same key is a different request.
  const claimKeyRef = useRef<string | null>(null);
  const claimBodyRef = useRef<ClaimChestRequest | null>(null);

  const claim = useMutation<ClaimChestResponse, ApiError, void>({
    mutationFn: () => {
      const key = claimKeyRef.current;
      const body = claimBodyRef.current;
      if (key === null || body === null) throw new Error('no claim');
      return claimChest(apiConfig(), body, key);
    },
    onSuccess: () => {
      void refetchProgress();
      void refetchQuests();
    },
  });
  const { mutate, isPending, isError, data: awarded, error: claimError } = claim;

  const onClaim = useCallback(() => {
    if (isPending) return;
    if (claimKeyRef.current === null || claimBodyRef.current === null) {
      claimKeyRef.current = newIdempotencyKey();
      claimBodyRef.current = {
        clientTs: new Date().toISOString(),
        tzOffsetMinutes: -new Date().getTimezoneOffset(),
      };
    }
    mutate();
  }, [isPending, mutate]);

  const onRetryClaim = useCallback(() => {
    if (isPending || claimBodyRef.current === null || claimKeyRef.current === null) return;
    mutate();
  }, [isPending, mutate]);

  // TODO(spec): the achievement, settings and account links are omitted while this
  // read is in flight, so a tap cannot skip onboarding. The brief only says to
  // show the existing skeleton. A failed read falls through to home.
  if (gate === 'onboard') return <Redirect href="/onboarding" />;
  if (gate === 'loading') return <HomeSkeleton />;

  return (
    <HomeFrame>
      <QuerySlot
        data={progress.data}
        isPending={progress.isPending}
        isFetching={progress.isFetching}
        isError={progress.isError}
        error={progress.error}
        onRetry={() => void progress.refetch()}
        skeleton={<HeaderSkeleton />}
      >
        {(data) => <DayHeader progress={data} />}
      </QuerySlot>

      <QuerySlot
        data={progress.data}
        isPending={progress.isPending}
        isFetching={progress.isFetching}
        isError={progress.isError}
        error={progress.error}
        onRetry={() => void progress.refetch()}
        skeleton={<ContinueSkeleton />}
      >
        {(data) => <ContinueCard nextLessonId={data.nextLessonId} />}
      </QuerySlot>

      <QuerySlot
        data={progress.data}
        isPending={progress.isPending}
        isFetching={progress.isFetching}
        isError={progress.isError}
        error={progress.error}
        onRetry={() => void progress.refetch()}
        skeleton={<CardSkeleton lines={2} />}
      >
        {(data) => <DueCard count={data.dueReviews} />}
      </QuerySlot>

      <QuerySlot
        data={forest.data}
        isPending={forest.isPending}
        isFetching={forest.isFetching}
        isError={forest.isError}
        error={forest.error}
        onRetry={() => void forest.refetch()}
        skeleton={<TreeSkeleton />}
      >
        {(data) => <TreeCard forest={data} />}
      </QuerySlot>

      <QuerySlot
        data={quests.data}
        isPending={quests.isPending}
        isFetching={quests.isFetching}
        isError={quests.isError}
        error={quests.error}
        onRetry={() => void quests.refetch()}
        skeleton={<CardSkeleton lines={3} />}
      >
        {(data) =>
          showQuestsCard(data.quests) ? (
            <QuestsCard
              data={data}
              pearls={awarded?.pearls ?? null}
              claiming={isPending}
              claimError={isError ? claimError : null}
              onClaim={onClaim}
              onRetry={onRetryClaim}
            />
          ) : null
        }
      </QuerySlot>

      <Link href="/achievements" asChild>
        <Button variant="secondary" size="lg" label={t('home.achievements')} />
      </Link>
      <Link href="/report" asChild>
        <Button variant="secondary" size="lg" label={t('home.report')} />
      </Link>
      <Link href="/settings" asChild>
        <Button variant="plain" label={t('settings.title')} />
      </Link>
      <Link href="/account" asChild>
        <Button variant="plain" label={t('account.entry')} />
      </Link>
    </HomeFrame>
  );
}

function HomeFrame({ children }: { readonly children: React.ReactNode }): React.ReactElement {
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

function QuerySlot<T>({
  data,
  isPending,
  isFetching,
  isError,
  error,
  onRetry,
  skeleton,
  children,
}: {
  readonly data: T | undefined;
  readonly isPending: boolean;
  readonly isFetching: boolean;
  readonly isError: boolean;
  readonly error: unknown;
  readonly onRetry: () => void;
  readonly skeleton: React.ReactElement;
  readonly children: (data: T) => React.ReactElement | null;
}): React.ReactElement | null {
  if (sectionPending(data, isPending, isFetching)) return skeleton;
  if (data === undefined || sectionBroken(isError, data)) {
    return <ProblemCard error={error} onRetry={onRetry} />;
  }
  return children(data);
}

function DayHeader({ progress }: { readonly progress: ProgressResponse }): React.ReactElement {
  const { t } = useLocale();
  const goalLabel = t('lesson.dailyGoal', {
    earned: progress.today.xp,
    target: progress.today.goalXp,
  });
  const badge = rankProps(progress.level);
  return (
    <HStack gap={4} align="center">
      <Stack gap={1} grow>
        <HStack gap={2} align="center">
          <Icon name="flame" color={streakFlame(progress.streak.extendedToday)} />
          <Text token="title-s">{t('streak.days', { count: progress.streak.currentLength })}</Text>
        </HStack>
        {showStreakHint(progress.streak.extendedToday) ? (
          <Text token="body-s" color="text/tertiary">
            {t('streak.notYetToday')}
          </Text>
        ) : null}
        <Text token="body-s" color="text/secondary">
          {goalLabel}
        </Text>
        {/* Under the goal line. `sm` shows the stage name; the badge is `level.rank`. */}
        <RankInsignia rank={badge.rank} pips={badge.pips} size="sm" />
      </Stack>
      <GoalRing
        value={progress.today.xp}
        target={progress.today.goalXp}
        size="md"
        accessibilityLabel={goalLabel}
      />
    </HStack>
  );
}

function ContinueCard({
  nextLessonId,
}: {
  readonly nextLessonId: string | null;
}): React.ReactElement {
  const { t } = useLocale();
  const state = continueState(nextLessonId);
  return (
    <Card>
      <Stack gap={3}>
        {state.kind === 'done' ? (
          <Text token="body-m">{t('home.allLessonsDone')}</Text>
        ) : (
          <>
            <Text token="title-s">{t('lesson.continue')}</Text>
            <Link href={state.href as Href} asChild>
              <Button variant="slab" size="lg" label={t('lesson.continue')} />
            </Link>
          </>
        )}
        <Link href="/path" asChild>
          <Button variant="secondary" size="lg" label={t('path.see')} />
        </Link>
      </Stack>
    </Card>
  );
}

function DueCard({ count }: { readonly count: number }): React.ReactElement {
  const { t } = useLocale();
  const state = dueState(count);
  return (
    <Card>
      <Stack gap={3}>
        <Text token="title-s">{t('nav.review')}</Text>
        {state.kind === 'clear' ? (
          <Text token="body-m" color="text/secondary">
            {t('home.nothingDue')}
          </Text>
        ) : (
          <>
            <Text token="body-m">{t('home.dueCount', { count: state.count })}</Text>
            <Link href="/review" asChild>
              <Button variant="secondary" size="lg" label={t('nav.review')} />
            </Link>
          </>
        )}
        {/* Always, including an empty ledger: the ledger has its own empty state. */}
        <Link href="/mistakes" asChild>
          <Button variant="secondary" size="lg" label={t('mistakes.entry')} />
        </Link>
      </Stack>
    </Card>
  );
}

/** Tap opens `/forest`. The read is `FOREST_QUERY_KEY`, shared with that screen. */
function TreeCard({ forest }: { readonly forest: ForestResponse }): React.ReactElement {
  const { t } = useLocale();
  const tree = activeTree(forest);
  if (tree === null) {
    return (
      <Link href="/forest" asChild>
        <Pressable accessibilityRole="link" accessibilityLabel={t('forest.noTree')}>
          <Card>
            <Text token="body-m">{t('forest.noTree')}</Text>
          </Card>
        </Pressable>
      </Link>
    );
  }
  return (
    <Link href="/forest" asChild>
      <Pressable accessibilityRole="link" accessibilityLabel={t(tree.speciesKey)}>
        <Card>
          <Stack gap={3}>
            <Text token="title-s">{t(tree.speciesKey)}</Text>
            <Text token="body-m" color="text/secondary">
              {t('forest.stageLabel', { stage: tree.stage })}
            </Text>
            <FractionBar
              fraction={tree.within}
              label={t('a11y.treeStage', { stage: tree.stage })}
            />
            <Text token="body-m">{t('forest.maturedWords', { count: tree.maturedWords })}</Text>
          </Stack>
        </Card>
      </Pressable>
    </Link>
  );
}

function FractionBar({
  fraction,
  label,
}: {
  readonly fraction: number;
  readonly label: string;
}): React.ReactElement {
  const filled = goalFraction(fraction, 1);
  return (
    <View
      accessibilityRole="progressbar"
      accessibilityLabel={label}
      accessibilityValue={{ min: 0, max: PERCENT, now: Math.round(filled * PERCENT) }}
    >
      <Box
        background="bg/surface-sunken"
        borderRadius="pill"
        style={{ height: spaceAt(2), overflow: 'hidden' }}
      >
        {filled > 0 ? (
          <Box
            background="success/fill"
            style={{
              height: '100%',
              width: '100%',
              transform: [{ scaleX: filled }],
              transformOrigin: 'left center',
            }}
          />
        ) : null}
      </Box>
    </View>
  );
}

function QuestsCard({
  data,
  pearls,
  claiming,
  claimError,
  onClaim,
  onRetry,
}: {
  readonly data: DailyQuestsResponse;
  readonly pearls: number | null;
  readonly claiming: boolean;
  readonly claimError: unknown;
  readonly onClaim: () => void;
  readonly onRetry: () => void;
}): React.ReactElement {
  const copy = useLocale();
  const { t } = copy;
  const chest = chestState(data.chest);
  return (
    <Card>
      <Stack gap={3}>
        <Text token="title-s">{t('home.quests')}</Text>
        {data.quests.map((quest) => {
          const line = questLine(quest, copy);
          return (
            <Stack key={line.id} gap={1}>
              <HStack gap={2} align="center">
                {line.done ? <Icon name="check" size="sm" color="success/text" /> : null}
                <Text token="body-m">{line.title}</Text>
              </HStack>
              <Text token="body-s" color={line.done ? 'success/text' : 'text/secondary'}>
                {line.label}
              </Text>
              {line.done ? (
                <Text token="body-s" color="success/text">
                  {t('home.questDone')}
                </Text>
              ) : null}
            </Stack>
          );
        })}
        {pearls !== null ? (
          <Text token="body-m">{t('lesson.pearlsEarned', { count: pearls })}</Text>
        ) : null}
        {chest === 'opened' && pearls === null ? (
          <Text token="body-m" color="text/secondary">
            {t('home.chestOpened')}
          </Text>
        ) : null}
        {chest === 'claim' && pearls === null && claimError === null ? (
          <Button label={t('home.claimChest')} size="lg" disabled={claiming} onPress={onClaim} />
        ) : null}
        {claimError !== null ? (
          <Stack gap={3}>
            <Text token="body-m">{t(reviewErrorKey(claimError))}</Text>
            <Button label={t('error.retry')} onPress={onRetry} disabled={claiming} />
          </Stack>
        ) : null}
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

/** The same blocks home shows while its reads are still pending. No links. */
function HomeSkeleton(): React.ReactElement {
  return (
    <HomeFrame>
      <HeaderSkeleton />
      <ContinueSkeleton />
      <CardSkeleton lines={2} />
      <TreeSkeleton />
      <CardSkeleton lines={3} />
    </HomeFrame>
  );
}

function HeaderSkeleton(): React.ReactElement {
  return (
    <HStack gap={4} align="center">
      <Stack gap={2} grow>
        <TextSkeleton lineHeight={TITLE_LINE} lines={1} />
        <TextSkeleton lineHeight={BODY_LINE} lines={2} gap={2} />
        <Skeleton width="100%" height={RANK_ROW} />
      </Stack>
      <Skeleton width={GOAL_RING_SIZES.md} height={GOAL_RING_SIZES.md} borderRadius="pill" />
    </HStack>
  );
}

function ContinueSkeleton(): React.ReactElement {
  return (
    <Card>
      <Stack gap={3}>
        <TextSkeleton lineHeight={TITLE_LINE} lines={1} />
        <Skeleton width="100%" height={spaceAt(11)} borderRadius="lg" />
      </Stack>
    </Card>
  );
}

function CardSkeleton({ lines }: { readonly lines: number }): React.ReactElement {
  return (
    <Card>
      <Stack gap={3}>
        <TextSkeleton lineHeight={TITLE_LINE} lines={1} />
        <TextSkeleton lineHeight={BODY_LINE} lines={lines} gap={3} />
      </Stack>
    </Card>
  );
}

function TreeSkeleton(): React.ReactElement {
  return (
    <Card>
      <Stack gap={3}>
        <TextSkeleton lineHeight={TITLE_LINE} lines={1} />
        <TextSkeleton lineHeight={BODY_LINE} lines={2} gap={2} />
        <Skeleton width="100%" height={spaceAt(2)} borderRadius="pill" />
        <TextSkeleton lineHeight={BODY_LINE} lines={1} />
      </Stack>
    </Card>
  );
}
