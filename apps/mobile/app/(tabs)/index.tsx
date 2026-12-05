import { useCallback, useRef, useState } from 'react';
import { RefreshControl, ScrollView, View } from 'react-native';
import { Link, Redirect, useFocusEffect, useScrollToTop, type Href } from 'expo-router';
import { useMutation, useQuery } from '@tanstack/react-query';
import { formatNumber } from '@boro/i18n';
import { entrance, layout, opacity, radius, typography } from '@boro/tokens';
import {
  BottomSheet,
  Box,
  Button,
  Card,
  GOAL_RING_SIZES,
  GoalRing,
  HStack,
  HilsaMark,
  Mascot,
  Icon,
  PopIn,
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
import { usePendingSync } from '../../src/offline/usePendingSync';
import { useOfflinePath } from '../../src/offline/useOfflinePath';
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
import { MASCOTS } from '../../src/mascots/art';
import { TreeThumb } from '../../src/forest/scene/TreeThumb';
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
/** The home tree glance: big enough to see the tree's shape, small enough for a row. */
const TREE_THUMB = spaceAt(11) + spaceAt(4);
/** The faint hilsa behind the hero card's words. */
const HERO_FISH = spaceAt(13) + spaceAt(10);
/** Dots in the water between two mini-path nodes. */
const TRAIL_DOTS = [0, 1, 2] as const;
/** A mini-path node on the hero card. */
const NODE = spaceAt(7);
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
  // A lesson finished offline opens the next one before the server hears of it (I2).
  const device = useOfflinePath(path.data);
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
  const { refetch: refetchMe } = me;
  const { refetch: refetchProgress } = progress;
  const { refetch: refetchPath } = path;
  const { refetch: refetchForest } = forest;
  const { refetch: refetchQuests } = quests;
  useFocusEffect(
    useCallback(() => {
      void refetchProgress();
      void refetchForest();
      void refetchQuests();
    }, [refetchProgress, refetchForest, refetchQuests]),
  );

  // Pull to refresh (`24` P111): every read on the screen, and the spinner stays
  // until the slowest one answers. A failed read shows in the screen's error card.
  const [refreshing, setRefreshing] = useState(false);
  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await Promise.all([
        refetchMe(),
        refetchProgress(),
        refetchPath(),
        refetchForest(),
        refetchQuests(),
      ]);
    } finally {
      setRefreshing(false);
    }
  }, [refetchMe, refetchProgress, refetchPath, refetchForest, refetchQuests]);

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

  // `05 §8.3`: until offline work syncs, the top bar's numbers are provisional (P108).
  const syncing = usePendingSync();
  if (gate === 'onboard') return <Redirect href="/onboarding" />;

  const stats = gate === 'loading' ? undefined : progress.data;
  const provisional = (label: string): string =>
    syncing ? t('sync.provisional', { label }) : label;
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
                    accessibilityLabel={provisional(
                      t('streak.days', { count: stats.streak.currentLength }),
                    )}
                    onPress={() => setExplainer('streak')}
                    syncing={syncing}
                    testID="chip-streak"
                  />
                  <StatusChip
                    icon="pearl"
                    iconColor="reward/text"
                    value={formatNumber(stats.pearls, { locale, banglaNumerals })}
                    accessibilityLabel={provisional(t('home.pearls', { count: stats.pearls }))}
                    onPress={() => setExplainer('pearls')}
                    syncing={syncing}
                    testID="chip-pearls"
                  />
                </>
              ),
            }
          : {})}
      />
      <ScrollView
        ref={scrollRef}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[theme.colors['brand/fill']]}
            progressBackgroundColor={theme.colors['bg/surface-raised']}
            tintColor={theme.colors['brand/fill']}
            testID="home-refresh"
          />
        }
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
            {/* The Dashboard zone's gentle entrance (`04 §2.1`): each section rises in
                turn on first show. Reduced motion and lite skip it (PopIn). */}
            <PopIn kind="rise">
              <Section slot={progress} skeleton={<HeroSkeleton />}>
                {(data) => (
                  <HeroCard
                    nextLessonId={device.nextLessonId(data.nextLessonId)}
                    hero={heroLesson(device.path, device.nextLessonId(data.nextLessonId))}
                  />
                )}
              </Section>
            </PopIn>

            <PopIn kind="rise" delayMs={entrance.staggerMs}>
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
            </PopIn>

            <PopIn kind="rise" delayMs={entrance.staggerMs * 2}>
              <Stack gap={4}>
                <SectionTitle text={t('nav.review')} />
                <Section slot={progress} skeleton={<CardSkeleton lines={2} />}>
                  {(data) => <DueCard count={data.dueReviews} />}
                </Section>
              </Stack>
            </PopIn>

            <PopIn kind="rise" delayMs={entrance.staggerMs * 3}>
              <Stack gap={4}>
                <SectionTitle text={t('nav.forest')} />
                <Section slot={forest} skeleton={<CardSkeleton lines={3} />}>
                  {(data) => <TreeCard forest={data} />}
                </Section>
              </Stack>
            </PopIn>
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
    // Still the hero (the one tinted card, `04 §6.8`), now at rest: Ilu, proud
    // (`04 §1.2.1`: Ilu carries empty states), the line, and the way to the path.
    return (
      <Box background="brand/tint" borderRadius="lg" padding={6} testID="home-hero-done">
        <Stack gap={5} align="center">
          <Mascot art={MASCOTS.ilu.proud} size="lg" />
          <Text token="title-m" align="center">
            {t('home.allLessonsDone')}
          </Text>
          <Link href="/path" asChild>
            <Button variant="secondary" size="lg" label={t('path.see')} />
          </Link>
        </Stack>
      </Box>
    );
  }
  const unitName =
    hero === null
      ? null
      : hero.unitTitle !== null
        ? hero.unitTitle[locale]
        : t('path.unit', { n: hero.unitNumber });
  const lessonName =
    hero === null
      ? t('lesson.continue')
      : hero.lessonTitle !== null
        ? hero.lessonTitle[locale]
        : t('lesson.checkpointLesson', { n: hero.position });
  return (
    <Box
      background="brand/tint"
      borderRadius="lg"
      padding={6}
      testID="home-hero"
      style={{ overflow: 'hidden' }}
    >
      {/* The brand fish swims behind the card's words: felt, not read. */}
      <HilsaMark
        width={HERO_FISH}
        opacity={opacity.decorativeMark}
        style={{ position: 'absolute', right: -spaceAt(5), top: spaceAt(4) }}
      />
      <Stack gap={5}>
        <Stack gap={1}>
          {unitName !== null ? (
            <Text token="label-m" color="brand/text">
              {unitName}
            </Text>
          ) : null}
          <Text token="title-l">{lessonName}</Text>
          {hero !== null ? (
            <Text token="body-s" color="text/secondary">
              {t('home.heroPosition', { n: hero.position, count: hero.count })}
            </Text>
          ) : null}
        </Stack>
        {hero !== null ? <MiniPath nodes={hero.upcoming} /> : null}
        <Link href={state.href as Href} asChild>
          <Button variant="slab" size="lg" label={t('lesson.continue')} testID="home-continue" />
        </Link>
      </Stack>
    </Box>
  );
}

