import { useCallback, useMemo, useRef, useState } from 'react';
import { View } from 'react-native';
import { Link, useFocusEffect, useScrollToTop, type Href } from 'expo-router';
import { useQuery } from '@tanstack/react-query';
import { FlashList, type FlashListRef } from '@shopify/flash-list';
import { typography } from '@boro/tokens';
import {
  Box,
  Button,
  Card,
  HStack,
  Pressable,
  Stack,
  Text,
  TextSkeleton,
  TopBar,
  spaceAt,
  useLocale,
  useTheme,
} from '@boro/ui';
import type { ForestResponse } from '@boro/schemas';
import { apiConfig } from '../../src/api/config';
import { getForest, getProgress } from '../../src/api/client';
import { ForestScene, ForestSceneSkeleton } from '../../src/forest/scene';
import {
  FOREST_QUERY_KEY,
  TREE_CARD_ESTIMATE,
  forestCards,
  forestScoreLabel,
  maturedCountLabel,
  treeSummary,
  type TreeCardModel,
} from '../../src/forest/view';
import { canShareForest } from '../../src/forest/share/card';
import { ShareSheet, emitShareCardOpened } from '../../src/forest/share/ShareSheet';
import { sectionPending, sectionView } from '../../src/home/state';
import { isNetworkFailure } from '../../src/net/connectivity';
import { reviewErrorKey } from '../../src/review/session';

const TITLE_S = typography['title-s'].lineHeightBn ?? typography['title-s'].lineHeight;
const BODY_LINE = typography['body-m'].lineHeightBn ?? typography['body-m'].lineHeight;
const SMALL_LINE = typography['body-s'].lineHeightBn ?? typography['body-s'].lineHeight;

/**
 * The forest tab (`03 §7.5` / §7.7) — a tab root (`04 §6.7`). The Skia scene
 * sits as a fixed-height block under the TopBar; the tree list scrolls below.
 * Home opens this from the tree widget.
 *
 * Share card (`03 §7.8`, T-044) is local capture — no outbox entry. Read-only
 * forest data also needs none (I2). Offline is the app's one banner (`04 §6.11`).
 */
export default function ForestScreen(): React.ReactElement {
  const { t } = useLocale();
  const theme = useTheme();
  const forest = useQuery({
    queryKey: FOREST_QUERY_KEY,
    queryFn: () => getForest(apiConfig()),
    retry: 1,
  });
  const { refetch } = forest;

  useFocusEffect(
    useCallback(() => {
      void refetch();
    }, [refetch]),
  );

  const view = sectionView({
    hasData: forest.data !== undefined,
    isPending: sectionPending(forest.data, forest.isPending, forest.isFetching),
    isError: forest.isError,
    networkFailure: isNetworkFailure(forest.error),
  });

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors['bg/page'] }}>
      <TopBar title={t('nav.forest')} testID="forest-top" />
      {view === 'skeleton' ? (
        <>
          <ForestSceneSkeleton />
          <ForestSkeleton />
        </>
      ) : view === 'error' ? (
        <Box padding={5}>
          <ProblemCard error={forest.error} onRetry={() => void forest.refetch()} />
        </Box>
      ) : forest.data !== undefined ? (
        <ForestList data={forest.data} />
      ) : (
        <>
          <ForestSceneSkeleton />
          <ForestSkeleton />
        </>
      )}
    </View>
  );
}

