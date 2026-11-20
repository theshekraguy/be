import { useCallback, useRef, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { Link, Redirect, useFocusEffect, useScrollToTop, type Href } from 'expo-router';
import { useMutation, useQuery } from '@tanstack/react-query';
import { formatNumber } from '@boro/i18n';
import { layout, radius, typography } from '@boro/tokens';
import {
  BottomSheet,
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
  StatusChip,
  Text,
  TextSkeleton,
  TopBar,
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
import { apiConfig } from '../../src/api/config';
import {
  claimChest,
  getForest,
  getMe,
  getPath,
  getProgress,
  getQuestsToday,
  newIdempotencyKey,
  type ApiError,
} from '../../src/api/client';
import { FOREST_QUERY_KEY } from '../../src/forest/view';
import {
  activeTree,
  chestState,
  continueState,
  dueState,
  goalFraction,
  heroLesson,
  questLine,
  rankProps,
  sectionView,
  showQuestsCard,
  showStreakHint,
  streakFlame,
  type HeroLesson,
} from '../../src/home/state';
import { isNetworkFailure } from '../../src/net/connectivity';
import { onboardingGate } from '../../src/onboarding/gate';
import { reviewErrorKey } from '../../src/review/session';

const TITLE_LINE = typography['title-s'].lineHeightBn ?? typography['title-s'].lineHeight;
const BODY_LINE = typography['body-m'].lineHeightBn ?? typography['body-m'].lineHeight;
const RANK_ROW = Math.max(
  RANK_INSIGNIA_SIZES.sm,
  typography['title-l'].lineHeightBn ?? typography['title-l'].lineHeight,
);
/** Spoken 0–100, the same scale the goal ring and the lesson bar use. */
const PERCENT = 100;
/** A mini-path node on the hero card. */
const NODE = spaceAt(5);
/** The outline of a mini-path node that is not next. */
const NODE_RING = spaceAt(1);

type Explainer = 'streak' | 'pearls' | 'rank';

interface Slot<T> {
  readonly data: T | undefined;
  readonly isPending: boolean;
  readonly isError: boolean;
  readonly error: unknown;
  readonly refetch: () => unknown;
}

/**
 * Home — a tab root (`04 §6.7`, §6.8). The first screenful answers "what do I
 * do now?": the status strip in the top bar, the hero "continue" card (the one
 * primary action), then আজ, রিভিউ and বন. Settings, achievements and account
 * live in the আমি tab, not here.
 *
 * Offline is the app's one banner (`04 §6.11`): a section keeps the data it has,
 * or its skeleton, and only a server error gets the section's own retry card.
 *
 * The chest claim mints one idempotency key when the tap happens and holds it
 * with that body across retries. The key is never minted inside the mutation.
 */
export default function Home(): React.ReactElement {
  const { t, locale, banglaNumerals } = useLocale();
  const theme = useTheme();
  const tzOffsetMinutes = -new Date().getTimezoneOffset();
  const scrollRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  useScrollToTop(scrollRef);
  const [explainer, setExplainer] = useState<Explainer | null>(null);

  const me = useQuery({ queryKey: ['me'], queryFn: () => getMe(apiConfig()), retry: 1 });
  const gate = onboardingGate({
    status: me.status,
    onboardingComplete: me.data?.onboardingComplete,
  });

  const progress = useQuery({
    queryKey: ['me', 'progress', tzOffsetMinutes],
    queryFn: () => getProgress(apiConfig(), tzOffsetMinutes),
    retry: 1,
  });
  const path = useQuery({
    queryKey: ['learn', 'path'],
    queryFn: () => getPath(apiConfig()),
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

  // The query result object is a new identity every render; `refetch` is stable.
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

  if (gate === 'onboard') return <Redirect href="/onboarding" />;

  const stats = gate === 'loading' ? undefined : progress.data;
  // `04 §6.11`: several sections failing the same way are ONE card for the screen,
  // with one retry for every failed read — never a card per section.
  const failed = [progress, path, forest, quests].filter((slot) => viewOf(slot) === 'error');
  const screenError = failed[0]?.error;
  return (
    <View style={{ flex: 1, backgroundColor: theme.colors['bg/page'] }}>
      <TopBar
        title={t('app.name')}
        testID="home-top"
        {...(stats !== undefined
          ? {
              right: (
                <>
                  <StatusChip
                    icon="flame"
                    iconColor={streakFlame(stats.streak.extendedToday)}
                    value={formatNumber(stats.streak.currentLength, { locale, banglaNumerals })}
                    accessibilityLabel={t('streak.days', { count: stats.streak.currentLength })}
                    onPress={() => setExplainer('streak')}
                    testID="chip-streak"
                  />
                  <StatusChip
                    icon="pearl"
                    iconColor="reward/text"
                    value={formatNumber(stats.pearls, { locale, banglaNumerals })}
                    accessibilityLabel={t('home.pearls', { count: stats.pearls })}
                    onPress={() => setExplainer('pearls')}
                    testID="chip-pearls"
                  />
                </>
              ),
            }
          : {})}
      />
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={{
          paddingHorizontal: layout.gutterMobile,
          paddingBottom: layout.sectionGap,
          gap: layout.sectionGap,
        }}
      >
        {gate === 'loading' ? (
          <HomeSkeleton />
        ) : (
          <>
            {failed.length > 0 ? (
              <ProblemCard
                error={screenError}
                onRetry={() => {
                  for (const slot of failed) void slot.refetch();
                }}
              />
            ) : null}
            <Section slot={progress} skeleton={<HeroSkeleton />}>
              {(data) => (
                <HeroCard
                  nextLessonId={data.nextLessonId}
                  hero={heroLesson(path.data, data.nextLessonId)}
                />
              )}
            </Section>

            <Stack gap={4}>
              <SectionTitle text={t('home.today')} />
              <Section slot={progress} skeleton={<TodaySkeleton />}>
                {(data) => <TodayCard progress={data} onRank={() => setExplainer('rank')} />}
              </Section>
              <Section slot={quests} skeleton={<CardSkeleton lines={3} />}>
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
              </Section>
            </Stack>

            <Stack gap={4}>
              <SectionTitle text={t('nav.review')} />
              <Section slot={progress} skeleton={<CardSkeleton lines={2} />}>
                {(data) => <DueCard count={data.dueReviews} />}
              </Section>
            </Stack>

            <Stack gap={4}>
              <SectionTitle text={t('nav.forest')} />
              <Section slot={forest} skeleton={<CardSkeleton lines={3} />}>
                {(data) => <TreeCard forest={data} />}
              </Section>
            </Stack>
          </>
        )}
      </ScrollView>
      <ExplainerSheet which={explainer} progress={stats} onClose={() => setExplainer(null)} />
    </View>
  );
}

function SectionTitle({ text }: { readonly text: string }): React.ReactElement {
  return (
    <Text token="title-s" accessibilityRole="header">
      {text}
    </Text>
  );
}

function Section<T>({
  slot,
  skeleton,
  children,
}: {
  readonly slot: Slot<T>;
  readonly skeleton: React.ReactElement;
  readonly children: (data: T) => React.ReactElement | null;
}): React.ReactElement | null {
  // An erroring section keeps its skeleton; the screen shows the one card.
  if (viewOf(slot) !== 'data' || slot.data === undefined) return skeleton;
  return children(slot.data);
}

function viewOf(slot: {
  readonly data: unknown;
  readonly isPending: boolean;
  readonly isError: boolean;
  readonly error: unknown;
}): ReturnType<typeof sectionView> {
  return sectionView({
    hasData: slot.data !== undefined,
    isPending: slot.isPending,
    isError: slot.isError,
    networkFailure: isNetworkFailure(slot.error),
  });
}

/** The screen's one primary action (`04 §6.8`): brand-tinted, the only tinted card. */
function HeroCard({
  nextLessonId,
  hero,
}: {
  readonly nextLessonId: string | null;
  readonly hero: HeroLesson | null;
}): React.ReactElement {
  const { t, locale } = useLocale();
  const state = continueState(nextLessonId);
  if (state.kind === 'done') {
    return (
      <Card>
        <Stack gap={3}>
          <Text token="title-s">{t('home.allLessonsDone')}</Text>
          <Link href="/path" asChild>
            <Button variant="secondary" size="lg" label={t('path.see')} />
          </Link>
        </Stack>
      </Card>
    );
  }
  return (
    <Box background="brand/tint" borderRadius="lg" padding={6} testID="home-hero">
      <Stack gap={4}>
        {hero !== null ? (
          <Stack gap={1}>
            {hero.unitTitle !== null ? (
              <Text token="label-m" color="brand/text">
                {hero.unitTitle[locale]}
              </Text>
            ) : null}
            <Text token="title-m">
              {hero.lessonTitle !== null ? hero.lessonTitle[locale] : t('lesson.continue')}
            </Text>
            <Text token="body-s" color="text/secondary">
              {t('home.heroPosition', { n: hero.position, count: hero.count })}
            </Text>
          </Stack>
        ) : (
          <Text token="title-m">{t('lesson.continue')}</Text>
        )}
        {hero !== null ? <MiniPath nodes={hero.upcoming} /> : null}
        <Link href={state.href as Href} asChild>
          <Button variant="slab" size="lg" label={t('lesson.continue')} testID="home-continue" />
        </Link>
      </Stack>
    </Box>
  );
}

/** The next node filled, the ones after it outlined, joined by a short line. */
function MiniPath({
  nodes,
}: {
  readonly nodes: readonly ('next' | 'later')[];
}): React.ReactElement {
  const theme = useTheme();
  return (
    <HStack gap={2} align="center">
      {nodes.map((kind, index) => (
        <HStack key={index} gap={2} align="center">
          {index > 0 ? (
            <View
              style={{
                width: NODE,
                height: NODE_RING,
                backgroundColor: theme.colors['border/strong'],
                borderRadius: radius.pill,
              }}
            />
          ) : null}
          <View
            style={{
              width: NODE,
              height: NODE,
              borderRadius: radius.pill,
              backgroundColor:
                kind === 'next' ? theme.colors['brand/fill'] : theme.colors['bg/surface'],
              borderWidth: kind === 'next' ? 0 : NODE_RING,
              borderColor: theme.colors['border/strong'],
            }}
          />
        </HStack>
      ))}
    </HStack>
  );
}

function TodayCard({
  progress,
  onRank,
}: {
  readonly progress: ProgressResponse;
  readonly onRank: () => void;
}): React.ReactElement {
  const { t } = useLocale();
  const goalLabel = t('lesson.dailyGoal', {
    earned: progress.today.xp,
    target: progress.today.goalXp,
  });
  const badge = rankProps(progress.level);
  return (
    <Card>
      <HStack gap={5} align="center">
        <GoalRing
          value={progress.today.xp}
          target={progress.today.goalXp}
          size="md"
          accessibilityLabel={goalLabel}
        />
        <Stack gap={2} grow>
          <Text token="body-m">{goalLabel}</Text>
          {showStreakHint(progress.streak.extendedToday) ? (
            <Text token="body-s" color="text/tertiary">
              {t('streak.notYetToday')}
            </Text>
          ) : null}
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={t(progress.level.rank.nameKey)}
            onPress={onRank}
            testID="home-rank"
          >
            <RankInsignia rank={badge.rank} pips={badge.pips} size="sm" />
          </Pressable>
        </Stack>
      </HStack>
    </Card>
  );
}

function DueCard({ count }: { readonly count: number }): React.ReactElement {
  const { t } = useLocale();
  const state = dueState(count);
  return (
    <Card>
      {state.kind === 'clear' ? (
        <Text token="body-m" color="text/secondary">
          {t('home.nothingDue')}
        </Text>
      ) : (
        <Stack gap={3}>
          <Text token="body-m">{t('home.dueCount', { count: state.count })}</Text>
          <Link href="/review/session" asChild>
            <Button variant="secondary" size="lg" label={t('home.startReview')} />
          </Link>
        </Stack>
      )}
    </Card>
  );
}

/** Tap opens the Forest tab. The read is `FOREST_QUERY_KEY`, shared with that screen. */
function TreeCard({ forest }: { readonly forest: ForestResponse }): React.ReactElement {
  const { t } = useLocale();
  const tree = activeTree(forest);
  const label = tree === null ? t('forest.noTree') : t(tree.speciesKey);
  return (
    <Link href="/forest" asChild>
      <Pressable accessibilityRole="link" accessibilityLabel={label}>
        <Card>
          <HStack gap={4} align="center">
            <Icon name="tree" color="success/text" />
            {tree === null ? (
              <Stack grow>
                <Text token="body-m">{t('forest.noTree')}</Text>
              </Stack>
            ) : (
              <Stack gap={2} grow>
                <Text token="title-s">{t(tree.speciesKey)}</Text>
                <Text token="body-s" color="text/secondary">
                  {t('forest.stageLabel', { stage: tree.stage })}
                </Text>
                <FractionBar
                  fraction={tree.within}
                  label={t('a11y.treeStage', { stage: tree.stage })}
                />
                <Text token="body-s">{t('forest.maturedWords', { count: tree.maturedWords })}</Text>
              </Stack>
            )}
            <Icon name="chevronRight" color="text/tertiary" />
          </HStack>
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
        <Text token="label-m" color="text/secondary">
          {t('home.quests')}
        </Text>
        {data.quests.map((quest) => {
          const line = questLine(quest, copy);
          return (
            <HStack key={line.id} gap={3} align="center">
              <Icon
                name={line.done ? 'check' : 'star'}
                size="sm"
                color={line.done ? 'success/text' : 'text/tertiary'}
              />
              <Stack gap={1} grow>
                <Text token="body-m">{line.title}</Text>
                <Text token="body-s" color={line.done ? 'success/text' : 'text/secondary'}>
                  {line.done ? t('home.questDone') : line.label}
                </Text>
              </Stack>
            </HStack>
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

/** What a status number means (`04 §6.12`). One sheet, three texts. */
function ExplainerSheet({
  which,
  progress,
  onClose,
}: {
  readonly which: Explainer | null;
  readonly progress: ProgressResponse | undefined;
  readonly onClose: () => void;
}): React.ReactElement | null {
  const { t } = useLocale();
  if (progress === undefined) return null;
  const badge = rankProps(progress.level);
  const title =
    which === 'streak'
      ? t('streak.days', { count: progress.streak.currentLength })
      : which === 'pearls'
        ? t('home.pearls', { count: progress.pearls })
        : t(progress.level.rank.nameKey);
  const body =
    which === 'streak'
      ? t('home.streakExplain')
      : which === 'pearls'
        ? t('home.pearlsExplain')
        : t('home.rankExplain');
  return (
    <BottomSheet
      visible={which !== null}
      onClose={onClose}
      accessibilityLabel={title}
      testID="home-explainer"
    >
      <Stack gap={4}>
        {which === 'rank' ? <RankInsignia rank={badge.rank} pips={badge.pips} size="lg" /> : null}
        <Text token="title-m">{title}</Text>
        <Text token="body-m">{body}</Text>
        <Button variant="slab" size="lg" label={t('lesson.explainGotIt')} onPress={onClose} />
      </Stack>
    </BottomSheet>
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

function HomeSkeleton(): React.ReactElement {
  return (
    <>
      <HeroSkeleton />
      <TodaySkeleton />
      <CardSkeleton lines={2} />
      <CardSkeleton lines={3} />
    </>
  );
}

function HeroSkeleton(): React.ReactElement {
  return (
    <Box background="brand/tint" borderRadius="lg" padding={6}>
      <Stack gap={4}>
        <TextSkeleton lineHeight={TITLE_LINE} lines={2} gap={2} />
        <Skeleton width="100%" height={spaceAt(11)} borderRadius="pill" />
      </Stack>
    </Box>
  );
}

function TodaySkeleton(): React.ReactElement {
  return (
    <Card>
      <HStack gap={5} align="center">
        <Skeleton width={GOAL_RING_SIZES.md} height={GOAL_RING_SIZES.md} borderRadius="pill" />
        <Stack gap={2} grow>
          <TextSkeleton lineHeight={BODY_LINE} lines={1} />
          <Skeleton width="100%" height={RANK_ROW} />
        </Stack>
      </HStack>
    </Card>
  );
}

function CardSkeleton({ lines }: { readonly lines: number }): React.ReactElement {
  return (
    <Card>
      <TextSkeleton lineHeight={BODY_LINE} lines={lines} gap={3} />
    </Card>
  );
}