/**
 * The next lessons as a short trail: the next one a filled node with a play
 * mark, the ones after it hollow, joined by dotted water (`04 §6.8`).
 */
function MiniPath({
  nodes,
}: {
  readonly nodes: readonly ('next' | 'later')[];
}): React.ReactElement {
  const theme = useTheme();
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <HStack gap={2} align="center">
        {nodes.map((kind, index) => (
          <HStack key={index} gap={2} align="center">
            {index > 0 ? (
              <HStack gap={1} align="center">
                {TRAIL_DOTS.map((dot) => (
                  <View
                    key={dot}
                    style={{
                      width: NODE_RING * 2,
                      height: NODE_RING * 2,
                      borderRadius: radius.pill,
                      backgroundColor: theme.colors['border/strong'],
                    }}
                  />
                ))}
              </HStack>
            ) : null}
            <View
              style={{
                width: NODE,
                height: NODE,
                borderRadius: radius.pill,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor:
                  kind === 'next' ? theme.colors['brand/fill'] : theme.colors['bg/surface'],
                borderWidth: kind === 'next' ? 0 : NODE_RING,
                borderColor: theme.colors['border/strong'],
              }}
            >
              {kind === 'next' ? <Icon name="play" size="sm" color="text/on-brand" /> : null}
            </View>
          </HStack>
        ))}
      </HStack>
    </View>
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
        <HStack gap={4} align="center">
          <Box
            background="success/tint"
            borderRadius="pill"
            style={{ width: NODE, height: NODE, alignItems: 'center', justifyContent: 'center' }}
          >
            <Icon name="check" size="sm" color="success/text" />
          </Box>
          <Stack grow>
            <Text token="body-m" color="text/secondary">
              {t('home.nothingDue')}
            </Text>
          </Stack>
        </HStack>
      ) : (
        <Stack gap={4}>
          <HStack gap={4} align="center">
            <Box
              background="brand/tint"
              borderRadius="pill"
              style={{ width: NODE, height: NODE, alignItems: 'center', justifyContent: 'center' }}
            >
              <Icon name="review" size="sm" color="brand/text" />
            </Box>
            <Stack grow>
              <Text token="title-s">{t('home.dueCount', { count: state.count })}</Text>
            </Stack>
          </HStack>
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
            {tree === null ? (
              <Icon name="tree" color="success/text" />
            ) : (
              <TreeThumb
                species={tree.species}
                stage={tree.stage}
                vigour={tree.vigour}
                size={TREE_THUMB}
              />
            )}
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