function ForestList({ data }: { readonly data: ForestResponse }): React.ReactElement {
  const theme = useTheme();
  const copy = useLocale();
  const cards = useMemo(() => forestCards(data.trees, copy), [data.trees, copy]);
  const score = forestScoreLabel(data.forestScore, copy);
  const words = maturedCountLabel(data.totalMaturedWords, copy);
  const listRef = useRef<FlashListRef<TreeCardModel>>(null);
  useScrollToTop(listRef);

  const [shareOpen, setShareOpen] = useState(false);
  const tzOffsetMinutes = -new Date().getTimezoneOffset();
  const progress = useQuery({
    queryKey: ['me', 'progress', tzOffsetMinutes],
    queryFn: () => getProgress(apiConfig(), tzOffsetMinutes),
    retry: 1,
  });

  const openShare = useCallback(() => {
    if (!canShareForest(data)) return;
    emitShareCardOpened(data.trees.length);
    setShareOpen(true);
  }, [data]);

  return (
    <View style={{ flex: 1, backgroundColor: theme.colors['bg/page'] }}>
      <ForestScene forest={data} />
      <FlashList
        ref={listRef}
        data={cards}
        renderItem={renderTree}
        keyExtractor={treeKey}
        ListHeaderComponent={
          <ForestHeader
            score={score}
            words={words}
            showShare={canShareForest(data)}
            onShare={openShare}
          />
        }
        ListEmptyComponent={EmptyForest}
        ListFooterComponent={ListEndGap}
        style={{ flex: 1 }}
      />
      <ShareSheet
        visible={shareOpen}
        forest={data}
        progress={progress.data}
        onClose={() => setShareOpen(false)}
      />
    </View>
  );
}

function treeKey(row: TreeCardModel): string {
  return row.id;
}

function renderTree({ item }: { readonly item: TreeCardModel }): React.ReactElement {
  return <TreeRow model={item} />;
}

function ForestHeader({
  score,
  words,
  showShare,
  onShare,
}: {
  readonly score: string;
  readonly words: string;
  readonly showShare: boolean;
  readonly onShare: () => void;
}): React.ReactElement {
  const { t } = useLocale();
  return (
    <Box paddingX={5} style={{ paddingTop: spaceAt(4), paddingBottom: spaceAt(4) }}>
      <Stack gap={3}>
        <HStack gap={3} align="center" justify="space-between">
          <Text token="body-m">{score}</Text>
          {showShare ? (
            <Button
              variant="secondary"
              size="sm"
              label={t('forest.share')}
              onPress={onShare}
              testID="forest-share-open"
            />
          ) : null}
        </HStack>
        <Text token="body-m">{words}</Text>
      </Stack>
    </Box>
  );
}

function TreeRow({ model }: { readonly model: TreeCardModel }): React.ReactElement {
  const copy = useLocale();
  const { t } = copy;
  return (
    <View
      style={{
        paddingHorizontal: spaceAt(5),
        paddingBottom: spaceAt(3),
        minHeight: TREE_CARD_ESTIMATE,
      }}
    >
      <Link href={`/forest/${model.id}` as Href} asChild>
        <Pressable accessibilityRole="link" accessibilityLabel={treeSummary(model, copy)}>
          <Card>
            <Stack gap={2}>
              <Text token="title-s">{t(model.speciesKey)}</Text>
              <Text token="body-m">{model.stageLabel}</Text>
              <Text token="body-m">{model.wordCountLabel}</Text>
              <Text token="body-s" color="text/secondary">
                {model.dateLabel}
              </Text>
              <Text token="body-s">{t(model.statusKey)}</Text>
              <Text token="body-s" color="text/secondary">
                {t(model.vigourKey)}
              </Text>
            </Stack>
          </Card>
        </Pressable>
      </Link>
    </View>
  );
}

function EmptyForest(): React.ReactElement {
  const { t } = useLocale();
  return (
    <Box paddingX={5}>
      <Text token="body-m">{t('forest.noTree')}</Text>
    </Box>
  );
}

function ListEndGap(): React.ReactElement {
  return <Box style={{ height: spaceAt(5) }} />;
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

function ForestSkeleton(): React.ReactElement {
  return (
    <View style={{ flex: 1, padding: spaceAt(5) }}>
      <Stack gap={4}>
        <Stack gap={3}>
          <TextSkeleton lineHeight={BODY_LINE} lines={2} gap={3} />
        </Stack>
        <Stack gap={3}>
          <CardSkeleton />
          <CardSkeleton />
        </Stack>
      </Stack>
    </View>
  );
}

function CardSkeleton(): React.ReactElement {
  return (
    <Card>
      <Stack gap={2}>
        <TextSkeleton lineHeight={TITLE_S} lines={1} />
        <TextSkeleton lineHeight={BODY_LINE} lines={2} gap={2} />
        <TextSkeleton lineHeight={SMALL_LINE} lines={3} gap={2} />
      </Stack>
    </Card>
  );
}
